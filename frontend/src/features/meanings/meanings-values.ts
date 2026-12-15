/**
 * M1.2a (Q460) — type, nhãn và câu chữ của màn Duyệt nghĩa tiếng Việt theo lô.
 * Module thuần, không kéo Zod (client-bundle-guard). Zod ở meanings-contract.ts.
 */

export type MeaningBatchPerson = { id: number; name: string } | null;

/** Một dòng của GET /admin/cms/meaning-batches (api.md A.8g). */
export type MeaningBatchRow = {
  id: number | null;
  batchId: string;
  dataSourceCode: string;
  fileName: string | null;
  entries: number;
  createdBy: MeaningBatchPerson;
  createdAt: string;
  status: string;
  reviewer: string | null;
  reviewedAt: string | null;
  origin: 'cms' | 'cli';
};

export type MeaningBatchIssue = { code: string; path: string; message: string };

export type MeaningBatchDiffRow = {
  hanzi: string;
  pinyin: string;
  wordId: number | null;
  current: {
    order: number;
    meaningVi: string | null;
    meaningEn: string | null;
    source: string | null;
  }[];
  proposed: { meaningVi: string; partOfSpeech: string };
  change: 'new' | 'same-source-exists' | 'unresolved';
  examples: number;
};

export type MeaningBatchDetail = MeaningBatchRow & {
  contentSha256: string;
  issues: MeaningBatchIssue[];
  lastError: string | null;
  rejection: { by: number; at: string; note: string } | null;
  rollback: {
    by: number;
    at: string;
    reason: string;
    counts: { examples: number; meanings: number };
  } | null;
  reviewedBy: MeaningBatchPerson;
  batch: { lessons: number[] };
  plan: { meaningsToCreate: number; examplesToCreate: number } | null;
  planError: string | null;
  diff: MeaningBatchDiffRow[];
};

/** Express mặc định `100kb` = 102 400 byte; client chừa 2 400 byte cho header JSON. */
export const MEANING_BATCH_MAX_BODY_BYTES = 100_000;
export const MEANING_BATCH_PAGE_LIMIT = 20;

/** Thứ tự lọc; `approved` chỉ có ở lô nạp bằng CLI, `completed` ở lô duyệt trong admin. */
export const MEANING_BATCH_STATUSES = [
  'ready',
  'completed',
  'approved',
  'rolled_back',
  'failed',
  'cancelled',
] as const;
export type MeaningBatchStatus = (typeof MEANING_BATCH_STATUSES)[number];

const STATUS_LABEL: Record<string, string> = {
  ready: 'Chờ duyệt',
  completed: 'Đã duyệt',
  approved: 'Đã duyệt',
  rolled_back: 'Đã hoàn tác',
  failed: 'Lỗi',
  cancelled: 'Đã từ chối',
};

const STATUS_TONE: Record<string, 'ok' | 'draft' | 'muted' | 'danger'> = {
  ready: 'draft',
  completed: 'ok',
  approved: 'ok',
  rolled_back: 'muted',
  failed: 'danger',
  cancelled: 'danger',
};

export function meaningBatchStatusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

export function meaningBatchStatusTone(status: string) {
  return STATUS_TONE[status] ?? 'muted';
}

/** Nhãn của bộ lọc: hai trạng thái "Đã duyệt" tách theo nguồn. */
export function meaningBatchFilterLabel(status: MeaningBatchStatus): string {
  return status === 'approved'
    ? 'Đã duyệt (CLI)'
    : meaningBatchStatusLabel(status);
}

/** Chỉ hoàn tác lô đang nạp: duyệt trong admin (`completed`) hoặc CLI (`approved`). */
export function canRollbackMeaningBatch(status: string): boolean {
  return status === 'completed' || status === 'approved';
}

/** DTO hoàn tác của backend chỉ nhận mã nguồn theo mẫu này. */
export const MEANING_ROLLBACK_SOURCE = /^HSK30_VI_HSK1_B\d{2}$/u;

