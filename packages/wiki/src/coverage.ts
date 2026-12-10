import type {
  CoverageCheck,
  PagePlan,
  Source,
  SourceRange,
  WikiPage,
  WritingBrief,
} from './schema.ts';
import { findSourceCitations } from './citations.ts';

type CoverageRequirement = {
  readonly id: string;
  readonly evidence: string;
};
type PageCoverageParams = {
  readonly page: PagePlan;
  readonly writingBrief?: WritingBrief;
};
type SourceCitationsParams = {
  readonly content: string;
  readonly sources: readonly Source[];
};
type CoverageIssuesParams = PageCoverageParams &
  SourceCitationsParams & {
    readonly checks: readonly CoverageCheck[];
  };
type CiteRangeParams = {
  readonly reference: SourceRange;
  readonly citations: readonly SourceRange[];
};
type HasPageCoverageParams = { readonly page: WikiPage };

/** 只验收已确认的页面职责与问题，类型模板不再自动扩充本页范围。 */
export function pageCoverage(params: PageCoverageParams): readonly CoverageRequirement[] {
  return [
    { id: 'reader-question', evidence: params.page.readerQuestion },
    {
      id: 'scope-boundary',
      evidence: `用源码支撑本页范围内的结论：${params.page.scope}。${
        params.page.delegatedTopics?.length
          ? `以下问题保留理解本页所需的输入输出和最小调用上下文，再链接负责页，不重复其完整内部实现：${params.page.delegatedTopics
              .map((topic) => `${topic.question}（${topic.pageId}）`)
              .join('；')}。`
          : '不延伸到无源码依据的功能或其他页面的独立职责。'
      }`,
    },
    ...params.page.sections.map((heading, index) => ({
      id: `section-${index + 1}`,
      evidence: `在本页 scope 内解释“${heading}”对应的实际行为或边界，并给出来源依据；交给其他页的问题仅说明交接。`,
    })),
    ...(params.page.evidenceQuestions ?? []).map((item, index) => ({
      id: `q-${index + 1}`,
      evidence: item.question,
    })),
    ...(params.writingBrief?.sections.flatMap((section, sectionIndex) =>
      section.tasks.map((task, taskIndex) => ({
        id: `task-${sectionIndex + 1}-${taskIndex + 1}`,
        evidence: `“${section.heading} / ${task.title}”：${task.instruction}。按实际内容采用 ${task.format} 或能回答同一问题的更合适形式；必须具体解释和举证，不能只提及名称。`,
      })),
    ) ?? []),
  ];
}

/** 旧稿仅在已有核验覆盖当前交付要求时直接复用。 */
export function hasPageCoverage(params: HasPageCoverageParams): boolean {
  if (!params.page.writingBrief) return false;
  const covered = new Set(
    params.page.coverage
      ?.filter((check) => check.status === 'covered')
      .map((check) => check.id),
  );
  return pageCoverage({
    page: params.page.plan,
    writingBrief: params.page.writingBrief,
  }).every((item) => covered.has(item.id));
}

/** 验收规则变化后保留正文，丢弃旧规则的通过标记和修订意见，重新核验。 */
export function hasPageReviewRequirements(params: HasPageCoverageParams): boolean {
  if (!params.page.writingBrief) return false;
  const reviewed = new Set(params.page.coverage?.map((check) => check.id));
  return pageCoverage({
    page: params.page.plan,
    writingBrief: params.page.writingBrief,
  }).every((item) => reviewed.has(item.id));
}

/** 核验可指出正文引用中的具体行。相邻引用可共同覆盖连续的证据范围。 */
function citesRange(params: CiteRangeParams): boolean {
  const citations = params.citations
    .filter((citation) => citation.path === params.reference.path)
    .sort((a, b) => a.startLine - b.startLine);
  let nextLine = params.reference.startLine;
  for (const citation of citations) {
    if (citation.startLine > nextLine) break;
    nextLine = Math.max(nextLine, citation.endLine + 1);
    if (nextLine > params.reference.endLine) return true;
  }
  return false;
}

/** 提取正文中可点击、位于所读快照内的引用。 */
export function sourceCitations(params: SourceCitationsParams): readonly SourceRange[] {
  return findSourceCitations(params)
    .filter(
      (range) =>
        range.startLine <= range.endLine &&
        range.endLine - range.startLine <= 250 &&
        params.sources.some(
          (source) =>
            source.path === range.path &&
            range.startLine >= source.startLine &&
            range.endLine <= source.endLine,
        ),
    )
    .map((range) => ({
      path: range.path,
      startLine: range.startLine,
      endLine: range.endLine,
    }));
}

/** 为正文已有且合法的来源编号，供核验者直接选择。 */
export function numberedReviewCitations(params: SourceCitationsParams) {
  return sourceCitations(params).map((range, index) => ({
    ...range,
    id: `r${index + 1}`,
  }));
}

type BindReviewCitationsParams = SourceCitationsParams & {
  readonly checks: readonly (Omit<CoverageCheck, 'references'> & {
    readonly citationIds: readonly string[];
  })[];
};

/** 将核验编号还原为正文实际可点击的行段，未知编号不能证明通过。 */
export function bindReviewCitations(
  params: BindReviewCitationsParams,
): readonly CoverageCheck[] {
  const citations = new Map(
    numberedReviewCitations(params).map((entry) => [entry.id, entry]),
  );
  return params.checks.map((check) => {
    const ids = new Set(check.citationIds);
    const references = [...ids].flatMap((id) => {
      const range = citations.get(id);
      return range
        ? [{ path: range.path, startLine: range.startLine, endLine: range.endLine }]
        : [];
    });
    return {
      id: check.id,
      status: check.status,
      reason: check.reason,
      references: references.length === ids.size ? references : [],
    };
  });
}

/** 程序检查每项结论是否有正文中可点击、范围合法的证据；语义由独立核验判断。 */
export function coverageIssues(params: CoverageIssuesParams): readonly string[] {
  const issues: string[] = [];
  const citations = sourceCitations(params);
  for (const requirement of pageCoverage(params)) {
    const result = params.checks.filter((check) => check.id === requirement.id);
    const check = result[0];
    if (!check || result.length !== 1 || check.status !== 'covered') {
      issues.push(
        `内容未通过核验：${requirement.evidence}${check?.reason ? `（${check.reason}）` : ''}`,
      );
      continue;
    }
    if (
      !check.references.length ||
      check.references.some(
        (range) =>
          range.endLine < range.startLine ||
          range.endLine - range.startLine > 250 ||
          !citesRange({ reference: range, citations }),
      )
    )
      issues.push(`补充正文中的可点击证据：${requirement.evidence}`);
  }
  return issues;
}
