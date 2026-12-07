/** The pure model of the exam room (M7.7c Pha E; web exam-take-model and exam-pre-submit-review-model). */
import {
  answerOf,
  draftOf,
  EMPTY_EXAM_DRAFT,
  examCounts,
  examOptions,
  flattenQuestions,
  imageAlt,
  initialQuestionIndex,
  isSupportedType,
  listeningSectionKey,
  panelCellLabel,
  questionAudio,
  questionImage,
  questionKicker,
  questionPrompt,
  reviewCellLabel,
  reviewSections,
  roomCopy,
} from '../exam/exam-model';
import { resumeLine } from '../exam/exam-list-model';
import { answerRow, examSections, group, media, question, section } from '../../test-support/exam-fixtures';

const flat = () => flattenQuestions(examSections());

describe('flattenQuestions', () => {
  it('numbers every question from 1 in paper order and keeps its section and group', () => {
    expect(flat().map((entry) => [entry.number, entry.question.key, entry.section.key, entry.group.key])).toEqual([
      [1, 'q1', 's1', 's1-g1'],
      [2, 'q2', 's1', 's1-g1'],
      [3, 'q3', 's2', 's2-g1'],
      [4, 'q4', 's2', 's2-g1'],
      [5, 'q5', 's2', 's2-g1'],
    ]);
  });

  it('gives no question for a paper without sections', () => {
    expect(flattenQuestions([])).toEqual([]);
  });
});

describe('initialQuestionIndex', () => {
  it('opens on the first question without an answer', () => {
    const rows = [answerRow('q1', { choice: 'a' }), answerRow('q2', null, { isFlagged: true }), answerRow('q3', { text: '茶' })];
    expect(initialQuestionIndex(flat(), rows)).toBe(1);
  });

  it('opens on the first question when nothing or everything is answered', () => {
    expect(initialQuestionIndex(flat(), [])).toBe(0);
    const all = ['q1', 'q2', 'q3', 'q4', 'q5'].map((key) => answerRow(key, { choice: 'a' }));
    expect(initialQuestionIndex(flat(), all)).toBe(0);
  });
});

describe('draft and wire answer', () => {
  it('reads each wire shape into a draft', () => {
    expect(draftOf(null)).toEqual({ choice: null, value: null, text: '', order: [] });
    expect(draftOf({ choice: 'b' })).toEqual({ choice: 'b', value: null, text: '', order: [] });
    expect(draftOf({ value: false })).toEqual({ choice: null, value: false, text: '', order: [] });
    expect(draftOf({ text: '茶' })).toEqual({ choice: null, value: null, text: '茶', order: [] });
    expect(draftOf({ order: ['t2', 't1'] })).toEqual({ choice: null, value: null, text: '', order: ['t2', 't1'] });
  });

  it('sends {choice} for mcq and nothing while no option is picked', () => {
    expect(answerOf(question(1), { ...EMPTY_EXAM_DRAFT, choice: 'b' })).toEqual({ answer: { choice: 'b' } });
    expect(answerOf(question(1), EMPTY_EXAM_DRAFT)).toEqual({ answer: null });
  });

  it('sends {value} for true_false, false included', () => {
    expect(answerOf(question(2, 'true_false'), { ...EMPTY_EXAM_DRAFT, value: false })).toEqual({ answer: { value: false } });
    expect(answerOf(question(2, 'true_false'), { ...EMPTY_EXAM_DRAFT, value: true })).toEqual({ answer: { value: true } });
    expect(answerOf(question(2, 'true_false'), EMPTY_EXAM_DRAFT)).toEqual({ answer: null });
  });

  it('trims fill_blank text and clears an empty one', () => {
    expect(answerOf(question(3, 'fill_blank'), { ...EMPTY_EXAM_DRAFT, text: '  茶 ' })).toEqual({ answer: { text: '茶' } });
    expect(answerOf(question(3, 'fill_blank'), { ...EMPTY_EXAM_DRAFT, text: '   ' })).toEqual({ answer: null });
  });

  it('counts the fill_blank limit of 200 in code points, not UTF-16 units', () => {
    const astral = '𠀀'.repeat(200);
    expect(astral.length).toBe(400);
    expect(answerOf(question(3, 'fill_blank'), { ...EMPTY_EXAM_DRAFT, text: astral })).toEqual({ answer: { text: astral } });
    expect(answerOf(question(3, 'fill_blank'), { ...EMPTY_EXAM_DRAFT, text: 'a'.repeat(201) })).toEqual({
      answer: null,
      error: 'Câu trả lời tối đa 200 ký tự.',
    });
  });

  it('sends {order} only once every token is placed', () => {
    const arrange = question(4, 'arrange_sentence');
    expect(answerOf(arrange, { ...EMPTY_EXAM_DRAFT, order: ['t2', 't1'] })).toEqual({ answer: null });
    expect(answerOf(arrange, { ...EMPTY_EXAM_DRAFT, order: ['t2', 't1', 't3'] })).toEqual({ answer: { order: ['t2', 't1', 't3'] } });
  });

  it('sends nothing for a type the exam cannot answer', () => {
    expect(answerOf(question(5, 'writing'), { choice: 'a', value: true, text: 'x', order: ['t1'] })).toEqual({ answer: null });
  });
});

