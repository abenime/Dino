export const RUNNER_WIDTH = 960;
export const RUNNER_HEIGHT = 360;
export const GROUND_Y = 292;
export const SCORE_TO_AWAKEN = 100;
/** Nothing new appears after this on the first run, so the final chase is clear. */
export const FINAL_CHASE_SCORE = 90;
export const DINO_X = 72;

export type ObstacleKind = 'grave' | 'skulls' | 'hand' | 'bat' | 'tree' | 'tentacle' | 'spider' | 'coffin' | 'reaper';

export interface ObstacleShape {
  width: number;
  height: number;
  /** Gap between its bottom edge and the ground. Above zero, it can be ducked under. */
  altitude: number;
  /** Hangs from the sky on a thread, so it cannot be jumped over. */
  hangs?: true;
}

export const OBSTACLES: Readonly<Record<ObstacleKind, ObstacleShape>> = {
  grave: { width: 42, height: 63, altitude: 0 },
  skulls: { width: 51, height: 36, altitude: 0 },
  hand: { width: 39, height: 54, altitude: 0 },
  bat: { width: 52, height: 28, altitude: 34 },
  tree: { width: 42, height: 75, altitude: 0 },
  tentacle: { width: 45, height: 60, altitude: 0 },
  spider: { width: 51, height: 42, altitude: 34, hangs: true },
  coffin: { width: 66, height: 45, altitude: 0 },
  reaper: { width: 51, height: 75, altitude: 0 },
};

interface Level {
  /** Score where the level starts, and where its ramp finishes. */
  from: number;
  to: number;
  /** Values at the start and end of the ramp. */
  speed: readonly [number, number];
  /** Shortest wait between obstacles, in seconds. */
  gap: readonly [number, number];
  /** Extra random wait, in seconds. */
  jitter: number;
  /** How often each obstacle appears, relative to the others. */
  obstacles: Partial<Record<ObstacleKind, number>>;
}

/**
 * Hidden difficulty levels. Each starts at the speed and gap where the last one ended.
 * A jump lasts 0.73 seconds, so gaps must stay longer than that to be beatable.
 */
export const LEVELS: readonly Level[] = [
  { from: 0, to: 100, speed: [255, 400], gap: [1.55, 1.05], jitter: 0.72, obstacles: { grave: 26, hand: 26, skulls: 30, bat: 18 } },
  { from: 100, to: 300, speed: [400, 480], gap: [1.05, 0.96], jitter: 0.6, obstacles: { grave: 18, hand: 18, skulls: 16, bat: 20, tree: 28 } },
  { from: 300, to: 600, speed: [480, 560], gap: [0.96, 0.88], jitter: 0.5, obstacles: { grave: 10, hand: 12, skulls: 10, bat: 14, tree: 14, tentacle: 20, spider: 20 } },
  { from: 600, to: 1000, speed: [560, 640], gap: [0.88, 0.82], jitter: 0.4, obstacles: { grave: 8, hand: 8, skulls: 6, bat: 14, tree: 12, tentacle: 14, spider: 16, coffin: 22 } },
  { from: 1000, to: 1500, speed: [640, 720], gap: [0.82, 0.77], jitter: 0.3, obstacles: { grave: 6, hand: 6, skulls: 4, bat: 14, tree: 12, tentacle: 12, spider: 16, coffin: 12, reaper: 18 } },
];

/** Bats wait until the player has had time to learn jumping. */
const FIRST_BAT_SCORE = 35;

export function levelFor(score: number): Level {
  return LEVELS.reduce((current, level) => (score >= level.from ? level : current));
}

export function difficultyAt(score: number): { speed: number; gap: number } {
  const { from, to, speed, gap } = levelFor(score);
  const progress = Math.min(1, Math.max(0, (score - from) / (to - from)));
  return {
    speed: speed[0] + (speed[1] - speed[0]) * progress,
    gap: gap[0] + (gap[1] - gap[0]) * progress,
  };
}

/** Picks a weighted obstacle for the current score. `roll` is from 0 up to 1. */
export function pickObstacle(score: number, roll: number): ObstacleKind {
  const choices = (Object.entries(levelFor(score).obstacles) as [ObstacleKind, number][])
    .filter(([kind]) => kind !== 'bat' || score > FIRST_BAT_SCORE);
  let remaining = roll * choices.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [kind, weight] of choices) {
    remaining -= weight;
    if (remaining < 0) return kind;
  }
  return choices[choices.length - 1][0];
}

export interface RunnerInput {
  jump: boolean;
  duck: boolean;
}

export interface RunnerObstacle {
  id: number;
  x: number;
  kind: ObstacleKind;
}

export interface RunnerState {
  status: 'running' | 'dead' | 'complete';
  score: number;
  activeSeconds: number;
  deaths: number;
  speed: number;
  /** Ground covered so far, used to scroll the scenery at the same pace as obstacles. */
  distance: number;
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
    speed: LEVELS[0].speed[0],
    distance: 0,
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
  const { speed, gap } = difficultyAt(score);
  let spawnIn = previous.spawnIn - dt;
  let rng = previous.rng;
  let nextObstacleId = previous.nextObstacleId;
  const obstacles = previous.obstacles
    .map((obstacle) => ({ ...obstacle, x: obstacle.x - speed * dt }))
    .filter((obstacle) => obstacle.x + OBSTACLES[obstacle.kind].width > -20);

  if (spawnIn <= 0 && (endless || score < FINAL_CHASE_SCORE)) {
    let roll: number;
    [rng, roll] = nextRandom(rng);
    obstacles.push({ id: nextObstacleId++, x: RUNNER_WIDTH + 30, kind: pickObstacle(score, roll) });
    [rng, roll] = nextRandom(rng);
    spawnIn = gap + roll * levelFor(score).jitter;
  }

  const ducking = input.duck && onGround;
  const playerHeight = ducking ? 26 : 46;
  const playerBox = { x: DINO_X + 24, y: playerY - playerHeight, width: ducking ? 34 : 44, height: playerHeight };
  const collided = obstacles.some((obstacle) => {
    const { width, height, altitude, hangs } = OBSTACLES[obstacle.kind];
    const bottom = GROUND_Y - altitude;
    const top = hangs ? -RUNNER_HEIGHT : bottom - height + 4;
    return overlaps(playerBox, { x: obstacle.x + 5, y: top, width: width - 10, height: bottom - top });
  });

  return {
    ...previous,
    status: collided ? 'dead' : !endless && score >= SCORE_TO_AWAKEN ? 'complete' : 'running',
    score,
    activeSeconds,
    speed,
    distance: previous.distance + speed * dt,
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
    const { width, altitude } = OBSTACLES[obstacle.kind];
    const distance = Math.abs(obstacle.x + width / 2 - center);
    if (altitude > 0) crouching ||= distance < width / 2 + RUNAWAY_WIDTH;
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
