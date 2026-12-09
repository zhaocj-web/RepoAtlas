import type { SourceRange } from './schema.ts';

type FindSourceCitationsParams = { readonly content: string };
type SourceCitation = SourceRange & {
  readonly offset: number;
  readonly text: string;
};

const citation = /(?<!`)`([^`\r\n]+):L(\d+)(?:-L?(\d+))?`(?!`)/g;

/** 提取代码围栏以外的源码引用，完整保留文件名和文本位置。 */
export function findSourceCitations(
  params: FindSourceCitationsParams,
): readonly SourceCitation[] {
  const citations: SourceCitation[] = [];
  let offset = 0;
  let fence = '';
  for (const line of params.content.split('\n')) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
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
    } else {
      for (const match of line.matchAll(citation)) {
        const path = match[1] ?? '';
        const startLine = Number(match[2]);
        const endLine = Number(match[3] ?? match[2]);
        if (path && Number.isSafeInteger(startLine) && Number.isSafeInteger(endLine))
          citations.push({
            path,
            startLine,
            endLine,
            offset: offset + match.index,
            text: match[0],
          });
      }
    }
    offset += line.length + 1;
  }
  return citations;
}
