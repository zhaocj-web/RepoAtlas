import type { PagePlan, Source, WritingBrief } from './schema.ts';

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
      if (
        task.references.some(
          (range) =>
            range.endLine < range.startLine ||
            range.endLine - range.startLine > 250 ||
            !params.sources.some(
              (source) =>
                source.path === range.path &&
                source.startLine <= range.startLine &&
                source.endLine >= range.endLine,
            ),
        )
      )
        throw new Error(`写作任务缺少实际已读的证据：${section.heading} / ${task.title}`);
    }
  }
}
