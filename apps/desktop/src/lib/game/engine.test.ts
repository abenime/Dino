import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  DINO_X,
  FINAL_CHASE_SCORE,
  GROUND_Y,
  LEVELS,
  OBSTACLES,
  RUNAWAY_WIDTH,
  SCORE_TO_AWAKEN,
  advanceRunner,
  canSkipRunner,
  createRunnerState,
  difficultyAt,
  levelFor,
  pickObstacle,
  restartRunner,
  runawayPose,
  type ObstacleKind,
  type RunnerInput,
  type RunnerState,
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

  it('makes bats and spiders dangerous when standing but safe when ducking', () => {
    for (const kind of ['bat', 'spider'] as const) {
      const state = { ...createRunnerState(1), spawnIn: 10, obstacles: [{ id: 1, x: 100, kind }] };
      expect(advanceRunner(state, 0.01, { jump: false, duck: false }).status).toBe('dead');
      expect(advanceRunner(state, 0.01, { jump: false, duck: true }).status).toBe('running');
    }
  });

  it('lets a full jump clear a bat but never a hanging spider', () => {
    const atPeak = (kind: ObstacleKind) => advanceRunner(
      { ...createRunnerState(1), spawnIn: 10, playerY: GROUND_Y - 115, obstacles: [{ id: 1, x: 100, kind }] },
      0.01,
      { jump: false, duck: false },
    ).status;
    expect(atPeak('bat')).toBe('running');
    expect(atPeak('spider')).toBe('dead');
  });

  it('changes level at 100, 300, 600, and 1000', () => {
    const level = (score: number) => LEVELS.indexOf(levelFor(score)) + 1;
    expect([0, 99, 100, 299, 300, 599, 600, 999, 1000, 50_000].map(level)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });

  it('keeps getting faster and busier until the hardest point, without sudden jumps', () => {
    let previous = difficultyAt(0);
    for (let score = 1; score <= 1500; score += 1) {
      const next = difficultyAt(score);
      expect(next.speed).toBeGreaterThan(previous.speed);
      expect(next.speed - previous.speed).toBeLessThan(2);
      expect(next.gap).toBeLessThan(previous.gap);
      previous = next;
    }
    expect(difficultyAt(9_999)).toEqual(difficultyAt(1500));
    for (let index = 1; index < LEVELS.length; index += 1) {
      expect(LEVELS[index].from).toBe(LEVELS[index - 1].to);
      expect(LEVELS[index].jitter).toBeLessThan(LEVELS[index - 1].jitter);
    }
  });

  it('brings new obstacles at every level and keeps the old ones', () => {
    const seen = (score: number) => new Set(Array.from({ length: 500 }, (_, index) => pickObstacle(score, index / 500)));
    expect(seen(10)).toEqual(new Set(['grave', 'hand', 'skulls']));
    expect(seen(50)).toEqual(new Set(['grave', 'hand', 'skulls', 'bat']));
    const additions: [number, ObstacleKind[]][] = [[100, ['tree']], [300, ['tentacle', 'spider']], [600, ['coffin']], [1000, ['reaper']]];
    let known = seen(50);
    for (const [score, added] of additions) {
      known = new Set([...known, ...added]);
      expect(seen(score)).toEqual(known);
    }
    expect(pickObstacle(1000, 1)).toBe('reaper');
  });

  /** Jumps so the middle of the jump is over the next ground obstacle, and ducks under the rest. */
  function autoplay(state: RunnerState): RunnerInput {
    const center = DINO_X + 46;
    const input = { jump: false, duck: false };
    for (const obstacle of state.obstacles) {
      const { width, altitude } = OBSTACLES[obstacle.kind];
      const seconds = (obstacle.x + width / 2 - center) / state.speed;
      if (altitude > 0) input.duck ||= Math.abs(seconds) < 0.22;
      else input.jump ||= seconds > 0.2 && seconds <= 0.365;
    }
    return input;
  }

  it('can be beaten at every level, including the hardest', () => {
    for (const start of [0, 100, 300, 600, 1000, 1500]) {
      const met = new Set<ObstacleKind>();
      for (let seed = 1; seed <= 40; seed += 1) {
        const speed = difficultyAt(start).speed;
        let state: RunnerState = { ...createRunnerState(seed * 7919), score: start, speed };
        for (let step = 0; step < 60 * 40; step += 1) {
          state = advanceRunner(state, 1 / 60, autoplay(state), true);
          for (const obstacle of state.obstacles) met.add(obstacle.kind);
          if (state.status !== 'running') throw new Error(`Died from ${start} at ${state.score.toFixed(1)} with seed ${seed}: ${JSON.stringify(state.obstacles)}`);
        }
      }
      for (const kind of Object.keys(levelFor(start).obstacles)) expect(met).toContain(kind);
    }
  });

  it('scrolls the ground at exactly the obstacle speed', () => {
    let state: RunnerState = { ...createRunnerState(3), score: 900, activeSeconds: 270, spawnIn: 10, obstacles: [{ id: 1, x: 900, kind: 'grave' }] };
    const start = state.distance;
    for (let step = 0; step < 60; step += 1) state = advanceRunner(state, 1 / 60, { jump: false, duck: false }, true);
    expect(state.distance - start).toBeCloseTo(900 - state.obstacles[0].x, 6);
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
    expect(state.obstacles.every((obstacle) => obstacle.x + OBSTACLES[obstacle.kind].width < 72 || obstacle.x > x + RUNAWAY_WIDTH)).toBe(true);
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
          const { width, height, altitude } = OBSTACLES[obstacle.kind];
          if (obstacle.x >= pose.x + RUNAWAY_WIDTH || obstacle.x + width <= pose.x) continue;
          if (altitude > 0) {
            expect(pose.lift + (pose.crouching ? 15 : 30)).toBeLessThanOrEqual(altitude);
          } else {
            expect(pose.lift).toBeGreaterThanOrEqual(height);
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
