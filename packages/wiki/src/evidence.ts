import { usesTechnicalEvidence } from './page-template.ts';
import type {
  EvidenceTarget,
  Source,
  SourceRange,
  WikiOutline,
  WikiSettings,
} from './schema.ts';

type NormalizeEvidenceParams = {
  readonly outline: WikiOutline;
  readonly settings: WikiSettings;
  readonly knownPaths: ReadonlySet<string>;
};

/** 页面有真实来源时清理无效线索，缺少来源的页面交给目录校验。 */
export function normalizeOutlineEvidence(params: NormalizeEvidenceParams): WikiOutline {
  return {
    ...params.outline,
    pages: params.outline.pages.map((page) => {
      const validPaths = page.relatedPaths.filter((path) => params.knownPaths.has(path));
      const entry =
        validPaths.length > 0 && validPaths.length < page.relatedPaths.length
          ? { ...page, relatedPaths: validPaths }
          : page;
      if (!entry.evidenceQuestions?.length) return entry;
      if (!usesTechnicalEvidence({ page: entry, settings: params.settings }))
        return { ...entry, evidenceQuestions: [] };
      const paths = new Set(entry.relatedPaths);
      return {
        ...entry,
        evidenceQuestions: entry.evidenceQuestions.flatMap((item) => {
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
  readonly ranges?: readonly SourceRange[];
  readonly existing?: readonly Source[];
  readonly priorityRanges?: readonly SourceRange[];
  readonly includePackageManifests?: boolean;
};
type SourceCatalogParams = { readonly sources: readonly Source[] };
type GroupSourcesForOutlineParams = SourceCatalogParams & { readonly capacity: number };
type SplitSourceTreeParams = GroupSourcesForOutlineParams & { readonly depth: number };
type SymbolLinesParams = {
  readonly lines: readonly string[];
  readonly symbol: string;
  readonly covered?: readonly SourceRange[];
  readonly firstLine?: number;
};
type FindSymbolEvidenceParams = SourceCatalogParams & {
  readonly symbols: readonly string[];
  readonly reviewNotes: readonly string[];
  readonly existing: readonly Source[];
};
export type SymbolEvidence = SourceRange & { readonly symbol: string };
type RestoreDraftEvidenceParams = SourceCatalogParams & {
  readonly ranges: readonly SourceRange[];
};
type WindowParams = {
  readonly source: Source;
  readonly lines: readonly string[];
  readonly start: number;
  readonly end: number;
};

/** 从同一任务的冻结文件按原行段恢复初稿写作时使用的材料。 */
export function restoreDraftEvidence(
  params: RestoreDraftEvidenceParams,
): readonly Source[] {
  const sources = new Map(params.sources.map((source) => [source.path, source]));
  const restored: Source[] = [];
  for (const range of params.ranges) {
    const source = sources.get(range.path);
    if (
      !source ||
      range.startLine < source.startLine ||
      range.endLine > source.endLine ||
      range.endLine < range.startLine
    )
      return [];
    restored.push({
      ...source,
      ...range,
      text: source.text
        .split('\n')
        .slice(range.startLine - source.startLine, range.endLine - source.startLine + 1)
        .join('\n'),
      truncated:
        source.truncated ||
        range.startLine > source.startLine ||
        range.endLine < source.endLine,
    });
  }
  return restored;
}

// 均匀采样实际声明和分支，避免把长文件后的关键实现全部排除在视野外。
const landmark =
  /^\s*(?:#{1,5}\s|(?:export|import|class|interface|type|async|function|def|func|struct|enum|fn|catch|case|return|throw)\b|(?:if|for|while|switch)\s*\(|[\w$]+\s*(?:\([^;]*\)\s*(?:\{|:)|:\s*[\S]))/;
const eventCall =
  /\b(?:emit|addListener|addEventListener|on|once|subscribe)\s*\(\s*(?:(["'])([A-Za-z_$][\w$]{2,99})\1|(?:[\w$]+\.)+([A-Za-z_$][\w$]{2,99}))/g;

/** 取得实际发送或监听调用里的通道名称，供冻结源码中查找另一端。 */
export function sourceEventNames(params: SourceCatalogParams): readonly string[] {
  const events = params.sources.flatMap((source) =>
    [...source.text.matchAll(eventCall)].map((match) => match[2] ?? match[3] ?? ''),
  );
  return [...new Set(events.filter(Boolean))];
}

/** 向取证模型提供有原始行号的声明与分支提示，正文材料由后续按行读取。 */
export function sourceCatalog(params: SourceCatalogParams) {
  return params.sources.map((source) => {
    const markers = source.text
      .split('\n')
      .flatMap((line, index) =>
        landmark.test(line)
          ? [{ line: source.startLine + index, text: line.trim().slice(0, 140) }]
          : [],
      );
    const stride = Math.max(1, Math.ceil(markers.length / 32));
    return {
      path: source.path,
      startLine: source.startLine,
      endLine: source.endLine,
      truncated: source.truncated,
      landmarks: markers.filter(
        (_item, index) => index % stride === 0 || index === markers.length - 1,
      ),
    };
  });
}

/** 沿源码目录树拆开超出单次上下文预算的子树。 */
function splitSourceTree(params: SplitSourceTreeParams): readonly (readonly Source[])[] {
  if (params.sources.length <= params.capacity) return [params.sources];
  const children = new Map<string, Source[]>();
  for (const source of params.sources) {
    const key = source.path.split('/')[params.depth] ?? source.path;
    const siblings = children.get(key) ?? [];
    siblings.push(source);
    children.set(key, siblings);
  }
  return [...children.values()].flatMap((sources) =>
    splitSourceTree({ sources, capacity: params.capacity, depth: params.depth + 1 }),
  );
}

/** 尽量保留同一源码模块的文件，并合并能放在一次复查请求内的相邻小组。 */
export function groupSourcesForOutline(
  params: GroupSourcesForOutlineParams,
): readonly (readonly Source[])[] {
  const capacity = Math.max(1, params.capacity);
  const sources = [
    ...new Map(params.sources.map((source) => [source.path, source])).values(),
  ].sort((a, b) => a.path.localeCompare(b.path));
  if (!sources.length) return [];
  const groups: Source[][] = [];
  for (const group of splitSourceTree({ sources, capacity, depth: 0 })) {
    const current = groups.at(-1);
    if (current && current.length + group.length <= capacity) current.push(...group);
    else groups.push([...group]);
  }
  return groups;
}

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
    const lineNumber = (params.firstLine ?? 1) + index;
    if (
      params.covered?.some(
        (range) => range.startLine <= lineNumber && range.endLine >= lineNumber,
      )
    )
      continue;
    if (matches.length < 2) matches.push(index);
    else if (params.covered) matches[1] = index;
    if (definition === undefined && declaration.test(line)) definition = index;
    if (!params.covered && definition !== undefined && matches.length === 2) break;
  }
  return definition === undefined
    ? matches
    : [definition, ...matches.filter((index) => index !== definition).slice(0, 1)];
}

/** 在冻结源码中定位核验者点名的符号，跳过已读行和广泛重名。 */
export function findSymbolEvidence(
  params: FindSymbolEvidenceParams,
): readonly SymbolEvidence[] {
  const noteSymbols = params.reviewNotes.flatMap((note) =>
    [
      ...note.matchAll(
        /`([A-Za-z_$][\w$]{2,99})`|(?<![\w$])([A-Za-z_$][\w$]*[A-Z_$][\w$]*)(?![\w$])/g,
      ),
    ].map((match) => match[1] ?? match[2] ?? ''),
  );
  const symbols = [
    ...new Set(
      [...params.symbols, ...noteSymbols].filter(
        (symbol) => symbol !== 'default' && /^[A-Za-z_$][\w$]{2,99}$/.test(symbol),
      ),
    ),
  ].slice(0, 12);
  if (!symbols.length) return [];
  const candidates = params.sources.flatMap((source) => {
    const matching = symbols.filter((symbol) => source.text.includes(symbol));
    if (!matching.length || /\.(?:md|markdown|rst|adoc|txt)$/i.test(source.path))
      return [];
    const lines = source.text.split('\n');
    const covered = params.existing.filter((item) => item.path === source.path);
    const positions = new Map<string, readonly number[]>();
    for (const symbol of matching) {
      const matches = symbolLines({
        lines,
        symbol,
        covered,
        firstLine: source.startLine,
      });
      if (matches.length) positions.set(symbol, matches);
    }
    return positions.size ? [{ source, positions }] : [];
  });
  candidates.sort((a, b) => b.positions.size - a.positions.size);
  return symbols.flatMap((symbol) => {
    const matches = candidates.filter((item) => item.positions.has(symbol));
    const focused =
      matches.length > 8 ? matches.filter((item) => item.positions.size > 1) : matches;
    return focused.slice(0, 2).flatMap((item) =>
      (item.positions.get(symbol) ?? []).map((offset) => {
        const line = item.source.startLine + offset;
        return {
          symbol,
          path: item.source.path,
          startLine: Math.max(item.source.startLine, line - 10),
          endLine: Math.min(item.source.endLine, line + 50),
        };
      }),
    );
  });
}

/** 从冻结材料内裁出带原始行号的窗口。补读优先保留已用于草稿的引用。 */
export function selectEvidence(params: EvidenceParams): readonly Source[] {
  const windows = params.priorityRanges ? [] : [...(params.existing ?? [])];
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
    const first = params.source.startLine + params.start;
    const last = params.source.startLine + params.end - 1;
    const adjoining = windows.filter(
      (item) =>
        item.path === params.source.path &&
        item.startLine <= last + 1 &&
        item.endLine >= first - 1,
    );
    const startLine = Math.min(first, ...adjoining.map((item) => item.startLine));
    const endLine = Math.max(last, ...adjoining.map((item) => item.endLine));
    const text = params.lines
      .slice(startLine - params.source.startLine, endLine - params.source.startLine + 1)
      .join('\n');
    const increase =
      text.length - adjoining.reduce((total, item) => total + item.text.length, 0);
    if (!text.trim() || increase > budget) return;
    budget -= increase;
    const firstAdjoining = adjoining.at(0);
    const index = firstAdjoining ? windows.indexOf(firstAdjoining) : windows.length;
    for (const item of adjoining) windows.splice(windows.indexOf(item), 1);
    windows.splice(index, 0, {
      ...params.source,
      text,
      startLine,
      endLine,
      truncated:
        params.source.truncated ||
        startLine > params.source.startLine ||
        endLine < params.source.endLine,
    });
  }

  // 写作准备尚未固定正文；先装入必要证据，避免早先的宽泛窗口挤掉明确补读。
  if (params.priorityRanges) {
    for (const range of params.priorityRanges) {
      const file = files.get(range.path);
      if (
        !file ||
        range.startLine < file.source.startLine ||
        range.endLine > file.source.endLine ||
        range.endLine < range.startLine ||
        range.endLine - range.startLine > 250
      )
        continue;
      addWindow({
        ...file,
        start: range.startLine - file.source.startLine,
        end: range.endLine - file.source.startLine + 1,
      });
    }
    for (const source of params.existing ?? []) {
      const file = files.get(source.path);
      if (
        !file ||
        source.startLine < file.source.startLine ||
        source.endLine > file.source.endLine
      )
        continue;
      addWindow({
        ...file,
        start: source.startLine - file.source.startLine,
        end: source.endLine - file.source.startLine + 1,
      });
    }
  }

  if (params.includePackageManifests)
    for (const file of files.values()) {
      if (/(?:^|\/)package\.json$/.test(file.source.path))
        addWindow({ ...file, start: 0, end: Math.min(120, file.lines.length) });
    }

  // 为已选文件保留少量模块上下文，便于判断引用符号来自局部、模块还是导入。
  const focusPaths = new Set([
    ...windows.map((source) => source.path),
    ...(params.ranges ?? []).map((range) => range.path),
    ...params.targets.map((target) => target.path),
  ]);
  let contextBudget = Math.min(6 * 1024, Math.floor(budget / 5));
  for (const path of focusPaths) {
    if (contextBudget <= 0) break;
    const file = files.get(path);
    if (!file || file.source.startLine !== 1) continue;
    const end = Math.min(32, file.lines.length);
    const length = file.lines.slice(0, end).join('\n').length;
    if (length > contextBudget) continue;
    const before = budget;
    addWindow({ ...file, start: 0, end });
    contextBudget -= before - budget;
  }

  for (const range of params.ranges ?? []) {
    const file = files.get(range.path);
    if (
      !file ||
      range.startLine < file.source.startLine ||
      range.endLine > file.source.endLine ||
      range.endLine < range.startLine ||
      range.endLine - range.startLine > 250
    )
      continue;
    addWindow({
      ...file,
      start: Math.max(0, range.startLine - file.source.startLine - 4),
      end: Math.min(file.lines.length, range.endLine - file.source.startLine + 5),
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
