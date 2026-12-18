'use client';

import { useEffect, useRef, useState } from 'react';

import { useLanding } from './landing-shell';
import { LANDING_DEMO } from './learner-landing-content';

const LAST_STEP = 3;
const STEP_MS = 900;
const HOLD_MS = 3200;

/**
 * Demo card: Hanzi → pinyin → meaning → example, then the next word. Server
 * render, pause and reduced motion all show one complete word. The card is
 * decorative; the sentence before it says the same to screen readers.
 */
export function LandingDemo() {
  const { motion } = useLanding();
  const card = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [tick, setTick] = useState({ word: 0, step: LAST_STEP });
  const playing = motion && visible;

  useEffect(() => {
    if (!card.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry?.isIntersecting ?? false),
    );
    observer.observe(card.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(
      () =>
        setTick(({ word, step }) =>
          // A hidden tab holds still: same step, new object, next check later.
          document.hidden
            ? { word, step }
            : step < LAST_STEP
              ? { word, step: step + 1 }
              : { word: (word + 1) % LANDING_DEMO.length, step: 0 },
        ),
      tick.step === LAST_STEP ? HOLD_MS : STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [playing, tick]);

  const word = LANDING_DEMO[tick.word] ?? LANDING_DEMO[0];
  return (
    <div
      ref={card}
      className="lp2-card lp2-demo__card"
      data-step={playing ? tick.step : LAST_STEP}
      aria-hidden="true"
    >
      <p className="lp2-demo__hanzi" lang="zh-Hans">
        {Array.from(word.hanzi, (char, index) => (
          <span key={index} className="lp2-cell">
            {char}
          </span>
        ))}
      </p>
      <p className="lp2-demo__pinyin">{word.pinyin}</p>
      <p className="lp2-demo__meaning">{word.meaning}</p>
      <p className="lp2-demo__example">
        <span lang="zh-Hans">{word.example}</span>
        {word.exampleVi}
      </p>
    </div>
  );
}
