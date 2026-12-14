import { type HanziInfo, radicalText } from './hanzi-values';

/**
 * Âm Hán Việt, Bộ thủ, Số nét (M3.4d, mẫu word-full.html): rows for the caller's
 * `dl`. A row without data is left out. The sample shows the first character
 * only; a word of several characters gets one line per character.
 */
export function WordFacts({
  hanViet,
  characters,
}: {
  hanViet: string | null;
  characters: readonly HanziInfo[];
}) {
  const many = characters.length > 1;
  const withRadical = characters.filter((char) => char.radical !== null);
  const withStrokes = characters.filter((char) => char.strokeCount !== null);
  const lead = (char: HanziInfo) =>
    many ? (
      <>
        <span lang="zh-Hans">{char.hanzi}</span>:{' '}
      </>
    ) : null;
  return (
    <>
      {hanViet ? (
        <div>
          <dt>Âm Hán Việt</dt>
          <dd>{hanViet}</dd>
        </div>
      ) : null}
      {withRadical.length > 0 ? (
        <div>
          <dt>Bộ thủ</dt>
          <dd>
            {withRadical.map((char) => (
              <span className="word-fact" key={char.hanzi}>
                {lead(char)}
                <span lang="zh-Hans">{char.radical?.hanzi}</span>{' '}
                {char.radical ? radicalText(char.radical) : null}
              </span>
            ))}
          </dd>
        </div>
      ) : null}
      {withStrokes.length > 0 ? (
        <div>
          <dt>Số nét</dt>
          <dd>
            {withStrokes.map((char) => (
              <span className="word-fact" key={char.hanzi}>
                {lead(char)}
                {char.strokeCount} nét
              </span>
            ))}
          </dd>
        </div>
      ) : null}
    </>
  );
}
