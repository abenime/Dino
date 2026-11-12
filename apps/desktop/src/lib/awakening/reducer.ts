export type AwakeningState = 'game' | 'transformation' | 'browser';

export type AwakeningEvent =
  | { type: 'score-changed'; score: number; reducedMotion?: boolean }
  | { type: 'transition-completed' }
  | { type: 'transition-failed' }
  | { type: 'launch'; onboardingComplete: boolean }
  | { type: 'replay-requested' }
  | { type: 'suspended' };

export interface AwakeningResult {
  state: AwakeningState;
  persistOnboardingComplete: boolean;
  visual?: 'short-crossfade';
  retainExistingCompletion?: true;
}

export function reduceAwakening(state: AwakeningState, event: AwakeningEvent): AwakeningResult {
  if (event.type === 'launch') {
    return {
      state: event.onboardingComplete ? 'browser' : 'game',
      persistOnboardingComplete: false,
    };
  }

  if (event.type === 'replay-requested' && state === 'browser') {
    return {
      state: 'game',
      persistOnboardingComplete: false,
      retainExistingCompletion: true,
    };
  }

  if (event.type === 'score-changed' && state === 'game' && Number.isFinite(event.score) && event.score >= 100) {
    return {
      state: 'transformation',
      persistOnboardingComplete: false,
      ...(event.reducedMotion ? { visual: 'short-crossfade' as const } : {}),
    };
  }

  if (event.type === 'transition-completed' && state === 'transformation') {
    return { state: 'browser', persistOnboardingComplete: true };
  }

  if (event.type === 'transition-failed' && state === 'transformation') {
    return { state: 'game', persistOnboardingComplete: false };
  }

  return { state, persistOnboardingComplete: false };
}