/** Lô chưa từng được nạp (khác lô đã hoàn tác). */
export function isUnreviewedMeaningBatch(status: string): boolean {
  return status === 'ready' || status === 'failed' || status === 'cancelled';
}

export const MEANING_CHANGE_LABEL: Record<
  MeaningBatchDiffRow['change'],
  string
> = {
  new: 'Mới',
  'same-source-exists': 'Đã có từ nguồn này',
  unresolved: 'Không tìm thấy từ',
};

/** `YYYY-MM-DD` (ngày duyệt theo giờ Việt Nam do backend ghi) → `dd/mm/yyyy`. */
export function meaningBatchDate(value: string | null): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value ?? '');
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
}

export type MeaningBatchQuery = { page: number; status?: MeaningBatchStatus };

type SearchInput = Record<string, string | string[] | undefined>;

export function parseMeaningBatchQuery(input: SearchInput): MeaningBatchQuery {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;
  const rawPage = first(input.page) ?? '';
  const page = /^\d{1,9}$/u.test(rawPage) ? Number(rawPage) : 0;
  const status = first(input.status);
  return {
    page: page > 0 ? page : 1,
    ...(MEANING_BATCH_STATUSES.includes(status as MeaningBatchStatus)
      ? { status: status as MeaningBatchStatus }
      : {}),
  };
}

export function serializeMeaningBatchQuery(
  query: MeaningBatchQuery,
): URLSearchParams {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(MEANING_BATCH_PAGE_LIMIT),
  });
  if (query.status) params.set('status', query.status);
  return params;
}

export function meaningBatchPageHref(
  query: MeaningBatchQuery,
  page: number,
): string {
  const params = new URLSearchParams({ page: String(Math.max(1, page)) });
  if (query.status) params.set('status', query.status);
  return `/admin/meanings?${params.toString()}`;
}

export type PreparedMeaningBatch =
  { ok: true; body: string } | { ok: false; message: string };

/**
 * Client chỉ kiểm tệp có phải một object JSON và body có vừa giới hạn backend;
 * luật nội dung lô (pinyin, từ HSK1, câu ví dụ…) do backend kiểm như CLI.
 */
export function prepareMeaningBatchUpload(
  fileName: string,
  text: string,
): PreparedMeaningBatch {
  if (!/\.json$/iu.test(fileName.trim())) {
    return { ok: false, message: MEANINGS_TEXT.notJson };
  }
  let batch: unknown;
  try {
    batch = JSON.parse(text);
  } catch {
    return { ok: false, message: MEANINGS_TEXT.invalidJson };
  }
  if (batch === null || typeof batch !== 'object' || Array.isArray(batch)) {
    return { ok: false, message: MEANINGS_TEXT.notObject };
  }
  const body = JSON.stringify({ fileName: fileName.trim(), batch });
  if (new TextEncoder().encode(body).length > MEANING_BATCH_MAX_BODY_BYTES) {
    return { ok: false, message: MEANINGS_TEXT.tooLarge };
  }
  return { ok: true, body };
}

