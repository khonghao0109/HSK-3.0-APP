'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { PrivacyDialog } from '@/features/privacy/privacy-rights-panel';
import type { components } from '@/lib/api/backend-generated-types';
import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import { PRONUNCIATION_CONSENT_CODE } from './pronunciation-values';

/** Draft copy (M7.2 1b), waiting for the PO. */
const COPY = {
  check: 'Chấm thanh điệu',
  trial: 'Thử nghiệm',
  scope: 'Chỉ chấm thanh điệu; phụ âm đầu và vần chưa chấm.',
  askTitle: 'Gửi bản ghi để chấm thanh điệu?',
  askText:
    'Bản ghi được gửi tới máy chủ của Hán Lộ để chấm thanh điệu rồi bỏ ngay. Chúng tôi không lưu bản ghi, không lưu kết quả và không gửi cho bên thứ ba. Tính năng đang thử nghiệm nên kết quả có thể sai. Bạn rút lại đồng ý bất cứ lúc nào.',
  agree: 'Đồng ý và chấm',
  later: 'Để sau',
  withdraw: 'Rút đồng ý',
  withdrawn: 'Đã rút đồng ý.',
  withdrawFailed: 'Chưa lưu được lựa chọn. Thử lại sau ít phút.',
  unsupported: 'Từ này chưa chấm được thanh điệu.',
  tooLong: 'Bản ghi quá dài, đọc gọn trong khoảng 4 giây.',
  unreadable: 'Không đọc được bản ghi, thử ghi lại.',
  limited: 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.',
  busy: 'Máy chấm đang bận, thử lại sau vài giây.',
  failed: 'Chưa chấm được lúc này, thử lại sau.',
  network: 'Không kết nối được. Kiểm tra mạng rồi thử lại.',
} as const;

const CONSENT_URL = '/api/learner/consents/optional/pronunciation';
const UNSUPPORTED = [
  'PRONUNCIATION_TOO_LONG',
  'PRONUNCIATION_WORD_UNSUPPORTED',
];

type Assessment = components['schemas']['PronunciationAssessmentDto'];
type Syllable = Assessment['syllables'][number];

const VERDICT = {
  correct: { tone: 'ok', icon: 'check-circle' },
  close: { tone: 'warn', icon: 'alert-triangle' },
  wrong: { tone: 'bad', icon: 'x-circle' },
  uncertain: { tone: 'none', icon: 'help-circle' },
} as const;

/** The server scores words of one or two syllables; a final 儿 joins the one before it. */
export function canCheckTones(hanzi: string): boolean {
  const characters = hanzi.match(/\p{Script=Han}/gu) ?? [];
  const joined = characters.length > 1 && characters.at(-1) === '儿';
  const syllables = characters.length - (joined ? 1 : 0);
  return syllables > 0 && syllables <= 2;
}

const toneName = (tone: number) => (tone === 5 ? 'thanh nhẹ' : `thanh ${tone}`);

function verdictText({ verdict, heardTone }: Syllable): string {
  if (verdict === 'correct') return 'Đúng thanh';
  if (verdict === 'uncertain') return 'Chưa chắc, thử đọc to và rõ hơn';
  if (heardTone === null) return 'Chưa đúng thanh';
  return `${verdict === 'close' ? 'Nghe gần giống' : 'Nghe như'} ${toneName(heardTone)}`;
}

function failureText(status: number, code: string | undefined) {
  if (status === 413 || code === 'PRONUNCIATION_AUDIO_TOO_LONG')
    return COPY.tooLong;
  if (status === 415 || code === 'PRONUNCIATION_AUDIO_UNREADABLE')
    return COPY.unreadable;
  if (status === 429) return COPY.limited;
  return code === 'PRONUNCIATION_BUSY' ? COPY.busy : null;
}

/**
 * "Chấm thanh điệu" for one recording (M7.2 1b, Q505, Q528). The recording
 * leaves the page only when the learner presses the button and has agreed;
 * mount it per take, so its result goes with the take.
 */
