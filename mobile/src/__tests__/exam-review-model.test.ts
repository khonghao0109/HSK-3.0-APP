/** Pure rules of the post-submit review (web exam-review-model.ts, option-label.ts; Q239, Q240), M7.7c Pha F. */
import { parseExamReview } from '../api/exam-contract';
import {
  correctAnswerText,
  filterQuestions,
  firstWrongQuestion,
  gridCellLabel,
  groupReviewQuestions,
  learnerAnswerText,
  mcqOptions,
  questionStatus,
  reviewSummary,
} from '../exam/exam-review-model';
import { media, meta, reviewQuestion, reviewView, type ReviewQuestion } from '../../test-support/exam-fixtures';

const parsed = (questions: ReviewQuestion[]) => parseExamReview({ success: true, data: reviewView({ questions }), meta }).questions;

/** q1 mcq wrong + flagged, q2 true_false right, q3 fill_blank blank, q4 arrange right + flagged, q5 writing blank. */
const paper = () =>
  parsed([
    reviewQuestion(1, 'mcq', { learnerAnswer: { choice: 'b' }, isFlagged: true }),
    reviewQuestion(2, 'true_false', { learnerAnswer: { value: true } }),
    reviewQuestion(3, 'fill_blank', { sectionKey: 's2', groupKey: 's2-g1' }),
    reviewQuestion(4, 'arrange_sentence', { sectionKey: 's2', groupKey: 's2-g1', learnerAnswer: { order: ['t2', 't1', 't3'] }, isFlagged: true }),
    reviewQuestion(5, 'writing', { sectionKey: 's2', groupKey: 's2-g2', skill: 'writing' }),
  ]);

describe('the answer of each question type, in words', () => {
  it('mcq: the letter and the text of the option', () => {
    const [question] = paper();
    expect(learnerAnswerText(question)).toBe('B. 香蕉');
    expect(correctAnswerText(question)).toBe('A. 苹果');
    expect(mcqOptions(question).map((option) => [option.letter, option.text, option.isChosen, option.isCorrect, option.letterOnly])).toEqual([
      ['A', '苹果', false, true, false],
      ['B', '香蕉', true, false, false],
      ['C', '西瓜', false, false, false],
    ]);
  });

  it('mcq: an option that is only its own letter is not written twice', () => {
    const [question] = parsed([reviewQuestion(1, 'mcq', { answers: { options: [{ id: 'a', text: 'A' }, { id: 'b', text: ' b ' }, { id: 'c', text: 'A' }] } })]);
    expect(mcqOptions(question).map((option) => option.letterOnly)).toEqual([true, true, false]);
  });

  it('true_false: "Đúng" or "Sai"', () => {
    const [question] = parsed([reviewQuestion(2, 'true_false', { learnerAnswer: { value: false } })]);
    expect([learnerAnswerText(question), correctAnswerText(question)]).toEqual(['Sai', 'Đúng']);
  });

  it('fill_blank: the trimmed text, and every accepted text', () => {
    const [question] = parsed([reviewQuestion(3, 'fill_blank', { learnerAnswer: { text: '  水 ' } })]);
    expect([learnerAnswerText(question), correctAnswerText(question)]).toEqual(['水', '茶 / 茶水']);
  });

  it('arrange_sentence: the tokens in order, without a separator', () => {
    const [question] = parsed([reviewQuestion(4, 'arrange_sentence', { learnerAnswer: { order: ['t1', 't2', 'gone'] } })]);
    expect([learnerAnswerText(question), correctAnswerText(question)]).toEqual(['喝我gone', '我喝茶']);
  });

  it('reads nothing from a type the exam cannot grade, an unanswered question or a shape it does not know', () => {
    const [writing, blank, odd] = parsed([
      reviewQuestion(5, 'writing', { learnerAnswer: { text: '我' } }),
      reviewQuestion(1, 'mcq'),
      reviewQuestion(2, 'mcq', { learnerAnswer: { choice: 7 }, correctAnswer: { optionId: 'z' } }),
    ]);
    expect([learnerAnswerText(writing), correctAnswerText(writing)]).toEqual(['', '']);
    expect(learnerAnswerText(blank)).toBe('');
    expect([learnerAnswerText(odd), correctAnswerText(odd)]).toEqual(['', '']);
  });
});

describe('status, summary and filters', () => {
  it('a right answer is correct, an answer that is not right is wrong, no answer is blank', () => {
    expect(paper().map(questionStatus)).toEqual(['wrong', 'correct', 'blank', 'correct', 'blank']);
  });

  it('counts over every question; a blank one is not a wrong one', () => {
    expect(reviewSummary(paper())).toEqual({ total: 5, answered: 3, blank: 2, flagged: 2, wrong: 1, correct: 2 });
  });

  it('filters by status, and by the flag whatever the status', () => {
    const keys = (filter: Parameters<typeof filterQuestions>[1]) => filterQuestions(paper(), filter).map((question) => question.key);
    expect(keys('all')).toEqual(['q1', 'q2', 'q3', 'q4', 'q5']);
    expect(keys('correct')).toEqual(['q2', 'q4']);
    expect(keys('wrong')).toEqual(['q1']);
    expect(keys('flagged')).toEqual(['q1', 'q4']);
  });

  it('the first wrong question skips the blank ones; none when nothing is wrong', () => {
    expect(firstWrongQuestion(paper())?.key).toBe('q1');
    expect(firstWrongQuestion(parsed([reviewQuestion(1), reviewQuestion(2, 'true_false', { learnerAnswer: { value: true } })]))).toBeNull();
  });

  it('labels a grid cell with the number, the status and the flag', () => {
    expect(paper().map(gridCellLabel)).toEqual(['Câu 1, Sai, đánh dấu', 'Câu 2, Đúng', 'Câu 3, Chưa trả lời', 'Câu 4, Đúng, đánh dấu', 'Câu 5, Chưa trả lời']);
  });
});

describe('sections and groups', () => {
  it('follow the snapshot order, titled by skill and number', () => {
    const sections = groupReviewQuestions(paper());
    expect(sections.map((section) => [section.key, section.title, section.groups.map((group) => [group.label, group.questions.map((question) => question.key)])])).toEqual([
      ['s1', 'Đọc · Phần 1', [['Nhóm 1', ['q1', 'q2']]]],
      ['s2', 'Đọc · Phần 2', [['Nhóm 1', ['q3', 'q4']], ['Nhóm 2', ['q5']]]],
    ]);
  });

  it('disappear with their questions under a filter, and keep the media of the first one left', () => {
    const audio = media(701);
    const questions = parsed([
      reviewQuestion(1, 'mcq', { skill: 'listening', groupMedia: { audio, image: null } }),
      reviewQuestion(2, 'true_false', { skill: 'listening', learnerAnswer: { value: false }, groupMedia: { audio, image: null } }),
      reviewQuestion(3, 'fill_blank', { sectionKey: 's3', groupKey: 's3-g12' }),
    ]);
    const sections = groupReviewQuestions(filterQuestions(questions, 'wrong'));
    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({ title: 'Nghe · Phần 1', groups: [{ key: 's1-g1', label: 'Nhóm 1', media: { audio: { mediaId: 701 }, image: null } }] });
    expect(groupReviewQuestions(questions)[1]).toMatchObject({ title: 'Đọc · Phần 3', groups: [{ label: 'Nhóm 12' }] });
  });
});