export const MEANINGS_TEXT = {
  heading: 'Duyệt nghĩa tiếng Việt',
  intro:
    'Duyệt nghĩa theo cả lô: không duyệt từng từ. Khi duyệt, hệ thống ghi người duyệt, ngày duyệt và hash nội dung lô; bạn vẫn duyệt được lô do chính mình tải lên nhưng sẽ thấy cảnh báo bốn mắt.',
  uploadTitle: 'Tải lô nghĩa lên',
  uploadHelp:
    'Tệp .json của một lô theo định dạng lô nghĩa của CLI content:import:meanings (batch-NN.json, khoảng 100 từ). Lô tải lên luôn ở trạng thái Chờ duyệt; phần review trong tệp được bỏ qua.',
  fileLabel: 'Tệp lô nghĩa (.json)',
  upload: 'Tải lô lên',
  uploading: 'Đang tải lên…',
  chooseFile: 'Chọn tệp .json trước khi tải lên.',
  notJson: 'Chỉ nhận tệp .json.',
  invalidJson: 'Tệp JSON không hợp lệ.',
  notObject: 'Tệp phải là một lô nghĩa (đối tượng JSON).',
  tooLarge: 'Lô quá lớn: nội dung gửi đi tối đa 100 KB. Chia thành lô nhỏ hơn.',
  fileReadError: 'Không đọc được tệp. Chọn lại tệp.',
  uploaded: (batchId: string) => `Đã tải lô ${batchId} lên, đang chờ duyệt.`,
  uploadedWithIssues: (batchId: string, count: number) =>
    `Lô ${batchId} có ${count} lỗi nên được lưu ở trạng thái Lỗi. Sửa tệp rồi tải lên lại.`,
  issuesCaption: 'Lỗi trong lô',
  issueColumnPath: 'Vị trí',
  issueColumnCode: 'Mã lỗi',
  issueColumnMessage: 'Mô tả',
  viewDetail: 'Xem chi tiết',
  listTitle: 'Các lô nghĩa',
  listHelp:
    'Mỗi lô khoảng 100 từ; lô đã duyệt có thể hoàn tác kèm lý do. Lô nạp bằng CLI cũng hiện ở đây.',
  listCaption: 'Danh sách lô nghĩa tiếng Việt',
  listEmpty: 'Chưa có lô nghĩa nào.',
  filterLabel: 'Trạng thái lô',
  filterAll: 'Tất cả trạng thái',
  filter: 'Lọc',
  clearFilter: 'Xoá lọc',
  pagination: 'Phân trang lô nghĩa',
  cliSource: 'CLI',
  columnBatch: 'Mã lô',
  columnEntries: 'Số từ',
  columnCreator: 'Người tạo',
  columnStatus: 'Trạng thái',
  columnCreatedAt: 'Ngày tạo',
  columnReviewer: 'Người duyệt',
  columnActions: 'Thao tác',
  approve: 'Duyệt lô',
  approving: 'Đang duyệt…',
  approveTitle: (batchId: string) => `Duyệt lô ${batchId}?`,
  approveText: (count: number, entries: number) =>
    count === entries
      ? `${count} nghĩa tiếng Việt sẽ hiện cho người học sau khi duyệt và ghi vào audit log.`
      : `${count} nghĩa mới sẽ hiện cho người học sau khi duyệt và ghi vào audit log; ${entries - count} từ đã có nghĩa từ nguồn này hoặc không tìm thấy từ sẽ được bỏ qua.`,
  selfApproveWarning:
    'Bạn là người tạo lô này. Hệ thống vẫn cho duyệt nhưng khuyến nghị nhờ người duyệt khác kiểm tra để đủ bốn mắt.',
  selfCreatedNotice:
    'Bạn là người tạo lô này: nên để người duyệt khác kiểm tra trước khi duyệt.',
  approveConfirm: (count: number) =>
    `Tôi đã kiểm tra toàn bộ ${count} nghĩa trong lô`,
  approved: (batchId: string) => `Đã duyệt lô ${batchId} và ghi audit log.`,
  reject: 'Từ chối lô',
  rejecting: 'Đang từ chối…',
  rejectTitle: (batchId: string) => `Từ chối lô ${batchId}?`,
  rejectText:
    'Lô chuyển sang Đã từ chối và không nạp nghĩa nào. Muốn sửa thì tải lô mới lên.',
  rejectNote: 'Ghi chú từ chối *',
  rejected: (batchId: string) => `Đã từ chối lô ${batchId}.`,
  rollback: 'Hoàn tác lô',
  rollbackShort: 'Hoàn tác',
  rollingBack: 'Đang hoàn tác…',
  rollbackTitle: (batchId: string) => `Hoàn tác lô ${batchId}?`,
  rollbackText:
    'Hoàn tác sẽ gỡ toàn bộ nghĩa tiếng Việt và câu ví dụ của lô khỏi người học. Lô đã hoàn tác không duyệt lại được; muốn nạp lại thì tải lô lên lại. Thao tác cần lý do và được ghi audit log.',
  rollbackReason: 'Lý do hoàn tác *',
  rollbackPlaceholder: 'Ví dụ: nghĩa dịch sai nghĩa bóng, cần dịch lại.',
  rolledBack: (batchId: string, meanings: number, examples: number) =>
    `Đã hoàn tác lô ${batchId}: gỡ ${meanings} nghĩa và ${examples} câu ví dụ.`,
  rollbackDisabled: 'Chỉ hoàn tác được lô đã duyệt',
  rollbackDisabledHint:
    'Nút “Hoàn tác lô” chỉ bật với lô đã duyệt; lô chưa duyệt không có gì để hoàn tác.',
  noteLength: 'Nhập 3–500 ký tự.',
  detailTitle: (batchId: string) => `Chi tiết lô ${batchId}`,
  detailSummary: (entries: number, createdAt: string) =>
    `${entries} từ · HSK 1 · tạo ${createdAt}`,
  hashLabel: 'Hash nội dung (SHA-256)',
  diffCaption: 'Nghĩa đề xuất của từng từ trong lô',
  diffHanzi: 'Chữ Hán',
  diffPinyin: 'Pinyin',
  diffCurrent: 'Nghĩa hiện có (nguồn)',
  diffProposed: 'Đề xuất',
  diffChange: 'Thay đổi',
  diffExamples: 'Câu ví dụ',
  noMeaning: 'Chưa có nghĩa',
  noSource: 'không ghi nguồn',
  lastError: 'Lần duyệt trước không nạp được:',
  planError: 'Lô hiện chưa nạp được:',
  rejectionNote: 'Lý do từ chối:',
  rollbackNote: 'Lý do hoàn tác:',
  serverError: 'Thao tác tạm thời không khả dụng. Hãy thử lại.',
  invalidData: 'Dữ liệu chưa đúng định dạng lô nghĩa. Kiểm tra lại tệp.',
  forbidden: 'Bạn không có quyền thực hiện thao tác này.',
  notFound: 'Lô không còn tồn tại. Tải lại trang.',
  breadcrumb: 'Đường dẫn',
  factsTitle: 'Thông tin lô',
  factFile: 'Tệp',
  factSource: 'Nguồn dữ liệu',
  factLessons: 'Bài',
  diffTitle: 'Nghĩa trong lô',
  filterForm: 'Lọc lô nghĩa',
} as const;

