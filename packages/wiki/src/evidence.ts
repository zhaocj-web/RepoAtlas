import { usesTechnicalEvidence } from './prompts.ts';
import type { EvidenceTarget, Source, WikiOutline, WikiSettings } from './schema.ts';

type NormalizeEvidenceParams = {
  readonly outline: WikiOutline;
  readonly settings: WikiSettings;
};

/** 取证线索只用于指导写作。清理多余线索时保留原有目录和已批准的文件范围。 */
export function normalizeOutlineEvidence(params: NormalizeEvidenceParams): WikiOutline {
  return {
    ...params.outline,
    pages: params.outline.pages.map((page) => {
      if (!page.evidenceQuestions?.length) return page;
      if (!usesTechnicalEvidence({ page, settings: params.settings }))
        return { ...page, evidenceQuestions: [] };
      const paths = new Set(page.relatedPaths);
      return {
        ...page,
        evidenceQuestions: page.evidenceQuestions.flatMap((item) => {
          const targets = item.targets.filter((target) => paths.has(target.path));
          return targets.length ? [{ ...item, targets }] : [];
        }),
      };
    }),
  };
}

type EvidenceParams = {
  readonly sources: readonly Source[];
  readonly targets: readonly EvidenceTarget[];
  readonly existing?: readonly Source[];
};
type SymbolLinesParams = { readonly lines: readonly string[]; readonly symbol: string };
type WindowParams = {
  readonly source: Source;
  readonly lines: readonly string[];
  readonly start: number;
  readonly end: number;
};

/** 字面量匹配符号，优先选声明行，并保留一个调用位置。 */
function symbolLines(params: SymbolLinesParams): readonly number[] {
  const short = params.symbol.split(/[.#]/).at(-1) ?? params.symbol;
  if (!short) return [];
  const escaped = short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const word = new RegExp(`(^|[^\\w$])${escaped}($|[^\\w$])`);
  const declaration = new RegExp(
    `^\\s*(?:(?:export|default|public|private|protected|static|async|declare|readonly|function|class|const|let|interface|type)\\s+)*${escaped}\\s*(?:[(<:=]|$)`,
  );
  const matches: number[] = [];
  let definition: number | undefined;
  for (const [index, line] of params.lines.entries()) {
    if (!word.test(line)) continue;
    if (matches.length < 2) matches.push(index);
    if (definition === undefined && declaration.test(line)) definition = index;
    if (definition !== undefined && matches.length === 2) break;
  }
  return definition === undefined
    ? matches
    : [definition, ...matches.filter((index) => index !== definition).slice(0, 1)];
}

/** 从冻结材料内裁出带原始行号的窗口。补读优先保留已用于草稿的引用。 */
export function selectEvidence(params: EvidenceParams): readonly Source[] {
  const windows = [...(params.existing ?? [])];
  let budget = (params.existing ? 80 : 48) * 1024;
  budget -= windows.reduce((total, source) => total + source.text.length, 0);
  const files = new Map(
    params.sources.map((source) => [
      source.path,
      { source, lines: source.text.split('\n') },
    ]),
  );

  /** 超出材料预算的窗口直接略过，避免给模型不完整的行号。 */
  function addWindow(params: WindowParams): void {
    const startLine = params.source.startLine + params.start;
    const endLine = params.source.startLine + params.end - 1;
    if (
      windows.some(
        (item) =>
          item.path === params.source.path &&
          item.startLine <= startLine &&
          item.endLine >= endLine,
      )
    )
      return;
    const text = params.lines.slice(params.start, params.end).join('\n');
    if (!text.trim() || text.length > budget) return;
    budget -= text.length;
    windows.push({
      ...params.source,
      text,
      startLine,
      endLine,
      truncated:
        params.source.truncated || params.start > 0 || params.end < params.lines.length,
    });
  }

  for (const target of params.targets) {
    if (budget <= 0) break;
    const file = files.get(target.path);
    if (!file) continue;
    for (const line of symbolLines({ lines: file.lines, symbol: target.symbol })) {
      addWindow({
        ...file,
        start: Math.max(0, line - 10),
        end: Math.min(file.lines.length, line + 66),
      });
    }
  }
  if (!params.existing)
    for (const file of files.values()) {
      const end = file.lines.length <= 100 ? file.lines.length : 40;
      addWindow({ ...file, start: 0, end });
    }
  return windows;
}
