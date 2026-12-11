/** Tra từ bằng camera (M7.5b Pha B1): what the learner reads for each outcome, and the characters offered to tap. */
import { Directory, File } from 'expo-file-system';

import { OCR_ERROR_CODES } from '../ocr/hanzi-ocr';
import { OCR_TEXT, ocrChoices, ocrMessage, sweepOcrPhotos, deleteOcrPhoto } from '../ocr/ocr-model';

jest.mock('expo-file-system', () => {
  const deleted: string[] = [];
  class Entry {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get exists() {
      return !deleted.includes(this.uri);
    }
    delete() {
      deleted.push(this.uri);
    }
  }
  class Directory extends Entry {
    constructor(parent: { uri: string } | string, name?: string) {
      super(name ? `${typeof parent === 'string' ? parent : parent.uri}/${name}` : String(parent));
    }
  }
  class File extends Entry {}
  return { Directory, File, Paths: { cache: { uri: 'file:///cache' } }, __deleted: deleted };
});

const deleted = (jest.requireMock('expo-file-system') as { __deleted: string[] }).__deleted;
beforeEach(() => {
  deleted.length = 0;
});

describe('ocrMessage', () => {
  it.each(OCR_ERROR_CODES)('has its own Vietnamese sentence for %s', (code) => {
    expect(ocrMessage(code)).toMatch(/\p{L}/u);
  });

  it('says something different for every outcome', () => {
    const all = [...OCR_ERROR_CODES.map(ocrMessage), OCR_TEXT.empty, OCR_TEXT.noCamera, OCR_TEXT.tooLarge, OCR_TEXT.notFound];
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('ocrChoices', () => {
  it('offers each Chinese character once, in reading order', () => {
    expect(ocrChoices({ text: '你好你\n好学生', lines: [] })).toEqual(['你', '好', '学', '生']);
  });

  it('offers nothing when the photo holds no Chinese character', () => {
    expect(ocrChoices({ text: '', lines: [] })).toEqual([]);
  });
});

describe('photos on the phone', () => {
  it('deletes the photo it was given', () => {
    deleteOcrPhoto('file:///cache/Camera/a.jpg');
    expect(deleted).toEqual(['file:///cache/Camera/a.jpg']);
  });

  it('sweeps the folders where the camera and the picker leave their photos', () => {
    sweepOcrPhotos();
    expect(deleted.sort()).toEqual(['file:///cache/Camera', 'file:///cache/ImagePicker']);
  });

  it('keeps quiet when a file is already gone', () => {
    deleted.push('file:///cache/Camera/a.jpg');
    expect(() => deleteOcrPhoto('file:///cache/Camera/a.jpg')).not.toThrow();
    expect(new File('x')).toBeTruthy();
    expect(new Directory('file:///cache', 'Camera').uri).toBe('file:///cache/Camera');
  });
});
