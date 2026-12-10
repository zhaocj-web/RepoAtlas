import type { z } from 'zod';
import { writingBriefSchema, writingFormatSchema } from './schema.ts';
import type {
  PagePlan,
  Source,
  WritingBrief,
  writingPreparationSchema,
} from './schema.ts';

const writingFormatAliases = {
  prose:
    /^(?:text|markdown|description|explanation|paragraph|list|bullets?|steps?|说明|正文|列表|步骤)$/,
  example:
    /^(?:sample|snippet|code(?:[ -](?:block|example|sample))?|command|curl|json|示例|代码(?:块|示例)?|命令)$/,
  table: /^(?:matrix|comparison(?:[ -]table)?|markdown[ -]table|表格|对照表|矩阵)$/,
  diagram:
    /^(?:mermaid(?:[ -](?:chart|diagram))?|flowchart|graph|(?:sequence|state|class|er)\s*diagram(?:-v2)?|[流程时序状态架构类]+图|图表)$/,
};

type WritingFormatParams = { readonly value: string };

/** 兼容模型常用的展示格式，落盘使用统一的四种语义类型。 */
function normalizeWritingFormat(params: WritingFormatParams) {
  const format = params.value.normalize('NFKC').trim().toLowerCase();
  const canonical = writingFormatSchema.safeParse(format);
  if (canonical.success) return canonical.data;
  for (const option of writingFormatSchema.options) {
    if (writingFormatAliases[option].test(format)) return option;
  }
  throw new Error(
    `格式 ${JSON.stringify(params.value.slice(0, 80))} 无法识别，请使用 prose、example、table 或 diagram。`,
  );
}

type NormalizeWritingBriefParams = Pick<
  z.infer<typeof writingPreparationSchema>,
  'sections'
>;

/** 转换回答中的格式名称，再校验可持久化的完整写作任务。 */
export function normalizeWritingBrief(params: NormalizeWritingBriefParams): WritingBrief {
  return writingBriefSchema.parse({
    sections: params.sections.map((section) => ({
      ...section,
      tasks: section.tasks.map((task) => ({
        ...task,
        format: normalizeWritingFormat({ value: task.format }),
      })),
    })),
  });
}

type ValidateWritingBriefParams = {
  readonly page: PagePlan;
  readonly brief: WritingBrief;
  readonly sources: readonly Source[];
};

/** 校验章节与真实证据；不能将符号索引或快照范围外的引用当成已读材料。 */
export function validateWritingBrief(params: ValidateWritingBriefParams): void {
  const headings = params.brief.sections.map((section) => section.heading);
  if (
    headings.length !== params.page.sections.length ||
    headings.some((heading, index) => heading !== params.page.sections[index])
  )
    throw new Error('写作任务必须按顺序覆盖每个正式章节，不能遗漏或额外增加二级标题。');
  for (const section of params.brief.sections) {
    if (new Set(section.tasks.map((task) => task.title)).size !== section.tasks.length)
      throw new Error(`写作任务重复：${section.heading}`);
    for (const task of section.tasks) {
      const unread = task.references.find(
        (range) =>
          range.endLine < range.startLine ||
          range.endLine - range.startLine > 250 ||
          !params.sources.some(
            (source) =>
              source.path === range.path &&
              source.startLine <= range.startLine &&
              source.endLine >= range.endLine,
          ),
      );
      if (unread)
        throw new Error(
          `写作任务缺少实际已读的证据：${section.heading} / ${task.title}（${unread.path}:L${unread.startLine}-L${unread.endLine}）`,
        );
    }
  }
}
