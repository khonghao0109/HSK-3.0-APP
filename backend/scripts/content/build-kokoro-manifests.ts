import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { normalizePinyin } from '../../src/common/utils/normalize-pinyin';
import {
  TEXTBOOK_GRADES,
  textbookOverlay,
} from '../../src/modules/content-load/demo-load';
import { readTextbookAudioLessons } from '../../src/modules/content-pilot/textbook-audio';
import { spokenPinyin } from '../../src/modules/content-tts/kokoro-phones';
import {
  manifestContentSha256,
  type TtsItem,
  type TtsManifest,
  type TtsTurn,
} from '../../src/modules/content-tts/tts-manifest';

/**
 * Dựng các manifest Kokoro (Q508) từ file nguồn: lát cắt Bài 1 + đề thi (60 mục), riêng 20 câu Nghe đọc
 * hai lần, và từ của 25 bài khoá chủ đề HSK1 mà giáo trình không có bản thu (Q536). Manifest có
 * nội dung không đổi thì giữ `review`, đổi thì về `pending`. Chạy lại sau khi nguồn đổi:
 *   npx ts-node scripts/content/build-kokoro-manifests.ts [--seeddata-root <seeddata>]
 * Thiếu `--seeddata-root` thì không dựng manifest từ vựng, vì không biết từ nào đã có bản thu.
 */
const root = join(__dirname, '../..');
const FEMALE = { id: 55, name: 'zf_093' };
const MALE = { id: 96, name: 'zm_089' };
const VOICES = `giọng ${FEMALE.name} (${FEMALE.id}) và ${MALE.name} (${MALE.id})`;
const keysOf = (list: string) =>
  new Set(list.split(' ').map((key) => `hsk1:${key}`));
/** Bộ chấm M7.2 báo giọng 55 đọc sai thanh, giọng thứ hai thì không (17/12/2026). */
const SECOND_VOICE = { id: 51 };
const REREAD = keysOf('l05:w13 l13:w07 l19:w11 l19:w13 l21:w15 l23:w20');
/** Lượt 3 (18/12/2026): giọng qua bộ chấm cho từ chưa đạt ở lượt 1–2 (Q538 giọng nam, Q541 thêm 3 từ giọng nữ, Q542 thêm 中 giọng nữ 46). */
const THIRD_VOICE = new Map(
  Object.entries({
    'l04:w12 l04:w13 l23:w09 l24:w03': 96,
    'l08:w20 l15:w02 l17:w18': 79,
    'l23:w19': 68,
    'l06:w06 l23:w15': 33,
    'l14:w06': 57,
    'l12:w07': 46,
  }).flatMap(([list, id]) => [...keysOf(list)].map((key) => [key, { id }])),
);
/** Chưa đạt: không có audio cho tới khi PO nghe hoặc tự thu (docs/content/tts-provider-comparison.md). */
const REJECTED = new Set<string>();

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
      name,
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
  const path = join(root, `content/hsk1/audio/${file}.json`);
  if (existsSync(path)) {
    const { review } = JSON.parse(readFileSync(path, 'utf8')) as TtsManifest;
    if (review.contentSha256 === manifestContentSha256(manifest))
      manifest.review = review;
  }
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${file}: ${items.length} mục`);
}

write(
  'kokoro-slice-01',
  'HSK30_TTS_KOKORO_SLICE01',
  `Audio Kokoro lát cắt Bài 1 + đề thi thử HSK1, ${VOICES}`,
  [...words, ...listening],
);
// Đề ghi "Mỗi đoạn được đọc hai lần" (sections[].instruction).
write(
  'kokoro-mock-01-listening',
  'HSK30_TTS_KOKORO_MOCK01',
  `Audio Kokoro phần Nghe đề thi thử HSK1 số 1, ${VOICES}`,
  listening.map((item) => ({ ...item, repeat: { times: 2, pauseMs: 2000 } })),
);

const args = process.argv.slice(2);
const at = args.indexOf('--seeddata-root');
if (at !== -1) {
  const seeddataRoot = resolve(args[at + 1]);
  const key = ({ hanzi, pinyin }: Reading) =>
    `${hanzi}|${normalizePinyin(pinyin).replace(/ /gu, '')}`;
  const recorded = new Set(
    TEXTBOOK_GRADES.flatMap((grade) => {
      const overlay = textbookOverlay(seeddataRoot, grade, existsSync);
      return readTextbookAudioLessons(
        seeddataRoot,
        grade,
        overlay && resolve(root, overlay),
      ).lessons.flatMap((book) => book.words.map(key));
    }),
  );
  const missing = readdirSync(join(root, 'content/pilot/hsk1'))
    .filter((name) => /^lesson-\d{2}\.json$/u.test(name))
    .sort()
    .flatMap((name) =>
      read<{ words: Reading[] }>(`content/pilot/hsk1/${name}`).words.map(
        (word, index) => ({
          word,
          sourceKey: `hsk1:l${name.slice(7, 9)}:w${pad(index + 1)}`,
        }),
      ),
    )
    .filter(
      ({ word, sourceKey }) =>
        !recorded.has(key(word)) && !REJECTED.has(sourceKey),
    );
  write(
    'kokoro-hsk1-words',
    'HSK30_TTS_KOKORO_HSK1_WORDS',
    `Audio Kokoro từ vựng HSK1 chưa có bản thu, giọng ${FEMALE.name} (${FEMALE.id}) và giọng nữ ${SECOND_VOICE.id}`,
    missing.map(({ word, sourceKey }) => ({
      sourceKey,
      ...turn(
        THIRD_VOICE.get(sourceKey) ??
          (REREAD.has(sourceKey) ? SECOND_VOICE : FEMALE),
        word,
      ),
    })),
  );
}
