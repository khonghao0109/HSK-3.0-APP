'use client';

import { useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { ChoiceText } from '@/features/learner-lesson/lesson-player';
import type { PlayerChoice } from '@/features/learner-lesson/lesson-player-model';
import { useRadioGroup } from '@/features/onboarding/use-radio-group';

import { SESSION_TEXT, type AttemptResult } from './mistakes-session-model';

/**
 * Options of an mcq / listening review (lesson-player.tsx renders its own
 * inline). Same `.ls-opt` look; after a miss the pick says "Bạn đã chọn, sai"
 * and the authored option "Đáp án đúng" (mockup mistakes-review.html).
 */
export function MistakeOptions({
  options,
  picked,
  result,
  busy,
  onChoose,
}: {
  options: PlayerChoice[];
  picked: string | null;
  result: AttemptResult | null;
  busy: boolean;
  onChoose: (optionId: string) => void;
}) {
  const [roving, setRoving] = useState<string | null>(null);
  const ids = options.map((option) => option.id);
  const radio = useRadioGroup({ items: ids, onChange: setRoving });
  const tabStop = roving ?? picked ?? ids[0];
  const locked = busy || result !== null;
  const answerId =
    result &&
    !result.correct &&
    result.correctAnswer &&
    'optionId' in result.correctAnswer
      ? result.correctAnswer.optionId
      : null;

  return (
    <div
      className="ls-options mk-options"
      role="radiogroup"
      aria-labelledby="ex-q"
      aria-busy={busy || undefined}
    >
      {options.map((option, index) => {
        const checked = picked === option.id;
        const isAnswer = answerId === option.id;
        const state = isAnswer
          ? 'is-right'
          : result && checked
            ? result.correct
              ? 'is-right'
              : 'is-wrong'
            : '';
        const label =
          state === 'is-wrong'
            ? SESSION_TEXT.chosenWrong
            : isAnswer
              ? SESSION_TEXT.rightAnswer
              : null;
        return (
          <button
            key={option.id}
            className={['ls-opt', state].filter(Boolean).join(' ')}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-disabled={locked ? 'true' : undefined}
            tabIndex={option.id === tabStop ? 0 : -1}
            onClick={() => {
              if (locked) return;
              setRoving(option.id);
              onChoose(option.id);
            }}
            onKeyDown={(event) => radio.handleKeyDown(event, index)}
          >
            <ChoiceText text={option.text} />
            {state && (
              <span className="mk-opt__end">
                <Icon
                  name={state === 'is-right' ? 'check-circle' : 'x-circle'}
                  className="ls-opt__mark"
                />
                {label && <span className="mk-opt__label">{label}</span>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
