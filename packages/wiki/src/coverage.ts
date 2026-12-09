import { pageTemplate } from './page-template.ts';
import type { CoverageRequirement } from './page-template.ts';
import type { CoverageCheck, PagePlan, Source, SourceRange, WikiPage } from './schema.ts';
import { findSourceCitations } from './citations.ts';

type PageCoverageParams = { readonly page: PagePlan };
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

/** 给模板要求和页面自己提出的问题分配稳定标识，供写作与核验共用。 */
export function pageCoverage(params: PageCoverageParams): readonly CoverageRequirement[] {
  return [
    ...pageTemplate({ type: params.page.type }).coverage,
    { id: 'reader-question', evidence: params.page.readerQuestion },
    ...(params.page.evidenceQuestions ?? []).map((item, index) => ({
      id: `q-${index + 1}`,
      evidence: item.question,
    })),
  ];
}

/** 旧稿仅在已有核验覆盖当前交付要求时直接复用。 */
export function hasPageCoverage(params: HasPageCoverageParams): boolean {
  const covered = new Set(
    params.page.coverage
      ?.filter((check) => check.status === 'covered')
      .map((check) => check.id),
  );
  return pageCoverage({ page: params.page.plan }).every((item) => covered.has(item.id));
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
  const diagram = pageTemplate({ type: params.page.type }).diagram;
  const blocks = [
    ...params.content.matchAll(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm),
  ];
  if (
    diagram &&
    !blocks.some((block) => {
      const lines = block[0].split('\n');
      if (!/^(?:`{3,}|~{3,})mermaid\s*$/.test(lines[0]?.trim() ?? '')) return false;
      const header = lines
        .slice(1, -1)
        .find((line) => line.trim() && !line.trim().startsWith('%%'));
      const kind = header?.trim().split(/\s+/)[0];
      return Boolean(
        kind && diagram.types.includes(kind === 'graph' ? 'flowchart' : kind),
      );
    })
  )
    issues.push(`补充 Mermaid 图（${diagram.types.join(' / ')}）：${diagram.purpose}`);
  return issues;
}
