/** What "Chấm thanh điệu" says (M7.2; Q500, Q505: tones only, as a trial). The copy is a draft for the PO. */
import type { PronunciationSyllable } from '../api/pronunciation-contract';
import { AUTH_MESSAGES } from '../auth/auth-messages';
import { ApiError, NetworkError } from '../auth/session';
import { STATE_TEXT } from '../learn/load-text';

export const TONE_CHECK = {
  check: 'Chấm thanh điệu',
  askTitle: 'Gửi bản ghi để chấm thanh điệu?',
  askBody:
    'Bản ghi được gửi tới máy chủ của Hán Lộ để chấm thanh điệu rồi bỏ ngay. Chúng tôi không lưu bản ghi, không lưu kết quả và không gửi cho bên thứ ba. Tính năng đang thử nghiệm nên kết quả có thể sai. Bạn rút lại đồng ý bất cứ lúc nào.',
  agree: 'Đồng ý và chấm',
  later: 'Để sau',
  title: 'Kết quả thanh điệu',
  trial: 'Thử nghiệm',
  scope: 'Chỉ chấm thanh điệu; phụ âm đầu và vần chưa chấm.',
  withdraw: 'Rút đồng ý',
  withdrawn: 'Đã rút đồng ý.',
  unsupported: 'Từ này chưa chấm được thanh điệu.',
} as const;

/** The server checks words of one or two syllables. A 儿 at the end (哪儿, 一点儿) only colours the syllable before it; elsewhere (儿童节, 幼儿园) it is one. */
export function mayCheckTones(hanzi: string): boolean {
  const characters = hanzi.match(/\p{Script=Han}/gu) ?? [];
  const coloured = characters.length > 1 && characters.at(-1) === '儿';
  return characters.length - (coloured ? 1 : 0) <= 2;
}

export const toneName = (tone: number) => (tone === 5 ? 'thanh nhẹ' : `thanh ${tone}`);

export function verdictText({ verdict, heardTone }: PronunciationSyllable): string {
  if (verdict === 'correct') return 'Đúng thanh';
  if (verdict === 'uncertain') return 'Chưa chắc, thử đọc to và rõ hơn';
  if (heardTone === null) return 'Chưa đúng thanh';
  return `${verdict === 'close' ? 'Nghe gần giống' : 'Nghe như'} ${toneName(heardTone)}`;
}

/** One syllable as the screen reader says it. */
export function spokenSyllable(syllable: PronunciationSyllable): string {
  const text = verdictText(syllable);
  return `Âm tiết ${syllable.hanzi}, cần ${toneName(syllable.expectedTone)}, ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : null);
export const isToneConsentMissing = (error: unknown) => codeOf(error) === 'PRONUNCIATION_CONSENT_REQUIRED';
export const isWordUnsupported = (error: unknown) => ['PRONUNCIATION_TOO_LONG', 'PRONUNCIATION_WORD_UNSUPPORTED'].includes(codeOf(error) ?? '');

/** `null` on 401: the session screen takes over. */
export function toneCheckError(error: unknown): string | null {
  if (error instanceof NetworkError) return STATE_TEXT.offline;
  const status = error instanceof ApiError ? error.status : null;
  const code = codeOf(error);
  if (status === 401) return null;
  if (status === 413 || code === 'PRONUNCIATION_AUDIO_TOO_LONG') return 'Bản ghi quá dài, đọc gọn trong khoảng 4 giây.';
  if (status === 415 || code === 'PRONUNCIATION_AUDIO_UNREADABLE') return 'Không đọc được bản ghi, thử ghi lại.';
  if (status === 429) return AUTH_MESSAGES.rateLimited;
  return code === 'PRONUNCIATION_BUSY' ? 'Máy chấm đang bận, thử lại sau vài giây.' : 'Chưa chấm được lúc này, thử lại sau.';
}
