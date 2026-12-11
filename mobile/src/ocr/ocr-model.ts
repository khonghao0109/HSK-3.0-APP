/**
 * Tra từ bằng camera (M7.5b Pha B1, Q417-Q421): the sentences of the screen, the characters offered to tap, and the
 * photos. A photo stays on the phone: it is read where the camera or the picker left it in the app cache, then deleted.
 */
import { Directory, File, Paths } from 'expo-file-system';

import type { OcrErrorCode, OcrResult } from './hanzi-ocr';

/** Q441: the sentence iOS shows in its camera dialog (app.json, a test keeps the two equal); Android says it first. */
export const CAMERA_WHY = 'Hán Lộ dùng camera để chụp chữ Hán rồi nhận chữ ngay trên máy. Ảnh không được gửi đi.';

/** Handwriting is read once the writer stops this long: reading takes 100-250 ms on a phone and held up the touches of
 * the next stroke when it ran at each lift (iOS Simulator, M7.5a Pha 5). */
export const HANDWRITING_PAUSE_MS = 300;

export const OCR_TEXT = {
  OCR_UNSUPPORTED: 'Máy này chưa nhận được chữ Hán trong ảnh. Bạn vẫn tra được bằng cách gõ chữ.',
  OCR_BAD_IMAGE: 'Không đọc được ảnh này. Hãy chụp hoặc chọn ảnh khác.',
  OCR_FAILED: 'Chưa nhận được chữ lúc này. Vui lòng thử lại.',
  empty: 'Không thấy chữ Hán nào trong ảnh. Hãy chụp gần hơn, đủ sáng và giữ chữ thẳng.',
  noCamera: 'Máy này không có camera. Hãy chọn ảnh có sẵn ở thẻ Hình ảnh.',
  tooLarge: 'Ảnh lớn hơn 10 MB. Hãy chọn ảnh khác.',
  notFound: 'Từ điển Hán Lộ chưa có chữ này.',
  // Q466 (M7.5a): the handwriting tab, and the empty text that now names writing again (replaces Q447's).
  unrecognized: 'Chưa nhận ra chữ này. Hãy viết lại rõ hơn, từng nét một.',
  idle: 'Chưa có kết quả. Hãy chụp, viết hoặc chọn ảnh để nhận diện.',
} as const;

export const ocrMessage = (code: OcrErrorCode): string => OCR_TEXT[code];

/** The mockup's "JPG, PNG · tối đa 10 MB". */
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const HAN = /\p{Script=Han}/gu;

/** Each character once, in reading order: only the one tapped goes to the dictionary (Q417). */
export function ocrChoices(result: OcrResult): string[] {
  return [...new Set(result.text.match(HAN) ?? [])];
}

/** A file that cannot be deleted now is caught by the next sweep (as the takes of Nói). */
export function deleteOcrPhoto(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    return;
  }
}

/** expo-camera writes to <cache>/Camera, expo-image-picker copies to <cache>/ImagePicker; nothing else uses them. */
export function sweepOcrPhotos(): void {
  for (const name of ['Camera', 'ImagePicker']) {
    try {
      const folder = new Directory(Paths.cache, name);
      if (folder.exists) folder.delete();
    } catch {
      continue;
    }
  }
}
