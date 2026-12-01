import { describe, expect, it } from 'vitest';
import { BLOOD_COVERED_MS, BLOOD_DONE_MS, BLOOD_DRAIN_MS, bloodColumn } from './blood';

describe('blood transition', () => {
  const columns = Array.from({ length: 240 }, (_, index) => index);

  it('hides the whole screen from the covered point until it starts draining', () => {
    for (const time of [BLOOD_COVERED_MS, BLOOD_DRAIN_MS]) {
      for (const column of columns) expect(bloodColumn(column, 90, time)).toEqual({ top: 0, bottom: 90 });
    }
  });

  it('starts empty and ends with the whole browser showing', () => {
    for (const column of columns) {
      expect(bloodColumn(column, 90, 0)).toEqual({ top: 0, bottom: 0 });
      expect(bloodColumn(column, 90, BLOOD_DONE_MS)).toEqual({ top: 90, bottom: 90 });
    }
  });
});
