/**
 * M2.1f: the small part of Markdown that docs/legal uses, parsed for display.
 * Anything else throws, so a line the pages cannot show fails the tests
 * instead of disappearing. mobile/src/legal/legal-markdown.ts is the same
 * file (its test compares them): the two apps share no package.
 */
export type LegalInline = { text: string; bold?: true; href?: string };
export type LegalBlock =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; content: LegalInline[] }
  | { kind: 'list'; items: LegalInline[][] }
  | { kind: 'table'; head: LegalInline[][]; rows: LegalInline[][][] };

const INLINE = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+|\/[a-z-]+)\)/g;

export function parseLegalInline(source: string): LegalInline[] {
  const parts: LegalInline[] = [];
  let end = 0;
  for (const match of source.matchAll(INLINE)) {
    if (match.index > end) {
      parts.push({ text: source.slice(end, match.index) });
    }
    if (match[1] !== undefined) parts.push({ text: match[1], bold: true });
    else parts.push({ text: match[2] ?? '', href: match[3] ?? '' });
    end = match.index + match[0].length;
  }
  if (end < source.length) parts.push({ text: source.slice(end) });
  if (parts.some((part) => /\*\*|\]\(|`/.test(part.text))) {
    throw new Error(`legal text: unsupported inline in "${source}"`);
  }
  return parts;
}

const cells = (line: string) =>
  line
    .slice(1, -1)
    .split('|')
    .map((cell) => parseLegalInline(cell.trim()));

export function parseLegalMarkdown(source: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  for (const chunk of source.trim().split(/\n{2,}/)) {
    const lines = chunk.split('\n');
    const first = lines[0] ?? '';
    const heading = /^(#{1,3}) (.+)$/.exec(first);
    if (heading && lines.length === 1) {
      const level = (heading[1] ?? '').length as 1 | 2 | 3;
      blocks.push({ kind: 'heading', level, text: heading[2] ?? '' });
    } else if (lines.every((line) => line.startsWith('- '))) {
      const items = lines.map((line) => parseLegalInline(line.slice(2)));
      blocks.push({ kind: 'list', items });
    } else if (
      lines.length > 2 &&
      lines.every((line) => /^\|.*\|$/.test(line)) &&
      /^\|( --- \|)+$/.test(lines[1] ?? '')
    ) {
      const [head = [], ...rows] = [first, ...lines.slice(2)].map(cells);
      if (rows.some((row) => row.length !== head.length)) {
        throw new Error(`legal text: uneven table "${first}"`);
      }
      blocks.push({ kind: 'table', head, rows });
    } else if (lines.length === 1 && !/^[#>|\-\d]/.test(first)) {
      blocks.push({ kind: 'paragraph', content: parseLegalInline(first) });
    } else {
      throw new Error(`legal text: unsupported block "${first}"`);
    }
  }
  return blocks;
}
