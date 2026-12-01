import { Fragment, type ReactNode, type Ref } from 'react';

import {
  type DialogueLine,
  exampleParts,
  type GrammarPointBlock,
  speakerInitial,
  speakerTones,
} from './topic-content';
import { WordAudioButton } from './word-audio-button';

/**
 * Pha D: the grammar point card and the conversation of `Topic.content`,
 * shared by the unit screens and the review page. No hooks, so server pages
 * and client flows both render it. CMS text is data: React text only.
 */

// A run of Han characters with the CJK punctuation that follows it.
const HAN_RUN = /(\p{Script=Han}[\p{Script=Han}　-〿＀-￯]*)/u;

/** Vietnamese text whose Chinese runs get `lang="zh-Hans"` (font, speech). */
export function ZhText({ text }: { text: string }) {
  return (
    <>
      {text.split(HAN_RUN).map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} lang="zh-Hans">
            {part}
          </span>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}

const CHIP_CLASS: Record<GrammarPointBlock['formula'][number]['role'], string> =
  {
    subj: 'lu-chip is-subj',
    verb: 'lu-chip is-verb',
    key: 'lu-chip is-key',
    mw: 'lu-chip is-mw',
    other: 'lu-chip',
  };

/** mẫu grammar-point: title, formula chips (ZH + VI, N6), text, examples. */
export function GrammarPointBody({
  block,
  headingId,
  headingLevel: Heading = 'h2',
  headingRef,
}: {
  block: GrammarPointBlock;
  headingId: string;
  /** h3 under a topic heading on the review page. */
  headingLevel?: 'h2' | 'h3';
  /** The unit flow moves focus to the heading of the next card. */
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <>
      <Heading
        className="uxa-h2"
        id={headingId}
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
      >
        <ZhText text={block.title} />
      </Heading>
      <ul className="lu-chips" aria-label="Công thức">
        {block.formula.map((chip, index) => (
          <li key={index} className={CHIP_CLASS[chip.role]}>
            <span lang="zh-Hans">{chip.zh}</span>
            <small>{chip.vi}</small>
          </li>
        ))}
      </ul>
      <p className="lu-desc">
        <ZhText text={block.explanation} />
      </p>
      {block.examples.map((example, index) => {
        const parts = exampleParts(example.hanzi, example.highlight);
        return (
          <div key={index} className="uxa-gram__ex">
            <p className="uxa-gram__excn" lang="zh-Hans">
              {parts ? (
                <>
                  {parts.before}
                  <mark className="lu-hl">{parts.mark}</mark>
                  {parts.after}
                </>
              ) : (
                example.hanzi
              )}
            </p>
            <p className="lu-line__py" lang="zh-Latn-pinyin">
              {example.pinyin}
            </p>
            <p className="uxa-gram__exvi">{example.vi}</p>
          </div>
        );
      })}
    </>
  );
}

export const KEY_TEXT_AUDIO_LABEL = 'Nghe bài khoá';

/**
 * mẫu key-text: one row per turn, the speaker as an initial (N7). seeddata has
 * one audio per key text, not per turn, so its button sits in the header of
 * the key text. A lesson with several key texts numbers them ("Bài khoá 2")
 * so each conversation and its audio read apart.
 */
export function DialogueLines({
  lines,
  audio,
  number,
}: {
  lines: readonly DialogueLine[];
  audio?: { mediaId: number };
  /** 1-based, only when the topic has more than one dialogue. */
  number?: number;
}) {
  const tones = speakerTones(lines.map((line) => line.speaker));
  const name = number ? `Bài khoá ${number}` : null;
  return (
    <section className="lu-kt" aria-label={name ?? undefined}>
      {(name || audio) && (
        <div className="lu-kt__head">
          {name && <h3 className="lu-kt__title">{name}</h3>}
          {audio && (
            // Button, <audio> and status stay one flex item at the end.
            <span className="lu-kt__say">
              <WordAudioButton
                audio={audio}
                label={
                  number
                    ? `${KEY_TEXT_AUDIO_LABEL} ${number}`
                    : KEY_TEXT_AUDIO_LABEL
                }
                className="lu-say"
              />
            </span>
          )}
        </div>
      )}
      <ol className="lu-dlg">
        {lines.map((line, index) => (
          <li key={index} className={`lu-line ${tones.get(line.speaker)}`}>
            <span className="lu-line__who" role="img" aria-label={line.speaker}>
              {speakerInitial(line.speaker)}
            </span>
            <div className="lu-line__body">
              <p className="lu-line__cn" lang="zh-Hans">
                {line.hanzi}
              </p>
              <p className="lu-line__py" lang="zh-Latn-pinyin">
                {line.pinyin}
              </p>
              <p className="lu-line__vi">{line.vi}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export const PARAGRAPH_AUDIO_LABEL = 'Nghe cả đoạn';

/**
 * M2.13g (Q366): a paragraph of a key text without speakers. Its one audio
 * (on the first text block) gets a single button above it, styled as the
 * dialogue one; a paragraph without audio renders as before.
 */
export function KeyTextParagraph({
  audio,
  number,
  children,
}: {
  audio?: { mediaId: number };
  /** 1-based, only when the topic has more than one paragraph with audio. */
  number?: number;
  children: ReactNode;
}) {
  if (!audio) return children;
  return (
    <section
      className="lu-kt"
      aria-label={number ? `Đoạn văn ${number}` : 'Đoạn văn'}
    >
      <div className="lu-kt__head">
        <span className="lu-kt__say">
          <WordAudioButton
            audio={audio}
            label={
              number
                ? `${PARAGRAPH_AUDIO_LABEL} ${number}`
                : PARAGRAPH_AUDIO_LABEL
            }
            className="lu-say"
          />
        </span>
      </div>
      {children}
    </section>
  );
}

/** "Bài khoá n" of each dialogue when a topic has several; else none. */
export function dialogueNumbers(
  blocks: readonly { kind: string }[],
): (number | undefined)[] {
  const many = blocks.filter((block) => block.kind === 'dialogue').length > 1;
  let count = 0;
  return blocks.map((block) =>
    many && block.kind === 'dialogue' ? ++count : undefined,
  );
}

/** "Nghe cả đoạn n" of each paragraph with audio when there are several. */
export function paragraphNumbers(
  blocks: readonly { kind: string; audio?: unknown }[],
): (number | undefined)[] {
  const has = (block: { kind: string; audio?: unknown }) =>
    block.kind === 'text' && Boolean(block.audio);
  const many = blocks.filter(has).length > 1;
  let count = 0;
  return blocks.map((block) => (many && has(block) ? ++count : undefined));
}
