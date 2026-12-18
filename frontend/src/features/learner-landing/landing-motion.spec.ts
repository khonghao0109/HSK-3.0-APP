import { describe, expect, it } from 'vitest';

import { pull, sectionProgress, tilt } from './landing-motion';

const box = { left: 100, top: 200, width: 200, height: 100 };

describe('landing motion maths', () => {
  it('tilts at most 4 degrees and lies flat at the centre', () => {
    expect(tilt(200, 250, box)).toEqual({ rx: 0, ry: 0 });
    expect(tilt(300, 200, box)).toEqual({ rx: 4, ry: 4 });
    expect(tilt(100, 300, box)).toEqual({ rx: -4, ry: -4 });
  });

  it('pulls a button towards the pointer by a fraction of the distance', () => {
    expect(pull(200, 250, box)).toEqual({ tx: 0, ty: 0 });
    expect(pull(300, 300, box)).toEqual({ tx: 15, ty: 10 });
  });

  it('maps a section to 0…1 as it crosses 70% of the viewport', () => {
    expect(sectionProgress(900, 500, 1000)).toBe(0);
    expect(sectionProgress(450, 500, 1000)).toBe(0.5);
    expect(sectionProgress(-100, 500, 1000)).toBe(1);
  });
});
