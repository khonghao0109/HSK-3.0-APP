/**
 * Chinese text in a photo, read on the phone (M7.5b, Q417-Q418): the local module `modules/hanzi-ocr` uses ML Kit's
 * bundled Chinese model on Android and Apple Vision (`zh-Hans`) on iOS. The photo stays on the phone: the module reads a
 * `file://` image in the app's cache and sends nothing. Only Chinese characters come back, line by line: in ML Kit's
 * reading order on Android, top to bottom (then left to right) on iOS, where Vision gives no order.
 * Expo Modules API: https://docs.expo.dev/modules/module-api/
 */
import { requireOptionalNativeModule } from 'expo';

/** Every way a recognition can fail; nothing else reaches the screen. */
export const OCR_ERROR_CODES = ['OCR_UNSUPPORTED', 'OCR_FAILED', 'OCR_BAD_IMAGE'] as const;
export type OcrErrorCode = (typeof OCR_ERROR_CODES)[number];

/** Where a line sits in the upright photo, as fractions of its width and height from the top left. */
export type OcrFrame = { x: number; y: number; width: number; height: number };
export type OcrLine = { text: string; frame: OcrFrame };
export type OcrResult = { text: string; lines: OcrLine[] };

type HanziOcrModule = { recognize(uri: string): Promise<OcrResult> };

export class OcrError extends Error {
  constructor(readonly code: OcrErrorCode) {
    super(code);
    this.name = 'OcrError';
  }
}

const HAN = /\p{Script=Han}/gu;

export function hanziOnly(text: string): string {
  return (text.match(HAN) ?? []).join('');
}

function codeOf(error: unknown): OcrErrorCode {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null;
  return OCR_ERROR_CODES.find((known) => known === code) ?? 'OCR_FAILED';
}

export async function recognizeHanzi(uri: string): Promise<OcrResult> {
  // Optional: Expo Go and the web have no such module.
  const native = requireOptionalNativeModule<HanziOcrModule>('HanziOcr');
  if (!native) throw new OcrError('OCR_UNSUPPORTED');
  let read: OcrResult;
  try {
    read = await native.recognize(uri);
  } catch (error) {
    throw new OcrError(codeOf(error));
  }
  const lines = read.lines.map((line) => ({ text: hanziOnly(line.text), frame: line.frame })).filter((line) => line.text !== '');
  return { text: lines.map((line) => line.text).join('\n'), lines };
}
