import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  AUDIO_MAX_BYTES,
  checkAudioBytes,
  findDialogueBlock,
  findParagraphBlock,
  paragraphNeighbours,
  KEY_TEXT_AUDIO_MAX_BYTES,
  resolveAudioPath,
  shouldAttachAudio,
  verifyKeyTextAudioFixes,
} from './textbook-audio';
import { TextbookSeeddataError } from './textbook-seeddata.converter';

describe('textbook audio (M2.13c)', () => {
  let root: string;
  let outside: string;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'hsk-audio-root-'));
    outside = mkdtempSync(join(tmpdir(), 'hsk-audio-outside-'));
    mkdirSync(join(root, 'vocab', 'audio'), { recursive: true });
    writeFileSync(join(root, 'vocab', 'audio', 'a.mp3'), 'x');
    writeFileSync(join(outside, 'secret.mp3'), 'x');
    writeFileSync(
      join(root, 'vocab', 'audio', 'big.mp3'),
      Buffer.alloc(AUDIO_MAX_BYTES + 1),
    );
    writeFileSync(
      join(root, 'vocab', 'audio', 'huge.mp3'),
      Buffer.alloc(KEY_TEXT_AUDIO_MAX_BYTES + 1),
    );
    symlinkSync(
      join(outside, 'secret.mp3'),
      join(root, 'vocab', 'audio', 'link.mp3'),
    );
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  describe('resolveAudioPath', () => {
    it('resolves a ref inside the seeddata root', () => {
      expect(
        resolveAudioPath(root, join(root, 'vocab'), 'audio/a.mp3'),
      ).toEqual({
        ok: true,
        path: join(realpathSync(root), 'vocab', 'audio', 'a.mp3'),
      });
    });

    it.each([
      ['a parent traversal', '../../etc/passwd.mp3'],
      ['an absolute path', '/etc/passwd.mp3'],
      ['a symlink leaving the root', 'audio/link.mp3'],
    ])('refuses %s', (_label, ref) => {
      expect(resolveAudioPath(root, join(root, 'vocab'), ref)).toEqual({
        ok: false,
        code: 'audio_path_outside_root',
      });
    });

    it('reports a missing file', () => {
      expect(
        resolveAudioPath(root, join(root, 'vocab'), 'audio/none.mp3'),
      ).toEqual({ ok: false, code: 'audio_missing' });
    });

    it('refuses an oversized file before reading it', () => {
      expect(
        resolveAudioPath(root, join(root, 'vocab'), 'audio/big.mp3'),
      ).toEqual({ ok: false, code: 'audio_too_large' });
    });

    it('lets a key text file over 2 MiB up to 4 MiB through, not a vocabulary one (M2.13g)', () => {
      const vocab = join(root, 'vocab');
      expect(
        resolveAudioPath(
          root,
          vocab,
          'audio/big.mp3',
          KEY_TEXT_AUDIO_MAX_BYTES,
        ),
      ).toMatchObject({ ok: true });
      expect(
        resolveAudioPath(
          root,
          vocab,
          'audio/huge.mp3',
          KEY_TEXT_AUDIO_MAX_BYTES,
        ),
      ).toEqual({ ok: false, code: 'audio_too_large' });
      const mid = Buffer.concat([
        Buffer.from('ID3'),
        Buffer.alloc(AUDIO_MAX_BYTES),
      ]);
      expect(checkAudioBytes(mid, KEY_TEXT_AUDIO_MAX_BYTES)).toBeNull();
      expect(checkAudioBytes(mid)).toBe('audio_too_large');
      expect(
        checkAudioBytes(
          Buffer.concat([
            Buffer.from('ID3'),
            Buffer.alloc(KEY_TEXT_AUDIO_MAX_BYTES),
          ]),
          KEY_TEXT_AUDIO_MAX_BYTES,
        ),
      ).toBe('audio_too_large');
    });

    it('refuses a non-mp3 extension', () => {
      expect(
        resolveAudioPath(root, join(root, 'vocab'), 'audio/a.wav'),
      ).toEqual({ ok: false, code: 'audio_not_mp3' });
    });
  });

  describe('verifyKeyTextAudioFixes (Q367)', () => {
    const sha = createHash('sha256').update('x').digest('hex');
    const lessons = (audioRef: string, audioSha256?: string) => [
      {
        fileName: 'lesson-08.json',
        keyTexts: [
          {
            dialogue: false,
            paragraph: true,
            audioRef,
            ...(audioSha256 === undefined ? {} : { audioSha256 }),
            hanzi: ['一'],
            lineAudioRefs: 0,
          },
        ],
      },
    ];
    const issuesOf = (run: () => void): string[] => {
      try {
        run();
      } catch (error) {
        if (error instanceof TextbookSeeddataError) {
          return error.issues.map(
            (issue) => `${issue.code} ${issue.path} ${issue.detail ?? ''}`,
          );
        }
        throw error;
      }
      return [];
    };

    it('accepts a replacement file inside the root whose sha256 matches', () => {
      expect(
        issuesOf(() =>
          verifyKeyTextAudioFixes(
            root,
            join(root, 'vocab'),
            lessons('audio/a.mp3', sha),
          ),
        ),
      ).toEqual([]);
    });

    it('ignores key texts the overlay did not fix', () => {
      expect(
        issuesOf(() =>
          verifyKeyTextAudioFixes(
            root,
            join(root, 'vocab'),
            lessons('audio/none.mp3'),
          ),
        ),
      ).toEqual([]);
    });

    it('refuses a replacement file with another sha256', () => {
      expect(
        issuesOf(() =>
          verifyKeyTextAudioFixes(
            root,
            join(root, 'vocab'),
            lessons('audio/a.mp3', 'b'.repeat(64)),
          ),
        ),
      ).toEqual(['overlay_hash_mismatch lesson-08.json keyTexts[0] ']);
    });

    it.each([
      [
        'a symlink leaving the root',
        'audio/link.mp3',
        'audio_path_outside_root',
      ],
      ['a parent traversal', '../../etc/passwd.mp3', 'audio_path_outside_root'],
      ['a missing file', 'audio/none.mp3', 'audio_missing'],
    ])('refuses %s', (_label, ref, code) => {
      expect(
        issuesOf(() =>
          verifyKeyTextAudioFixes(root, join(root, 'vocab'), lessons(ref, sha)),
        ),
      ).toEqual([`overlay_invalid lesson-08.json keyTexts[0] ${code}`]);
    });
  });

  describe('checkAudioBytes', () => {
    it('accepts an ID3 or MPEG frame-sync mp3', () => {
      expect(checkAudioBytes(Buffer.from('ID3\u0004rest'))).toBeNull();
      expect(checkAudioBytes(Buffer.from([0xff, 0xfb, 0x90, 0x00]))).toBeNull();
    });

    it.each<[string, Buffer, string]>([
      ['an empty file', Buffer.alloc(0), 'audio_empty'],
      ['a non-mp3 file', Buffer.from('RIFF0000WAVE'), 'audio_not_mp3'],
      [
        'a file over the limit',
        Buffer.concat([Buffer.from('ID3'), Buffer.alloc(AUDIO_MAX_BYTES)]),
        'audio_too_large',
      ],
    ])('refuses %s', (_label, bytes, code) => {
      expect(checkAudioBytes(bytes)).toBe(code);
    });
  });

  describe('shouldAttachAudio', () => {
    it('attaches only to a live Word without audio', () => {
      expect(shouldAttachAudio({ audioId: null, deletedAt: null })).toBe(true);
      expect(shouldAttachAudio({ audioId: 7, deletedAt: null })).toBe(false);
      expect(
        shouldAttachAudio({ audioId: null, deletedAt: new Date('2026-11-24') }),
      ).toBe(false);
    });
  });
  describe('findDialogueBlock (M2.13d)', () => {
    const lines = (hanzi: string[]) =>
      hanzi.map((value) => ({
        speaker: 'A',
        hanzi: value,
        pinyin: 'p',
        vi: 'v',
      }));
    const content = [
      { type: 'text', value: '你好' },
      { type: 'dialogue', lines: lines(['你好', '再见']) },
      { type: 'dialogue', lines: lines(['谢谢']) },
    ];

    it('finds the dialogue whose lines are exactly the key text', () => {
      expect(findDialogueBlock(content, ['谢谢'])).toBe(2);
      expect(findDialogueBlock(content, ['你好', '再见'])).toBe(1);
    });

    it('refuses a partial, reordered or ambiguous match', () => {
      expect(findDialogueBlock(content, ['你好'])).toBe(-1);
      expect(findDialogueBlock(content, ['再见', '你好'])).toBe(-1);
      expect(findDialogueBlock([...content, content[2]], ['谢谢'])).toBe(-1);
      expect(findDialogueBlock({ legacy: true }, ['谢谢'])).toBe(-1);
    });

    it('finds a text that a narration line splits into two dialogues', () => {
      const split = [
        { type: 'dialogue', lines: lines(['你好']) },
        { type: 'text', value: '(老师打印。)\np\nv' },
        { type: 'dialogue', lines: lines(['再见', '谢谢']) },
        { type: 'dialogue', lines: lines(['好']) },
      ];
      expect(findDialogueBlock(split, ['你好', '再见', '谢谢'])).toBe(0);
      expect(findDialogueBlock(split, ['你好', '再见'])).toBe(-1);
      // Two texts next to each other are never joined.
      expect(findDialogueBlock(split, ['再见', '谢谢', '好'])).toBe(-1);
    });
  });
  describe('findParagraphBlock (M2.13g, Q366)', () => {
    const text = (hanzi: string) => ({
      type: 'text',
      value: `${hanzi}\npinyin\nnghĩa`,
    });
    const dialogue = {
      type: 'dialogue',
      lines: [{ speaker: 'A', hanzi: '你好', pinyin: 'p', vi: 'v' }],
    };

    it('finds the first block of the one run of text blocks equal to the paragraph', () => {
      const content = [
        dialogue,
        text('第一句。'),
        text('第二句。'),
        text('别的'),
      ];
      expect(
        findParagraphBlock(content, ['第一句。', '第二句。', '别的']),
      ).toBe(1);
    });

    it('matches only a whole run of text blocks, never part of one', () => {
      const run = [text('第一句。'), text('第二句。'), text('别的')];
      expect(findParagraphBlock(run, ['第二句。', '别的'])).toBe(-1);
      expect(findParagraphBlock(run, ['第一句。', '第二句。'])).toBe(-1);
      // CMS added a line before the seeddata paragraph [A, B].
      expect(
        findParagraphBlock([text('Z'), text('A'), text('B')], ['A', 'B']),
      ).toBe(-1);
    });

    it('finds each of two adjacent seeddata paragraphs inside their one whole run', () => {
      const content = [dialogue, text('甲'), text('乙'), text('丙')];
      // Paragraph 1 is [甲], paragraph 2 is [乙, 丙].
      expect(findParagraphBlock(content, ['甲'], { after: ['乙', '丙'] })).toBe(
        1,
      );
      expect(
        findParagraphBlock(content, ['乙', '丙'], { before: ['甲'] }),
      ).toBe(2);
      // A CMS line added to the run still breaks it.
      expect(
        findParagraphBlock([...content, text('Z')], ['甲'], {
          after: ['乙', '丙'],
        }),
      ).toBe(-1);
    });

    it('takes the neighbours of a key text from the adjacent key texts emitted as text blocks only', () => {
      const texts = [
        { dialogue: false, hanzi: ['甲'] },
        { dialogue: true, hanzi: ['对话'] },
        { dialogue: false, hanzi: ['乙'] },
        { dialogue: false, hanzi: ['丙', '丁'] },
      ];
      // The third is a dialogue without speakers: text blocks too.
      expect(paragraphNeighbours(texts, 0)).toEqual({ before: [], after: [] });
      expect(paragraphNeighbours(texts, 2)).toEqual({
        before: [],
        after: ['丙', '丁'],
      });
      expect(paragraphNeighbours(texts, 3)).toEqual({
        before: ['乙'],
        after: [],
      });
    });

    it('does not take a one-line paragraph for a narration line between dialogue turns', () => {
      expect(
        findParagraphBlock(
          [dialogue, text('他走了。'), dialogue],
          ['他走了。'],
        ),
      ).toBe(-1);
    });

    it('refuses no match, a reordered or interrupted run, and two runs', () => {
      const content = [text('甲'), text('乙')];
      expect(findParagraphBlock(content, ['乙', '甲'])).toBe(-1);
      expect(findParagraphBlock(content, ['甲', '丙'])).toBe(-1);
      expect(
        findParagraphBlock([text('甲'), dialogue, text('乙')], ['甲', '乙']),
      ).toBe(-1);
      expect(findParagraphBlock([...content, ...content], ['甲', '乙'])).toBe(
        -1,
      );
      expect(findParagraphBlock({ legacy: true }, ['甲'])).toBe(-1);
      expect(findParagraphBlock(content, [])).toBe(-1);
    });

    it('does not take a narration line inside a dialogue for a one-line paragraph that repeats it', () => {
      // The same line as narration between dialogue turns and as a paragraph.
      const content = [dialogue, text('他走了。'), dialogue, text('他走了。')];
      expect(findParagraphBlock(content, ['他走了。'])).toBe(3);
    });

    it('matches only the hanzi line, not pinyin or meaning', () => {
      expect(findParagraphBlock([{ type: 'text', value: '甲' }], ['甲'])).toBe(
        0,
      );
      expect(findParagraphBlock([text('甲')], ['pinyin'])).toBe(-1);
    });
  });
});
