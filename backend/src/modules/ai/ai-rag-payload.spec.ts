import { assembleCoachSummary } from './ai-coach-summary';
import {
  buildRagRequest,
  fitRagQuestion,
  maskPersonalData,
  RAG_QUESTION_MAX_CHARS,
  type RagQuestion,
} from './ai-rag-payload';

describe('maskPersonalData (chat-spec §6.2: one masking point)', () => {
  it('masks email addresses, also inside Vietnamese and Chinese text', () => {
    expect(
      maskPersonalData('Email của tôi là lan.nguyen+hsk@example.com nhé'),
    ).toBe('Email của tôi là [email] nhé');
    expect(maskPersonalData('我的邮箱是wang_li@mail.example.cn。')).toBe(
      '我的邮箱是[email]。',
    );
  });

  it('masks phone numbers in the usual spellings', () => {
    for (const phone of [
      '0912345678',
      '+84 912 345 678',
      '(028) 3823-4567',
      '138-0013-8000',
      '+86 138 0013 8000',
    ])
      expect(maskPersonalData(`gọi ${phone} nhé`)).toBe('gọi [phone] nhé');
    expect(maskPersonalData('电话13800138000。')).toBe('电话[phone]。');
  });

  it('masks long and grouped numbers completely, whatever the separators', () => {
    expect(maskPersonalData('thẻ 4111111111111111 nhé')).toBe(
      'thẻ [phone] nhé',
    );
    expect(maskPersonalData('thẻ 4111111111111111111 nhé')).toBe(
      'thẻ [phone] nhé',
    );
    expect(maskPersonalData('thẻ 4111 1111 1111 1111 nhé')).toBe(
      'thẻ [phone] nhé',
    );
    expect(maskPersonalData('gọi 0912 - 345 - 678 nhé')).toBe(
      'gọi [phone] nhé',
    );
    expect(maskPersonalData('gọi 0912/345_678 nhé')).toBe('gọi [phone] nhé');
    expect(maskPersonalData('gọi 0912–345–678 nhé')).toBe('gọi [phone] nhé');
    expect(maskPersonalData('电话０９１２３４５６７８。')).toBe(
      '电话[phone]。',
    );
  });

  it('masks emails with a full-width @ and with non-ASCII letters', () => {
    expect(maskPersonalData('thư lan＠example.com nhé')).toBe(
      'thư [email] nhé',
    );
    expect(maskPersonalData('thư nguyễn@x.com nhé')).toBe('thư [email] nhé');
    expect(maskPersonalData('thư lan@miền.vn nhé')).toBe('thư [email] nhé');
    expect(maskPersonalData('邮箱wang@例子.中国。')).toBe('邮箱[email]。');
    // Chinese right after an ASCII address is the learner's sentence.
    expect(maskPersonalData('wang@mail.example.cn是我的邮箱')).toBe(
      '[email]是我的邮箱',
    );
  });

  it('leaves study content alone', () => {
    for (const text of [
      '2026年12月7日',
      '2026-12-07',
      '2026/12/07',
      'HSK 3 có 2245 từ',
      'Năm 2026 tôi thi HSK 3.',
      '一共 1500 块',
      'Giá 12.500.000 đồng',
      '12345678',
      '我今年25岁，住在河内。',
      'Tôi học tiếng Trung được 3 tháng rồi.',
      '你好 @ 老师',
      '“你好！”，他说：「谢谢」。',
    ])
      expect(maskPersonalData(text)).toBe(text);
  });

  it('leaves dates, counting, amounts and decimals alone', () => {
    for (const text of [
      'hẹn 2026-12-07 10:30 nhé',
      'đọc số 1 2 3 4 5 6 7 8 9 10',
      'từ 07/12/2026 - 08/12/2026',
      'giá 1.500.000 - 2.000.000 đồng',
      'pi 3.14159265',
      'năm 2026, HSK 3, 150 từ, trang 12-15',
      'giá 500.000 - 600.000 đồng',
    ])
      expect(maskPersonalData(text)).toBe(text);
  });

  it('still masks a number next to a date or to loose digits', () => {
    expect(maskPersonalData('gọi 0912.345.678 nhé')).toBe('gọi [phone] nhé');
    expect(maskPersonalData('gọi (091) 234-5678 nhé')).toBe('gọi [phone] nhé');
    // A date beside three digits or more goes with them (fix round 2, M1).
    expect(maskPersonalData('2026-12-07 0912345678')).toBe('[phone]');
    expect(maskPersonalData('số 1 2 0912345678')).toBe('số [phone]');
    expect(maskPersonalData('gọi 0912-34-56-78 nhé')).toBe('gọi [phone] nhé');
  });
});

