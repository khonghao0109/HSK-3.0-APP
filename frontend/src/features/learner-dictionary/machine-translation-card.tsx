'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { DictionaryTranslation } from './dictionary-contract';
import { displayPinyin, numberedToToneMarks } from './dictionary-display';

export const MACHINE_TRANSLATION_CREDIT =
  'Dịch bởi Google Dịch, có thể chưa chính xác.';

/**
 * Q569: "Bản dịch máy" for a query with no dictionary entry. Rendered only
 * once the translation arrives; a failure of any kind leaves nothing, so the
 * "không tìm thấy" state stays as it was.
 */
export function MachineTranslationCard({ q }: { q: string }) {
  const [translation, setTranslation] = useState<{
    q: string;
    data: DictionaryTranslation;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/api/learner/dictionary/translate?q=${encodeURIComponent(q)}`,
          { signal: controller.signal, cache: 'no-store' },
        );
        if (!response.ok) return;
        const body = (await response.json()) as {
          data: DictionaryTranslation;
        };
        if (!controller.signal.aborted) setTranslation({ q, data: body.data });
      } catch {
        // Offline, aborted or blocked upstream: no card.
      }
    })();
    return () => controller.abort();
  }, [q]);

  // A translation of the previous query never stands under this one.
  if (translation?.q !== q) return null;
  const { data } = translation;
  const chinese = data.targetLang === 'zh-CN';
  const pinyin = data.pinyin ? numberedToToneMarks(data.pinyin) : '';

  return (
    <section className="dict-mt" aria-labelledby="dict-mt-title">
      <h3 className="dict-mt__title" id="dict-mt-title">
        Bản dịch máy
      </h3>
      <p className="dict-mt__source" lang={chinese ? undefined : 'zh-Hans'}>
        {data.source}
      </p>
      {chinese ? (
        <>
          <p className="dict-mt__hz" lang="zh-Hans">
            {data.target}
          </p>
          {pinyin ? <p className="dict-mt__py">{pinyin}</p> : null}
        </>
      ) : (
        <p className="dict-mt__vi">{data.target}</p>
      )}
      {data.words.length > 0 ? (
        <ul className="dict-mt__words" aria-label="Từ có trong từ điển">
          {data.words.map((word) => (
            <li key={word.id}>
              <Link
                className="dict-mt__chip"
                href={`/learn/dictionary/${word.id}`}
                prefetch={false}
              >
                <span className="dict-mt__chip-hz" lang="zh-Hans">
                  {word.hanzi}
                </span>
                <span className="dict-mt__chip-py">
                  {displayPinyin({ pinyin: word.pinyin, pinyinTone: null })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="dict-mt__credit">{MACHINE_TRANSLATION_CREDIT}</p>
    </section>
  );
}
