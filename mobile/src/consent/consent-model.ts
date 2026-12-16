import type { DocumentConsentState } from '../api/consent-contract';
import { STATE_TEXT } from '../learn/load-text';
import { vietnamDate } from '../learn/format';

export const DOC_NAMES = { terms: 'Điều khoản sử dụng', privacy: 'Chính sách bảo mật' } as const;

export const CONSENT_MESSAGES = {
  tick: 'Tick ô xác nhận để đồng ý.',
  stale: 'Văn bản vừa được cập nhật. Tải lại trang để xem bản mới.',
  saveFailed: 'Chưa lưu được lựa chọn. Thử lại sau ít phút.',
  offline: STATE_TEXT.offline,
  // As the web's privacy-rights-panel.tsx.
  reminderOff: 'Đã tắt nhắc học.',
  reminderFailed: 'Chưa tắt được nhắc học. Thử lại sau ít phút.',
} as const;

export type DueDocument = DocumentConsentState & { version: string; sha256: string };

/** Documents the learner still has to accept (blocked or pending with a known version). */
export function dueDocuments(documents: DocumentConsentState[]): DueDocument[] {
  return documents.filter(
    (doc): doc is DueDocument =>
      (doc.status === 'blocked' || doc.status === 'pending') && doc.version !== null && doc.sha256 !== null,
  );
}

/** dd/mm/yyyy in Vietnam time, like the web consent page. */
export function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const { day, month, year } = vietnamDate(date);
  return `${day}/${month}/${year}`;
}

export function agreementSentence(docs: DueDocument[]): string {
  return `Tôi đã đọc và đồng ý ${docs.map((doc) => `${DOC_NAMES[doc.type]} phiên bản ${doc.version}`).join(' và ')}.`;
}