describe('supported types', () => {
  it('answers only the four exam types', () => {
    const types = ['mcq', 'true_false', 'fill_blank', 'arrange_sentence', 'listening', 'reading', 'writing', 'speaking'] as const;
    expect(types.filter(isSupportedType)).toEqual(['mcq', 'true_false', 'fill_blank', 'arrange_sentence']);
  });
});

describe('examCounts', () => {
  it('counts answered, unanswered and flagged over the whole paper', () => {
    const states = new Map([
      ['q1', { answer: { choice: 'a' }, isFlagged: true }],
      ['q2', { answer: null, isFlagged: true }],
      ['q4', { answer: { order: ['t1', 't2', 't3'] }, isFlagged: false }],
    ]);
    expect(examCounts(flat(), states)).toEqual({ total: 5, answered: 2, unanswered: 3, flagged: 2 });
    expect(examCounts(flat(), new Map())).toEqual({ total: 5, answered: 0, unanswered: 5, flagged: 0 });
  });
});

describe('listeningSectionKey', () => {
  const sections = [
    section(1, 'listening', [group('s1-g1', [question(1)])], { audio: media(501) }),
    section(2, 'reading', [group('s2-g1', [question(2)])]),
    section(3, 'listening', [group('s3-g1', [question(3)])], { audio: media(502) }),
  ];

  it('starts on the first section that has audio', () => {
    expect(listeningSectionKey(sections, sections[1], undefined)).toBe('s1');
  });

  it('keeps the current file while a section without audio is viewed', () => {
    expect(listeningSectionKey(sections, sections[1], 's3')).toBe('s3');
  });

  it('switches when another section with audio is viewed', () => {
    expect(listeningSectionKey(sections, sections[2], 's1')).toBe('s3');
  });

  it('has no file on a paper without section audio', () => {
    expect(listeningSectionKey([sections[1]], sections[1], undefined)).toBeUndefined();
  });
});

describe('labels', () => {
  it('heads a question with its section number and skill', () => {
    expect(flat().map(questionKicker)).toEqual(['Phần 1 · Nghe', 'Phần 1 · Nghe', 'Phần 2 · Đọc', 'Phần 2 · Đọc', 'Phần 2 · Đọc']);
  });

  it('falls back to the prompt of the type when no instruction is given', () => {
    expect(flat().map(questionPrompt)).toEqual(['Nghe và chọn đáp án đúng.', 'Chọn Đúng hoặc Sai.', 'Điền vào chỗ trống.', 'Sắp xếp thành câu đúng.', '']);
    const reading = flattenQuestions([section(1, 'reading', [group('s1-g1', [question(1)])])]);
    expect(questionPrompt(reading[0])).toBe('Chọn đáp án đúng.');
  });

  it('prefers the group instruction, then the section one, skipping blank ones', () => {
    const both = flattenQuestions([section(1, 'reading', [group('s1-g1', [question(1)], { instruction: 'Đọc đoạn văn.' })], { instruction: 'Phần đọc.' })]);
    expect(questionPrompt(both[0])).toBe('Đọc đoạn văn.');
    const sectionOnly = flattenQuestions([section(1, 'reading', [group('s1-g1', [question(1)])], { instruction: 'Phần đọc.' })]);
    expect(questionPrompt(sectionOnly[0])).toBe('Phần đọc.');
    const blank = flattenQuestions([section(1, 'reading', [group('s1-g1', [question(1)], { instruction: '   ' })])]);
    expect(questionPrompt(blank[0])).toBe('Chọn đáp án đúng.');
  });

  it('letters the options by position and shows a letter-only option once', () => {
    expect(examOptions(question(1))).toEqual([
      { id: 'a', text: 'A. 苹果' },
      { id: 'b', text: 'B. 香蕉' },
      { id: 'c', text: 'C. 西瓜' },
    ]);
    const pictures = question(1, 'mcq', { answers: { options: [{ id: 'x', text: 'A' }, { id: 'y', text: ' b ' }] } });
    expect(examOptions(pictures)).toEqual([
      { id: 'x', text: 'A' },
      { id: 'y', text: 'B' },
    ]);
  });

  it('offers Đúng and Sai for true_false', () => {
    expect(examOptions(question(2, 'true_false'))).toEqual([
      { id: 'true', text: 'A. Đúng' },
      { id: 'false', text: 'B. Sai' },
    ]);
  });
});

