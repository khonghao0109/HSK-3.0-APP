/**
 * Pure rules of the admin video editor (M3.8a Pha B3): time text, the line
 * checks the backend also runs (A.8c), manual word tags (Q467) and error
 * messages. No Zod: client components import this module.
 */

export type EditorLine = {
  start: string;
  end: string;
  hanzi: string;
  pinyin: string;
  meaningVi: string;
};

export type SubtitleLineInput = {
  startMs: number;
  endMs: number;
  hanzi: string;
  pinyin: string | null;
  meaningVi: string | null;
};

export type EditorWord = {
  hanzi: string;
  wordId: number | null;
  levelId: number | null;
  levelCode: string | null;
  pinyin: string | null;
  meaningVi: string | null;
  occurrences: number;
  status: 'linked' | 'pending';
  tagged?: true;
};

/** A manual tag: a picked public Word (with what the picker showed) and/or a level. */
export type LocalTag = {
  wordId?: number;
  levelId?: number;
  hanzi?: string;
  pinyin?: string | null;
  meaningVi?: string | null;
  levelCode?: string | null;
};

const MAX_MS = 359_999_999;
const TIME = /^(\d{1,2}):([0-5]\d):([0-5]\d)(?:[,.](\d{1,3}))?$/u;

/** "hh:mm:ss" or "hh:mm:ss,mmm" → ms; null when malformed or out of range. */
export function parseTime(text: string): number | null {
  const match = TIME.exec(text.trim());
  if (!match) return null;
  const [, h, m, s, frac = ''] = match;
  const ms =
    ((Number(h) * 60 + Number(m)) * 60 + Number(s)) * 1000 +
    Number(frac.padEnd(3, '0'));
  return ms <= MAX_MS ? ms : null;
}