const CONFLICT_MESSAGE: Record<string, string> = {
  MEANING_BATCH_DUPLICATE:
    'Lô có cùng nội dung đang chờ duyệt hoặc đã được nạp. Không cần tải lên lại.',
  MEANING_BATCH_LEVEL_MISMATCH:
    'Màn này hiện chỉ nhận lô nghĩa HSK1. Nạp lô HSK2, HSK3 bằng lệnh content:import:meanings.',
  MEANING_BATCH_HASH_MISMATCH:
    'Nội dung lô khác với bản bạn đang xem. Tải lại trang rồi kiểm tra lại.',
  MEANING_BATCH_NOT_READY:
    'Lô không còn ở trạng thái Chờ duyệt. Tải lại trang để xem trạng thái mới.',
  MEANING_BATCH_IMPORT_FAILED:
    'Không nạp được lô; chưa có nghĩa nào được ghi. Xem lỗi ở chi tiết lô.',
  MEANING_BATCH_NOT_LOADED: 'Lô này chưa được nạp hoặc đã hoàn tác.',
  IDEMPOTENCY_KEY_REUSED: 'Yêu cầu tải lên bị trùng. Thử lại.',
};

/** Câu tiếng Việt cho lỗi BFF/backend của màn Duyệt nghĩa. */
export function meaningBatchErrorMessage(
  status: number,
  code: string | undefined,
): string {
  if (code && CONFLICT_MESSAGE[code]) return CONFLICT_MESSAGE[code];
  if (status === 413) return MEANINGS_TEXT.tooLarge;
  if (status === 400 || status === 422) return MEANINGS_TEXT.invalidData;
  if (status === 403) return MEANINGS_TEXT.forbidden;
  if (status === 404) return MEANINGS_TEXT.notFound;
  return MEANINGS_TEXT.serverError;
}
