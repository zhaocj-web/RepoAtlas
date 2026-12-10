import type { Source, SourceRange } from '@repo-atlas/wiki';

type ReadWikiSourceParams = SourceRange & {
  readonly sources: readonly Source[];
  readonly maxLines: number;
};

/** 从已经冻结的材料中截取原始行，不访问磁盘或拼接路径。 */
export function readWikiSource(params: ReadWikiSourceParams) {
  const source = params.sources.find(
    (item) =>
      item.path === params.path &&
      item.startLine <= params.startLine &&
      item.endLine >= params.endLine,
  );
  if (
    !source ||
    params.endLine < params.startLine ||
    params.endLine - params.startLine >= params.maxLines
  )
    throw new Error('请求的行段超出已读取源码快照的范围。');
  return {
    path: source.path,
    hash: source.hash,
    startLine: params.startLine,
    text: source.text
      .split('\n')
      .slice(params.startLine - source.startLine, params.endLine - source.startLine + 1)
      .join('\n'),
  };
}