export function PronunciationCheck({
  wordId,
  blob,
}: {
  wordId: number;
  blob: Blob;
}) {
  const router = useRouter();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [syllables, setSyllables] = useState<Syllable[] | null>(null);
  const working = useRef(false);
  const left = useRef<AbortController | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    left.current = controller;
    return () => controller.abort();
  }, []);

  useEffect(() => {
    // The pressed button is gone: focus goes to why.
    if (unsupported) status.current?.focus();
  }, [unsupported]);

  async function run(work: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await work();
    } catch {
      setMessage(COPY.failed);
    }
    working.current = false;
    setBusy(false);
  }

  /** The `data` of a good answer; otherwise null, with the reason shown. */
  async function call<T>(
    url: string,
    init?: RequestInit,
    failed: string = COPY.failed,
  ): Promise<T | null> {
    const response = await fetch(url, init).catch(() => null);
    if (!response) {
      setMessage(COPY.network);
      return null;
    }
    if (response.ok) return ((await response.json()) as { data: T }).data;
    if (isConsentRequiredResponse(response)) {
      goToConsent();
      return null;
    }
    if (response.status === 401) {
      router.replace('/sign-in');
      return null;
    }
    const body = (await response.json().catch(() => null)) as {
      error?: { code?: string };
    } | null;
    const code = body?.error?.code;
    if (code === PRONUNCIATION_CONSENT_CODE) {
      setAsking(true);
    } else if (code && UNSUPPORTED.includes(code)) {
      setUnsupported(true);
      setMessage(COPY.unsupported);
    } else {
      setMessage(failureText(response.status, code) ?? failed);
    }
    return null;
  }

  const saveConsent = (value: boolean, failed?: string) =>
    call(
      CONSENT_URL,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ granted: value }),
      },
      failed,
    );

  async function send() {
    // Gone while the consent was read or saved: the recording stays here.
    if (left.current?.signal.aborted) return;
    const body = new FormData();
    body.set('wordId', String(wordId));
    body.set('audio', blob, 'recording');
    setSyllables(null);
    const result = await call<Assessment>(
      '/api/learner/pronunciation/assessments',
      { method: 'POST', body, signal: left.current?.signal },
    );
    if (result) setSyllables(result.syllables);
  }

  const check = () =>
    run(async () => {
      // Read every time: it may have been withdrawn in another tab.
      const consent = await call<{ granted: boolean }>(CONSENT_URL);
      if (consent?.granted) await send();
      else if (consent) setAsking(true);
    });

  const closeDialog = () => {
    setAsking(false);
    button.current?.focus();
  };

  // The dialog closes first, so "Để sau" cannot follow "Đồng ý và chấm".
  const agree = () => {
    closeDialog();
    return run(async () => {
      if (await saveConsent(true)) await send();
    });
  };

  const withdraw = () =>
    run(async () => {
      if (!(await saveConsent(false, COPY.withdrawFailed))) return;
      setSyllables(null);
      setMessage(COPY.withdrawn);
      button.current?.focus();
    });

  return (
    <div className="pc">
      {!unsupported && (
        <button
          className="g-btn g-btn--block"
          type="button"
          ref={button}
          aria-busy={busy || undefined}
          aria-disabled={busy}
          onClick={() => void check()}
        >
          <Icon name="mic" />
          {COPY.check}
        </button>
      )}
      <div className="pc__status" role="status" tabIndex={-1} ref={status}>
        {syllables && (
          <>
            <p className="pc__trial">{COPY.trial}</p>
            <ul className="pc__syllables">
              {syllables.map((syllable, at) => (
                <li
                  className={`pc__syllable is-${VERDICT[syllable.verdict].tone}`}
                  key={at}
                >
                  <b lang="zh-Hans">{syllable.hanzi}</b>
                  <span className="pc__pinyin" lang="zh-Latn-pinyin">
                    {syllable.pinyin}
                  </span>
                  <span>Cần đọc: {toneName(syllable.expectedTone)}</span>
                  <span className="pc__verdict">
                    <Icon name={VERDICT[syllable.verdict].icon} size={16} />
                    {verdictText(syllable)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="pc__fine">{COPY.scope}</p>
          </>
        )}
        {message && <p className="pc__message">{message}</p>}
      </div>
      {syllables && (
        <button
          className="pc__withdraw"
          type="button"
          aria-disabled={busy}
          onClick={() => void withdraw()}
        >
          {COPY.withdraw}
        </button>
      )}
      <PrivacyDialog
        open={asking}
        onClose={closeDialog}
        labelledBy={`${id}-title`}
        describedBy={`${id}-text`}
      >
        <div className="privacy-dialog__body">
          <h2 id={`${id}-title`}>{COPY.askTitle}</h2>
          <p className="muted" id={`${id}-text`}>
            {COPY.askText}
          </p>
          <div className="modal__actions">
            <button
              className="btn btn--outline"
              type="button"
              onClick={closeDialog}
            >
              {COPY.later}
            </button>
            <button
              className="btn btn--primary"
              type="button"
              onClick={() => void agree()}
            >
              {COPY.agree}
            </button>
          </div>
        </div>
      </PrivacyDialog>
    </div>
  );
}