describe('maskPersonalData: phone numbers beside other numbers', () => {
  it.each([
    ['0912 345 678 0987 654 321', '[phone]'],
    ['0912 345 678 / 0987 654 321', '[phone]'],
    ['0912 345 678 - 0987 654 321', '[phone]'],
    ['lớp 3 0912 345 678', 'lớp 3 [phone]'],
    ['bài 5 - 0912 345 678', 'bài 5 - [phone]'],
    ['84 912 345 678', '[phone]'],
    ['84.912.345.678', '[phone]'],
    ['８４ ９１２ ３４５ ６７８', '[phone]'],
  ])('masks %s', (text, masked) => {
    expect(maskPersonalData(text)).toBe(masked);
  });

  it.each([
    'e = 2.718281828',
    'pi 3.14159265',
    'hẹn 2026-12-07 10:30 nhé',
    'đọc số 1 2 3 4 5 6 7 8 9 10',
    'giá 1.500.000 - 2.000.000 đồng',
  ])('leaves %s alone', (text) => {
    expect(maskPersonalData(text)).toBe(text);
  });
});

describe('maskPersonalData: review of 07/12 (leaks, amounts, speed)', () => {
  it.each([
    ['1. 138 0013 8000', '1. [phone]'],
    ['2) 138-0013-8000', '2) [phone]'],
    ['房间5 138 0013 8000', '房间5 [phone]'],
    ['tầng 5 138 0013 8000', 'tầng 5 [phone]'],
    ['1. 4111 1111 1111 1111', '1. [phone]'],
    ['thẻ 2 4111 1111 1111 1111', 'thẻ 2 [phone]'],
    ['lớp 3 912 345 678', 'lớp 3 [phone]'],
  ])('L1 masks the number after a loose one: %s', (text, masked) => {
    expect(maskPersonalData(text)).toBe(masked);
  });

  it.each(['lan＠gmail．com', 'lan@example．com', 'lan@example。com'])(
    'L2 masks an email typed with a full-width dot: %s',
    (text) => {
      expect(maskPersonalData(text)).toBe('[email]');
    },
  );

  it.each([
    '０９１２－３４５－６７８',
    '（０２８）３８２３ ４５６７',
    '0912．345．678',
    '0912／345／678',
    '0912—345—678',
    '0912‑345‑678',
  ])('L2 masks a phone typed with full-width separators: %s', (text) => {
    expect(maskPersonalData(text)).toBe('[phone]');
  });

  it.each([
    ['6222 0212 3456 7890 123', '[phone]'],
    ['1903 5678 0012 345 678', '[phone]'],
    ['STK 1903 5678 9012 3', 'STK [phone]'],
  ])('L4 masks the whole account number: %s', (text, masked) => {
    expect(maskPersonalData(text)).toBe(masked);
  });

  it.each([
    '99.000-120.000',
    '99.000 – 120.000',
    '1.500.000-2.000.000',
    'giá 250.000 300.000',
    '1.000.000.000.000',
  ])('O1 leaves the amount whole: %s', (text) => {
    expect(maskPersonalData(text)).toBe(text);
  });

  it.each([
    'giá 1234567.89 đồng',
    'từ vựng 500 1272 2245 3245 4316 5456',
    'HSK1-HSK6: 150 300 600 1200 2500 5000',
  ])('leaves a decimal and the HSK word counts alone: %s', (text) => {
    expect(maskPersonalData(text)).toBe(text);
  });

  it.each([
    '(1) 2024 (2) 2025',
    '(1) 12 (2) 15 (3) 18 (4) 20',
    '(1) 2 (3) 4 (5) 6 (7) 8 (9)',
  ])('O2 leaves numbered answers alone: %s', (text) => {
    expect(maskPersonalData(text)).toBe(text);
  });

  // 128 kB, four times the longest line rag-api may send. Linear takes a few
  // milliseconds; scanning again from every character (quadratic) took 1.5 s
  // for 32 kB and would take over 20 s here, so two seconds cannot flake on a
  // loaded machine and still fails on quadratic behaviour.
  it.each([
    ['letters', 'a'.repeat(131072)],
    ['combining marks', 'á'.repeat(65536)],
  ])('P1 reads one unbroken 128 kB token of %s in linear time', (_, text) => {
    const started = performance.now();
    expect(maskPersonalData(text)).toBe(text);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('maskPersonalData: review of M7.4c4 (glued dates, spelled digits)', () => {
  it.each([
    ['024-2242-12-34', '[phone]'],
    ['gọi 090-1234-56-78', 'gọi [phone]'],
    ['138-1990-03-07', '[phone]'],
    ['110101-1990-03-07-1234', '[phone]'],
    ['2026-12-07 138-1990-03-07', '[phone]'],
  ])('X2a masks a number with a date-shaped middle: %s', (text, masked) => {
    expect(maskPersonalData(text)).toBe(masked);
  });

  it.each([
    '1 3 8 0 0 1 3 8 0 0 0',
    '1-3-8-0-0-1-3-8-0-0-0',
    '13 8 0 0 1 3 8 0 0 0',
  ])('X2b masks a number spelled digit by digit: %s', (text) => {
    expect(maskPersonalData(text)).toBe('[phone]');
  });

  it.each([
    '2026-12-07',
    'hẹn 2026-12-07 10:30 nhé',
    'từ 07/12/2026-08/12/2026',
    'đọc số 1 2 3 4 5 6 7 8 9 10',
    '1 2 3 4 5 6 7 8 9 10 11 12',
  ])('X2 leaves a date and counting alone: %s', (text) => {
    expect(maskPersonalData(text)).toBe(text);
  });
});

describe('maskPersonalData: fix round 2 (dates inside numbers, spelled digits)', () => {
  it.each([
    ['024 2242-12-34', '[phone]'],
    ['gọi 090 1234-56-78', 'gọi [phone]'],
    ['024 2242-12-30', '[phone]'],
    ['090.1234-12-07', '[phone]'],
    ['(024)2242-12-34', '[phone]'],
    ['024/2242-12-34', '[phone]'],
    ['84 24 2242-12-34', '[phone]'],
    ['110101 1990-03-07 1234', '[phone]'],
    ['138 1990-03-07 1234', '[phone]'],
    ['138–1990–03–07', '[phone]'],
    ['024-2242-12-34', '[phone]'],
    ['138-1990-03-07', '[phone]'],
    ['110101-1990-03-07-1234', '[phone]'],
    // Accepted: a date beside a number of three digits is masked with it.
    ['trang 100 2026-12-07', 'trang [phone]'],
  ])(
    'M1 masks a number with a date inside or beside it: %s',
    (text, masked) => {
      expect(maskPersonalData(text)).toBe(masked);
    },
  );

  it.each([
    '2026-12-07',
    'hẹn 2026-12-07 10:30 nhé',
    'từ 07/12/2026 - 08/12/2026',
    '2026-12-07-2026-12-31',
    '2026-12-07–2026-12-31',
    '2026-12-07-10:30',
    'ngày 2026-12-07-08',
    'sinh ngày 1990-03-07',
    '12月7日',
    '2026年12月7日',
  ])('M1 leaves dates and what is small beside them alone: %s', (text) => {
    expect(maskPersonalData(text)).toBe(text);
  });
});

describe('maskPersonalData: fix round 2, spelled digits after a group', () => {
  it.each(['138 0 0 1 3 8 0 0 0', '13 80 0 1 3 8 0 0 0'])(
    'M2 masks a number spelled digit by digit after its first groups: %s',
    (text) => {
      expect(maskPersonalData(text)).toBe('[phone]');
    },
  );

  it.each(['đọc số 1 2 3 4 5 6 7 8 9 10', '1 2 3 4 5 6 7 8 9 10 11 12'])(
    'M2 leaves counting alone: %s',
    (text) => {
      expect(maskPersonalData(text)).toBe(text);
    },
  );
});

describe('maskPersonalData: fix round 3 (cards, two mobiles, more dates)', () => {
  it.each([
    ['4111 1111 1111 1111 12/27', '[phone]'],
    ['4111 1111 1111 1111 12/27 123', '[phone]'],
    ['thẻ 4111 1111 1111 1111 2027', 'thẻ [phone]'],
    ['5500 0000 0000 0004 08/28', '[phone]'],
    ['mã 123 4111 1111 1111 1111 12/27 123', 'mã 123 [phone]'],
    // Accepted: a list of four-digit numbers that starts like a card.
    ['3000 3500 4000 4500 5000', '[phone]'],
  ])('L1 masks a card number followed by more digits: %s', (text, masked) => {
    expect(maskPersonalData(text)).toBe(masked);
  });

  it.each([
    ['139 1234 5678 138 1234 5678', '[phone]'],
    ['139 1234 5678 / 138 1234 5678', '[phone]'],
    ['138 0013 8000 139 1234 5678', '[phone]'],
    ['1. 139 1234 5678 138 1234 5678', '1. [phone]'],
    ['100 139 1234 5678 138 1234 5678', '100 [phone]'],
  ])('L2 masks two Chinese mobiles side by side: %s', (text, masked) => {
    expect(maskPersonalData(text)).toBe(masked);
  });

  it.each([
    'hẹn 07-12-2026 10:30 nhé',
    '07.12.2026 10:30',
    '07-12-2026 - 08-12-2026',
  ])('D1 leaves day-month-year with dashes or dots alone: %s', (text) => {
    expect(maskPersonalData(text)).toBe(text);
  });

  it.each([
    ['0912-12-1990', '[phone]'],
    ['024 07-12-2026', '[phone]'],
    ['09/12 345 678', '[phone]'],
  ])(
    'D1 D2 still masks a number that looks like a date: %s',
    (text, masked) => {
      expect(maskPersonalData(text)).toBe(masked);
    },
  );

  it.each(['từ 01/12 - 07/12/2026', '1/12 - 7/12/2026', '01/12-07/12/2026'])(
    'D2 leaves a range that gives the year once alone: %s',
    (text) => {
      expect(maskPersonalData(text)).toBe(text);
    },
  );

  it.each(['đếm 0 1 2 3 4 5 6 7 8 9', '0 1 2 3 4 5 6 7 8 9 10'])(
    'D3 leaves counting from zero alone: %s',
    (text) => {
      expect(maskPersonalData(text)).toBe(text);
    },
  );

  it('D3 still masks digits from zero that do not count up', () => {
    expect(maskPersonalData('0 9 1 2 3 4 5 6 7 8')).toBe('[phone]');
  });

  it.each(['HSK 3 07/12/2026 13:30', 'bài 12 2026-12-07 10:30'])(
    'D4 leaves a date with up to two digits on each side alone: %s',
    (text) => {
      expect(maskPersonalData(text)).toBe(text);
    },
  );

  it.each([
    ['024 2242-12-30', '[phone]'],
    ['138 1990-03-07 1234', '[phone]'],
    ['110101 1990-03-07 1234', '[phone]'],
    ['2026-12-07 0912345678', '[phone]'],
    ['2026-12-07 12 2026-12-08', '[phone]'],
  ])('D4 still masks digits beside or between dates: %s', (text, masked) => {
    expect(maskPersonalData(text)).toBe(masked);
  });
});

describe('buildRagRequest (chat-spec §6.2 allowlist)', () => {
  const input = {
    mode: 'roleplay' as const,
    level: 'HSK1',
    message: 'Gửi tới a@example.com',
    history: [
      { role: 'user' as const, text: 'Số tôi là 0912345678' },
      { role: 'model' as const, text: '好的' },
    ],
    scenario: 'Gọi món, liên hệ b@example.com',
  };

  it('masks the message, the history and the scenario', () => {
    const payload = buildRagRequest(input);
    expect(payload).toEqual({
      turnId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      mode: 'roleplay',
      level: 'HSK1',
      message: 'Gửi tới [email]',
      history: [
        { role: 'user', text: 'Số tôi là [phone]' },
        { role: 'model', text: '好的' },
      ],
      scenario: 'Gọi món, liên hệ [email]',
    });
  });

  it('copies only the allowlisted keys and makes a new turnId every time', () => {
    const noisy = {
      ...input,
      scenario: undefined,
      userId: 7,
      history: [{ role: 'user' as const, text: 'a', id: 9, conversationId: 3 }],
    };
    const payload = buildRagRequest(noisy);
    expect(Object.keys(payload).sort()).toEqual([
      'history',
      'level',
      'message',
      'mode',
      'turnId',
    ]);
    expect(payload.history).toEqual([{ role: 'user', text: 'a' }]);
    expect(buildRagRequest(noisy).turnId).not.toBe(payload.turnId);
  });

  it('cuts a history text to the 2,000 characters rag-api accepts, after masking', () => {
    // 1,995 characters, then an address the mask makes two characters longer.
    const long = `${'好'.repeat(1995)}a@b.c${'尾'.repeat(50)}`;
    const [turn, emoji] = buildRagRequest({
      ...input,
      history: [
        { role: 'model', text: long },
        { role: 'model', text: `${'好'.repeat(1999)}😀` },
      ],
    }).history;
    expect(turn.text).toBe(`${'好'.repeat(1995)}[emai`);
    // Never half of a surrogate pair.
    expect(emoji.text).toBe('好'.repeat(1999));
  });
});

describe('buildRagRequest: extraSources (chat-spec §3.1, §6.2)', () => {
  const base = { level: 'HSK1', message: '喜欢 là gì', history: [] };
  const source = (id: number, extra: object = {}) => ({
    key: `word:${String(id)}`,
    title: `字${String(id)}`,
    text: `字${String(id)}\nnghĩa`,
    ...extra,
  });
  const question = {
    source: 'exam' as const,
    type: 'mcq',
    content: '他去哪儿了？',
    learnerAnswer: null,
    correctAnswer: '北京',
    hasUnseenMedia: false,
  };

  it('sends key, title and text only, unmasked, on assistant and explain turns', () => {
    // Published dictionary text: a number in it is content, not personal data.
    const noisy = source(7, {
      text: '电话 0912345678',
      wordId: 7,
      level: 'HSK1',
      userId: 3,
    });
    expect(
      buildRagRequest({ ...base, mode: 'assistant', extraSources: [noisy] })
        .extraSources,
    ).toEqual([{ key: 'word:7', title: '字7', text: '电话 0912345678' }]);
    expect(
      buildRagRequest({
        ...base,
        mode: 'explain',
        question,
        extraSources: [source(8)],
      }).extraSources,
    ).toEqual([{ key: 'word:8', title: '字8', text: '字8\nnghĩa' }]);
  });

  it('has no extraSources key on roleplay and coach turns, or without a source', () => {
    for (const mode of ['roleplay', 'coach'] as const)
      expect(
        Object.keys(
          buildRagRequest({ ...base, mode, extraSources: [source(7)] }),
        ),
      ).not.toContain('extraSources');
    expect(
      Object.keys(
        buildRagRequest({ ...base, mode: 'assistant', extraSources: [] }),
      ),
    ).not.toContain('extraSources');
  });

  it('keeps five sources, cuts to the sizes rag-api accepts and drops what it would refuse', () => {
    const sent = buildRagRequest({
      ...base,
      mode: 'assistant',
      extraSources: [
        source(1, { title: `${'题'.repeat(199)}😀`, text: '文'.repeat(2001) }),
        source(2, { title: '' }),
        source(3, { text: '' }),
        { ...source(4), key: 'grammar:HSK1-G001' },
        { ...source(5), key: 'word:12345678901' },
        ...[6, 7, 8, 9, 10].map((id) => source(id)),
      ],
    }).extraSources;
    expect(sent?.map(({ key }) => key)).toEqual([
      'word:1',
      'word:6',
      'word:7',
      'word:8',
      'word:9',
    ]);
    // Never half of a surrogate pair.
    expect(sent?.[0].title).toBe('题'.repeat(199));
    expect(sent?.[0].text).toBe('文'.repeat(2000));
  });
});

describe('buildRagRequest: question and summary (chat-spec §6.2, §7)', () => {
  const base = {
    level: 'HSK1',
    message: 'Vì sao sai?',
    history: [],
  };
  const mail = 'lan@example.com';
  const question: RagQuestion = {
    source: 'exam',
    type: 'fill_blank',
    skill: 'reading',
    sectionTitle: `Đọc ${mail}`,
    sectionInstruction: `Điền ${mail}`,
    groupTitle: `Phần ${mail}`,
    groupInstruction: `Đọc đoạn ${mail}`,
    passage: `请发邮件到 ${mail}。`,
    content: `邮箱是___ ${mail}`,
    options: [`A ${mail}`, 'B 0912345678'],
    learnerAnswer: mail,
    correctAnswer: `${mail} | 0912 345 678`,
    explanation: `Viết ${mail}`,
    isCorrect: false,
    hasUnseenMedia: false,
  };
  const summary = assembleCoachSummary({
    now: new Date('2026-12-07T18:00:00.000Z'),
    timezone: 'Asia/Ho_Chi_Minh',
    currentLevel: 'HSK1',
    targetLevel: 'HSK2',
    lessons: { completed: 1, inProgress: 0, lastActivityAt: null },
    exams: [],
    dueToday: 2,
    lapses: ['几'],
  });

  it('masks every string of the question and keeps only its allowlisted keys', () => {
    const noisy = { ...question, attemptId: 31, questionKey: 'q1' };
    const payload = buildRagRequest({
      ...base,
      mode: 'explain',
      question: noisy,
    });
    expect(payload.question).toEqual({
      source: 'exam',
      type: 'fill_blank',
      skill: 'reading',
      sectionTitle: 'Đọc [email]',
      sectionInstruction: 'Điền [email]',
      groupTitle: 'Phần [email]',
      groupInstruction: 'Đọc đoạn [email]',
      passage: '请发邮件到 [email]。',
      content: '邮箱是___ [email]',
      options: ['A [email]', 'B [phone]'],
      learnerAnswer: '[email]',
      correctAnswer: '[email] | [phone]',
      explanation: 'Viết [email]',
      isCorrect: false,
      hasUnseenMedia: false,
    });
    expect(payload).not.toHaveProperty('summary');
  });

  it('keeps the question under the size limit, cutting the passage first', () => {
    const payload = buildRagRequest({
      ...base,
      mode: 'explain',
      question: { ...question, passage: '文'.repeat(20_000) },
    });
    expect(JSON.stringify(payload.question).length).toBeLessThanOrEqual(
      RAG_QUESTION_MAX_CHARS,
    );
    expect(payload.question?.passage?.length).toBeGreaterThan(4000);
    expect(payload.question).toMatchObject({
      content: '邮箱是___ [email]',
      explanation: 'Viết [email]',
      options: ['A [email]', 'B [phone]'],
    });

    // Whatever else is long: the limit holds, also with characters JSON
    // escapes, and the question itself and both answers stay whole.
    const huge = '"'.repeat(9000);
    const bounded = buildRagRequest({
      ...base,
      mode: 'explain',
      question: {
        ...question,
        sectionTitle: huge,
        sectionInstruction: huge,
        groupTitle: huge,
        groupInstruction: huge,
        passage: huge,
        explanation: huge,
        options: [huge, huge],
      },
    });
    expect(JSON.stringify(bounded.question).length).toBeLessThanOrEqual(
      RAG_QUESTION_MAX_CHARS,
    );
    expect(bounded.question).toMatchObject({
      content: '邮箱是___ [email]',
      learnerAnswer: '[email]',
      correctAnswer: '[email] | [phone]',
    });
  });

  // Both parities: one of them puts the cut in the middle of a pair.
  it.each(['a', 'aa'])(
    'X3a never cuts inside a surrogate pair: the short fields survive a long emoji passage after "%s"',
    (start) => {
      const short = {
        ...question,
        passage: `${start}${'😀'.repeat(5000)}`,
        content: '他喝什么？',
        options: ['茶', '水'],
        learnerAnswer: '茶',
        correctAnswer: '水',
      };
      const fitted = fitRagQuestion(short);
      expect(JSON.stringify(fitted).length).toBeLessThanOrEqual(
        RAG_QUESTION_MAX_CHARS,
      );
      expect(fitted).toMatchObject({
        content: '他喝什么？',
        options: ['茶', '水'],
        learnerAnswer: '茶',
        correctAnswer: '水',
        explanation: 'Viết [email]',
      });
      // Whole emoji only: no half of a pair, which JSON writes as six characters.
      expect(fitted?.passage).toMatch(/^a+(?:😀)+$/u);
      expect(fitted?.passage?.length).toBeGreaterThan(5000);
    },
  );

  it('X3b gives up the options before the question or an answer', () => {
    const fitted = fitRagQuestion({
      ...question,
      options: ['文'.repeat(4000), '字'.repeat(4000)],
    });
    expect(JSON.stringify(fitted).length).toBeLessThanOrEqual(
      RAG_QUESTION_MAX_CHARS,
    );
    expect(fitted).not.toHaveProperty('options');
    expect(fitted).toMatchObject({
      content: '邮箱是___ [email]',
      learnerAnswer: '[email]',
      correctAnswer: '[email] | [phone]',
    });
  });

  it('M3 drops options that cannot fit before it cuts, so the passage keeps what fits', () => {
    const fitted = fitRagQuestion({
      ...question,
      passage: '文'.repeat(9000),
      options: ['文'.repeat(3000), '字'.repeat(3000)],
    });
    expect(JSON.stringify(fitted).length).toBeLessThanOrEqual(
      RAG_QUESTION_MAX_CHARS,
    );
    expect(fitted).not.toHaveProperty('options');
    expect(fitted?.passage?.length).toBeGreaterThan(5000);
    expect(fitted).toMatchObject({ explanation: 'Viết [email]' });
  });

  it('M4 deletes a text the cut emptied instead of sending ""', () => {
    const huge = '文'.repeat(9000);
    const fitted = fitRagQuestion({
      ...question,
      sectionTitle: huge,
      sectionInstruction: huge,
      groupTitle: huge,
      groupInstruction: huge,
      passage: huge,
      explanation: huge,
    });
    expect(JSON.stringify(fitted).length).toBeLessThanOrEqual(
      RAG_QUESTION_MAX_CHARS,
    );
    // The cut order empties five of them; the last one keeps what fits.
    expect(fitted?.sectionTitle?.length).toBeGreaterThan(5000);
    for (const key of [
      'passage',
      'explanation',
      'groupInstruction',
      'sectionInstruction',
      'groupTitle',
    ])
      expect(fitted).not.toHaveProperty(key);
    expect(fitted).toMatchObject({ options: ['A [email]', 'B [phone]'] });
  });

  it.each([
    ['quotes', '"'],
    ['backslashes', '\\'],
    ['newlines', '\n'],
  ])(
    'M4 keeps the part that fits of a passage made only of %s',
    (_, character) => {
      const fitted = fitRagQuestion({
        ...question,
        passage: character.repeat(9000),
      });
      // Two characters of JSON each: half of the room is the most that fits.
      expect(fitted?.passage).toMatch(/^(?:"|\\|\n)+$/u);
      expect(fitted?.passage?.length).toBeGreaterThan(2500);
      const size = JSON.stringify(fitted).length;
      expect(size).toBeLessThanOrEqual(RAG_QUESTION_MAX_CHARS);
      expect(size).toBeGreaterThanOrEqual(RAG_QUESTION_MAX_CHARS - 1);
      expect(fitted).toMatchObject({ explanation: 'Viết [email]' });
    },
  );

  it.each(['content', 'learnerAnswer', 'correctAnswer'] as const)(
    'X3b refuses a question whose %s alone is over the limit, instead of emptying it',
    (key) => {
      const tooLong = { ...question, [key]: '文'.repeat(7000) };
      expect(fitRagQuestion(tooLong)).toBeNull();
      expect(() =>
        buildRagRequest({ ...base, mode: 'explain', question: tooLong }),
      ).toThrow('does not fit');
    },
  );

  it('sends the summary only in coach mode, through the allowlist picker', () => {
    const noisy = { ...summary, userId: 7, email: mail };
    const coach = buildRagRequest({ ...base, mode: 'coach', summary: noisy });
    expect(coach.summary).toEqual(summary);
    expect(coach).not.toHaveProperty('question');
    for (const mode of ['assistant', 'roleplay', 'explain'] as const)
      expect(
        buildRagRequest({ ...base, mode, summary: noisy }),
      ).not.toHaveProperty('summary');
  });
});
