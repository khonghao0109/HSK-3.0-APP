'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { levelLabel } from '@/features/learner-home/level-label';
import { useLearnerToast } from '@/features/learner-shell/learner-toast';
import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import {
  sentenceWords,
  type LearnerVideoLine,
  type LearnerVideoWord,
} from './video-values';

const SAVE_FAILED = 'Chưa lưu được. Vui lòng thử lại.';

/** "Lưu để ôn" / "Đã lưu" (Q473): the dictionary save route, pressing again unsaves. */
function SaveButton({
  word,
  saved,
  onSaved,
}: {
  word: LearnerVideoWord & { wordId: number };
  saved: boolean;
  onSaved: (wordId: number, saved: boolean) => void;
}) {
  const router = useRouter();
  const showToast = useLearnerToast();
  const busy = useRef(false);

  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    try {
      const response = await fetch(
        `/api/learner/dictionary/words/${word.wordId}/save`,
        { method: saved ? 'DELETE' : 'POST' },
      );
      if (isConsentRequiredResponse(response)) return goToConsent();
      if (response.status === 401) return router.replace('/sign-in');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { data: { saved: boolean } };
      onSaved(word.wordId, body.data.saved);
      showToast(
        body.data.saved
          ? `Đã lưu ${word.hanzi} vào sổ từ`
          : `Đã bỏ ${word.hanzi} khỏi sổ từ`,
      );
    } catch {
      showToast(SAVE_FAILED, 'alert');
    } finally {
      busy.current = false;
    }
  }

  return (
    <button
      className="vid-tool vid-save"
      type="button"
      aria-pressed={saved}
      aria-label={saved ? `Đã lưu ${word.hanzi}` : `Lưu để ôn: ${word.hanzi}`}
      onClick={() => void toggle()}
    >
      <Icon name={saved ? 'bookmark-fill' : 'bookmark'} />
      {saved ? 'Đã lưu' : 'Lưu để ôn'}
    </button>
  );
}

const MODES = [
  ['video', 'Cả video'],
  ['line', 'Câu đang phát'],
] as const;

/**
 * "Từ vựng trong video" (mockups): chips of the levels present in this video;
 * a word without `wordId` (Chờ gắn, Q467) shows its hanzi only, no button.
 * Q573: "Câu đang phát" lists only the words of `line`, the line on screen.
 */
export function VideoWords({
  words,
  line,
}: {
  words: LearnerVideoWord[];
  line: LearnerVideoLine | undefined;
}) {
  const [mode, setMode] = useState<'video' | 'line'>('video');
  const [level, setLevel] = useState<string | null>(null);
  // Kept here, by wordId: a chip unmounts rows, and remounting must not reset a save.
  const [savedById, setSavedById] = useState<Record<number, boolean>>({});
  const levels = [
    ...new Set(
      words.flatMap((word) => (word.levelCode ? [word.levelCode] : [])),
    ),
  ].sort();
  const pool =
    mode === 'video' ? words : line ? sentenceWords(line, words) : [];
  const shown = level ? pool.filter((word) => word.levelCode === level) : pool;
  const empty =
    mode === 'line' && !line
      ? 'Chưa phát tới câu nào'
      : pool.length === 0
        ? 'Câu này không có từ trong danh sách'
        : 'Không có từ ở cấp này';
  return (
    <section
      className="vid-card-section w-card"
      aria-labelledby="video-words-title"
    >
      <div className="vid-row">
        <h2 className="w-h3" id="video-words-title">
          Từ vựng trong video
        </h2>
        <span className="vid-fine">{shown.length} từ</span>
      </div>
      <div className="vid-seg" role="group" aria-label="Phạm vi từ vựng">
        {MODES.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="vid-chips"
        role="group"
        aria-label="Lọc từ vựng theo cấp HSK"
      >
        {[null, ...levels].map((code) => (
          <button
            key={code ?? 'all'}
            className="vid-chip"
            type="button"
            aria-pressed={level === code}
            onClick={() => setLevel(code)}
          >
            {code ? levelLabel(code) : 'Tất cả'}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="vid-fine">{empty}</p>
      ) : (
        <ul className="vid-words">
          {shown.map((word) => (
            <li className="vid-word" key={word.hanzi}>
              <span className="vid-word__main">
                <b lang="zh-Hans">{word.hanzi}</b>
                {word.wordId !== null ? (
                  <span>
                    <span lang="zh-Latn-pinyin">{word.pinyin}</span>
                    {word.meaningVi ? ` · ${word.meaningVi}` : null}
                  </span>
                ) : null}
              </span>
              {word.wordId !== null ? (
                <SaveButton
                  word={{ ...word, wordId: word.wordId }}
                  saved={savedById[word.wordId] ?? word.saved}
                  onSaved={(wordId, saved) =>
                    setSavedById((current) => ({ ...current, [wordId]: saved }))
                  }
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
