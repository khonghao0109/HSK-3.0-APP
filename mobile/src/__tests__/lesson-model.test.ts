import { lessonUnits, type UnitsInput } from '../learn/lesson-units';
import { audioParagraphs, speakerInitial, speakerTones, topicBlocks, unitBlocks } from '../learn/topic-blocks';

describe('topicBlocks maps Topic.content to views (M7.7b Pha 2a)', () => {
  it('keeps text, dialogue and grammar points, trims, and reads audio by media id only', () => {
    const blocks = topicBlocks([
      { type: 'text', value: '  今天很好。 ', audio: { mediaId: 7, url: 'x' } },
      { type: 'text', value: '我们去吧。' },
      {
        type: 'dialogue',
        audio: { mediaId: 9 },
        lines: [{ speaker: 'An', hanzi: '你好', pinyin: 'nǐ hǎo', vi: 'Xin chào' }],
      },
      {
        type: 'grammar_point',
        title: 'Hỏi với 几',
        explanation: 'Dùng 几 để hỏi số lượng nhỏ.',
        formula: [{ role: 'key', zh: '几', vi: 'Từ hỏi' }],
        examples: [{ hanzi: '你家有几口人？', pinyin: 'Nǐ jiā yǒu jǐ kǒu rén?', vi: 'Nhà bạn có mấy người?', highlight: '几' }],
      },
    ]);
    expect(blocks).toEqual([
      { kind: 'text', value: '今天很好。', audio: { mediaId: 7 } },
      { kind: 'text', value: '我们去吧。' },
      { kind: 'dialogue', audio: { mediaId: 9 }, lines: [{ speaker: 'An', hanzi: '你好', pinyin: 'nǐ hǎo', vi: 'Xin chào' }] },
      {
        kind: 'grammar_point',
        title: 'Hỏi với 几',
        explanation: 'Dùng 几 để hỏi số lượng nhỏ.',
        formula: [{ role: 'key', zh: '几', vi: 'Từ hỏi' }],
        examples: [{ hanzi: '你家有几口人？', pinyin: 'Nǐ jiā yǒu jǐ kǒu rén?', vi: 'Nhà bạn có mấy người?', highlight: '几' }],
      },
    ]);
  });

  it('skips unknown, malformed and half-filled blocks instead of crashing or showing raw data', () => {
    expect(
      topicBlocks([
        null,
        'text',
        { type: 'video', value: 'x' },
        { type: 'text', value: '   ' },
        { type: 'text', value: 'a', audio: { mediaId: -1 } },
        { type: 'dialogue', lines: [{ speaker: 'An', hanzi: '你好' }] },
        { type: 'grammar_point', title: 'x', explanation: 'y', formula: [], examples: [] },
      ]),
    ).toEqual([{ kind: 'text', value: 'a' }]);
    expect(topicBlocks({ blocks: [] })).toEqual([]);
  });

  it('drops a highlight that is not in the sentence', () => {
    const [point] = topicBlocks([
      {
        type: 'grammar_point',
        title: 't',
        explanation: 'e',
        formula: [{ role: 'other', zh: '了', vi: 'x' }],
        examples: [{ hanzi: '好了', pinyin: 'hǎo le', vi: 'xong', highlight: '吗' }],
      },
    ]);
    expect(point).toMatchObject({ examples: [{ highlight: null }] });
  });

  it('gives each unit type its own blocks: grammar points for Ngữ pháp, text and dialogue for Bài khoá', () => {
    const content = [
      { type: 'text', value: 'Đoạn' },
      { type: 'grammar_point', title: 't', explanation: 'e', formula: [{ role: 'key', zh: '几', vi: 'v' }], examples: [{ hanzi: '几', pinyin: 'jǐ', vi: 'v' }] },
      { type: 'dialogue', lines: [{ speaker: 'An', hanzi: '你', pinyin: 'nǐ', vi: 'bạn' }] },
    ];
    expect(unitBlocks('grammar', content).map((b) => b.kind)).toEqual(['grammar_point']);
    expect(unitBlocks('key_text', content).map((b) => b.kind)).toEqual(['text', 'dialogue']);
  });

  it('numbers paragraph audio only when a key text has several (Q366)', () => {
    const one = topicBlocks([{ type: 'text', value: 'a', audio: { mediaId: 1 } }, { type: 'text', value: 'b' }]);
    expect(audioParagraphs(one)).toEqual(new Map([[0, null]]));
    const two = topicBlocks([
      { type: 'text', value: 'a', audio: { mediaId: 1 } },
      { type: 'text', value: 'b' },
      { type: 'text', value: 'c', audio: { mediaId: 2 } },
    ]);
    expect(audioParagraphs(two)).toEqual(new Map([[0, 1], [2, 2]]));
  });

  it('shows speakers as initials with alternating tones by first appearance', () => {
    expect(speakerInitial(' đức ')).toBe('Đ');
    expect([...speakerTones(['An', 'Bình', 'An'])]).toEqual([['An', 'a'], ['Bình', 'b']]);
  });
});

