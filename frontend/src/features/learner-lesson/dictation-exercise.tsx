'use client';

import type { KeyboardEvent, RefObject } from 'react';

import { Icon } from '@/components/ui/icon';

import './learner-dictation.css';
import {
  DICTATION_MAX_LENGTH,
  type DictationMode,
  hasHan,
  type PlayerMedia,
} from './lesson-player-model';
import { ListeningExercise, type ListeningSpeed } from './listening-exercise';

/** Copy of practice-dictation.html and the mobile player (Q456: no 3-play cap). */
export const DICTATION_MESSAGES = {
  kicker: 'Nghe chép',
  hint: 'Chạm nút phát để nghe. Bạn có thể nghe lại nhiều lần trước khi kiểm tra.',
  play: 'Phát câu cần chép',
  label: 'Câu bạn nghe được',
  placeholder: {
    hanzi: 'Nhập câu chữ Hán…',
    pinyin: 'Nhập pinyin, ví dụ: nǐ hǎo hoặc ni3 hao3…',
  },
  toneMismatch: 'Đúng âm, sai thanh.',
  pinyinOnly: 'Bài này chép pinyin. Hãy tắt bộ gõ chữ Hán.',
} as const;

/**
 * Dictation (M3.7, Q455): the listening audio row, then the sentence typed in
 * Hán characters or pinyin. Enter or Xác nhận sends it, like fill_blank.
 */
export function DictationExercise({
  prompt,
  media,
  inputMode,
  text,
  locked,
  headingRef,
  speed,
  onSpeedChange,
  onChange,
  onKeyDown,
}: {
  prompt: string;
  media: PlayerMedia;
  inputMode: DictationMode;
  text: string;
  locked: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  speed: ListeningSpeed;
  onSpeedChange: (speed: ListeningSpeed) => void;
  onChange: (text: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
}) {
  const hanzi = inputMode === 'hanzi';
  // Pinyin mode cannot send Hán characters (buildAnswer blocks it); say why.
  const hanTyped = !hanzi && hasHan(text);
  return (
    <ListeningExercise
      prompt={prompt}
      media={media}
      headingRef={headingRef}
      speed={speed}
      onSpeedChange={onSpeedChange}
      playLabel={DICTATION_MESSAGES.play}
      note={
        <p className="dc-hint">
          <Icon name="headphones" size={16} />
          {DICTATION_MESSAGES.hint}
        </p>
      }
    >
      <div className="fb-field">
        <label htmlFor="dc-input">{DICTATION_MESSAGES.label}</label>
        <textarea
          className={`input dc-input${hanzi ? ' cn' : ''}`}
          id="dc-input"
          lang={hanzi ? 'zh-Hans' : 'zh-Latn-pinyin'}
          rows={3}
          value={text}
          maxLength={DICTATION_MAX_LENGTH}
          placeholder={DICTATION_MESSAGES.placeholder[inputMode]}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          readOnly={locked}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          aria-describedby={hanTyped ? 'dc-pinyin-only' : undefined}
        />
        {hanTyped && (
          <p className="dc-warn" id="dc-pinyin-only" role="alert">
            {DICTATION_MESSAGES.pinyinOnly}
          </p>
        )}
      </div>
    </ListeningExercise>
  );
}
