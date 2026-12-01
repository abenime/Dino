export const RUNNER_WIDTH = 960;
export const RUNNER_HEIGHT = 360;
export const GROUND_Y = 292;
export const SCORE_TO_AWAKEN = 100;
/** Nothing new appears after this on the first run, so the final chase is clear. */
export const FINAL_CHASE_SCORE = 90;
/** Height of a bat's top edge above the ground. Low enough that standing players must react. */
export const BAT_ALTITUDE = 62;
export const DINO_X = 72;

export const OBSTACLE_SIZES = {
  grave: { width: 42, height: 63 },
  skulls: { width: 51, height: 36 },
  hand: { width: 39, height: 54 },
  bat: { width: 52, height: 28 },
} as const;
export type ObstacleKind = keyof typeof OBSTACLE_SIZES;

export interface RunnerInput {
  jump: boolean;
  duck: boolean;
}

export interface RunnerObstacle {
  id: number;
  x: number;
  width: number;
  height: number;
  kind: ObstacleKind;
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

  if (spawnIn <= 0 && (endless || score < FINAL_CHASE_SCORE)) {
    let roll: number;
    [rng, roll] = nextRandom(rng);
    const kind: ObstacleKind = roll > 0.82 && score > 35 ? 'bat' : roll > 0.52 ? 'skulls' : roll > 0.26 ? 'hand' : 'grave';
    obstacles.push({ id: nextObstacleId++, x: RUNNER_WIDTH + 30, ...OBSTACLE_SIZES[kind], kind });
    [rng, roll] = nextRandom(rng);
    spawnIn = Math.max(0.72, 1.55 - score * 0.005) + roll * 0.72;
  }

  const ducking = input.duck && onGround;
  const playerHeight = ducking ? 26 : 46;
  const playerBox = { x: DINO_X + 24, y: playerY - playerHeight, width: ducking ? 34 : 44, height: playerHeight };
  const collided = obstacles.some((obstacle) => {
    const y = obstacle.kind === 'bat' ? GROUND_Y - BAT_ALTITUDE : GROUND_Y - obstacle.height;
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

export interface RunawayPose {
  x: number;
  /** Height of her feet above the ground. */
  lift: number;
  crouching: boolean;
}

export const RUNAWAY_WIDTH = 21;

/** Where the runaway is on the first run. She clears every obstacle while the dino closes in. */
export function runawayPose(state: Pick<RunnerState, 'score' | 'speed' | 'obstacles'>): RunawayPose {
  const x = 340 - (Math.min(state.score, SCORE_TO_AWAKEN) / SCORE_TO_AWAKEN) * 160;
  const center = x + RUNAWAY_WIDTH / 2;
  const reach = state.speed * 0.34;
  let lift = 0;
  let crouching = false;
  for (const obstacle of state.obstacles) {
    const distance = Math.abs(obstacle.x + obstacle.width / 2 - center);
    if (obstacle.kind === 'bat') crouching ||= distance < obstacle.width / 2 + RUNAWAY_WIDTH;
    else lift = Math.max(lift, 110 * (1 - (distance / reach) ** 2));
  }
  return { x, lift, crouching: crouching && lift === 0 };
}

export function restartRunner(state: RunnerState): RunnerState {
  return createRunnerState(state.rng, state.deaths + 1, state.activeSeconds);
}

export function canSkipRunner(state: Pick<RunnerState, 'deaths' | 'activeSeconds'>): boolean {
  return state.deaths >= 3 || state.activeSeconds >= 60;
}
