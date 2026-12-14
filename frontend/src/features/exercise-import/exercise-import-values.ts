/**
 * M5.1b2 — hằng số và type thuần (không import gì, không Zod) dùng chung cho
 * module parse tệp, route BFF và màn nhập. Zod nằm ở exercise-import-contract.ts
 * (server-only) để client component không kéo Zod vào bundle (client-bundle-guard).
 */

/** TL-30: client chặn > 90 000 byte; backend vẫn giữ giới hạn JSON 100 KB. */
export const EXERCISE_IMPORT_MAX_BYTES = 90_000;
/** PO 30/11/2026: khớp `LESSON_EXERCISE_IMPORT_MAX_ROWS` của backend. */
export const EXERCISE_IMPORT_MAX_ROWS = 150;
/** TL-30: BFF chặn body > 102 400 byte trước khi parse (413). */
export const EXERCISE_IMPORT_BFF_MAX_BYTES = 102_400;
/** Z1: BFF chỉ trả 100 lỗi đầu, kèm `errorsTotal` là số lỗi thật. */
export const EXERCISE_IMPORT_MAX_DISPLAYED_ERRORS = 100;

export type ExerciseImportDataSource = {
  id: number;
  code: string;
  name: string;
  version: string;
};

export type ExerciseImportRowError = {
  rowNumber: number;
  code: string;
  path: string;
};

export type ExerciseImportPreview = {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  errors: ExerciseImportRowError[];
  /** Z1: tổng số lỗi backend báo (có thể > 100); `errors` chỉ chứa 100 lỗi đầu. */
  errorsTotal: number;
  previewHash: string;
  /** M5.4 (A.8k): chỉ có khi nhập từ vựng. */
  words?: WordImportCounts;
};

export type WordImportCounts = {
  newWords: number;
  updatedWords: number;
  unchangedWords: number;
  hanVietKept: number;
};

export type ExerciseImportResult = {
  importedRows: number;
  exerciseIds: number[];
};

export const IMPORT_STEPS = [
  'Tải dữ liệu',
  'Xem trước & kiểm tra',
  'Nhập dữ liệu',
] as const;

/** TL-29/TL-32/TL-33/Q101: câu chữ cố định của màn nhập. */
export const IMPORT_TEXT = {
  heading: 'Nhập dữ liệu',
  intro:
    'Nhập bài tập từ tệp JSON theo định dạng nhập v1. Bài nhập vào ở trạng thái Bản nháp.',
  sourceLabel: 'Nguồn dữ liệu',
  sourcePlaceholder: 'Chọn nguồn dữ liệu',
  /** Q101: hiện mọi nguồn (kể cả 8 nguồn từ điển của migration), không lọc. */
  sourceHelp:
    'Chọn đúng nguồn biên soạn của bài tập; nguồn mới do quản trị hệ thống thêm.',
  sourceEmpty:
    'Chưa có nguồn dữ liệu. Liên hệ quản trị hệ thống để thêm nguồn.',
  /** Z7: câu lý do ngắn cho nút tắt khi danh sách nguồn rỗng. */
  sourceEmptyShort: 'Chưa có nguồn dữ liệu.',
  previewHint: 'Chọn nguồn dữ liệu và tệp .json để xem trước.',
  commitHint: 'Cần xem trước không có lỗi trước khi nhập.',
  chooseFile: 'Chọn tệp',
  chooseAnotherFile: 'Chọn tệp khác',
  newFile: 'Nhập tệp khác',
  dropHint: 'Kéo thả tệp .json vào đây',
  fileHelp:
    'Tệp .json là một mảng bài tập theo định dạng nhập v1 (tối đa 150 dòng, 90 KB). Bài nhập vào ở trạng thái Bản nháp.',
  oversize: 'Tệp tối đa 90 KB.',
  fileReadError: 'Không đọc được tệp. Chọn lại tệp.',
  preview: 'Xem trước & kiểm tra',
  previewing: 'Đang kiểm tra…',
  previewCard: 'Kết quả kiểm tra',
  totalRows: 'Tổng dòng',
  validRows: 'Hợp lệ',
  errorRows: 'Lỗi',
  errorTable: 'Danh sách lỗi',
  columnRow: 'Dòng',
  columnField: 'Trường',
  columnError: 'Lỗi',
  errorScrollLabel: 'Vùng cuộn danh sách lỗi',
  back: 'Quay lại',
  commit: 'Nhập dữ liệu',
  committing: 'Đang nhập…',
  stale: 'Dữ liệu đã thay đổi, hãy xem trước lại.',
  serverError: 'Không kết nối được máy chủ. Thử lại.',
  forbidden: 'Bạn không có quyền nhập dữ liệu.',
  successHeading: 'Đã nhập dữ liệu',
  successStatus: (count: number) =>
    `Đã nhập ${count} bài tập ở trạng thái Bản nháp.`,
  successLinks: 'Bài tập vừa nhập',
  errorsLimit: (total: number) =>
    `Hiện ${EXERCISE_IMPORT_MAX_DISPLAYED_ERRORS} lỗi đầu trong ${total} lỗi.`,
  /** W3: 422 lúc commit chỉ có danh sách đã cắt 100, không suy ra được tổng. */
  errorsTruncated: 'Hiện 100 lỗi đầu; xem trước lại để có đủ danh sách.',
} as const;

