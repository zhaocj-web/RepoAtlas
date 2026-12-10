import type { ToolCallBlock, ToolSchema } from '@deepseek-ai/dsh-llm/types';
import { z } from 'zod';
import { readWikiSource } from '@repo-atlas/wiki-runtime';
import type { ModelSourceAccess } from '@repo-atlas/wiki-runtime';
import type { SourceRange } from '@repo-atlas/wiki';

const directoryInput = z
  .object({
    directory: z.string().max(512).optional(),
    offset: z.number().int().min(0).optional(),
  })
  .strict();
const searchInput = z
  .object({
    directory: z.string().max(512).optional(),
    query: z.string().trim().min(2).max(160),
  })
  .strict();
const sourceInput = z
  .object({
    path: z.string().min(1).max(2048),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
  })
  .strict();

export const wikiSourceTools: readonly ToolSchema[] = [
  {
    name: 'wiki_list_files',
    description:
      '列出当前 Wiki 源码快照中指定相对目录下的文件。省略 directory 查看整个文件树，结果分页并标明已读取行号。',
    parameters: z.toJSONSchema(directoryInput),
  },
  {
    name: 'wiki_search_source',
    description:
      '在当前已冻结的源码中查找字面关键词或符号，返回相对路径和行号。可指定相对目录缩小范围。',
    parameters: z.toJSONSchema(searchInput),
  },
  {
    name: 'wiki_read_source',
    description: '按相对文件路径和起止行读取当前快照内的实际源码，每次最多 120 行。',
    parameters: z.toJSONSchema(sourceInput),
  },
];

type DirectoryMatchParams = {
  readonly path: string;
  readonly directory: string | undefined;
};
type ListFilesParams = ModelSourceAccess & z.infer<typeof directoryInput>;
type SearchSourceParams = ModelSourceAccess & z.infer<typeof searchInput>;
type SourceToolParams = {
  readonly call: ToolCallBlock;
  readonly access: ModelSourceAccess;
};
type SourceToolResult = {
  readonly text: string;
  readonly isError: boolean;
  readonly range?: SourceRange;
};

/** 用相对目录的字面前缀比较快照路径。 */
function inDirectory(params: DirectoryMatchParams): boolean {
  const prefix = params.directory?.replace(/\/+$/, '');
  return !prefix || params.path.startsWith(`${prefix}/`);
}

/** 返回有限的路径列表和当前可读取的行号范围。 */
function listFiles(params: ListFilesParams) {
  const offset = params.offset ?? 0;
  const paths = params.tree.filter((path) =>
    inDirectory({ path, directory: params.directory }),
  );
  const ranges = new Map(params.sources.map((source) => [source.path, source]));
  const files = paths.slice(offset, offset + 40).map((path) => {
    const source = ranges.get(path);
    return {
      path,
      ...(source && { startLine: source.startLine, endLine: source.endLine }),
    };
  });
  return {
    files,
    nextOffset: offset + files.length < paths.length ? offset + files.length : null,
  };
}

/** 仅搜索已读取的正文，返回有限的字面命中和对应行号。 */
function searchSource(params: SearchSourceParams) {
  const query = params.query.toLowerCase();
  const matches: {
    readonly path: string;
    readonly line: number;
    readonly excerpt: string;
  }[] = [];
  for (const source of params.sources) {
    if (!inDirectory({ path: source.path, directory: params.directory })) continue;
    const lines = source.text.split('\n');
    for (const [index, line] of lines.entries()) {
      const column = line.toLowerCase().indexOf(query);
      if (column < 0) continue;
      if (matches.length >= 20) return { matches, truncated: true };
      const start = Math.max(0, column - 80);
      matches.push({
        path: source.path,
        line: source.startLine + index,
        excerpt: line.slice(start, start + 260),
      });
    }
  }
  return { matches, truncated: false };
}

/** 校验模型输入，只读访问调用方提供的任务快照。 */
export function runWikiSourceTool(params: SourceToolParams): SourceToolResult {
  const name = params.call.name;
  try {
    const input: unknown = JSON.parse(params.call.arguments);
    if (name === 'wiki_list_files') {
      const args = directoryInput.parse(input);
      const result = listFiles({ ...params.access, ...args });
      return { isError: false, text: JSON.stringify(result) };
    }
    if (name === 'wiki_search_source') {
      const args = searchInput.parse(input);
      const result = searchSource({ ...params.access, ...args });
      return { isError: false, text: JSON.stringify(result) };
    }
    if (name === 'wiki_read_source') {
      const args = sourceInput.parse(input);
      const result = readWikiSource({
        ...args,
        sources: params.access.sources,
        maxLines: 120,
      });
      if (result.text.length > 10_000)
        throw new Error('选取的源码较长，请缩小读取行号范围。');
      const range = {
        path: result.path,
        startLine: result.startLine,
        endLine: args.endLine,
      };
      return { isError: false, text: JSON.stringify(result), range };
    }
    return { isError: true, text: '当前 Wiki 调用只提供已声明的只读源码工具。' };
  } catch (error) {
    return {
      isError: true,
      text:
        error instanceof z.ZodError || error instanceof SyntaxError
          ? '工具参数无效，请按工具结构传入相对路径、关键词或行号。'
          : '无法读取所请求的范围，请缩小行号范围或选择已冻结的文件。',
    };
  }
}
