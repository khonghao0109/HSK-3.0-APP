import { spotOf, trailNode } from '../learn/trail';

const lesson = (state: 'done' | 'current' | 'available' | 'locked', completionPercent = 0, position = 1) => ({
  state,
  position,
  title: 'Gia đình',
  completionPercent,
});

describe('lesson trail mapping', () => {
  it('zigzags center, right, center, left', () => {
    expect([1, 2, 3, 4, 5, 6].map(spotOf)).toEqual(['c', 'r', 'c', 'l', 'c', 'r']);
  });

  it('maps done to a check badge and "Đã xong"', () => {
    expect(trailNode(lesson('done', 100))).toMatchObject({ label: 'Đã xong', badge: 'check', ring: false });
  });

  it('maps current to a progress ring and "Đang học · N%"', () => {
    expect(trailNode(lesson('current', 39.6))).toMatchObject({ label: 'Đang học · 40%', badge: null, ring: true });
  });

  it('maps available with progress to a ring, without progress to plain "Có thể học"', () => {
    expect(trailNode(lesson('available', 20))).toMatchObject({ label: 'Có thể học', ring: true });
    expect(trailNode(lesson('available', 0))).toMatchObject({ ring: false });
  });

  it('maps locked to a lock badge and "Chưa mở"', () => {
    expect(trailNode(lesson('locked'))).toMatchObject({ label: 'Chưa mở', badge: 'lock' });
  });

  it('announces number, name and state', () => {
    expect(trailNode(lesson('locked', 0, 5)).accessibilityLabel).toBe('Bài 5, Gia đình, đã khoá');
  });
});