describe('question media', () => {
  it('takes the image of the question before the one of its group', () => {
    const own = flattenQuestions([
      section(1, 'reading', [group('s1-g1', [question(1, 'mcq', { image: media(701, 'image') }), question(2)], { image: media(601, 'image', { altText: 'Một tách trà' }) })]),
    ]);
    expect(questionImage(own[0])?.mediaId).toBe(701);
    expect(questionImage(own[1])?.mediaId).toBe(601);
    expect(imageAlt(own[0])).toBe('Hình minh hoạ câu 1');
    expect(imageAlt(own[1])).toBe('Một tách trà');
  });

  it('has no image on a plain question', () => {
    expect(questionImage(flat()[0])).toBeNull();
  });

  it('plays the clip of the question, else the one of its group, never the section file (Q123)', () => {
    const own = flattenQuestions([
      section(1, 'listening', [group('s1-g1', [question(1, 'mcq', { audio: media(801) }), question(2)], { audio: media(802) }), group('s1-g2', [question(3)])], { audio: media(501) }),
    ]);
    expect(questionAudio(own[0])?.mediaId).toBe(801);
    expect(questionAudio(own[1])?.mediaId).toBe(802);
    expect(questionAudio(own[2])).toBeNull();
  });
});

describe('question list', () => {
  it('says one state per panel cell: current, then flagged, then done', () => {
    expect(panelCellLabel(3, { current: true, answered: true, flagged: true })).toBe('Câu 3, câu hiện tại');
    expect(panelCellLabel(3, { current: false, answered: true, flagged: true })).toBe('Câu 3, đánh dấu');
    expect(panelCellLabel(3, { current: false, answered: true, flagged: false })).toBe('Câu 3, đã làm');
    expect(panelCellLabel(3, { current: false, answered: false, flagged: false })).toBe('Câu 3, chưa làm');
  });

  it('says answered and flagged in a review cell', () => {
    expect(reviewCellLabel(12, false, true)).toBe('Câu 12, chưa trả lời, đã đánh dấu');
    expect(reviewCellLabel(1, true, false)).toBe('Câu 1, đã trả lời');
  });

  it('groups the review cells by section, in paper order', () => {
    const states = new Map([
      ['q1', { answer: { choice: 'a' }, isFlagged: false }],
      ['q3', { answer: null, isFlagged: true }],
    ]);
    expect(reviewSections(flat(), states)).toEqual([
      {
        key: 's1',
        title: 'Phần 1 · Nghe',
        cells: [
          { index: 0, number: 1, questionKey: 'q1', answered: true, flagged: false, label: 'Câu 1, đã trả lời' },
          { index: 1, number: 2, questionKey: 'q2', answered: false, flagged: false, label: 'Câu 2, chưa trả lời' },
        ],
      },
      {
        key: 's2',
        title: 'Phần 2 · Đọc',
        cells: [
          { index: 2, number: 3, questionKey: 'q3', answered: false, flagged: true, label: 'Câu 3, chưa trả lời, đã đánh dấu' },
          { index: 3, number: 4, questionKey: 'q4', answered: false, flagged: false, label: 'Câu 4, chưa trả lời' },
          { index: 4, number: 5, questionKey: 'q5', answered: false, flagged: false, label: 'Câu 5, chưa trả lời' },
        ],
      },
    ]);
  });
});

describe('the resume line of the intro', () => {
  const active = { id: 41, startedAt: '2026-01-01T00:00:00.000Z', expiresAt: '2026-01-01T00:34:18.000Z', answeredCount: 12, questionCount: 40 };

  it('says what is done and what is left between two server times', () => {
    expect(resumeLine(active, '2026-01-01T00:00:00.000Z')).toBe('Đã làm 12/40 câu · còn 34:18');
    expect(resumeLine(active, '2026-01-01T00:40:00.000Z')).toBe('Đã làm 12/40 câu · còn 00:00');
  });

  it('is absent without an attempt to resume', () => {
    expect(resumeLine(null, '2026-01-01T00:00:00.000Z')).toBeNull();
  });
});

describe('room copy', () => {
  it('fills the numbers into the counted lines', () => {
    expect(roomCopy.count(3, 40)).toBe('Câu 3/40');
    expect(roomCopy.openList(3, 40)).toBe('Câu 3 trên 40. Mở danh sách câu hỏi');
    expect(roomCopy.flagged(7, true)).toBe('Đã đánh dấu câu 7');
    expect(roomCopy.flagged(7, false)).toBe('Đã bỏ đánh dấu câu 7');
    expect(roomCopy.conflict(7)).toBe('Câu 7 vừa được lưu ở phiên khác. Đã tải bản mới nhất.');
    expect(roomCopy.footer('04:59')).toBe('Còn 04:59 phút. Bài làm được lưu tự động sau mỗi câu.');
    expect(roomCopy.unanswered(2)).toBe('Bạn còn 2 câu chưa làm.');
    expect(roomCopy.flaggedCount(1)).toBe('1 câu đã đánh dấu.');
    expect(roomCopy.unsavedCount(3)).toBe('Còn 3 câu chưa lưu được.');
  });

  it('adds the unsaved count to the quit sentence only when there is one', () => {
    expect(roomCopy.quitBody(0)).toBe('Đồng hồ vẫn chạy khi bạn thoát. Bài làm đã được lưu, bạn có thể quay lại làm tiếp trước khi hết giờ.');
    expect(roomCopy.quitBody(2)).toBe(
      'Đồng hồ vẫn chạy khi bạn thoát. Bài làm đã được lưu, bạn có thể quay lại làm tiếp trước khi hết giờ. Còn 2 câu chưa lưu.',
    );
  });
});
