/**
 * The JS side of the on-device text recognition (M7.5b Pha A, Q417-Q418): only Chinese characters come out, line order
 * is kept, and every failure is one of three codes. The native module (modules/hanzi-ocr) is mocked here: what it
 * returns is the seam.
 */
import { requireOptionalNativeModule } from 'expo';

import { hanziOnly, OCR_ERROR_CODES, recognizeHanzi } from '../ocr/hanzi-ocr';

jest.mock('expo', () => ({ requireOptionalNativeModule: jest.fn() }));

const native = { recognize: jest.fn() };
const frame = (y: number) => ({ x: 0.1, y, width: 0.8, height: 0.05 });

beforeEach(() => {
  jest.mocked(requireOptionalNativeModule).mockReturnValue(native);
  native.recognize.mockReset();
});

describe('hanziOnly', () => {
  it.each([
    ['你好！Hello 123', '你好'],
    ['第3课：我是学生。', '第课我是学生'],
    ['ＡＢＣ１２３，。', ''],
    ['nǐ hǎo 你好', '你好'],
    ['謝謝 谢谢', '謝謝谢谢'],
  ])('keeps only the Chinese characters of %j', (text, hanzi) => {
    expect(hanziOnly(text)).toBe(hanzi);
  });
});

describe('recognizeHanzi', () => {
  it('keeps the lines in the order the phone read them, Chinese characters only, and drops lines left empty', async () => {
    native.recognize.mockResolvedValue({
      text: '第1课\nLesson 1\n你好，我叫王明。',
      lines: [
        { text: '第1课', frame: frame(0.1) },
        { text: 'Lesson 1', frame: frame(0.2) },
        { text: '你好，我叫王明。', frame: frame(0.3) },
      ],
    });
    await expect(recognizeHanzi('file:///cache/shot.jpg')).resolves.toEqual({
      text: '第课\n你好我叫王明',
      lines: [
        { text: '第课', frame: frame(0.1) },
        { text: '你好我叫王明', frame: frame(0.3) },
      ],
    });
    expect(native.recognize).toHaveBeenCalledWith('file:///cache/shot.jpg');
  });

  it.each(OCR_ERROR_CODES)('passes the code %s of the native module on', async (code) => {
    native.recognize.mockRejectedValue(Object.assign(new Error('native message'), { code }));
    await expect(recognizeHanzi('file:///cache/shot.jpg')).rejects.toMatchObject({ code });
  });

  it('turns any other failure into OCR_FAILED, never a free message', async () => {
    native.recognize.mockRejectedValue(new Error('Something broke in Vision'));
    await expect(recognizeHanzi('file:///cache/shot.jpg')).rejects.toMatchObject({ code: 'OCR_FAILED', message: 'OCR_FAILED' });
  });

  it('says OCR_UNSUPPORTED where the app has no such module (Expo Go, web)', async () => {
    jest.mocked(requireOptionalNativeModule).mockReturnValue(null);
    await expect(recognizeHanzi('file:///cache/shot.jpg')).rejects.toMatchObject({ code: 'OCR_UNSUPPORTED' });
  });
});
