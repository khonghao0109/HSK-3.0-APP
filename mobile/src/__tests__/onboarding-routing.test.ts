import { routeForOnboarding } from '../learn/onboarding-routing';

import type { LearningPurpose } from '../api/onboarding-contract';

const goal = (over: { learningPurpose?: LearningPurpose | null; targetBand?: number } = {}) => ({
  learningPurpose: 'hsk_exam' as LearningPurpose | null,
  targetBand: 4,
  ...over,
});

describe('routeForOnboarding (mirrors web routeForOnboarding)', () => {
  it('set_goal starts with choosing a course', () => {
    expect(routeForOnboarding('set_goal', null)).toBe('/onboarding/course');
  });
  it('content_unavailable sends back to the goal with a notice', () => {
    expect(routeForOnboarding('content_unavailable', null)).toBe('/onboarding/goal?notice=content_unavailable');
  });
  it('generate_plan with a saved goal goes to the plan step with purpose and band', () => {
    expect(routeForOnboarding('generate_plan', goal())).toBe('/onboarding/plan?purpose=hsk_exam&band=4');
  });
  it('generate_plan without a purpose keeps the band on the goal step', () => {
    expect(routeForOnboarding('generate_plan', goal({ learningPurpose: null }))).toBe('/onboarding/goal?band=4');
  });
  it('generate_plan without a goal opens the goal step', () => {
    expect(routeForOnboarding('generate_plan', null)).toBe('/onboarding/goal');
  });
  it('ready needs no onboarding', () => {
    expect(routeForOnboarding('ready', null)).toBeNull();
  });
});
