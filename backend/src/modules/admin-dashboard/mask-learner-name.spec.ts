import { maskLearnerName } from './mask-learner-name';

describe('maskLearnerName (Q495)', () => {
  it.each([
    ['Nguyễn Minh Anh', 'Nguyễn M. A.'],
    ['  Trần   văn nam ', 'Trần V. N.'],
    ['Hà', 'H.'],
    ['李小龙', '李.'],
    ['anh@example.com', 'Học viên'],
    ['Anh anh@example.com', 'Học viên'],
    ['   ', 'Học viên'],
    [null, 'Học viên'],
  ])('%p → %p', (name, masked) => {
    expect(maskLearnerName(name)).toBe(masked);
  });
});
