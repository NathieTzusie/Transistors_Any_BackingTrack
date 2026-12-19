(function (root) {
  'use strict';

  const SUBDIVISIONS = [
    { value: 1, label: '4分' },
    { value: 2, label: '8分' },
    { value: 3, label: '三连音' },
    { value: 4, label: '16分' }
  ];

  const LOOP_STEP_CHOICES = [1, 2, 4];

  function clampBpm(val, fallback) {
    const n = Math.round(Number(val));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(40, Math.min(240, n));
  }

  function clampStep(val, fallback) {
    const n = Math.round(Number(val));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(1, Math.min(10, n));
  }

  function createTrainer(initialConfig) {
    const cfg = initialConfig || {};
    let startBpm = clampBpm(cfg.startBpm, 90);
    let targetBpm = Math.max(startBpm, clampBpm(cfg.targetBpm, 130));
    let stepBpm = clampStep(cfg.stepBpm, 4);
    let loopsPerStep = LOOP_STEP_CHOICES.includes(Number(cfg.loopsPerStep)) ? Number(cfg.loopsPerStep) : 2;
    let subdivision = [1, 2, 3, 4].includes(Number(cfg.subdivision)) ? Number(cfg.subdivision) : 1;

    let enabled = false;
    let paused = false;
    let currentBpm = startBpm;
    let loopsInCurrentStep = 0;
    let totalLoopsCompleted = 0;
    let reachedTarget = currentBpm >= targetBpm;

    function getState() {
      const span = targetBpm - startBpm;
      let progressPct = 0;
      if (span <= 0) {
        progressPct = reachedTarget ? 100 : 0;
      } else {
        progressPct = Math.max(0, Math.min(100, Math.round(((currentBpm - startBpm) / span) * 100)));
      }
      const nextBpm = reachedTarget ? targetBpm : Math.min(targetBpm, currentBpm + stepBpm);
      return {
        enabled,
        paused,
        startBpm,
        targetBpm,
        stepBpm,
        loopsPerStep,
        subdivision,
        currentBpm,
        loopsInCurrentStep,
        totalLoopsCompleted,
        reachedTarget,
        progressPct,
        nextBpm
      };
    }

    function configure(patch) {
      if (!patch || typeof patch !== 'object') return getState();
      if (patch.startBpm !== undefined) {
        startBpm = clampBpm(patch.startBpm, startBpm);
        if (targetBpm < startBpm) targetBpm = startBpm;
      }
      if (patch.targetBpm !== undefined) {
        targetBpm = Math.max(startBpm, clampBpm(patch.targetBpm, targetBpm));
      }
      if (patch.stepBpm !== undefined) {
        stepBpm = clampStep(patch.stepBpm, stepBpm);
      }
      if (patch.loopsPerStep !== undefined && LOOP_STEP_CHOICES.includes(Number(patch.loopsPerStep))) {
        loopsPerStep = Number(patch.loopsPerStep);
      }
      if (patch.subdivision !== undefined && [1, 2, 3, 4].includes(Number(patch.subdivision))) {
        subdivision = Number(patch.subdivision);
      }
      if (!enabled) {
        currentBpm = startBpm;
      } else {
        currentBpm = Math.max(40, Math.min(240, currentBpm));
      }
      reachedTarget = currentBpm >= targetBpm;
      return getState();
    }

    function start() {
      enabled = true;
      paused = false;
      currentBpm = startBpm;
      loopsInCurrentStep = 0;
      totalLoopsCompleted = 0;
      reachedTarget = currentBpm >= targetBpm;
      return getState();
    }

    function togglePause() {
      if (enabled) {
        paused = !paused;
      }
      return getState();
    }

    function resetToStart() {
      currentBpm = startBpm;
      loopsInCurrentStep = 0;
      totalLoopsCompleted = 0;
      paused = false;
      reachedTarget = currentBpm >= targetBpm;
      return getState();
    }

    function stop() {
      enabled = false;
      paused = false;
      loopsInCurrentStep = 0;
      return getState();
    }

    function onLoopCompleted() {
      if (!enabled) {
        return { changedBpm: false, bpm: currentBpm, justReachedTarget: false, state: getState() };
      }
      totalLoopsCompleted += 1;
      if (paused || reachedTarget) {
        return { changedBpm: false, bpm: currentBpm, justReachedTarget: false, state: getState() };
      }

      loopsInCurrentStep += 1;
      if (loopsInCurrentStep >= loopsPerStep) {
        loopsInCurrentStep = 0;
        const next = Math.min(targetBpm, currentBpm + stepBpm);
        const changed = next !== currentBpm;
        currentBpm = next;
        reachedTarget = currentBpm >= targetBpm;
        return {
          changedBpm: changed,
          bpm: currentBpm,
          justReachedTarget: changed && reachedTarget,
          state: getState()
        };
      }

      return { changedBpm: false, bpm: currentBpm, justReachedTarget: false, state: getState() };
    }

    return {
      getState,
      configure,
      start,
      togglePause,
      resetToStart,
      stop,
      onLoopCompleted
    };
  }

  const SpeedTrainerAPI = {
    SUBDIVISIONS,
    LOOP_STEP_CHOICES,
    createTrainer
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.SpeedTrainer = SpeedTrainerAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SpeedTrainerAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
