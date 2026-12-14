// Zod-free values of the Hán tự page and the word facts (M3.4d), shared by the
// server page and the client components.

export type HanziRadical = {
  hanzi: string;
  hanViet: string | null;
  strokeCount: number;
};

export type HanziInfo = {
  hanzi: string;
  /** Approved readings joined by ", ", or null. */
  hanViet: string | null;
  strokeCount: number | null;
  radical: HanziRadical | null;
};

const HAN = /^\p{Script=Han}$/u;

export const hanziHref = (hanzi: string) =>
  `/learn/dictionary/hanzi/${encodeURIComponent(hanzi)}`;

/** The API lists every character of a word; one nobody has data for has no Hán tự page (404). */
export const hasHanziPage = (char: HanziInfo) =>
  char.strokeCount !== null || char.radical !== null || char.hanViet !== null;

/** The route parameter (still URL-encoded) as one Han character, or null (404). */
export function parseHanziParam(raw: string): string | null {
  try {
    const hanzi = decodeURIComponent(raw);
    return HAN.test(hanzi) ? hanzi : null;
  } catch {
    return null;
  }
}

/** "(tử) · 3 nét" after the radical itself; no brackets while its name is not approved. */
export const radicalText = (radical: HanziRadical) =>
  `${radical.hanViet ? `(${radical.hanViet}) ` : ''}· ${radical.strokeCount} nét`;
