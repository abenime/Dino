import { isPlainObject, jsonEqual } from './json-schema-validation.mjs';

export const AWAKENING_STATES = Object.freeze(['game', 'transformation', 'browser']);
export const AWAKENING_SCORE_THRESHOLD = 100;
export const MAX_AWAKENING_SCORE = 1_000_000;

function exactKeys(value, required, optional = []) {
  if (!isPlainObject(value)) return false;
  const allowed = new Set([...required, ...optional]);
  return required.every((key) => Object.hasOwn(value, key)) && Object.keys(value).every((key) => allowed.has(key));
}

function validateAwakeningEvent(event) {
  if (!isPlainObject(event) || typeof event.type !== 'string') throw new TypeError('awakening event must be an object with a type');

  switch (event.type) {
    case 'score-changed':
      if (!exactKeys(event, ['type', 'score'], ['reducedMotion'])) throw new TypeError('score-changed event has missing or extra fields');
      if (!Number.isInteger(event.score) || event.score < 0 || event.score > MAX_AWAKENING_SCORE) throw new RangeError('score-changed score is outside the supported bounds');
      if (event.reducedMotion !== undefined && typeof event.reducedMotion !== 'boolean') throw new TypeError('score-changed reducedMotion must be boolean');
      return;
    case 'launch':
      if (!exactKeys(event, ['type', 'onboardingComplete']) || typeof event.onboardingComplete !== 'boolean') throw new TypeError('launch event must contain only a boolean onboardingComplete field');
      return;
    case 'transition-completed':
    case 'transition-failed':
    case 'replay-requested':
    case 'suspended':
      if (!exactKeys(event, ['type'])) throw new TypeError(`${event.type} event must not contain extra fields`);
      return;
    default:
      throw new TypeError(`unsupported awakening event type: ${event.type}`);
  }
}

export function reduceAwakening(from, event) {
  if (!AWAKENING_STATES.includes(from)) throw new TypeError(`unsupported awakening state: ${from}`);
  validateAwakeningEvent(event);

  const unchanged = { state: from, persistOnboardingComplete: false };
  switch (event.type) {
    case 'score-changed':
      if (from !== 'game' || event.score < AWAKENING_SCORE_THRESHOLD) return unchanged;
      return event.reducedMotion === true
        ? { state: 'transformation', persistOnboardingComplete: false, visual: 'short-crossfade' }
        : { state: 'transformation', persistOnboardingComplete: false };
    case 'transition-completed':
      return from === 'transformation'
        ? { state: 'browser', persistOnboardingComplete: true }
        : unchanged;
    case 'transition-failed':
      return from === 'transformation'
        ? { state: 'game', persistOnboardingComplete: false }
        : unchanged;
    case 'launch':
      return from === 'game' && event.onboardingComplete
        ? { state: 'browser', persistOnboardingComplete: false }
        : unchanged;
    case 'replay-requested':
      return from === 'browser'
        ? { state: 'game', persistOnboardingComplete: false, retainExistingCompletion: true }
        : unchanged;
    case 'suspended':
      return unchanged;
    default:
      throw new TypeError(`unsupported awakening event type: ${event.type}`);
  }
}

export function validateAwakeningVectorOutcomes(document, label = 'shared/test-vectors/awakening-state-machine.json') {
  const errors = [];
  if (!isPlainObject(document) || !Array.isArray(document.vectors)) return [`${label}: cannot execute vectors from an invalid document shape`];

  for (const vector of document.vectors) {
    const vectorLabel = `${label} vector ${JSON.stringify(vector?.name ?? '<missing>')}`;
    try {
      const actual = reduceAwakening(vector.from, vector.event);
      if (!jsonEqual(actual, vector.expected)) {
        errors.push(`${vectorLabel}: expected ${JSON.stringify(vector.expected)}, got ${JSON.stringify(actual)}`);
      }
    } catch (error) {
      errors.push(`${vectorLabel}: reducer rejected the vector (${error.message})`);
    }
  }
  return errors;
}