/** hh:mm:ss, with ,mmm only when the milliseconds are not zero. */
export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const pad = (value: number, size = 2) => String(value).padStart(size, '0');
  const base = `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return ms % 1000 === 0 ? base : `${base},${pad(ms % 1000, 3)}`;
}

export function toEditorLine(line: SubtitleLineInput): EditorLine {
  return {
    start: formatTime(line.startMs),
    end: formatTime(line.endMs),
    hanzi: line.hanzi,
    pinyin: line.pinyin ?? '',
    meaningVi: line.meaningVi ?? '',
  };
}

/**
 * Lines as the API takes them, or the issues ("Dòng N: …") that block them.
 * `submittable` is the "Gửi duyệt" condition: a line with hanzi and meaning.
 */
export function checkLines(lines: readonly EditorLine[]): {
  lines: SubtitleLineInput[] | null;
  issues: string[];
  submittable: boolean;
} {
  if (lines.length === 0)
    return {
      lines: null,
      issues: ['Cần ít nhất 1 dòng phụ đề.'],
      submittable: false,
    };
  const issues: string[] = [];
  if (lines.length > 400) issues.push('Tối đa 400 dòng phụ đề mỗi lần gửi.');
  const out: SubtitleLineInput[] = [];
  let previousEnd: number | null = null;
  lines.forEach((line, index) => {
    const label = `Dòng ${index + 1}`;
    const startMs = parseTime(line.start);
    const endMs = parseTime(line.end);
    if (startMs === null || endMs === null) {
      issues.push(`${label}: mốc thời gian không hợp lệ.`);
    } else if (endMs <= startMs) {
      issues.push(`${label}: thời gian kết thúc phải sau thời gian bắt đầu.`);
    } else if (previousEnd !== null && startMs < previousEnd) {
      issues.push(`${label}: bắt đầu trước khi dòng trước kết thúc.`);
    }
    if (endMs !== null) previousEnd = endMs;
    const hanzi = line.hanzi.trim();
    if (!hanzi) issues.push(`${label}: cần chữ Hán.`);
    // A.8c lengths: hanzi ≤ 500, pinyin and meaning ≤ 1 000 characters.
    if (
      hanzi.length > 500 ||
      line.pinyin.trim().length > 1000 ||
      line.meaningVi.trim().length > 1000
    )
      issues.push(`${label}: nội dung quá dài.`);
    out.push({
      startMs: startMs ?? 0,
      endMs: endMs ?? 0,
      hanzi,
      pinyin: line.pinyin.trim() || null,
      meaningVi: line.meaningVi.trim() || null,
    });
  });
  return {
    lines: issues.length === 0 ? out : null,
    issues,
    submittable:
      issues.length === 0 && out.some((line) => line.meaningVi !== null),
  };
}

/** Segmented words with the local tags shown on top (status "Đã gắn"). */
export function applyWordTags(
  words: readonly EditorWord[],
  tags: Readonly<Record<string, LocalTag>>,
): EditorWord[] {
  return words.map((word) => {
    const tag = tags[word.hanzi];
    if (!tag) return word;
    return {
      ...word,
      ...(tag.wordId !== undefined
        ? {
            wordId: tag.wordId,
            pinyin: tag.pinyin === undefined ? word.pinyin : tag.pinyin,
            meaningVi:
              tag.meaningVi === undefined ? word.meaningVi : tag.meaningVi,
          }
        : {}),
      ...(tag.levelId !== undefined ? { levelId: tag.levelId } : {}),
      levelCode: tag.levelCode === undefined ? word.levelCode : tag.levelCode,
      status: 'linked',
      tagged: true,
    };
  });
}

/** `wordTags` of the revision: only tags whose hanzi segmentation still has. */
export function tagsForWords(
  words: readonly { hanzi: string }[],
  tags: Readonly<Record<string, LocalTag>>,
): Array<{ hanzi: string; wordId?: number; levelId?: number }> {
  return words.flatMap(({ hanzi }) => {
    const tag = tags[hanzi];
    if (!tag) return [];
    return [
      {
        hanzi,
        ...(tag.wordId !== undefined ? { wordId: tag.wordId } : {}),
        ...(tag.levelId !== undefined ? { levelId: tag.levelId } : {}),
      },
    ];
  });
}

/** Same shapes as backend `youtube-url.ts`: https watch?v= or youtu.be, 11-character id. */
export function youtubeUrlLooksValid(text: string): boolean {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    return false;
  const id = /^[A-Za-z0-9_-]{11}$/u;
  if (url.hostname === 'youtu.be')
    return id.test(url.pathname.replace(/^\/|\/$/gu, ''));
  return (
    ['www.youtube.com', 'm.youtube.com', 'youtube.com'].includes(
      url.hostname,
    ) &&
    url.pathname === '/watch' &&
    url.searchParams.getAll('v').length === 1 &&
    id.test(url.searchParams.get('v') ?? '')
  );
}

const CODE_MESSAGE: Record<string, string> = {
  SRT_TOO_LARGE: 'Nội dung SRT vượt 90 KB. Hãy chia video thành nhiều phần.',
  PAYLOAD_TOO_LARGE:
    'Bản sửa vượt 100 KB. Hãy rút gọn nghĩa hoặc chia video thành nhiều phần.',
  VIDEO_URL_INVALID: 'URL YouTube không hợp lệ hoặc không được hỗ trợ.',
  VIDEO_LEVEL_INVALID: 'Cấp HSK không tồn tại.',
  VIDEO_SUBMIT_REQUIREMENTS:
    'Cần ít nhất 1 dòng phụ đề có chữ Hán và nghĩa Việt trước khi gửi duyệt.',
  VIDEO_SUBTITLES_INVALID:
    'Phụ đề không hợp lệ: kiểm tra mốc thời gian (không chồng lấn, kết thúc sau bắt đầu) và chữ Hán của từng dòng.',
  VIDEO_WORD_TAGS_INVALID:
    'Có từ gắn tay không hợp lệ: từ không còn trong phụ đề, từ hoặc cấp không còn công khai. Hãy tách từ lại và kiểm tra phần gắn.',
  VIDEO_LEVEL_NOT_PUBLISHED:
    'Cấp HSK của video chưa xuất bản nên chưa xuất bản được video.',
  CONTENT_ARCHIVED: 'Video đã lưu trữ — không thể thay đổi.',
  REVISION_NOT_LATEST: 'Đã có bản sửa mới hơn. Hãy tải lại trang.',
  REVIEW_NOT_APPROVED: 'Bản sửa mới nhất chưa được duyệt.',
  CONTENT_REVISION_INVALID:
    'Bản sửa không hợp lệ hoặc không có dòng nào có nghĩa Việt.',
  CONTENT_CONCURRENT_UPDATE:
    'Video vừa được người khác thay đổi. Hãy tải lại trang.',
  CONTENT_CONSTRAINT_CONFLICT:
    'Video vừa được người khác thay đổi. Hãy tải lại trang.',
};

export function videoErrorMessage(status: number, code?: string): string {
  if (code && CODE_MESSAGE[code]) return CODE_MESSAGE[code];
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (status === 400 || status === 422)
    return 'Dữ liệu gửi lên không hợp lệ. Hãy kiểm tra lại các ô.';
  return 'Thao tác tạm thời không khả dụng. Hãy thử lại.';
}

const DRAFT_TIMEOUT_MESSAGE =
  'Tạo phụ đề mất quá lâu. Hãy thử lại, hoặc dùng video ngắn hơn.';
const DRAFT_CODE_MESSAGE: Record<string, string> = {
  VIDEO_SUBTITLE_DRAFT_DISABLED: 'Tính năng chưa bật.',
  VIDEO_SUBTITLE_DRAFT_TIMEOUT: DRAFT_TIMEOUT_MESSAGE,
  VIDEO_UNSUPPORTED:
    'AI không đọc được video này: video có thể riêng tư, không còn, bị chặn hoặc quá dài.',
  VIDEO_SUBTITLES_INVALID: 'Không tìm thấy lời tiếng Trung trong video.',
  AI_PROVIDER_BUSY: 'Dịch vụ AI đang bận hoặc hết lượt. Hãy thử lại sau.',
  AI_DISABLED: 'Dịch vụ AI chưa được cấu hình đúng. Hãy báo người vận hành.',
  TOO_MANY_REQUESTS:
    'Mỗi người chỉ tạo phụ đề tự động được 10 lần mỗi giờ. Hãy thử lại sau.',
};

/** M3.8d. 504 and 524 without a code come from a proxy that stopped waiting. */
export function draftErrorMessage(status: number, code?: string): string {
  if (code && DRAFT_CODE_MESSAGE[code]) return DRAFT_CODE_MESSAGE[code];
  if (status === 504 || status === 524) return DRAFT_TIMEOUT_MESSAGE;
  return videoErrorMessage(status, code);
}

/** Metadata fields as typed in the form. */
export type MetadataInput = {
  youtubeUrl: string;
  title: string;
  channel: string;
  description: string;
  levelId: string;
  orderIndex: string;
};

export type MetadataBody = {
  youtubeUrl: string;
  title: string;
  channel: string | null;
  description: string | null;
  levelId: number;
  orderIndex: number;
};

/** The create/revision metadata, or the first field problem in form order. */
export function metadataBody(
  input: MetadataInput,
): { body: MetadataBody } | { issue: string; field: keyof MetadataInput } {
  if (!youtubeUrlLooksValid(input.youtubeUrl))
    return {
      field: 'youtubeUrl',
      issue: 'Nhập URL YouTube dạng watch?v=… hoặc youtu.be/….',
    };
  const title = input.title.trim();
  if (!title || title.length > 200)
    return { field: 'title', issue: 'Nhập tiêu đề (tối đa 200 ký tự).' };
  if (input.channel.trim().length > 120)
    return { field: 'channel', issue: 'Kênh tối đa 120 ký tự.' };
  const levelId = Number(input.levelId);
  if (!Number.isSafeInteger(levelId) || levelId < 1)
    return { field: 'levelId', issue: 'Chọn cấp HSK.' };
  const orderIndex = Number(input.orderIndex);
  if (
    !/^\d+$/u.test(input.orderIndex) ||
    orderIndex < 1 ||
    orderIndex > 1_000_000
  )
    return {
      field: 'orderIndex',
      issue: 'Thứ tự là số nguyên từ 1 đến 1 000 000.',
    };
  if (input.description.trim().length > 2000)
    return { field: 'description', issue: 'Mô tả tối đa 2 000 ký tự.' };
  return {
    body: {
      youtubeUrl: input.youtubeUrl.trim(),
      title,
      channel: input.channel.trim() || null,
      description: input.description.trim() || null,
      levelId,
      orderIndex,
    },
  };
}

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; status: number; code?: string };

/** The backend's (and the video BFF's) JSON body limit, in UTF-8 bytes. */
export const VIDEO_JSON_MAX_BYTES = 102_400;

/**
 * Calls a video BFF route; a network failure reads as 503. A body whose JSON
 * is over the limit is not sent (V1): 413 PAYLOAD_TOO_LARGE, as the BFF says.
 */
export async function callVideoApi<T>(
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<ApiResult<T>> {
  if (
    body !== undefined &&
    new TextEncoder().encode(JSON.stringify(body)).length > VIDEO_JSON_MAX_BYTES
  )
    return { ok: false, status: 413, code: 'PAYLOAD_TOO_LARGE' };
  try {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
    const payload = (await response.json().catch(() => null)) as {
      data?: T;
      error?: { code?: unknown };
    } | null;
    if (response.ok && payload && 'data' in payload)
      return { ok: true, data: payload.data as T };
    const code = payload?.error?.code;
    return {
      ok: false,
      status: response.status,
      ...(typeof code === 'string' ? { code } : {}),
    };
  } catch {
    return { ok: false, status: 503 };
  }
}
