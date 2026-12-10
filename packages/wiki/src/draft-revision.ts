import type { DraftEdit } from './schema.ts';
import { findSourceCitations } from './citations.ts';

type DraftSectionsParams = { readonly content: string };
type ApplyDraftEditsParams = {
  readonly content: string;
  readonly edits: readonly DraftEdit[];
};
type SameDiagramProseParams = {
  readonly before: string;
  readonly after: string;
};
type DraftSection = {
  readonly id: number;
  readonly heading: string;
  readonly content: string;
};
const fenceMarker = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const sourceLabel =
  /^( {0,3}>)[ \t]*(\*\*(?:小节来源|图表来源|示例来源|Section sources|Figure sources|Example sources)\*\*)[ \t]*[:：]?[ \t]*(.*)$/i;
const sourceItem = /^ {0,3}>[ \t]*(?:[-*+][ \t]+)?(.*)$/;
const plainSourceRange = /(?<!`)`([^`\r\n]+):(\d+)-(\d+)`(?!`)/g;

/** 只提取由源码引用和分隔符组成的一行，保留含正文的 Markdown。 */
function sourceItems(params: DraftSectionsParams): string[] | null {
  const normalized = params.content.replace(plainSourceRange, '`$1:L$2-L$3`');
  const citations = findSourceCitations({ content: normalized });
  let cursor = 0;
  const remaining: string[] = [];
  for (const citation of citations) {
    remaining.push(normalized.slice(cursor, citation.offset));
    cursor = citation.offset + citation.text.length;
  }
  remaining.push(normalized.slice(cursor));
  return /^[\s,，、·;；]*$/.test(remaining.join(''))
    ? citations.map((citation) => citation.text)
    : null;
}

/** 规范新稿中有标签的来源块，将每处快照引用写为独立列表项。 */
export function formatDraftSources(params: DraftSectionsParams): string {
  const lines = params.content.split('\n');
  const formatted: string[] = [];
  let fence = '';
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    const marker = fenceMarker.exec(line);
    const delimiter = marker?.[1] ?? '';
    if (fence || delimiter) {
      if (!fence) fence = delimiter;
      else if (
        delimiter[0] === fence[0] &&
        delimiter.length >= fence.length &&
        !marker?.[2]?.trim()
      )
        fence = '';
      formatted.push(line);
      continue;
    }
    const label = sourceLabel.exec(line);
    const items = label && sourceItems({ content: label[3] ?? '' });
    if (!label || !items) {
      formatted.push(line);
      continue;
    }
    while (index + 1 < lines.length) {
      const next = sourceItem.exec(lines[index + 1] ?? '');
      const more = next && sourceItems({ content: next[1] ?? '' });
      if (!more?.length) break;
      items.push(...more);
      index++;
    }
    if (items.length)
      formatted.push(
        `${label[1]} ${label[2]}`,
        ...items.map((item) => `${label[1]} - ${item}`),
      );
    else formatted.push(line);
  }
  return formatted.join('\n');
}

/** 为原稿的一级和二级章节编号，围栏中的标题属于代码或图。 */
export function draftSections(params: DraftSectionsParams): readonly DraftSection[] {
  const starts = [{ offset: 0, heading: '' }];
  let offset = 0;
  let fence = '';
  for (const line of params.content.split('\n')) {
    const marker = fenceMarker.exec(line);
    const delimiter = marker?.[1] ?? '';
    if (fence) {
      if (
        delimiter[0] === fence[0] &&
        delimiter.length >= fence.length &&
        !marker?.[2]?.trim()
      )
        fence = '';
    } else if (delimiter) {
      fence = delimiter;
    } else if (/^ {0,3}#{1,2}(?:[ \t]+|$)/.test(line)) {
      const heading = line.trimEnd();
      if (offset === 0) starts[0] = { offset, heading };
      else starts.push({ offset, heading });
    }
    offset += line.length + 1;
  }
  return starts.map((section, id) => ({
    id,
    heading: section.heading,
    content: params.content.slice(section.offset, starts[id + 1]?.offset),
  }));
}

/** 只替换指定章节，拒绝重复编号、未知章节和改变原有标题结构的修订。 */
export function applyDraftEdits(params: ApplyDraftEditsParams): string | null {
  const sections = draftSections(params);
  const edits = new Map(params.edits.map((edit) => [edit.sectionId, edit.markdown]));
  if (edits.size !== params.edits.length) return null;
  for (const edit of params.edits) {
    const section = sections[edit.sectionId];
    const replacement = draftSections({ content: edit.markdown });
    if (
      !section ||
      replacement.length !== 1 ||
      replacement[0]?.heading !== section.heading
    )
      return null;
  }
  const content = sections
    .map((section) => {
      const replacement = edits.get(section.id);
      if (replacement === undefined) return section.content;
      const separator = /\s*$/.exec(section.content)?.[0] ?? '';
      return replacement.trimEnd() + separator;
    })
    .join('');
  const revised = draftSections({ content });
  if (
    revised.length !== sections.length ||
    revised.some((section) => section.heading !== sections[section.id]?.heading)
  )
    return null;
  return content;
}

/** 保留原文、引用与围栏，仅忽略 Mermaid 围栏内的图表语句。 */
function withoutDiagramBodies(params: DraftSectionsParams): string {
  const lines: string[] = [];
  let fence = '';
  let diagram = false;
  for (const line of params.content.split('\n')) {
    const marker = fenceMarker.exec(line);
    const delimiter = marker?.[1] ?? '';
    const info = marker?.[2]?.trim() ?? '';
    if (fence) {
      if (delimiter[0] === fence[0] && delimiter.length >= fence.length && !info) {
        fence = '';
        diagram = false;
      } else if (diagram) continue;
    } else if (delimiter) {
      fence = delimiter;
      diagram = /^mermaid(?:\s|$)/i.test(info);
    }
    lines.push(line);
  }
  return lines.join('\n');
}

/** 校验图表修订保留原来的章节、图表围栏、正文和来源。 */
export function sameDiagramProse(params: SameDiagramProseParams): boolean {
  return (
    withoutDiagramBodies({ content: params.before }) ===
    withoutDiagramBodies({ content: params.after })
  );
}
