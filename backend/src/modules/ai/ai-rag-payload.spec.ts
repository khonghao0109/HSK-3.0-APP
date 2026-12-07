import { buildRagRequest, maskPersonalData } from './ai-rag-payload';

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
    expect(maskPersonalData('2026-12-07 0912345678')).toBe(
      '2026-12-07 [phone]',
    );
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
});