const topic = (id: number, type: string, status: 'not_started' | 'learning' | 'done' = 'not_started', extra: Partial<UnitsInput['topics'][number]> = {}) => ({
  id,
  title: `Topic ${id}`,
  subtitle: null,
  type,
  orderIndex: id,
  content: [],
  progress: { status, completionPercent: status === 'done' ? 100 : 40 },
  exercises: [],
  ...extra,
});

describe('lessonUnits lists the "Đơn vị học" rows like the web (lesson-units.html)', () => {
  it('numbers vocabulary units, previews their words, and names grammar and key text units', () => {
    const units = lessonUnits(
      {
        topics: [topic(1, 'vocabulary', 'done'), topic(2, 'vocabulary', 'learning'), topic(3, 'grammar'), topic(4, 'key_text'), topic(5, 'ai_speaking')],
        standaloneExercises: [],
        words: [
          { hanzi: '爸爸', topicId: 1 },
          { hanzi: '妈妈', topicId: 1 },
          { hanzi: '家', topicId: 2 },
        ],
      },
      false,
    );
    expect(units.map((u) => [u.title, u.meta, u.done, u.percent])).toEqual([
      ['Từ vựng 1', '爸爸 · 妈妈', true, 100],
      ['Từ vựng 2', '家', false, 40],
      ['Ngữ pháp', 'Topic 3', false, 40],
      ['Bài khoá', 'Topic 4', false, 40],
    ]);
  });

  it('shows no Bài khoá when the activity hides the key text (keyTextVisible off, Q363)', () => {
    // The backend drops key_text topics; nothing on mobile may bring one back.
    const units = lessonUnits({ topics: [topic(1, 'vocabulary'), topic(3, 'grammar')], standaloneExercises: [], words: [] }, false);
    expect(units.some((u) => u.kind === 'key_text')).toBe(false);
  });

  it('merges every exercise into one Kiểm tra, locked until the units above are done', () => {
    const withExercises = { exercises: [{ latestAttempt: null }] };
    const waiting = lessonUnits({ topics: [topic(1, 'vocabulary'), topic(2, 'grammar', 'not_started', withExercises)], standaloneExercises: [{ latestAttempt: null }], words: [] }, false);
    expect(waiting.at(-1)).toMatchObject({ kind: 'quiz', title: 'Kiểm tra', meta: 'Mở khi xong các đơn vị trên', locked: true });

    const open = lessonUnits({ topics: [topic(1, 'vocabulary', 'done'), topic(2, 'grammar', 'done', withExercises)], standaloneExercises: [], words: [] }, false);
    expect(open.at(-1)).toMatchObject({ kind: 'quiz', meta: '1 bài tập', locked: false });
    expect(lessonUnits({ topics: [topic(1, 'vocabulary')], standaloneExercises: [], words: [] }, false).some((u) => u.kind === 'quiz')).toBe(false);
  });

  it('locks every unit of a locked lesson', () => {
    const units = lessonUnits({ topics: [topic(1, 'vocabulary', 'done')], standaloneExercises: [], words: [] }, true);
    expect(units[0]).toMatchObject({ locked: true, done: false });
  });
});
