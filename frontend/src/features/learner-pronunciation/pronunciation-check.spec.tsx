import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { canCheckTones, PronunciationCheck } from './pronunciation-check';

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const CONSENT = '/api/learner/consents/optional/pronunciation';
const ASSESS = '/api/learner/pronunciation/assessments';
const take = new Blob(['take'], { type: 'audio/webm' });

type Answer = Response | Error | Promise<Response>;
let answers: Record<string, Answer[]>;
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  const next = answers[`${init?.method ?? 'GET'} ${url}`]?.shift();
  if (next === undefined) throw new Error(`unexpected ${url}`);
  if (next instanceof Error) throw next;
  return next;
});

const data = (value: unknown) => Response.json({ success: true, data: value });
const consent = (granted: boolean) => data({ type: 'pronunciation', granted });
const refuse = (status: number, code?: string) =>
  Response.json({ success: false, error: { code } }, { status });
const syllable = (
  verdict: string,
  expectedTone: number,
  heardTone: number | null,
) => ({ hanzi: '家', pinyin: 'jiā', verdict, expectedTone, heardTone });
const scored = (...syllables: ReturnType<typeof syllable>[]) =>
  data({ wordId: 7, experimental: true, syllables });

const sent = () =>
  fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${url}`);
const check = () => screen.getByRole('button', { name: 'Chấm thanh điệu' });
const press = (name: string) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })));
const status = () => screen.getByRole('status');

beforeEach(() => {
  answers = {};
  fetchMock.mockClear();
  router.replace.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
});
afterEach(() => vi.unstubAllGlobals());

const renderCheck = () => render(<PronunciationCheck wordId={7} blob={take} />);

describe('canCheckTones', () => {
  it('takes words of one or two syllables, a final 儿 not counted', () => {
    expect(['家', '你好', '一点儿', '哪儿'].every(canCheckTones)).toBe(true);
    expect(['图书馆', '我家有四口人。', 'OK'].some(canCheckTones)).toBe(false);
  });

  it.each([
    ['一点儿', true],
    ['哪儿', true],
    ['儿童节', false],
    ['幼儿园', false],
  ])('drops 儿 only at the end of a word: %s → %s', (hanzi, offered) => {
    expect(canCheckTones(hanzi)).toBe(offered);
  });
});

describe('PronunciationCheck (M7.2 1b)', () => {
  it('sends nothing until pressed, and nothing after "Để sau"', async () => {
    answers[`GET ${CONSENT}`] = [consent(false)];
    renderCheck();
    expect(fetchMock).not.toHaveBeenCalled();
    await press('Chấm thanh điệu');
    expect(
      screen.getByRole('dialog', {
        name: 'Gửi bản ghi để chấm thanh điệu?',
      }),
    ).toHaveAccessibleDescription(/Chúng tôi không lưu bản ghi/u);
    await press('Để sau');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(check());
    expect(sent()).toEqual([`GET ${CONSENT}`]);
  });

  it('records the consent, then sends the recording with its word', async () => {
    answers[`GET ${CONSENT}`] = [consent(false)];
    answers[`PUT ${CONSENT}`] = [consent(true)];
    answers[`POST ${ASSESS}`] = [scored(syllable('correct', 1, 1))];
    renderCheck();
    await press('Chấm thanh điệu');
    await press('Đồng ý và chấm');
    expect(sent()).toEqual([
      `GET ${CONSENT}`,
      `PUT ${CONSENT}`,
      `POST ${ASSESS}`,
    ]);
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe('{"granted":true}');
    const form = fetchMock.mock.calls[2]?.[1]?.body as FormData;
    expect([...form.keys()]).toEqual(['wordId', 'audio']);
    expect(form.get('wordId')).toBe('7');
    expect((form.get('audio') as File).size).toBe(take.size);
    expect(status()).toHaveTextContent('Đúng thanh');
  });

  it('a consent that cannot be saved sends no recording', async () => {
    answers[`GET ${CONSENT}`] = [consent(false)];
    answers[`PUT ${CONSENT}`] = [refuse(503)];
    renderCheck();
    await press('Chấm thanh điệu');
    await press('Đồng ý và chấm');
    expect(sent()).not.toContain(`POST ${ASSESS}`);
    expect(status()).toHaveTextContent('Chưa chấm được lúc này, thử lại sau.');
  });

  it('reads the consent before every send: withdrawn elsewhere, nothing leaves', async () => {
    answers[`GET ${CONSENT}`] = [consent(true), consent(false)];
    answers[`POST ${ASSESS}`] = [scored(syllable('correct', 1, 1))];
    renderCheck();
    await press('Chấm thanh điệu');
    await press('Chấm thanh điệu');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(sent().filter((call) => call.startsWith('POST'))).toHaveLength(1);
  });

  it('asks again when the consent was withdrawn in another tab', async () => {
    answers[`GET ${CONSENT}`] = [consent(true)];
    answers[`POST ${ASSESS}`] = [refuse(403, 'PRONUNCIATION_CONSENT_REQUIRED')];
    renderCheck();
    await press('Chấm thanh điệu');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('shows every verdict in words, with the trial label and no score or inline style', async () => {
    answers[`GET ${CONSENT}`] = [consent(true)];
    answers[`POST ${ASSESS}`] = [
      scored(
        syllable('correct', 5, 5),
        syllable('close', 2, 3),
        syllable('wrong', 4, 5),
        syllable('wrong', 4, null),
        syllable('uncertain', 1, null),
      ),
    ];
    const { container } = renderCheck();
    await press('Chấm thanh điệu');
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual([
      '家jiāCần đọc: thanh nhẹĐúng thanh',
      '家jiāCần đọc: thanh 2Nghe gần giống thanh 3',
      '家jiāCần đọc: thanh 4Nghe như thanh nhẹ',
      '家jiāCần đọc: thanh 4Chưa đúng thanh',
      '家jiāCần đọc: thanh 1Chưa chắc, thử đọc to và rõ hơn',
    ]);
    expect(status()).toHaveTextContent('Thử nghiệm');
    expect(status()).toHaveTextContent(
      'Chỉ chấm thanh điệu; phụ âm đầu và vần chưa chấm.',
    );
    expect(container.textContent).not.toMatch(/100|%|trôi chảy/u);
    expect(container.querySelector('[style]')).toBeNull();
  });

  it.each([
    [413, 'UPLOAD_TOO_LARGE', 'Bản ghi quá dài, đọc gọn trong khoảng 4 giây.'],
    [
      422,
      'PRONUNCIATION_AUDIO_TOO_LONG',
      'Bản ghi quá dài, đọc gọn trong khoảng 4 giây.',
    ],
    [
      415,
      'PRONUNCIATION_AUDIO_UNSUPPORTED',
      'Không đọc được bản ghi, thử ghi lại.',
    ],
    [
      422,
      'PRONUNCIATION_AUDIO_UNREADABLE',
      'Không đọc được bản ghi, thử ghi lại.',
    ],
    [
      429,
      'TOO_MANY_REQUESTS',
      'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.',
    ],
    [503, 'PRONUNCIATION_BUSY', 'Máy chấm đang bận, thử lại sau vài giây.'],
    [503, 'PRONUNCIATION_TIMEOUT', 'Chưa chấm được lúc này, thử lại sau.'],
    [404, 'WORD_NOT_FOUND', 'Chưa chấm được lúc này, thử lại sau.'],
  ])('explains %i %s', async (code, name, message) => {
    answers[`GET ${CONSENT}`] = [consent(true)];
    answers[`POST ${ASSESS}`] = [refuse(code, name)];
    renderCheck();
    await press('Chấm thanh điệu');
    expect(status()).toHaveTextContent(message);
    expect(check()).toHaveAttribute('aria-disabled', 'false');
  });

  it('explains a lost connection and sends a signed-out learner to sign in', async () => {
    answers[`GET ${CONSENT}`] = [consent(true), consent(true)];
    answers[`POST ${ASSESS}`] = [new TypeError('offline'), refuse(401)];
    renderCheck();
    await press('Chấm thanh điệu');
    expect(status()).toHaveTextContent(
      'Không kết nối được. Kiểm tra mạng rồi thử lại.',
    );
    await press('Chấm thanh điệu');
    expect(router.replace).toHaveBeenCalledWith('/sign-in');
  });

  it.each(['PRONUNCIATION_TOO_LONG', 'PRONUNCIATION_WORD_UNSUPPORTED'])(
    'hides the button for a word the server cannot score (%s)',
    async (code) => {
      answers[`GET ${CONSENT}`] = [consent(true)];
      answers[`POST ${ASSESS}`] = [refuse(422, code)];
      renderCheck();
      await press('Chấm thanh điệu');
      expect(
        screen.queryByRole('button', { name: 'Chấm thanh điệu' }),
      ).toBeNull();
      expect(status()).toHaveTextContent('Từ này chưa chấm được thanh điệu.');
      expect(document.activeElement).toBe(status());
    },
  );

  it('ignores a second press while sending, and stays focusable', async () => {
    let answer: (response: Response) => void = () => undefined;
    answers[`GET ${CONSENT}`] = [consent(true)];
    answers[`POST ${ASSESS}`] = [
      new Promise<Response>((resolve) => (answer = resolve)),
    ];
    renderCheck();
    await press('Chấm thanh điệu');
    expect(check()).toHaveAttribute('aria-busy', 'true');
    expect(check()).toHaveAttribute('aria-disabled', 'true');
    expect(check()).toBeEnabled();
    await press('Chấm thanh điệu');
    expect(sent()).toHaveLength(2);
    await act(async () => answer(scored(syllable('correct', 1, 1))));
    expect(check()).not.toHaveAttribute('aria-busy');
  });

  it('"Rút đồng ý" withdraws, hides the result, and asks again next time', async () => {
    answers[`GET ${CONSENT}`] = [consent(true), consent(false)];
    answers[`POST ${ASSESS}`] = [scored(syllable('correct', 1, 1))];
    answers[`PUT ${CONSENT}`] = [refuse(503), consent(false)];
    renderCheck();
    await press('Chấm thanh điệu');
    await press('Rút đồng ý');
    expect(status()).toHaveTextContent(
      'Chưa lưu được lựa chọn. Thử lại sau ít phút.',
    );
    await press('Rút đồng ý');
    expect(fetchMock.mock.calls.at(-1)?.[1]?.body).toBe('{"granted":false}');
    expect(screen.queryByRole('listitem')).toBeNull();
    expect(status()).toHaveTextContent('Đã rút đồng ý.');
    expect(document.activeElement).toBe(check());
    await press('Chấm thanh điệu');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('leaving before the consent is saved sends no recording', async () => {
    let answer: (response: Response) => void = () => undefined;
    answers[`GET ${CONSENT}`] = [consent(false)];
    answers[`PUT ${CONSENT}`] = [
      new Promise<Response>((resolve) => (answer = resolve)),
    ];
    const { unmount } = renderCheck();
    await press('Chấm thanh điệu');
    await press('Đồng ý và chấm');
    unmount();
    await act(async () => answer(consent(true)));
    expect(sent()).not.toContain(`POST ${ASSESS}`);
  });
});
