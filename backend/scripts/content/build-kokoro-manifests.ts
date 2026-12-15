import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { spokenPinyin } from '../../src/modules/content-tts/kokoro-phones';
import type {
  TtsItem,
  TtsManifest,
  TtsTurn,
} from '../../src/modules/content-tts/tts-manifest';

/**
 * Dựng hai manifest Kokoro (Q508) từ file nguồn (lesson-01.json, exam/mock-01.json): lát cắt Bài 1
 * + đề thi (60 mục) và riêng 20 câu Nghe đọc hai lần. Manifest luôn ở `pending`; duyệt xong mới
 * ghi `review`. Chạy lại sau khi nguồn đổi:
 *   npx ts-node scripts/content/build-kokoro-manifests.ts
 */
const root = join(__dirname, '../..');
const FEMALE = { id: 55, name: 'zf_093' };
const MALE = { id: 96, name: 'zm_089' };

interface Reading {
  hanzi: string;
  pinyin: string;
}
interface Turn extends Reading {
  speaker: 'male' | 'female' | 'narrator';
}
interface ExamQuestion {
  sourceKey: string;
  transcript: { turns: Turn[] } | null;
}
interface Exam {
  sections: { parts: { questions: ExamQuestion[] }[] }[];
}

const read = <T>(path: string): T =>
  JSON.parse(readFileSync(join(root, path), 'utf8')) as T;

const lesson = read<{ words: (Reading & { example: Reading })[] }>(
  'content/pilot/hsk1/lesson-01.json',
);
const exam = read<Exam>('content/hsk1/exam/mock-01.json');
const pad = (n: number) => String(n).padStart(2, '0');
const turn = (voice: { id: number }, { hanzi, pinyin }: Reading): TtsTurn => ({
  voice: voice.id,
  text: hanzi,
  pinyinTone: spokenPinyin(hanzi, pinyin),
});

const words: TtsItem[] = lesson.words.flatMap((word, index) => [
  {
    sourceKey: `hsk1:l01:w${pad(index + 1)}`,
    ...turn(FEMALE, word),
  },
  {
    sourceKey: `hsk1:l01:w${pad(index + 1)}:ex`,
    ...turn(index % 2 === 0 ? MALE : FEMALE, word.example),
  },
]);
const listening: TtsItem[] = exam.sections
  .flatMap(({ parts }) => parts.flatMap(({ questions }) => questions))
  .flatMap(({ sourceKey, transcript }) => {
    if (transcript === null) return [];
    // Câu "问：…" (Nghe 4) đọc bằng giọng còn lại, để khác giọng người nói.
    const asker = transcript.turns[0].speaker === 'male' ? FEMALE : MALE;
    const voices = { male: MALE, female: FEMALE, narrator: asker };
    return [
      {
        sourceKey,
        turns: transcript.turns.map((t) => turn(voices[t.speaker], t)),
        breakMs: 600,
      },
    ];
  });

function write(file: string, code: string, name: string, items: TtsItem[]) {
  const manifest: TtsManifest = {
    schemaVersion: 1,
    manifestId: file,
    provider: 'kokoro',
    language: 'zh-CN',
    dataSource: {
      code,
      name: `${name}, giọng ${FEMALE.name} (${FEMALE.id}) và ${MALE.name} (${MALE.id})`,
      version: '1',
      license: 'Apache-2.0 (Kokoro v1.1-zh)',
      attribution: 'Âm thanh được tạo bằng giọng đọc tổng hợp (Kokoro).',
    },
    review: {
      status: 'pending',
      reviewer: null,
      reviewedAt: null,
      contentSha256: null,
    },
    items,
  };
  writeFileSync(
    join(root, `content/hsk1/audio/${file}.json`),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  console.log(`${file}: ${items.length} mục`);
}

write(
  'kokoro-slice-01',
  'HSK30_TTS_KOKORO_SLICE01',
  'Audio Kokoro lát cắt Bài 1 + đề thi thử HSK1',
  [...words, ...listening],
);
// Đề ghi "Mỗi đoạn được đọc hai lần" (sections[].instruction).
write(
  'kokoro-mock-01-listening',
  'HSK30_TTS_KOKORO_MOCK01',
  'Audio Kokoro phần Nghe đề thi thử HSK1 số 1',
  listening.map((item) => ({ ...item, repeat: { times: 2, pauseMs: 2000 } })),
);
