import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  BAT_ALTITUDE,
  FINAL_CHASE_SCORE,
  OBSTACLE_SIZES,
  RUNAWAY_WIDTH,
  SCORE_TO_AWAKEN,
  advanceRunner,
  canSkipRunner,
  createRunnerState,
  restartRunner,
  runawayPose,
} from './engine';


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

  it('makes a bat dangerous when standing but safe when ducking', () => {
    const bat = { id: 1, x: 100, ...OBSTACLE_SIZES.bat, kind: 'bat' as const };
    const state = { ...createRunnerState(1), spawnIn: 10, obstacles: [bat] };
    expect(advanceRunner(state, 0.01, { jump: false, duck: false }).status).toBe('dead');
    expect(advanceRunner(state, 0.01, { jump: false, duck: true }).status).toBe('running');
  });

  it('clears the path for the catch at the end of the first run', () => {
    let state = { ...createRunnerState(5), score: FINAL_CHASE_SCORE - 0.1, spawnIn: 0 };
    while (state.status === 'running') {
      // Skip collisions; only the spawning rules matter here.
      state = { ...advanceRunner(state, 1 / 60, { jump: false, duck: false }) };
      if (state.status === 'dead') state = { ...state, status: 'running' };
    }
    expect(state.status).toBe('complete');
    const { x } = runawayPose(state);
    expect(state.obstacles.every((obstacle) => obstacle.x + obstacle.width < 72 || obstacle.x > x + RUNAWAY_WIDTH)).toBe(true);
  });

  it('keeps the runaway ahead of the dino and clear of every obstacle', () => {
    for (let seed = 1; seed <= 80; seed += 1) {
      let state = createRunnerState(seed);
      for (let step = 0; step < 60 * 45 && state.status !== 'complete'; step += 1) {
        state = advanceRunner(state, 1 / 60, { jump: false, duck: false });
        if (state.status === 'dead') state = { ...state, status: 'running' };
        const pose = runawayPose(state);
        expect(pose.x).toBeGreaterThan(152);
        for (const obstacle of state.obstacles) {
          if (obstacle.x >= pose.x + RUNAWAY_WIDTH || obstacle.x + obstacle.width <= pose.x) continue;
          if (obstacle.kind === 'bat') {
            const headroom = BAT_ALTITUDE - obstacle.height;
            expect(pose.lift + (pose.crouching ? 15 : 30)).toBeLessThanOrEqual(headroom);
          } else {
            expect(pose.lift).toBeGreaterThanOrEqual(obstacle.height);
          }
        }
      }
    }
  });

  it('preserves active play time while counting a restart death', () => {
    const state = { ...createRunnerState(9), deaths: 2, activeSeconds: 12.5 };
    const restarted = restartRunner(state);
    expect(restarted.deaths).toBe(3);
    expect(restarted.activeSeconds).toBe(12.5);
    expect(restarted.score).toBe(0);
  });
});
