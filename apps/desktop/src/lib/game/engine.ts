export const RUNNER_WIDTH = 960;
export const RUNNER_HEIGHT = 360;
export const GROUND_Y = 292;
export const SCORE_TO_AWAKEN = 100;

export interface RunnerInput {
  jump: boolean;
  duck: boolean;
}

export interface RunnerObstacle {
  id: number;
  x: number;
  width: number;
  height: number;
  kind: 'tombstone' | 'bramble' | 'raven';
}

export interface RunnerState {
  status: 'running' | 'dead' | 'complete';
  score: number;
  activeSeconds: number;
  deaths: number;
  speed: number;
  playerY: number;
  velocityY: number;
  ducking: boolean;
  obstacles: RunnerObstacle[];
  spawnIn: number;
  nextObstacleId: number;
  rng: number;
}

export function createRunnerState(seed = 0xdecafbad, deaths = 0, activeSeconds = 0): RunnerState {
  return {
    status: 'running',
    score: 0,
    activeSeconds,
    deaths,
    speed: 255,
    playerY: GROUND_Y,
    velocityY: 0,
    ducking: false,
    obstacles: [],
    spawnIn: 1.6,
    nextObstacleId: 1,
    rng: seed >>> 0 || 1,
  };
}

function nextRandom(seed: number): [number, number] {
  let value = seed >>> 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  const next = value >>> 0;
  return [next, next / 0x1_0000_0000];
}

function overlaps(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function advanceRunner(previous: RunnerState, elapsedSeconds: number, input: RunnerInput, endless = false): RunnerState {
  if (previous.status !== 'running' || elapsedSeconds <= 0) return previous;
  const dt = Math.min(elapsedSeconds, 0.05);
  let velocityY = previous.velocityY;
  let playerY = previous.playerY;
  const onGround = playerY >= GROUND_Y - 0.5;

  if (input.jump && onGround) velocityY = -650;
  velocityY += 1780 * dt;
  playerY = Math.min(GROUND_Y, playerY + velocityY * dt);
  if (playerY === GROUND_Y) velocityY = 0;

  const activeSeconds = previous.activeSeconds + dt;
  const nextScore = previous.score + dt * 3.35;
  const score = endless ? nextScore : Math.min(SCORE_TO_AWAKEN, nextScore);
  const speed = Math.min(470, 255 + score * 1.45);
  let spawnIn = previous.spawnIn - dt;
  let rng = previous.rng;
  let nextObstacleId = previous.nextObstacleId;
  const obstacles = previous.obstacles
    .map((obstacle) => ({ ...obstacle, x: obstacle.x - speed * dt }))
    .filter((obstacle) => obstacle.x + obstacle.width > -20);

  if (spawnIn <= 0) {
    let roll: number;
    [rng, roll] = nextRandom(rng);
    const kind: RunnerObstacle['kind'] = roll > 0.82 && score > 35 ? 'raven' : roll > 0.45 ? 'bramble' : 'tombstone';
    const dimensions = kind === 'raven'
      ? { width: 52, height: 26 }
      : kind === 'bramble'
        ? { width: 44, height: 35 }
        : { width: 34, height: 62 };
    obstacles.push({ id: nextObstacleId++, x: RUNNER_WIDTH + 30, ...dimensions, kind });
    [rng, roll] = nextRandom(rng);
    spawnIn = Math.max(0.72, 1.55 - score * 0.005) + roll * 0.72;
  }

  const ducking = input.duck && onGround;
  const playerHeight = ducking ? 30 : 58;
  const playerBox = { x: 102, y: playerY - playerHeight, width: ducking ? 63 : 43, height: playerHeight };
  const collided = obstacles.some((obstacle) => {
    const y = obstacle.kind === 'raven' ? GROUND_Y - 72 : GROUND_Y - obstacle.height;
    return overlaps(playerBox, { x: obstacle.x + 5, y: y + 4, width: obstacle.width - 10, height: obstacle.height - 4 });
  });

  return {
    ...previous,
    status: collided ? 'dead' : !endless && score >= SCORE_TO_AWAKEN ? 'complete' : 'running',
    score,
    activeSeconds,
    speed,
    playerY,
    velocityY,
    ducking,
    obstacles,
    spawnIn,
    nextObstacleId,
    rng,
  };
}

export function restartRunner(state: RunnerState): RunnerState {
  return createRunnerState(state.rng, state.deaths + 1, state.activeSeconds);
}

export function canSkipRunner(state: Pick<RunnerState, 'deaths' | 'activeSeconds'>): boolean {
  return state.deaths >= 3 || state.activeSeconds >= 60;
}
