<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { reduceAwakening, type AwakeningState } from './lib/awakening/reducer';
  import { getDino, getTheme, themeStyle } from './lib/browser/themes';
  import BrowserShell from './lib/components/BrowserShell.svelte';
  import Runner from './lib/game/Runner.svelte';
  import { browserStore } from './lib/stores/browser';
  import Transformation from './lib/transformation/Transformation.svelte';

  type AppPhase = 'loading' | AwakeningState;
  let phase: AppPhase = 'loading';
  let started = false;
  let observedReplayNonce = 0;
  /** The game stays on screen behind the blood until it is fully hidden. */
  let gameHidden = false;
  let runnerAttempt = 0;

  $: theme = getTheme($browserStore.settings.themeId);
  $: browserVisible = phase === 'browser';
  $: if (started && $browserStore.replayNonce !== observedReplayNonce) {
    observedReplayNonce = $browserStore.replayNonce;
    const replay = reduceAwakening(phase === 'loading' ? 'browser' : phase, { type: 'replay-requested' });
    phase = replay.state;
  }

  function beginAwakening(): void {
    gameHidden = false;
    const result = reduceAwakening(phase === 'loading' ? 'game' : phase, {
      type: 'score-changed',
      score: 100,
      reducedMotion: $browserStore.settings.reducedMotion,
    });
    phase = result.state;
  }

  async function finishAwakening(): Promise<void> {
    const result = reduceAwakening(phase === 'loading' ? 'transformation' : phase, { type: 'transition-completed' });
    phase = result.state;
    if (!result.persistOnboardingComplete) return;

    // Make the browser phase and its child-view geometry observable before the
    // durable completion bit can be written.
    await tick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    browserStore.completeOnboarding();
  }

  function failAwakening(): void {
    const result = reduceAwakening(phase === 'loading' ? 'transformation' : phase, { type: 'transition-failed' });
    phase = result.state;
    runnerAttempt += 1;
    browserStore.awakeningFailed();
  }

  onMount(() => {
    let disposed = false;
    const onVisibilityChange = (): void => {
      if (document.visibilityState === 'hidden' && phase === 'transformation') {
        phase = reduceAwakening(phase, { type: 'suspended' }).state;
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    void (async () => {
      await browserStore.initialize();
      if (disposed) return;
      const launch = reduceAwakening('game', {
        type: 'launch',
        onboardingComplete: $browserStore.onboardingComplete,
      });
      phase = launch.state;
      observedReplayNonce = $browserStore.replayNonce;
      started = true;
    })();

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      browserStore.dispose();
    };
  });
</script>

<svelte:head>
  <meta name="theme-color" content={theme.palette.background} />
</svelte:head>

<div class="app-theme" style={themeStyle(theme)} data-theme={theme.id}>
  {#if $browserStore.hydrated}
    <BrowserShell state={$browserStore} {browserVisible} />
  {:else}
    <div class="loading-shell" role="status">
      <img src={getDino($browserStore.settings.dinoId).assetUrl} alt="" />
      <span>Starting Dino…</span>
    </div>
  {/if}

  {#if $browserStore.hydrated && (phase === 'game' || (phase === 'transformation' && !gameHidden))}
    {#key runnerAttempt}
      <Runner
        dinoId={$browserStore.settings.dinoId}
        reducedMotion={$browserStore.settings.reducedMotion}
        onAwaken={beginAwakening}
      />
    {/key}
  {/if}
  {#if phase === 'transformation'}
    <Transformation
      reducedMotion={$browserStore.settings.reducedMotion}
      onCovered={() => { gameHidden = true; }}
      onDone={() => { void finishAwakening(); }}
      onFailed={failAwakening}
    />
  {/if}
</div>
