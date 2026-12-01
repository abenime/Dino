import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { SCORE_TO_AWAKEN, advanceRunner, canSkipRunner, createRunnerState, restartRunner } from './engine';


describe('runner engine', () => {
  it('advances score and active time monotonically for collision-free steps', () => {
    fc.assert(fc.property(fc.double({ min: 0.001, max: 0.05, noNaN: true }), (dt) => {
      const state = { ...createRunnerState(42), spawnIn: 10_000 };
      const next = advanceRunner(state, dt, { jump: false, duck: false });
      expect(next.score).toBeGreaterThanOrEqual(state.score);
      expect(next.activeSeconds).toBeGreaterThan(state.activeSeconds);
      expect(next.score).toBeLessThanOrEqual(SCORE_TO_AWAKEN);
    }));
  });

  it('offers an accessible skip only after three deaths or sixty active seconds', () => {
    expect(canSkipRunner({ deaths: 2, activeSeconds: 59.99 })).toBe(false);
    expect(canSkipRunner({ deaths: 3, activeSeconds: 0 })).toBe(true);
    expect(canSkipRunner({ deaths: 0, activeSeconds: 60 })).toBe(true);
  });

  it('completes at 100 on first run but keeps scoring in endless play', () => {
    const state = { ...createRunnerState(42), score: 99.99, spawnIn: 10_000 };
    const input = { jump: false, duck: false };
    expect(advanceRunner(state, 0.05, input).status).toBe('complete');
    const endless = advanceRunner(state, 0.05, input, true);
    expect(endless.status).toBe('running');
    expect(endless.score).toBeGreaterThan(SCORE_TO_AWAKEN);
  });

  it('preserves active play time while counting a restart death', () => {
    const state = { ...createRunnerState(9), deaths: 2, activeSeconds: 12.5 };
    const restarted = restartRunner(state);
    expect(restarted.deaths).toBe(3);
    expect(restarted.activeSeconds).toBe(12.5);
    expect(restarted.score).toBe(0);
  });
});