/** M5.4 (Q99/Q114): loại dữ liệu của trang Nhập dữ liệu, giữ ở `?type=`. */
export type ImportKind = 'exercise' | 'question' | 'word';

export function parseImportKind(value: unknown): ImportKind {
  return value === 'question' || value === 'word' ? value : 'exercise';
}

export const IMPORT_KIND_LABEL = 'Loại dữ liệu';

/** Endpoint BFF + câu chữ khác nhau theo loại; phần còn lại dùng IMPORT_TEXT. */
export const IMPORT_KINDS: Record<
  ImportKind,
  {
    label: string;
    href: string;
    previewUrl: string;
    commitUrl: string;
    resultKey: 'exercises' | 'questions' | 'words';
    intro: string;
    sourceHelp: string;
    fileHelp: string;
    successStatus: (count: number) => string;
    /** Không có = liệt kê từng bài tập vừa nhập. */
    resultLink?: { label: string; href: string };
  }
> = {
  exercise: {
    label: 'Bài tập',
    href: '/admin/import',
    previewUrl: '/api/admin/exercise-imports/preview',
    commitUrl: '/api/admin/exercise-imports',
    resultKey: 'exercises',
    intro: IMPORT_TEXT.intro,
    sourceHelp: IMPORT_TEXT.sourceHelp,
    fileHelp: IMPORT_TEXT.fileHelp,
    successStatus: IMPORT_TEXT.successStatus,
  },
  question: {
    label: 'Câu hỏi',
    href: '/admin/import?type=question',
    previewUrl: '/api/admin/question-imports/preview',
    commitUrl: '/api/admin/question-imports',
    resultKey: 'questions',
    intro: 'Nhập câu hỏi từ tệp JSON. Câu nhập vào ở trạng thái Bản nháp.',
    sourceHelp:
      'Chọn đúng nguồn biên soạn của câu hỏi; nguồn mới do quản trị hệ thống thêm.',
    fileHelp:
      'Tệp .json là một mảng câu hỏi (tối đa 150 dòng, 90 KB). Mỗi dòng có sourceKey và các trường như form soạn câu hỏi: type, skill, levelId, content, answers, correctAnswer.',
    successStatus: (count: number) =>
      `Đã nhập ${count} câu hỏi ở trạng thái Bản nháp.`,
    resultLink: {
      label: 'Xem câu hỏi',
      href: '/admin/questions?status=draft',
    },
  },
  word: {
    label: 'Từ vựng',
    href: '/admin/import?type=word',
    previewUrl: '/api/admin/word-imports/preview',
    commitUrl: '/api/admin/word-imports',
    resultKey: 'words',
    intro:
      'Nhập từ vựng từ tệp JSON. Từ mới vào ở trạng thái Bản nháp; từ đã có nhận một bản sửa nháp, người học chỉ thấy sau khi duyệt và xuất bản.',
    sourceHelp:
      'Chọn đúng nguồn biên soạn của danh sách từ; nguồn mới do quản trị hệ thống thêm.',
    fileHelp:
      'Tệp .json là một mảng từ (tối đa 150 dòng, 90 KB). Mỗi dòng có hanzi, pinyin và các trường như form soạn từ: pinyinTone, traditional, hanViet, levelIds, meanings. Với từ đã có, trường bỏ trống giữ giá trị cũ.',
    successStatus: (count: number) =>
      `Đã nhập ${count} từ ở dạng bản nháp, chờ duyệt.`,
    // Không lọc Bản nháp: từ đã xuất bản nhận bản sửa vẫn ở trạng thái cũ.
    resultLink: { label: 'Xem từ vựng', href: '/admin/words' },
  },
};

/** M5.4 (A.8k): câu tóm tắt dưới kết quả kiểm tra của nhập từ vựng. */
export function wordImportSummary(counts: WordImportCounts): string[] {
  return [
    `${counts.newWords} từ mới, ${counts.updatedWords} từ đã có sẽ thêm bản sửa nháp, ${counts.unchangedWords} từ không thay đổi.`,
    ...(counts.hanVietKept > 0
      ? [
          `Giữ âm Hán Việt đã nhập trong trang quản trị của ${counts.hanVietKept} từ; tệp không ghi đè.`,
        ]
      : []),
  ];
}

/** 90 000 byte → "87,9 KB" (dấu phẩy thập phân kiểu Việt Nam). */
export function formatImportBytes(bytes: number): string {
  const kb = bytes / 1024;
  return `${kb.toFixed(1).replace('.', ',')} KB`;
}
