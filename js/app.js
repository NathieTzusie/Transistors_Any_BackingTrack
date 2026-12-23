(function (root) {
  'use strict';

  const { Chords, SongForm, HarmonyAdvisor, LeadSheet, Patterns, AudioEngine, Fretboard, Storage, SpeedTrainer, GuitarRig, PitchAnalyzer, Tuner, RhythmPatterns, BassGrooves, RhythmDetector, RhythmCoach, Recorder, SoloTranscriber, MidiExport, EarTrainer, WorkspaceModes } = root.BackingTrack;

  const MAX_MAIN_BARS = 16;
  const CAPTURE_PROFILE_KEY = 'transistor_backing_capture_profile_v1';
  const INSTRUMENT_MODE_KEY = 'transistor_backing_instrument_mode_v1';

  function loadSavedCaptureProfile() {
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem(CAPTURE_PROFILE_KEY) : null;
      return v === 'mic' ? 'mic' : 'di';
    } catch (_) {
      return 'di';
    }
  }

  function loadSavedInstrumentMode() {
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem(INSTRUMENT_MODE_KEY) : null;
      return (v === 'bass4' || v === 'bass5') ? v : 'guitar';
    } catch (_) {
      return 'guitar';
    }
  }

  // Application State
  const state = {
    workspaceMode: WorkspaceModes ? WorkspaceModes.loadSavedMode() : 'create',
    instrumentMode: loadSavedInstrumentMode(),
    bpm: 108,
    beatsPerBar: 4,
    genre: 'rock',
    keysVoice: 'piano',
    swingAmount: 'auto',
    dynamics: 'natural',
    complexity: 3,
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: true,
    introBars: 2,
    outroEnabled: true,
    outroBars: 2,
    songForm: SongForm ? SongForm.createDefaultSongForm({ beatsPerBar: 4, complexity: 3 }) : null,
    expandedMainSpecs: [],
    sections: {
      intro: [],
      main: [],
      outro: []
    },
    selectedSlot: { section: 'main', barIndex: 0, beatIndex: 0 },
    paletteMode: 'root', // 'root' | 'diatonic' | 'advisor'
    paletteStepMode: 'beat', // 'beat' | 'bar'
    advisorCategory: 'all',
    leadSheetPaperMode: false,
    paletteRoot: 'C',
    scaleMode: 'chord',  // 'chord' | 'pentatonic' | 'blues'
    fretboardOpen: true,
    fretPosition: 'all',
    cagedShape: 'off',
    livePitchEnabled: true,
    livePitchEquivalents: true,
    captureProfile: loadSavedCaptureProfile(),
    tunerOpen: false,
    tunerMode: 'guitar',
    tunerPresetId: 'standard',
    tunerA4Hz: 440,
    tunerLockedStringIdx: null,
    tunerMuteRig: true,
    rhythmPresetAId: 'folk-island',
    rhythmPresetBId: 'folk-chuck',
    rhythmComboEnabled: false,
    rhythmStepsA: RhythmPatterns ? RhythmPatterns.getPresetById('folk-island').steps.slice() : [],
    rhythmStepsB: RhythmPatterns ? RhythmPatterns.getPresetById('folk-chuck').steps.slice() : [],
    bassPresetAId: 'rock-8th',
    bassPresetBId: 'funk-pocket',
    bassStepsA: BassGrooves ? BassGrooves.getPresetById('rock-8th').steps.slice() : [],
    bassStepsB: BassGrooves ? BassGrooves.getPresetById('funk-pocket').steps.slice() : [],
    rhythmDetectMode: 'full',
    rhythmLatencyMs: 0,
    rhythmMuteBackingGuitar: true,
    rhythmCoachingActive: false,
    loopRange: null,
    irPreviewOpen: false,
    earRevealed: false,
    activePresetId: 'rock-am',
    customTitle: '',
    autoTransposeOnKeyChange: false,
    pendingTranspose: null
  };

  function isBassMode(m) {
    const x = m || state.instrumentMode;
    return x === 'bass4' || x === 'bass5';
  }

  let compiledTimeline = null;
  let lastDSLIR = null;
  let rafId = null;
  let lastVisualChordKey = '';
  let lastVisualBarKey = '';
  let lastStreamActiveKey = '';

  const engine = AudioEngine.createEngine();
  const storage = Storage ? Storage.createStorage() : null;
  const speedTrainer = SpeedTrainer
    ? SpeedTrainer.createTrainer({ startBpm: 90, targetBpm: 130, stepBpm: 4, loopsPerStep: 2, subdivision: 1 })
    : null;
  const rig = GuitarRig ? GuitarRig.createRig(() => engine.getContext()) : null;
  const recorder = (Recorder && rig) ? Recorder.createRecorder(engine, rig) : null;
  let syncTakeUIRef = null;
  let syncRigSelectsRef = null;
  let prevBackingBassMuted = null;
  const earSession = EarTrainer ? EarTrainer.createSession() : null;
  const rhythmSession = RhythmCoach ? RhythmCoach.createSession({ detectionMode: 'full', latencyOffsetMs: 0 }) : null;
  let rhythmDetectorHandle = null;
  let rhythmDemoTimerIds = [];
  let rhythmRegisteredBarKey = '';
  let rhythmPrevBackingGuitarMuted = null;
  let rhythmLastStepHighlight = '';
  let earSingleBarLoopOwned = false;
  let rigMeterTimerId = null;
  let liveAnalyzer = null;
  let tunerRafId = null;
  let livePitchRafId = null;
  let livePrevPos = null;
  let livePrevPosTimeMs = 0;
  let liveNoteTrail = [];
  let lastActiveChordObj = null;
  let syncRigStatusUIRef = null;

  // DOM Cache
  const el = {};
  function cacheElements() {
    const ids = [
      'instrument-mode-select', 'brand-sub-text', 'solo-stream-title',
      'tab-btn-rhythm', 'rhythm-panel-title', 'rhythm-score-lbl-3', 'rhythm-score-lbl-4',
      'workspace-mode-tabs', 'mode-panel-create', 'mode-panel-solo', 'mode-panel-speed', 'mode-panel-ear', 'mode-panel-rhythm',
      'rhythm-section-status', 'rhythm-detector-badge', 'rhythm-ab-start', 'rhythm-ab-end', 'btn-rhythm-ab-clear',
      'btn-rhythm-mute-backing-gtr', 'rhythm-chord-strip', 'btn-rhythm-input', 'rhythm-capture-profile',
      'rhythm-detect-mode', 'rhythm-latency-ms', 'rhythm-latency-val', 'btn-rhythm-calibrate', 'btn-rhythm-demo',
      'rhythm-preset-select', 'rhythm-combo-toggle', 'rhythm-preset-b-select', 'rhythm-pattern-hint',
      'btn-rhythm-preview', 'btn-rhythm-clear-pattern', 'rhythm-live-chord', 'rhythm-next-chord',
      'rhythm-hand-indicator', 'rhythm-hand-label', 'rhythm-grid-a', 'rhythm-grid-b-wrap', 'rhythm-grid-b',
      'rhythm-score-overall', 'rhythm-score-timing', 'rhythm-score-direction', 'rhythm-score-chord', 'rhythm-score-hits',
      'btn-rhythm-coach-toggle', 'btn-rhythm-reset', 'rhythm-timing-rail', 'rhythm-suggestions-list',
      'btn-export-midi', 'btn-lead-sheet', 'btn-share-url',
      'lead-sheet-modal', 'lead-sheet-viewport', 'btn-leadsheet-theme', 'btn-leadsheet-print', 'btn-leadsheet-close',
      'song-form-bar', 'song-form-sections', 'song-form-chain', 'song-form-preset',
      'solo-section-status', 'solo-quick-mixer', 'solo-chord-strip',
      'solo-ab-start', 'solo-ab-end', 'btn-solo-ab-clear',
      'fret-position-select', 'caged-shape-group',
      'btn-toggle-live-pitch', 'btn-toggle-live-equivalents', 'live-pitch-panel',
      'live-pitch-note', 'live-pitch-position', 'live-pitch-freq', 'live-pitch-role',
      'live-pitch-cents-dot', 'live-pitch-cents-label', 'live-pitch-trail',
      'solo-rig-panel', 'rig-engine-badge', 'btn-rig-input', 'rig-device-select', 'rig-channel-select',
      'rig-capture-profile', 'rig-meter-fill', 'rig-clip-led', 'rig-monitor-mode',
      'btn-rig-demo-di', 'btn-rig-record', 'btn-rig-reamp', 'rig-take-badge', 'btn-rig-clear-take', 'btn-rig-export', 'btn-rig-transcribe',
      'solo-tab-modal', 'solo-tab-summary', 'solo-tab-viewport',
      'tab-quantize-select', 'tab-sensitivity-select',
      'btn-tab-export-solo-midi', 'btn-tab-export-full-midi', 'btn-tab-copy-ascii',
      'btn-tab-theme', 'btn-tab-print', 'btn-tab-close',
      'rig-amp-select', 'btn-rig-load-nam', 'rig-nam-file',
      'rig-cab-select', 'btn-rig-load-ir', 'rig-ir-file',
      'rig-drive', 'rig-gate', 'rig-eq-bass', 'rig-eq-mid', 'rig-eq-treble', 'rig-delay', 'rig-reverb', 'rig-level',
      'speed-live-pos-badge', 'speed-chord-strip', 'speed-live-bpm-val', 'speed-prog-summary', 'btn-speed-metronome',
      'speed-ab-start', 'speed-ab-end', 'btn-speed-ab-clear',
      'speed-trainer-status-badge', 'speed-next-step-hint', 'speed-progress-fill',
      'speed-start-bpm', 'speed-target-bpm', 'speed-step-bpm', 'speed-loops-group', 'speed-subdivision-group',
      'btn-speed-start', 'btn-speed-pause', 'btn-speed-reset',
      'ear-mode-title', 'ear-mode-switch', 'ear-subtype', 'ear-single-prompt',
      'ear-key-badge', 'ear-streak-badge', 'ear-difficulty', 'ear-bar-count',
      'btn-ear-new', 'btn-ear-play', 'btn-ear-tonic', 'btn-ear-loop-bar', 'btn-ear-toggle-reveal',
      'ear-chord-strip', 'ear-prompt-label', 'ear-candidates', 'ear-analysis-box',
      'preset-select', 'btn-open-save-bar', 'save-library-panel', 'save-prog-name',
      'btn-save-new', 'btn-save-overwrite', 'btn-export-json', 'btn-import-json',
      'import-json-input', 'btn-close-save-panel', 'saved-prog-list',
      'btn-play', 'btn-stop', 'loop-mode', 'btn-arm-outro',
      'btn-metronome', 'sound-mode', 'sample-status-badge', 'btn-export-wav', 'bpm-input', 'bpm-range', 'btn-tap-tempo',
      'global-master-vol', 'global-master-vol-val', 'btn-toggle-global-mixer', 'global-mixer-drawer', 'btn-reset-global-mixer',
      'btn-toggle-tuner', 'global-tuner-drawer', 'btn-tuner-input', 'tuner-capture-profile', 'tuner-channel-select',
      'tuner-mute-rig', 'tuner-status-badge', 'tuner-note-name', 'tuner-freq-hz', 'tuner-cents-badge',
      'tuner-guidance', 'tuner-needle', 'tuner-mode-switch', 'tuner-preset-select', 'tuner-a4-select', 'tuner-string-buttons',
      'btn-bars-dec', 'btn-bars-inc', 'main-bars-val', 'time-sig',
      'key-root', 'key-mode', 'auto-transpose-toggle', 'key-transpose-banner',
      'transpose-banner-msg', 'transpose-banner-preview', 'btn-confirm-transpose',
      'btn-confirm-transpose-auto', 'btn-cancel-transpose', 'genre-select', 'swing-select', 'dynamics-select', 'keys-voice-select', 'complexity-pills',
      'intro-toggle', 'intro-bars', 'outro-toggle', 'outro-bars',
      'live-position-badge', 'live-complexity-tag', 'live-chord-symbol',
      'live-beat-dots', 'next-chord-symbol', 'live-scale-name', 'live-chord-tones',
      'scale-mode-group', 'btn-toggle-fretboard', 'fretboard-drawer',
      'fretboard-scale-caption', 'fretboard-container',
      'timeline-summary-badge', 'timeline-viewport', 'timeline-canvas',
      'timeline-playhead', 'timeline-rows',
      'palette-mode-switch', 'palette-target-badge', 'btn-cycle-slot-dyn', 'palette-step-switch', 'palette-root-tabs', 'palette-chips',
      'btn-dsl-ir', 'btn-dsl-help', 'dsl-help-box', 'dsl-input',
      'btn-apply-dsl', 'btn-sync-dsl', 'dsl-status', 'dsl-ir-preview',
      'studio-toast'
    ];
    ids.forEach((id) => {
      el[id] = document.getElementById(id);
    });
    el.studioShell = document.querySelector('.studio-shell');
  }

  let toastTimer = null;
  function showToast(msg) {
    if (!el['studio-toast']) return;
    el['studio-toast'].textContent = msg;
    el['studio-toast'].classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el['studio-toast'].classList.remove('show');
    }, 2400);
  }

  function formatTimeSig(beatsPerBar) {
    return Number(beatsPerBar) === 6 ? '6/8' : `${beatsPerBar || 4}/4`;
  }

  function resizeBarArray(arr, targetCount, beatsPerBar, fillType) {
    const out = (arr || []).slice(0, targetCount).map((bar) => {
      const b = (bar.beats || []).slice(0, beatsPerBar);
      const lastTok = b.length ? b[b.length - 1] : '';
      const hasTrailingChord = lastTok && lastTok !== 'NC';
      while (b.length < beatsPerBar) {
        b.push(hasTrailingChord ? 'hold' : (fillType === 'nc' ? 'NC' : 'hold'));
      }
      return { beats: b };
    });
    while (out.length < targetCount) {
      out.push(Chords.createEmptyBar(beatsPerBar, fillType));
    }
    return out;
  }

  function getFlatBarSequence() {
    const seq = [];
    if (state.introEnabled) {
      state.sections.intro.forEach((_, idx) => seq.push({ section: 'intro', barIndex: idx }));
    }
    state.sections.main.forEach((_, idx) => seq.push({ section: 'main', barIndex: idx }));
    if (state.outroEnabled) {
      state.sections.outro.forEach((_, idx) => seq.push({ section: 'outro', barIndex: idx }));
    }
    return seq;
  }

  function getBarWidthPx() {
    if (state.beatsPerBar === 6) return 210;
    return state.beatsPerBar === 3 ? 138 : 164;
  }

  function syncMixerUIFromEngine() {
    const mixer = engine.getMixerState();
    const anySolo = Object.values(mixer).some((m) => m.solo);
    document.querySelectorAll('.vol-slider').forEach((slider) => {
      const inst = slider.dataset.inst;
      if (mixer[inst]) slider.value = String(Math.round((mixer[inst].volume || 0) * 100));
    });
    document.querySelectorAll('[data-inst-pct]').forEach((label) => {
      const inst = label.dataset.instPct;
      if (mixer[inst]) label.textContent = `${Math.round((mixer[inst].volume || 0) * 100)}%`;
    });
    document.querySelectorAll('.ms-btn').forEach((btn) => {
      const inst = btn.dataset.inst;
      const action = btn.dataset.action;
      if (mixer[inst]) {
        btn.classList.toggle('active', Boolean(action === 'mute' ? mixer[inst].muted : mixer[inst].solo));
      }
    });
    if (el['solo-quick-mixer']) {
      el['solo-quick-mixer'].querySelectorAll('[data-quick-inst]').forEach((btn) => {
        const inst = btn.dataset.quickInst;
        const ch = mixer[inst];
        if (!ch) return;
        const isAudible = anySolo ? (ch.solo && !ch.muted) : !ch.muted;
        btn.classList.toggle('active', isAudible);
      });
    }
    if (typeof engine.getMasterVolume === 'function') {
      const pct = Math.round(engine.getMasterVolume() * 100);
      if (el['global-master-vol']) el['global-master-vol'].value = String(pct);
      if (el['global-master-vol-val']) el['global-master-vol-val'].textContent = `${pct}%`;
    }
  }

  function renderSavedLibraryUI() {
    const savedItems = storage ? storage.list() : [];

    // Update Preset dropdown with User Saved optgroup + Built-in optgroup
    if (el['preset-select']) {
      const parts = [];
      if (savedItems.length) {
        parts.push(`<optgroup label="我的保存 (${savedItems.length})">`);
        savedItems.forEach((item) => {
          parts.push(`<option value="${escapeAttr(item.id)}">★ ${escapeHtml(item.name)}</option>`);
        });
        parts.push('</optgroup>');
      }
      parts.push('<optgroup label="内置预设">');
      Chords.PRESETS.forEach((p) => {
        parts.push(`<option value="${escapeAttr(p.id)}">${escapeHtml(p.name)}</option>`);
      });
      parts.push('</optgroup>');
      el['preset-select'].innerHTML = parts.join('');
      el['preset-select'].value = state.activePresetId;
    }

    if (el['btn-open-save-bar']) {
      el['btn-open-save-bar'].textContent = savedItems.length
        ? `保存 / 我的库 (${savedItems.length})`
        : '保存 / 我的库';
    }

    const activeUserItem = savedItems.find((x) => x.id === state.activePresetId);
    if (el['btn-save-overwrite']) {
      el['btn-save-overwrite'].classList.toggle('hidden', !activeUserItem);
    }

    if (!el['saved-prog-list']) return;
    if (!savedItems.length) {
      el['saved-prog-list'].innerHTML = '<span class="saved-empty-hint">还没有保存的和弦进行，输入名称点击「保存为新伴奏」即可保存在当前浏览器中。</span>';
      return;
    }

    el['saved-prog-list'].innerHTML = savedItems.map((item) => {
      const isActive = item.id === state.activePresetId;
      const keyTxt = `${item.songKey.root}${item.songKey.mode === 'minor' ? 'm' : ''}`;
      const barsCount = (item.sections && item.sections.main && item.sections.main.length) || 4;
      return (
        `<div class="saved-prog-chip${isActive ? ' active' : ''}" data-load-saved="${escapeAttr(item.id)}" title="点击加载该伴奏">` +
          `<span class="saved-prog-name">${escapeHtml(item.name)}</span>` +
          `<span class="saved-prog-meta">${escapeHtml(keyTxt)} · ${item.bpm}bpm · ${barsCount}小节</span>` +
          `<button type="button" class="saved-prog-del" data-del-saved="${escapeAttr(item.id)}" title="删除该保存">×</button>` +
        `</div>`
      );
    }).join('');

    el['saved-prog-list'].querySelectorAll('[data-load-saved]').forEach((chip) => {
      chip.addEventListener('click', (e) => {
        const delBtn = e.target.closest('[data-del-saved]');
        if (delBtn) {
          e.stopPropagation();
          const idToDel = delBtn.dataset.delSaved;
          const target = storage.get(idToDel);
          if (storage.remove(idToDel)) {
            if (state.activePresetId === idToDel) {
              state.activePresetId = Chords.PRESETS[0].id;
            }
            renderSavedLibraryUI();
            showToast(`已删除「${target ? target.name : '伴奏'}」`);
          }
          return;
        }
        if (engine.isPlaying()) engine.stop();
        loadPreset(chip.dataset.loadSaved);
        updatePlayButtonUI();
      });
    });
  }

  function syncExpandedMainFromSongForm() {
    if (!SongForm || !state.songForm) {
      state.expandedMainSpecs = [];
      return;
    }
    state.songForm = SongForm.normalizeSongForm(state.songForm, state);
    state.expandedMainSpecs = SongForm.expandMainSpecs(state, Chords);
    state.sections.main = state.expandedMainSpecs.map((s) => ({ beats: s.bar.beats.slice() }));
    if (state.songForm.sections.A) {
      state.complexity = state.songForm.sections.A.complexity;
    }
  }

  function getActiveFormSection() {
    if (!SongForm || !state.songForm || !state.songForm.sections) return null;
    const id = state.songForm.activeSectionId;
    return state.songForm.sections[id] || state.songForm.sections.A || null;
  }

  function resolveMainEditTarget(flatBarIndex) {
    if (SongForm && state.songForm && state.expandedMainSpecs[flatBarIndex]) {
      const spec = state.expandedMainSpecs[flatBarIndex];
      const sec = state.songForm.sections[spec.sectionId];
      if (sec && sec.bars[spec.barInSection]) {
        return { bar: sec.bars[spec.barInSection], sectionId: spec.sectionId, barInSection: spec.barInSection, barsArr: sec.bars };
      }
    }
    const bar = state.sections.main[flatBarIndex];
    return bar ? { bar, sectionId: 'A', barInSection: flatBarIndex, barsArr: state.sections.main } : null;
  }

  function renderSongFormBar() {
    if (!SongForm || !state.songForm || !el['song-form-bar']) return;
    const sf = state.songForm;

    if (el['song-form-sections']) {
      el['song-form-sections'].innerHTML = SongForm.SECTION_IDS.map((id) => {
        const meta = SongForm.SECTION_META[id];
        const sec = sf.sections[id];
        const isEnabled = Boolean(sec && sec.enabled);
        const isActive = isEnabled && sf.activeSectionId === id;
        const secCls = `form-sec-btn is-sec-${id.toLowerCase()}${isEnabled ? ' is-enabled' : ''}${isActive ? ' is-active' : ''}`;
        if (!isEnabled) {
          return `<button type="button" class="${secCls}" data-form-enable="${id}" title="启用并编辑 ${meta.name}">+ ${meta.name}</button>`;
        }
        const delBtn = id !== 'A'
          ? `<span class="form-sec-disable" data-form-disable="${id}" title="停用 ${meta.name}">×</span>`
          : '';
        return `<button type="button" class="${secCls}" data-form-focus="${id}" title="编辑 ${meta.name}（${sec.bars.length} 小节 · Lv.${sec.complexity}）">${meta.name} · Lv.${sec.complexity}${delBtn}</button>`;
      }).join('');

      el['song-form-sections'].querySelectorAll('[data-form-enable]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.formEnable;
          state.songForm = SongForm.enableSection(state.songForm, id, state, Chords);
          syncExpandedMainFromSongForm();
          const firstIdx = state.expandedMainSpecs.findIndex((s) => s.sectionId === id);
          if (firstIdx >= 0) state.selectedSlot = { section: 'main', barIndex: firstIdx, beatIndex: 0 };
          syncDSLInputFromTimeline();
          refreshArrangementAndTimeline();
          showToast(`已启用 ${SongForm.SECTION_META[id].name}（可在上方单独调小节数与复杂度）`);
        });
      });

      el['song-form-sections'].querySelectorAll('[data-form-focus]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const dis = e.target.closest('[data-form-disable]');
          if (dis) {
            e.stopPropagation();
            const disId = dis.dataset.formDisable;
            state.songForm = SongForm.disableSection(state.songForm, disId);
            syncExpandedMainFromSongForm();
            state.selectedSlot = { section: 'main', barIndex: 0, beatIndex: 0 };
            syncDSLInputFromTimeline();
            refreshArrangementAndTimeline();
            showToast(`已移除 ${SongForm.SECTION_META[disId].name}`);
            return;
          }
          const id = btn.dataset.formFocus;
          state.songForm.activeSectionId = id;
          const firstIdx = state.expandedMainSpecs.findIndex((s) => s.sectionId === id);
          if (firstIdx >= 0) state.selectedSlot = { section: 'main', barIndex: firstIdx, beatIndex: 0 };
          syncControlsFromState();
          renderTimeline();
        });
      });
    }

    if (el['song-form-chain']) {
      const chips = sf.chain.map((id, idx) => {
        const delHtml = sf.chain.length > 1
          ? `<span class="chain-del" data-chain-del="${idx}" title="从播放链移除">×</span>`
          : '';
        return (
          `<span class="form-chain-chip is-sec-${id.toLowerCase()}" data-chain-focus="${id}" data-chain-idx="${idx}" title="点击定位到第 ${idx + 1} 段 (${id})">${id}${delHtml}</span>`
        );
      }).join('<span class="form-chain-arrow">→</span>');

      const addButtons = sf.chain.length < SongForm.MAX_CHAIN_LENGTH
        ? SongForm.SECTION_IDS.filter((id) => sf.sections[id] && sf.sections[id].enabled)
            .map((id) => `<button type="button" class="form-chain-add" data-chain-add="${id}" title="追加 ${id} 段到播放链末尾">+${id}</button>`)
            .join('')
        : '';

      el['song-form-chain'].innerHTML = chips + (addButtons ? ` ${addButtons}` : '');

      el['song-form-chain'].querySelectorAll('[data-chain-focus]').forEach((chip) => {
        chip.addEventListener('click', (e) => {
          const delEl = e.target.closest('[data-chain-del]');
          if (delEl) {
            e.stopPropagation();
            const delIdx = Number(delEl.dataset.chainDel);
            if (state.songForm.chain.length > 1) {
              state.songForm.chain.splice(delIdx, 1);
              syncExpandedMainFromSongForm();
              state.selectedSlot = { section: 'main', barIndex: 0, beatIndex: 0 };
              syncDSLInputFromTimeline();
              refreshArrangementAndTimeline();
            }
            return;
          }
          const cIdx = Number(chip.dataset.chainIdx);
          const id = chip.dataset.chainFocus;
          state.songForm.activeSectionId = id;
          const targetIdx = state.expandedMainSpecs.findIndex((s) => s.chainIndex === cIdx);
          if (targetIdx >= 0) state.selectedSlot = { section: 'main', barIndex: targetIdx, beatIndex: 0 };
          syncControlsFromState();
          renderTimeline();
        });
      });

      el['song-form-chain'].querySelectorAll('[data-chain-add]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.chainAdd;
          if (state.songForm.chain.length < SongForm.MAX_CHAIN_LENGTH) {
            state.songForm.chain.push(id);
            syncExpandedMainFromSongForm();
            syncDSLInputFromTimeline();
            refreshArrangementAndTimeline();
          }
        });
      });
    }

    if (el['song-form-preset']) {
      const detected = SongForm.detectFormPresetId(sf);
      if (detected !== 'custom') {
        el['song-form-preset'].value = detected;
      }
    }
  }

  function saveCurrentProgression(overwriteExisting) {
    if (!storage) return;
    const activeUserItem = storage.get(state.activePresetId);
    const inputName = el['save-prog-name'] ? el['save-prog-name'].value.trim() : '';
    const finalName = inputName || (overwriteExisting && activeUserItem ? activeUserItem.name : Storage.suggestName(state));

    const entry = {
      id: overwriteExisting && activeUserItem ? activeUserItem.id : undefined,
      name: finalName,
      bpm: state.bpm,
      beatsPerBar: state.beatsPerBar,
      genre: state.genre,
      keysVoice: state.keysVoice,
      swingAmount: state.swingAmount,
      dynamics: state.dynamics,
      complexity: state.complexity,
      songKey: { root: state.songKey.root, mode: state.songKey.mode },
      introEnabled: state.introEnabled,
      introBars: state.introBars,
      outroEnabled: state.outroEnabled,
      outroBars: state.outroBars,
      songForm: SongForm && state.songForm && SongForm.isMultiForm(state.songForm)
        ? SongForm.cloneSongForm(state.songForm)
        : null,
      sections: {
        intro: state.sections.intro.map((b) => ({ beats: b.beats.slice() })),
        main: state.sections.main.map((b) => ({ beats: b.beats.slice() })),
        outro: state.sections.outro.map((b) => ({ beats: b.beats.slice() }))
      },
      dsl: SongForm && state.songForm && SongForm.isMultiForm(state.songForm)
        ? SongForm.serializeSongFormDSL(state, Chords)
        : Chords.serializeTrackToDSL(state),
      mixer: engine.getMixerState()
    };

    const saved = storage.save(entry);
    if (!saved) {
      showToast('保存失败：请检查浏览器本地存储权限');
      return;
    }

    state.activePresetId = saved.id;
    if (el['save-prog-name']) el['save-prog-name'].value = saved.name;
    renderSavedLibraryUI();
    showToast(overwriteExisting ? `已覆盖更新「${saved.name}」` : `已保存「${saved.name}」`);
  }

  function loadPreset(presetId) {
    const userSaved = storage ? storage.get(presetId) : null;
    if (userSaved) {
      state.activePresetId = userSaved.id;
      state.bpm = userSaved.bpm;
      state.beatsPerBar = userSaved.beatsPerBar;
      state.genre = userSaved.genre;
      state.keysVoice = userSaved.keysVoice || 'piano';
      state.swingAmount = userSaved.swingAmount !== undefined ? userSaved.swingAmount : 'auto';
      state.dynamics = userSaved.dynamics || 'natural';
      state.complexity = userSaved.complexity;
      state.songKey = Object.assign({}, userSaved.songKey);
      state.introEnabled = userSaved.introEnabled;
      state.introBars = userSaved.introBars;
      state.outroEnabled = userSaved.outroEnabled;
      state.outroBars = userSaved.outroBars;
      state.paletteRoot = userSaved.songKey.root;
      state.selectedSlot = { section: 'main', barIndex: 0, beatIndex: 0 };
      dismissPendingTranspose();

      state.sections.intro = resizeBarArray(userSaved.sections.intro, state.introBars, state.beatsPerBar, 'nc');
      state.sections.main = resizeBarArray(userSaved.sections.main, Math.max(1, Math.min(MAX_MAIN_BARS, userSaved.sections.main.length || 4)), state.beatsPerBar, 'nc');
      state.sections.outro = resizeBarArray(userSaved.sections.outro, state.outroBars, state.beatsPerBar, 'nc');

      if (SongForm) {
        state.songForm = userSaved.songForm
          ? SongForm.normalizeSongForm(userSaved.songForm, state)
          : SongForm.createDefaultSongForm({ beatsPerBar: state.beatsPerBar, complexity: state.complexity, mainBars: state.sections.main });
        syncExpandedMainFromSongForm();
      }

      if (userSaved.mixer) {
        for (const inst of ['piano', 'guitar', 'bass', 'drums']) {
          if (userSaved.mixer[inst]) engine.setMixerChannel(inst, userSaved.mixer[inst]);
        }
        syncMixerUIFromEngine();
      }

      if (el['save-prog-name']) el['save-prog-name'].value = userSaved.name;
      syncDSLInputFromTimeline();
      renderPalette();
      renderSavedLibraryUI();
      refreshArrangementAndTimeline();
      showToast(`已加载「${userSaved.name}」`);
      return;
    }

    const preset = Chords.PRESETS.find((p) => p.id === presetId) || Chords.PRESETS[0];
    state.activePresetId = preset.id;
    state.bpm = preset.bpm;
    state.beatsPerBar = preset.beatsPerBar;
    state.genre = preset.genre;
    state.keysVoice = preset.keysVoice || 'piano';
    state.swingAmount = preset.swingAmount !== undefined ? preset.swingAmount : 'auto';
    state.dynamics = preset.dynamics || 'natural';
    state.complexity = preset.complexity;
    state.songKey = Object.assign({}, preset.songKey);
    state.introEnabled = preset.introEnabled;
    state.introBars = preset.introBars;
    state.outroEnabled = preset.outroEnabled;
    state.outroBars = preset.outroBars;
    state.paletteRoot = preset.songKey.root;
    state.selectedSlot = { section: 'main', barIndex: 0, beatIndex: 0 };
    dismissPendingTranspose();

    // Reset Intro/Outro to drums-only first so preset DSL cleanly defines Main (and optional Intro/Outro)
    state.sections.intro = resizeBarArray([], state.introBars, state.beatsPerBar, 'nc');
    state.sections.outro = resizeBarArray([], state.outroBars, state.beatsPerBar, 'nc');
    state.sections.main = resizeBarArray([], 4, state.beatsPerBar, 'nc');
    if (SongForm) {
      state.songForm = SongForm.createDefaultSongForm({ beatsPerBar: state.beatsPerBar, complexity: state.complexity, mainBars: state.sections.main });
    }

    el['dsl-input'].value = preset.dsl;
    applyDSLFromEditor({ silentToast: true, keepEdgeBars: true });
    renderSavedLibraryUI();
    syncControlsFromState();
  }

  function syncControlsFromState() {
    el['preset-select'].value = state.activePresetId;
    el['bpm-input'].value = state.bpm;
    el['bpm-range'].value = state.bpm;
    const activeFormSec = getActiveFormSection();
    const isMulti = Boolean(SongForm && state.songForm && SongForm.isMultiForm(state.songForm));
    const editableBarCount = activeFormSec ? activeFormSec.bars.length : state.sections.main.length;
    const activeComp = activeFormSec ? activeFormSec.complexity : state.complexity;
    el['main-bars-val'].textContent = isMulti ? `${activeFormSec.id} 段 ${editableBarCount} 小节` : `${editableBarCount} 小节`;
    el['btn-bars-dec'].disabled = editableBarCount <= 1;
    el['btn-bars-inc'].disabled = editableBarCount >= MAX_MAIN_BARS;
    el['time-sig'].value = String(state.beatsPerBar);
    el['key-root'].value = state.songKey.root;
    el['key-mode'].value = state.songKey.mode;
    if (el['auto-transpose-toggle']) {
      el['auto-transpose-toggle'].checked = state.autoTransposeOnKeyChange;
    }
    el['genre-select'].value = state.genre;
    if (el['swing-select']) {
      el['swing-select'].value = state.swingAmount === 'auto' ? 'auto' : String(state.swingAmount);
    }
    if (el['dynamics-select']) {
      el['dynamics-select'].value = state.dynamics || 'natural';
    }
    if (el['keys-voice-select']) {
      el['keys-voice-select'].value = state.keysVoice || 'piano';
    }
    const quickPianoPill = document.querySelector('#solo-quick-mixer [data-quick-inst="piano"]');
    if (quickPianoPill) {
      quickPianoPill.textContent = state.keysVoice === 'organ' ? '风琴' : (state.keysVoice === 'ep' ? '电钢琴' : '钢琴');
    }
    el['intro-toggle'].checked = state.introEnabled;
    el['intro-bars'].value = String(state.introBars);
    el['intro-bars'].disabled = !state.introEnabled;
    el['outro-toggle'].checked = state.outroEnabled;
    el['outro-bars'].value = String(state.outroBars);
    el['outro-bars'].disabled = !state.outroEnabled;

    const pills = el['complexity-pills'].querySelectorAll('.pill-btn');
    pills.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.level) === activeComp);
    });

    const compMeta = Patterns.COMPLEXITY_LEVELS.find((c) => c.level === activeComp);
    el['live-complexity-tag'].textContent = compMeta ? compMeta.name : `Lv.${activeComp}`;

    // Arm Outro button state
    const canArmOutro = engine.isPlaying() && state.outroEnabled && el['loop-mode'].value === 'loopMain';
    el['btn-arm-outro'].disabled = !canArmOutro;
    el['btn-arm-outro'].classList.toggle('btn-armed', engine.isOutroArmed());
    el['btn-arm-outro'].textContent = engine.isOutroArmed() ? '将在本遍后进入 Outro…' : '进入 Outro 结束';

    // Summary badge
    const parts = [];
    if (state.introEnabled) parts.push(`Intro ${state.sections.intro.length}`);
    if (isMulti) {
      parts.push(`${SongForm.formatChainSummary(state.songForm)} (${state.sections.main.length}小节)`);
    } else {
      parts.push(`Main ${state.sections.main.length}`);
    }
    if (state.outroEnabled) parts.push(`Outro ${state.sections.outro.length}`);
    el['timeline-summary-badge'].textContent = parts.join(' · ');
    renderSongFormBar();
  }

  function refreshArrangementAndTimeline() {
    compiledTimeline = Patterns.generateTimelineEvents(state);
    engine.updateArrangement(state);
    syncControlsFromState();
    renderTimeline();
    renderChordStreams();
    syncSpeedAndEarPanels();
    updateSoloStageDisplay();
    if (state.irPreviewOpen) renderIRPreview();
  }

  function syncSpeedAndEarPanels() {
    if (el['speed-live-bpm-val']) {
      el['speed-live-bpm-val'].textContent = String(state.bpm);
    }
    if (el['btn-speed-metronome'] && el['btn-metronome']) {
      el['btn-speed-metronome'].classList.toggle('active', el['btn-metronome'].classList.contains('active'));
    }
    if (el['speed-prog-summary']) {
      const genreMeta = Patterns.GENRES[state.genre];
      const genreLabel = genreMeta ? genreMeta.name : state.genre;
      el['speed-prog-summary'].textContent = `${formatKeyLabel(state.songKey)} · ${genreLabel} · ${state.sections.main.length} 小节 (${formatTimeSig(state.beatsPerBar)})`;
    }
    if (el['ear-key-badge']) {
      el['ear-key-badge'].textContent = `调性参考：${formatKeyLabel(state.songKey)}`;
    }
    if (el['btn-ear-toggle-reveal']) {
      el['btn-ear-toggle-reveal'].textContent = state.earRevealed ? '隐藏答案' : '揭晓答案';
      el['btn-ear-toggle-reveal'].classList.toggle('btn-toggle', true);
      el['btn-ear-toggle-reveal'].classList.toggle('active', state.earRevealed);
    }
    if (el['btn-ear-play']) {
      el['btn-ear-play'].textContent = engine.isPlaying() ? '⏸ 暂停盲听' : '▶ 播放盲听';
      el['btn-ear-play'].classList.toggle('is-playing', engine.isPlaying());
    }
    if (el.studioShell) {
      el.studioShell.dataset.workspaceMode = state.workspaceMode;
      el.studioShell.dataset.earBlind = String(state.workspaceMode === 'ear' && !state.earRevealed);
    }
    syncSpeedTrainerUI();
    syncFretboardFilterUI();
    syncLoopRangeDropdowns();
  }

  function setWorkspaceMode(nextMode) {
    const mode = WorkspaceModes ? WorkspaceModes.normalizeMode(nextMode) : nextMode;
    const prevMode = state.workspaceMode;
    state.workspaceMode = mode;
    if (WorkspaceModes) WorkspaceModes.saveMode(mode);

    // Clear ear-owned single-bar loop when leaving Ear Training mode
    if (prevMode === 'ear' && mode !== 'ear' && earSingleBarLoopOwned) {
      earSingleBarLoopOwned = false;
      if (earSession) earSession.clearSingleBarLoop();
      applyLoopRange(null, { silent: true });
    }

    // Sync active progression into EarTrainer when entering Ear mode
    if (mode === 'ear' && prevMode !== 'ear') {
      state.earRevealed = false;
      if (earSession) {
        const es = earSession.getState();
        if (!es.question) {
          earSession.syncFromProgression(state);
        } else {
          earSession.clearSingleBarLoop();
        }
      }
    }

    // Stop rhythm coaching/demo cleanly when leaving Rhythm Coach mode
    if (prevMode === 'rhythm' && mode !== 'rhythm') {
      stopRhythmDemo();
      if (state.rhythmCoachingActive) stopRhythmCoaching({ silent: true });
    }

    if (el['workspace-mode-tabs']) {
      el['workspace-mode-tabs'].querySelectorAll('[data-workspace-mode]').forEach((btn) => {
        const active = btn.dataset.workspaceMode === mode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
    }

    const vis = WorkspaceModes
      ? WorkspaceModes.getModeVisibility(mode)
      : { createPanel: mode === 'create', soloPanel: mode === 'solo', speedPanel: mode === 'speed', earPanel: mode === 'ear', rhythmPanel: mode === 'rhythm' };

    if (el['mode-panel-create']) el['mode-panel-create'].classList.toggle('hidden', !vis.createPanel);
    if (el['mode-panel-solo']) el['mode-panel-solo'].classList.toggle('hidden', !vis.soloPanel);
    if (el['mode-panel-speed']) el['mode-panel-speed'].classList.toggle('hidden', !vis.speedPanel);
    if (el['mode-panel-ear']) el['mode-panel-ear'].classList.toggle('hidden', !vis.earPanel);
    if (el['mode-panel-rhythm']) el['mode-panel-rhythm'].classList.toggle('hidden', !vis.rhythmPanel);

    lastVisualChordKey = '';
    lastStreamActiveKey = '';
    const vPos = engine.isPlaying() ? engine.getVisualPosition() : null;
    syncSpeedAndEarPanels();
    renderChordStreams(vPos);
    updateSoloStageDisplay(vPos);
    if (mode === 'rhythm') {
      syncRhythmPresetsForTimeSig();
      renderRhythmGrids();
      updateRhythmLiveVisuals(vPos);
    }
    syncLivePitchLoopState();
  }

  function syncLoopRangeDropdowns() {
    const mainCount = state.sections.main.length;
    if (state.loopRange) {
      state.loopRange = AudioEngine.normalizeLoopRange(state.loopRange, mainCount);
    }

    const startOpts = ['<option value="">关</option>'];
    const endOpts = ['<option value="">—</option>'];
    for (let i = 0; i < mainCount; i++) {
      startOpts.push(`<option value="${i}">M${i + 1}</option>`);
      endOpts.push(`<option value="${i}">M${i + 1}</option>`);
    }
    const startHtml = startOpts.join('');
    const endHtml = endOpts.join('');

    const pairs = [
      { startEl: el['solo-ab-start'], endEl: el['solo-ab-end'], clearEl: el['btn-solo-ab-clear'] },
      { startEl: el['speed-ab-start'], endEl: el['speed-ab-end'], clearEl: el['btn-speed-ab-clear'] },
      { startEl: el['rhythm-ab-start'], endEl: el['rhythm-ab-end'], clearEl: el['btn-rhythm-ab-clear'] }
    ];
    pairs.forEach(({ startEl, endEl, clearEl }) => {
      if (startEl) {
        if (startEl.dataset.barCount !== String(mainCount)) {
          startEl.innerHTML = startHtml;
          startEl.dataset.barCount = String(mainCount);
        }
        startEl.value = state.loopRange ? String(state.loopRange.startBar) : '';
      }
      if (endEl) {
        if (endEl.dataset.barCount !== String(mainCount)) {
          endEl.innerHTML = endHtml;
          endEl.dataset.barCount = String(mainCount);
        }
        endEl.value = state.loopRange ? String(state.loopRange.endBar) : '';
      }
      if (clearEl) {
        clearEl.classList.toggle('hidden', !state.loopRange);
      }
    });
  }

  function applyLoopRange(nextRange, opts) {
    const options = opts || {};
    const mainCount = state.sections.main.length;
    state.loopRange = nextRange ? AudioEngine.normalizeLoopRange(nextRange, mainCount) : null;
    engine.setLoopRange(state.loopRange);
    syncLoopRangeDropdowns();
    renderChordStreams(engine.isPlaying() ? engine.getVisualPosition() : null);
    updateSoloStageDisplay(engine.isPlaying() ? engine.getVisualPosition() : null);
    if (!options.silent) {
      showToast(state.loopRange
        ? `已锁定 A–B 循环：M${state.loopRange.startBar + 1} → M${state.loopRange.endBar + 1}`
        : '已清除 A–B 局部循环');
    }
  }

  function syncSpeedTrainerUI() {
    if (!speedTrainer) return;
    const st = speedTrainer.getState();

    if (el['speed-start-bpm'] && document.activeElement !== el['speed-start-bpm']) {
      el['speed-start-bpm'].value = String(st.startBpm);
    }
    if (el['speed-target-bpm'] && document.activeElement !== el['speed-target-bpm']) {
      el['speed-target-bpm'].value = String(st.targetBpm);
    }
    if (el['speed-step-bpm']) {
      el['speed-step-bpm'].value = String(st.stepBpm);
    }
    if (el['speed-loops-group']) {
      el['speed-loops-group'].querySelectorAll('[data-loops-step]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.loopsStep) === st.loopsPerStep);
      });
    }
    if (el['speed-subdivision-group']) {
      el['speed-subdivision-group'].querySelectorAll('[data-subdiv]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.subdiv) === st.subdivision);
      });
    }
    if (el['speed-progress-fill']) {
      el['speed-progress-fill'].style.width = `${st.progressPct}%`;
      el['speed-progress-fill'].classList.toggle('is-complete', st.enabled && st.reachedTarget);
    }
    if (el['speed-trainer-status-badge']) {
      const badge = el['speed-trainer-status-badge'];
      badge.classList.remove('is-ready', 'is-fallback');
      if (!st.enabled) {
        badge.textContent = '手动定速模式';
      } else if (st.reachedTarget) {
        badge.textContent = `已达目标 ${st.targetBpm} BPM`;
        badge.classList.add('is-ready');
      } else if (st.paused) {
        badge.textContent = '已暂停递增';
        badge.classList.add('is-fallback');
      } else {
        badge.textContent = `自动递增中 · 第 ${st.loopsInCurrentStep + 1}/${st.loopsPerStep} 遍`;
        badge.classList.add('is-ready');
      }
    }
    if (el['speed-next-step-hint']) {
      if (!st.enabled) {
        el['speed-next-step-hint'].textContent = `设定 ${st.startBpm} → ${st.targetBpm} BPM（每 ${st.loopsPerStep} 遍 +${st.stepBpm}）`;
      } else if (st.reachedTarget) {
        el['speed-next-step-hint'].textContent = `已完成 ${st.totalLoopsCompleted} 遍循环，当前保持目标速度 ${st.targetBpm} BPM`;
      } else if (st.paused) {
        el['speed-next-step-hint'].textContent = `当前锁定 ${st.currentBpm} BPM（已完成 ${st.totalLoopsCompleted} 遍）`;
      } else {
        const remain = Math.max(1, st.loopsPerStep - st.loopsInCurrentStep);
        el['speed-next-step-hint'].textContent = `再完成 ${remain} 遍升至 ${st.nextBpm} BPM（进度 ${st.progressPct}%）`;
      }
    }
    if (el['btn-speed-start']) {
      el['btn-speed-start'].textContent = st.enabled ? '⏹ 结束递增' : '▶ 启动递增训练';
      el['btn-speed-start'].classList.toggle('is-playing', st.enabled);
    }
    if (el['btn-speed-pause']) {
      el['btn-speed-pause'].disabled = !st.enabled;
      el['btn-speed-pause'].textContent = st.paused ? '▶ 恢复递增' : '⏸ 暂停递增';
    }
  }

  function syncFretboardFilterUI() {
    if (el['fret-position-select']) {
      el['fret-position-select'].value = state.fretPosition;
    }
    if (el['caged-shape-group']) {
      el['caged-shape-group'].querySelectorAll('[data-caged]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.caged === state.cagedShape);
      });
    }
  }

  function renderStreamCardsMarkup(model, opts) {
    const options = opts || {};
    const beatsPerBar = state.beatsPerBar || 4;
    return model.map((bar) => {
      const isSelected = state.selectedSlot.section === 'main' && state.selectedSlot.barIndex === bar.barIndex;
      const cls = [
        'stream-bar-card',
        bar.isActiveBar ? 'is-active' : '',
        isSelected ? 'is-selected' : '',
        bar.inLoopRange ? 'in-loop-range' : '',
        bar.outsideLoopRange ? 'outside-loop-range' : ''
      ].filter(Boolean).join(' ');

      const pipsHtml = [];
      for (let b = 0; b < beatsPerBar; b++) {
        pipsHtml.push(`<span class="stream-beat-pip${bar.isActiveBar && b === bar.activeBeatIndex ? ' active' : ''}" data-pip-beat="${b}"></span>`);
      }

      let loopTag = '';
      if (!options.masked && bar.inLoopRange) {
        if (bar.isLoopStart && bar.isLoopEnd) loopTag = '<span class="stream-loop-tag">A·B</span>';
        else if (bar.isLoopStart) loopTag = '<span class="stream-loop-tag">A</span>';
        else if (bar.isLoopEnd) loopTag = '<span class="stream-loop-tag">B</span>';
      }
      const secBadgeHtml = (!options.masked && bar.sectionBadge)
        ? `<span class="stream-form-badge is-sec-${String(bar.formSectionId || 'A').toLowerCase()}">${escapeHtml(bar.sectionBadge)}</span>`
        : '';

      let bodyHtml;
      if (options.masked) {
        bodyHtml = `<div class="stream-bar-chord is-masked">?</div>`;
      } else if (bar.isSplitBar && bar.segments.length > 1) {
        const segsHtml = bar.segments.map((seg) => {
          const isSegActive = bar.isActiveBar && bar.activeBeatIndex >= seg.startBeat && bar.activeBeatIndex < seg.startBeat + seg.span;
          return `<span class="stream-seg${seg.isChord ? '' : ' is-nc'}${isSegActive ? ' is-active-seg' : ''}" style="flex:${seg.span};" data-seg-start="${seg.startBeat}" data-seg-end="${seg.startBeat + seg.span}">${escapeHtml(seg.symbol)}</span>`;
        }).join('');
        bodyHtml = `<div class="stream-bar-chord stream-bar-segments">${segsHtml}</div>`;
      } else {
        bodyHtml = `<div class="stream-bar-chord${bar.hasChords ? '' : ' is-nc'}">${escapeHtml(bar.displayText)}</div>`;
      }

      return (
        `<div class="${cls}" data-stream-bar="${bar.barIndex}" role="button" tabindex="0" title="${options.masked ? '盲听小节' : `第 ${bar.barNumber} 小节（Shift+单击或拖拽框选 A–B）`}">` +
          `<div class="stream-bar-meta"><span class="stream-bar-meta-left"><span>${bar.label}</span>${secBadgeHtml}${loopTag}</span><span class="stream-bar-beat-pips">${pipsHtml.join('')}</span></div>` +
          bodyHtml +
        `</div>`
      );
    }).join('');
  }

  function bindStreamCardEvents(container, interactive) {
    if (!container || !interactive) return;
    let dragStartBar = null;
    let dragMoved = false;
    let suppressClick = false;

    const finishDrag = (endBar) => {
      if (dragStartBar !== null && dragMoved && typeof endBar === 'number') {
        suppressClick = true;
        applyLoopRange({ startBar: dragStartBar, endBar });
      }
      dragStartBar = null;
      dragMoved = false;
    };

    container.querySelectorAll('[data-stream-bar]').forEach((card) => {
      const barIdx = Number(card.dataset.streamBar);

      card.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || e.shiftKey) return;
        dragStartBar = barIdx;
        dragMoved = false;
      });
      card.addEventListener('mouseenter', () => {
        if (dragStartBar !== null && barIdx !== dragStartBar) {
          dragMoved = true;
        }
      });
      card.addEventListener('mouseup', () => {
        if (dragStartBar !== null && dragMoved) {
          finishDrag(barIdx);
        } else {
          dragStartBar = null;
          dragMoved = false;
        }
      });

      card.addEventListener('click', (e) => {
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        if (e.shiftKey) {
          const anchor = state.selectedSlot.section === 'main' ? state.selectedSlot.barIndex : barIdx;
          applyLoopRange({ startBar: anchor, endBar: barIdx });
          return;
        }
        state.selectedSlot = { section: 'main', barIndex: barIdx, beatIndex: 0 };
        if (engine.isPlaying()) {
          engine.play('main', barIdx);
          updatePlayButtonUI();
        } else {
          renderChordStreams();
          updateSoloStageDisplay();
        }
      });
      card.addEventListener('dblclick', () => {
        state.selectedSlot = { section: 'main', barIndex: barIdx, beatIndex: 0 };
        engine.play('main', barIdx);
        updatePlayButtonUI();
      });
    });
  }

  function renderEarQuizUI(earStreamModel) {
    if (!earSession) return;
    const es = earSession.getState();
    const q = es.question;
    const quizMode = (es.config && es.config.quizMode) || 'progression';
    const isSingle = quizMode === 'chord-color' || quizMode === 'interval-scale';

    if (el['ear-mode-title']) {
      const titles = {
        progression: '和弦进行盲听闯关',
        'chord-color': '单和弦色彩辨析',
        'interval-scale': '音程与调式盲听'
      };
      el['ear-mode-title'].textContent = titles[quizMode] || titles.progression;
    }
    if (el['ear-mode-switch']) {
      el['ear-mode-switch'].querySelectorAll('[data-ear-mode]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.earMode === quizMode);
      });
    }
    if (el['ear-difficulty']) el['ear-difficulty'].classList.toggle('hidden', isSingle);
    if (el['ear-bar-count']) el['ear-bar-count'].classList.toggle('hidden', isSingle);
    if (el['btn-ear-loop-bar']) el['btn-ear-loop-bar'].classList.toggle('hidden', isSingle);
    if (el['ear-subtype']) {
      el['ear-subtype'].classList.toggle('hidden', !isSingle);
      const wantKey = `${quizMode}`;
      if (isSingle && el['ear-subtype'].dataset.modeKey !== wantKey) {
        el['ear-subtype'].dataset.modeKey = wantKey;
        el['ear-subtype'].innerHTML = quizMode === 'chord-color'
          ? '<option value="tonic">固定主音根音</option><option value="random">随机十二平均律根音</option>'
          : '<option value="intervals">核心音程辨析 (12 种)</option><option value="modes">电吉他调式色彩 (7 种)</option>';
      }
      if (isSingle) el['ear-subtype'].value = es.config.subType;
    }
    if (el['btn-ear-play']) {
      el['btn-ear-play'].textContent = isSingle ? '♪ 重播本题' : (engine.isPlaying() ? '⏸ 暂停盲听' : '▶ 播放盲听');
      el['btn-ear-play'].classList.toggle('is-playing', !isSingle && engine.isPlaying());
    }

    if (el['ear-streak-badge']) {
      el['ear-streak-badge'].textContent = `连胜 ${es.stats.streak} · 已解 ${es.stats.solvedCount} 题`;
      el['ear-streak-badge'].classList.toggle('is-ready', es.stats.streak > 0);
    }
    if (el['ear-difficulty'] && el['ear-difficulty'].value !== es.config.difficulty) {
      el['ear-difficulty'].value = es.config.difficulty;
    }
    if (el['ear-bar-count'] && el['ear-bar-count'].value !== String(es.config.barCount)) {
      el['ear-bar-count'].value = String(es.config.barCount);
    }
    if (el['btn-ear-loop-bar']) {
      const looping = es.loopBarIndex !== null;
      el['btn-ear-loop-bar'].classList.toggle('active', looping);
      el['btn-ear-loop-bar'].textContent = looping ? `循环第 ${es.loopBarIndex + 1} 小节` : '单小节循环';
    }
    if (el['btn-ear-toggle-reveal']) {
      el['btn-ear-toggle-reveal'].textContent = es.revealed ? '隐藏答案' : '揭晓答案';
      el['btn-ear-toggle-reveal'].classList.toggle('active', es.revealed);
    }

    if (el['ear-chord-strip']) el['ear-chord-strip'].classList.toggle('hidden', isSingle);
    if (el['ear-single-prompt']) el['ear-single-prompt'].classList.toggle('hidden', !isSingle);

    if (isSingle && el['ear-single-prompt']) {
      const target = q && q.bars && q.bars[0];
      const result = es.barResults[0] || 'pending';
      el['ear-single-prompt'].className = 'ear-prompt-card-single'
        + (result === 'correct' ? ' is-correct' : (result === 'wrong' ? ' is-wrong' : ''));
      if (!target) {
        el['ear-single-prompt'].innerHTML =
          `<div class="ear-single-symbol">?</div>` +
          `<div class="ear-single-sub">点击「出新题」开始${quizMode === 'chord-color' ? '单和弦色彩辨析' : '音程与调式盲听'}</div>`;
      } else if (es.revealed || result === 'correct') {
        el['ear-single-prompt'].innerHTML =
          `<div class="ear-single-symbol">${result === 'correct' ? '✓ ' : ''}${escapeHtml(target.symbol)}</div>` +
          `<div class="ear-single-sub">${escapeHtml(target.role || '')}${target.formula ? ' · ' + escapeHtml(target.formula) : ''}</div>`;
      } else {
        el['ear-single-prompt'].innerHTML =
          `<div class="ear-single-symbol">?</div>` +
          `<div class="ear-single-sub">${result === 'wrong' ? `✗ 不是 ${escapeHtml(es.guesses[0] || '')}，点击「重播本题」再听一次` : (quizMode === 'chord-color' ? '听辨该和弦的色彩品质（已先分解再柱式弹奏）' : (es.config.subType === 'modes' ? '听辨上行调式音阶与主音持续低音的色彩' : '听辨两个上行旋律音的音程距离'))}</div>`;
      }
    } else if (!isSingle && el['ear-chord-strip'] && q) {
      const beatsPerBar = state.beatsPerBar || 4;
      el['ear-chord-strip'].innerHTML = earStreamModel.map((bar) => {
        const idx = bar.barIndex;
        const result = es.barResults[idx] || 'pending';
        const guess = es.guesses[idx];
        const target = q.bars[idx] || { symbol: bar.unmaskedText, roman: '?', role: '' };
        const isTarget = !es.completed && idx === es.selectedBarIndex;
        const isLooped = es.loopBarIndex === idx;

        const cls = [
          'stream-bar-card',
          bar.isActiveBar ? 'is-active' : '',
          isTarget ? 'is-ear-target' : '',
          result === 'correct' ? 'is-ear-correct' : '',
          result === 'wrong' ? 'is-ear-wrong' : '',
          isLooped ? 'in-loop-range' : ''
        ].filter(Boolean).join(' ');

        const pipsHtml = [];
        for (let b = 0; b < beatsPerBar; b++) {
          pipsHtml.push(`<span class="stream-beat-pip${bar.isActiveBar && b === bar.activeBeatIndex ? ' active' : ''}" data-pip-beat="${b}"></span>`);
        }

        const loopTag = isLooped ? '<span class="stream-loop-tag">循环</span>' : '';
        let bodyHtml;
        if (result === 'correct' || es.revealed) {
          bodyHtml =
            `<div class="stream-bar-chord">${result === 'correct' ? '✓ ' : ''}${escapeHtml(target.symbol)}</div>` +
            `<div class="stream-ear-roman">${escapeHtml(target.roman)}${target.role ? ' · ' + escapeHtml(target.role) : ''}</div>`;
        } else if (result === 'wrong') {
          bodyHtml =
            `<div class="stream-bar-chord is-masked">?</div>` +
            `<div class="stream-ear-roman">✗ ${escapeHtml(guess || '')}</div>`;
        } else {
          bodyHtml =
            `<div class="stream-bar-chord is-masked">?</div>` +
            `<div class="stream-ear-roman">${isTarget ? '当前作答' : '待听辨'}</div>`;
        }

        return (
          `<div class="${cls}" data-stream-bar="${idx}" data-ear-bar="${idx}" role="button" tabindex="0" title="单击切换为当前作答小节">` +
            `<div class="stream-bar-meta"><span class="stream-bar-meta-left"><span>${bar.label}</span>${loopTag}</span><span class="stream-bar-beat-pips">${pipsHtml.join('')}</span></div>` +
            bodyHtml +
          `</div>`
        );
      }).join('');

      el['ear-chord-strip'].querySelectorAll('[data-ear-bar]').forEach((card) => {
        card.addEventListener('click', () => {
          const idx = Number(card.dataset.earBar);
          earSession.selectBar(idx);
          if (earSingleBarLoopOwned) {
            earSession.clearSingleBarLoop();
            earSession.toggleSingleBarLoop(idx);
            applyLoopRange({ startBar: idx, endBar: idx }, { silent: true });
          }
          renderChordStreams();
        });
      });
    }

    if (el['ear-prompt-label']) {
      if (es.completed) {
        el['ear-prompt-label'].textContent = es.hadMistake
          ? '本题已完成！点击「出新题」挑战无错连胜。'
          : `完美通关！当前无错连胜 ${es.stats.streak} 题，点击「出新题」继续。`;
      } else if (isSingle) {
        el['ear-prompt-label'].textContent = q
          ? '听辨上方题目，点击下方对应选项作答：'
          : '点击「出新题」播放第一道听辨题：';
      } else if (q) {
        el['ear-prompt-label'].textContent = `正在作答第 ${es.selectedBarIndex + 1} / ${q.bars.length} 小节（单击上方卡片可切换小节，点击下方候选和弦作答）：`;
      }
    }

    if (el['ear-candidates'] && q) {
      el['ear-candidates'].innerHTML = q.candidates.map((cand) => {
        const val = isSingle ? (cand.id || cand.qualityKey || cand.symbol) : cand.symbol;
        return (
          `<button type="button" class="ear-candidate-btn" data-ear-guess="${escapeAttr(val)}"${es.completed ? ' disabled' : ''}>` +
            `<span class="ear-candidate-sym">${escapeHtml(cand.symbol)}</span>` +
            `<span class="ear-candidate-roman">${escapeHtml(cand.roman || '')}</span>` +
            `<span class="ear-candidate-role">${escapeHtml(cand.role || '')}</span>` +
          `</button>`
        );
      }).join('');

      el['ear-candidates'].querySelectorAll('[data-ear-guess]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const guessVal = btn.dataset.earGuess;
          const res = earSession.submitGuess(es.selectedBarIndex, guessVal);
          state.earRevealed = res.revealed;
          if (res.completed) {
            showToast(res.state.hadMistake
              ? '已完成本题！点击「出新题」继续挑战'
              : `听辨正确：${res.target.symbol}！连胜 ${res.state.stats.streak} 题`);
          } else if (res.correct) {
            showToast(`第 ${res.barIndex + 1} 小节正确：${res.target.symbol} (${res.target.roman})`);
          } else {
            showToast(isSingle ? `再听一次：不是 ${guessVal}` : `再听一次：第 ${res.barIndex + 1} 小节不是 ${guessVal}`);
          }
          syncSpeedAndEarPanels();
          renderChordStreams();
        });
      });
    } else if (el['ear-candidates']) {
      el['ear-candidates'].innerHTML = '';
    }

    if (el['ear-analysis-box']) {
      const shouldShow = Boolean(q && (es.revealed || es.completed));
      el['ear-analysis-box'].classList.toggle('hidden', !shouldShow);
      if (shouldShow) {
        if (isSingle && q.bars[0]) {
          const t = q.bars[0];
          el['ear-analysis-box'].innerHTML =
            `<div class="daw-title"><span class="ctrl-label">色彩与 Solo 提示</span><span class="ear-analysis-formula">${escapeHtml(t.symbol)} · ${escapeHtml(t.role || '')}</span></div>` +
            `<div class="ear-analysis-pills"><span class="ear-analysis-pill">构成音：${escapeHtml(t.formula || '')}</span>${t.soloTip ? `<span class="ear-analysis-pill">即兴建议：${escapeHtml(t.soloTip)}</span>` : ''}</div>`;
        } else {
          const pills = q.bars.map((b, i) => (
            `<span class="ear-analysis-pill">M${i + 1}: ${escapeHtml(b.symbol)} · ${escapeHtml(b.roman)}${b.role ? '（' + escapeHtml(b.role) + '）' : ''}</span>`
          )).join('');
          el['ear-analysis-box'].innerHTML =
            `<div class="daw-title"><span class="ctrl-label">罗马数字级数解析</span><span class="ear-analysis-formula">${escapeHtml(es.romanFormula)}</span></div>` +
            `<div class="ear-analysis-pills">${pills}</div>`;
        }
      }
    }
  }

  function renderChordStreams(visualPos) {
    if (!WorkspaceModes || !compiledTimeline) return;
    syncLoopRangeDropdowns();
    const pos = visualPos || (engine.isPlaying()
      ? engine.getVisualPosition()
      : { playing: false, section: state.selectedSlot.section, barIndex: state.selectedSlot.barIndex, beatFloat: state.selectedSlot.beatIndex });
    const beatInt = Math.max(0, Math.min(state.beatsPerBar - 1, Math.floor(pos.beatFloat || 0)));

    const activeOpts = {
      activeSection: pos.playing ? pos.section : null,
      activeBarIndex: pos.playing ? pos.barIndex : -1,
      activeBeatIndex: pos.playing ? beatInt : -1,
      loopRange: state.loopRange
    };

    if (el['solo-chord-strip']) {
      const soloModel = WorkspaceModes.buildChordStreamModel(state, compiledTimeline, activeOpts);
      el['solo-chord-strip'].innerHTML = renderStreamCardsMarkup(soloModel, { masked: false });
      bindStreamCardEvents(el['solo-chord-strip'], true);
    }

    if (el['speed-chord-strip']) {
      const speedModel = WorkspaceModes.buildChordStreamModel(state, compiledTimeline, activeOpts);
      el['speed-chord-strip'].innerHTML = renderStreamCardsMarkup(speedModel, { masked: false });
      bindStreamCardEvents(el['speed-chord-strip'], true);
    }

    if (el['rhythm-chord-strip']) {
      const rhythmModel = WorkspaceModes.buildChordStreamModel(state, compiledTimeline, activeOpts);
      el['rhythm-chord-strip'].innerHTML = renderStreamCardsMarkup(rhythmModel, { masked: false });
      bindStreamCardEvents(el['rhythm-chord-strip'], true);
    }

    if (el['ear-chord-strip']) {
      const earModel = WorkspaceModes.buildChordStreamModel(state, compiledTimeline, {
        activeSection: activeOpts.activeSection,
        activeBarIndex: activeOpts.activeBarIndex,
        activeBeatIndex: activeOpts.activeBeatIndex,
        masked: !state.earRevealed
      });
      if (earSession && earSession.getState().question) {
        renderEarQuizUI(earModel);
      } else {
        el['ear-chord-strip'].innerHTML = renderStreamCardsMarkup(earModel, { masked: !state.earRevealed });
      }
    }

    updateStreamPositionBadges(pos, beatInt);
  }

  function updateStreamPositionBadges(pos, beatInt) {
    const secLabel = pos.section === 'intro' ? 'INTRO' : (pos.section === 'outro' ? 'OUTRO' : 'MAIN');
    if (el['solo-section-status']) {
      el['solo-section-status'].textContent = pos.playing
        ? `${secLabel} · M${pos.barIndex + 1}.${beatInt + 1} / 共 ${state.sections.main.length} 主小节`
        : `MAIN · ${state.sections.main.length} 小节`;
    }
    if (el['speed-live-pos-badge']) {
      el['speed-live-pos-badge'].textContent = `${pos.playing ? 'PLAYING' : 'READY'} · ${secLabel} M${pos.barIndex + 1}.${beatInt + 1}`;
    }
    if (el['rhythm-section-status']) {
      const tsLabel = state.beatsPerBar === 6 ? '6/8' : (state.beatsPerBar === 3 ? '3/4' : '4/4');
      el['rhythm-section-status'].textContent = pos.playing
        ? `${secLabel} · M${pos.barIndex + 1}.${beatInt + 1} · ${tsLabel}`
        : `MAIN · ${tsLabel} · ${state.sections.main.length} 小节`;
    }
  }

  function updateStreamHighlights(pos) {
    const beatInt = Math.max(0, Math.min(state.beatsPerBar - 1, Math.floor(pos.beatFloat || 0)));
    updateStreamPositionBadges(pos, beatInt);

    const streamKey = `${pos.playing ? 1 : 0}:${pos.section}:${pos.barIndex}:${beatInt}`;
    if (streamKey === lastStreamActiveKey) return;
    lastStreamActiveKey = streamKey;

    const containers = [el['solo-chord-strip'], el['speed-chord-strip'], el['ear-chord-strip'], el['rhythm-chord-strip']];
    containers.forEach((container) => {
      if (!container) return;
      container.querySelectorAll('[data-stream-bar]').forEach((card) => {
        const bIdx = Number(card.dataset.streamBar);
        const isActive = pos.playing && pos.section === 'main' && bIdx === pos.barIndex;
        card.classList.toggle('is-active', isActive);
        card.querySelectorAll('[data-pip-beat]').forEach((pip) => {
          pip.classList.toggle('active', isActive && Number(pip.dataset.pipBeat) === beatInt);
        });
        card.querySelectorAll('[data-seg-start]').forEach((seg) => {
          const s = Number(seg.dataset.segStart);
          const e = Number(seg.dataset.segEnd);
          seg.classList.toggle('is-active-seg', isActive && beatInt >= s && beatInt < e);
        });
      });
    });
  }

  function syncDSLInputFromTimeline() {
    el['dsl-input'].value = (SongForm && state.songForm && SongForm.isMultiForm(state.songForm))
      ? SongForm.serializeSongFormDSL(state, Chords)
      : Chords.serializeTrackToDSL(state);
  }

  function sectionsHaveAnyChords(sections) {
    const basic = ['intro', 'main', 'outro'].some((sec) => (
      (sections[sec] || []).some((bar) => (
        (bar.beats || []).some((tok) => tok && tok !== 'NC' && tok !== 'hold')
      ))
    ));
    if (basic) return true;
    if (SongForm && state.songForm) {
      return SongForm.SECTION_IDS.some((id) => {
        const s = state.songForm.sections[id];
        return s && s.enabled && (s.bars || []).some((bar) => (bar.beats || []).some((t) => t && t !== 'NC' && t !== 'hold'));
      });
    }
    return false;
  }

  function formatKeyLabel(k) {
    return `${k.root} ${k.mode === 'minor' ? '小调' : '大调'}`;
  }

  function dismissPendingTranspose() {
    state.pendingTranspose = null;
    if (el['key-transpose-banner']) {
      el['key-transpose-banner'].classList.add('hidden');
    }
  }

  function executeTranspose(fromKey, toKey) {
    const res = Chords.transposeSections(state.sections, fromKey, toKey);
    state.sections = res.sections;
    let pairs = res.changedPairs;
    if (SongForm && state.songForm) {
      const fRes = SongForm.transposeSongForm(state.songForm, fromKey, toKey, Chords);
      state.songForm = fRes.songForm;
      syncExpandedMainFromSongForm();
      if (fRes.changedPairs.length) pairs = fRes.changedPairs;
    }
    state.paletteRoot = toKey.root;
    dismissPendingTranspose();
    syncDSLInputFromTimeline();
    renderPalette();
    refreshArrangementAndTimeline();

    const preview = pairs.slice(0, 3).map((p) => `${p.from}→${p.to}`).join(' · ');
    const extra = pairs.length > 3 ? ' 等' : '';
    showToast(`已按级数转调：${formatKeyLabel(fromKey)} → ${formatKeyLabel(toKey)}${preview ? `（${preview}${extra}）` : ''}`);
  }

  function handleKeyChange(newRoot, newMode) {
    const prevKey = { root: state.songKey.root, mode: state.songKey.mode };
    if (prevKey.root === newRoot && prevKey.mode === newMode) return;

    state.songKey = { root: newRoot, mode: newMode };

    if (!sectionsHaveAnyChords(state.sections)) {
      dismissPendingTranspose();
      renderPalette();
      refreshArrangementAndTimeline();
      return;
    }

    if (state.autoTransposeOnKeyChange) {
      executeTranspose(prevKey, { root: newRoot, mode: newMode });
      return;
    }

    const originKey = state.pendingTranspose ? state.pendingTranspose.fromKey : prevKey;
    if (originKey.root === newRoot && originKey.mode === newMode) {
      dismissPendingTranspose();
    } else {
      const targetKey = { root: newRoot, mode: newMode };
      state.pendingTranspose = { fromKey: originKey, toKey: targetKey };
      const previewRes = Chords.transposeSections(state.sections, originKey, targetKey);
      el['transpose-banner-msg'].textContent = `调性已从 ${formatKeyLabel(originKey)} 切换至 ${formatKeyLabel(targetKey)}，是否按和弦级数同步转换轨道和弦？`;
      if (previewRes.changedPairs.length) {
        const previewText = previewRes.changedPairs.slice(0, 4).map((p) => `${p.from} → ${p.to}`).join(' · ');
        el['transpose-banner-preview'].textContent = `预览：${previewText}${previewRes.changedPairs.length > 4 ? ' …' : ''}`;
        el['transpose-banner-preview'].style.display = '';
      } else {
        el['transpose-banner-preview'].style.display = 'none';
      }
      el['key-transpose-banner'].classList.remove('hidden');
    }

    renderPalette();
    refreshArrangementAndTimeline();
  }

  function applyDSLFromEditor(opts) {
    const options = opts || {};
    dismissPendingTranspose();
    const text = el['dsl-input'].value;
    const res = (SongForm && typeof SongForm.parseSongFormDSL === 'function')
      ? SongForm.parseSongFormDSL(text, {
          beatsPerBar: state.beatsPerBar,
          maxMainBars: MAX_MAIN_BARS,
          maxEdgeBars: 4,
          complexity: state.complexity,
          songKey: state.songKey,
          existingSections: state.sections,
          existingSongForm: state.songForm
        }, Chords)
      : Chords.transpileProgression(text, {
          beatsPerBar: state.beatsPerBar,
          maxMainBars: MAX_MAIN_BARS,
          maxEdgeBars: 4,
          songKey: state.songKey,
          existingSections: state.sections
        });

    lastDSLIR = res.ir;

    if (!res.ok) {
      el['dsl-status'].className = 'dsl-status err';
      el['dsl-status'].textContent = res.errors[0];
      return false;
    }

    if (SongForm && res.isMultiForm && res.songForm) {
      state.songForm = SongForm.normalizeSongForm(res.songForm, state);
      syncExpandedMainFromSongForm();
    } else {
      const mainResized = resizeBarArray(res.sections.main, Math.min(MAX_MAIN_BARS, Math.max(1, res.mainBars)), state.beatsPerBar, 'nc');
      state.sections.main = mainResized;
      if (SongForm) {
        state.songForm = SongForm.createDefaultSongForm({
          beatsPerBar: state.beatsPerBar,
          complexity: state.complexity,
          mainBars: mainResized
        });
        syncExpandedMainFromSongForm();
      }
    }

    if (res.introTouched) {
      state.introEnabled = true;
      state.introBars = Math.max(1, res.sections.intro.length);
      if (![1, 2, 4].includes(state.introBars)) {
        state.introBars = state.introBars >= 3 ? 4 : 2;
      }
      state.sections.intro = resizeBarArray(res.sections.intro, state.introBars, state.beatsPerBar, 'nc');
    } else if (!options.keepEdgeBars) {
      state.sections.intro = resizeBarArray(state.sections.intro, state.introBars, state.beatsPerBar, 'nc');
    }

    if (res.outroTouched) {
      state.outroEnabled = true;
      state.outroBars = Math.max(1, res.sections.outro.length);
      if (![1, 2, 4].includes(state.outroBars)) {
        state.outroBars = state.outroBars >= 3 ? 4 : 2;
      }
      state.sections.outro = resizeBarArray(res.sections.outro, state.outroBars, state.beatsPerBar, 'nc');
    } else if (!options.keepEdgeBars) {
      state.sections.outro = resizeBarArray(state.sections.outro, state.outroBars, state.beatsPerBar, 'nc');
    }

    el['dsl-status'].className = 'dsl-status ok';
    const warnText = res.warnings.length ? `（${res.warnings[0]}）` : '';
    const summaryLabel = (SongForm && state.songForm && SongForm.isMultiForm(state.songForm))
      ? `${SongForm.formatChainSummary(state.songForm)}（共 ${state.sections.main.length} 小节）`
      : `Main ${state.sections.main.length} 小节`;
    el['dsl-status'].textContent = `已转译：${summaryLabel} ${warnText}`;

    refreshArrangementAndTimeline();
    if (!options.silentToast) showToast('和弦进行已转译并同步到时间轴');
    return true;
  }

  function renderIRPreview() {
    if (!el['dsl-ir-preview']) return;
    const sections = [
      { key: 'intro', label: 'INTRO', enabled: state.introEnabled },
      { key: 'main', label: 'MAIN', enabled: true },
      { key: 'outro', label: 'OUTRO', enabled: state.outroEnabled }
    ];
    const rows = [];
    sections.forEach((sec) => {
      if (!sec.enabled) return;
      const bars = compiledTimeline.sections[sec.key] || [];
      bars.forEach((barOut, bIdx) => {
        const beatSummary = barOut.resolvedBeats.map((rb) => {
          const name = rb.chord ? rb.chord.symbol : 'NC';
          return `${rb.beat + 1}:${rb.isChordAttack ? name : (rb.chord ? '·' : 'NC')}`;
        }).join('  ');
        rows.push(`<div class="ir-row"><span class="ir-bar-num">${sec.label} #${bIdx + 1}</span><span>${beatSummary}</span></div>`);
      });
    });
    el['dsl-ir-preview'].innerHTML = rows.join('') || '<div>暂无编排数据</div>';
  }

  // Resolve active chord at a given bar & beat
  function getEffectiveChordAt(sectionName, barIndex, beatIndex) {
    if (!compiledTimeline) return null;
    const barOut = compiledTimeline.sections[sectionName]?.[barIndex];
    if (!barOut) return null;
    return barOut.resolvedBeats[beatIndex]?.chord || null;
  }

  function findNextChordAfter(sectionName, barIndex, beatIndex) {
    let seq = getFlatBarSequence();
    if (state.loopRange && sectionName === 'main') {
      const mainOnly = state.sections.main
        .map((_, idx) => ({ section: 'main', barIndex: idx }))
        .filter((item) => item.barIndex >= state.loopRange.startBar && item.barIndex <= state.loopRange.endBar);
      if (mainOnly.length) seq = mainOnly;
    }
    const startIdx = seq.findIndex((s) => s.section === sectionName && s.barIndex === barIndex);
    if (startIdx < 0) return null;

    const currentChord = getEffectiveChordAt(sectionName, barIndex, beatIndex);
    const currentSym = currentChord ? currentChord.symbol : 'NC';

    for (let s = 0; s < seq.length; s++) {
      const item = seq[(startIdx + s) % seq.length];
      const barOut = compiledTimeline.sections[item.section]?.[item.barIndex];
      if (!barOut) continue;
      const bStart = s === 0 ? beatIndex + 1 : 0;
      for (let b = bStart; b < state.beatsPerBar; b++) {
        const rb = barOut.resolvedBeats[b];
        if (rb && rb.isChordAttack && rb.chord && rb.chord.symbol !== currentSym) {
          return rb.chord;
        }
      }
    }
    return null;
  }

  // Render miniature visual event lane inside an instrument region
  function renderInstrumentRegionMiniSVG(instName, barOut) {
    const beatsPerBar = state.beatsPerBar;
    const events = barOut[instName] || [];
    const w = 100;
    const h = 44;
    const rects = [];

    const colorMap = {
      piano:  '#E8C468',
      guitar: '#E9916B',
      bass:   '#5CC8BA',
      drums:  '#84ADE0'
    };
    const fill = colorMap[instName] || '#CCCCCC';

    for (const ev of events) {
      const x = Math.max(1, (ev.timeBeats / beatsPerBar) * (w - 2));
      const bw = Math.max(2.5, Math.min(w - x - 1, (ev.durationBeats / beatsPerBar) * (w - 2)));

      if (instName === 'drums') {
        let y = 18;
        let bh = 6;
        let op = 0.85;
        if (ev.drumType === 'kick') { y = 32; bh = 9; }
        else if (ev.drumType === 'snare' || ev.drumType === 'rim') { y = 18; bh = 8; }
        else if (ev.drumType === 'ghostSnare') { y = 21; bh = 5; op = 0.45; }
        else if (ev.drumType === 'crash' || ev.drumType === 'openHat') { y = 4; bh = 9; }
        else if (ev.drumType === 'closedHat' || ev.drumType === 'ride' || ev.drumType === 'rideBell') { y = 6; bh = 5; op = 0.7; }
        else { y = 12; bh = 7; }
        rects.push(`<rect x="${x.toFixed(1)}" y="${y}" width="3.2" height="${bh}" rx="1" fill="${fill}" opacity="${op}"/>`);
      } else if (instName === 'bass') {
        const midi = (ev.notes && ev.notes[0]) || 36;
        const norm = Math.max(0, Math.min(1, (midi - 28) / 24));
        const y = 34 - norm * 24;
        rects.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="6" rx="1.5" fill="${fill}" opacity="${(0.55 + (ev.velocity || 0.6) * 0.4).toFixed(2)}"/>`);
      } else if (instName === 'guitar') {
        if (ev.articulation === 'mute') {
          rects.push(`<rect x="${x.toFixed(1)}" y="24" width="2.2" height="12" rx="1" fill="${fill}" opacity="0.4"/>`);
        } else {
          const notes = ev.notes || [];
          notes.forEach((midi, idx) => {
            const norm = Math.max(0, Math.min(1, (midi - 40) / 28));
            const y = 36 - norm * 28;
            const nx = x + idx * 0.6;
            rects.push(`<rect x="${nx.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(2.5, bw * 0.7).toFixed(1)}" height="3.2" rx="1" fill="${fill}" opacity="0.82"/>`);
          });
        }
      } else {
        // Piano notes
        const notes = ev.notes || [];
        notes.forEach((midi) => {
          const norm = Math.max(0, Math.min(1, (midi - 38) / 38));
          const y = 38 - norm * 32;
          rects.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="3.2" rx="1" fill="${fill}" opacity="0.82"/>`);
        });
      }
    }

    return `<svg class="region-mini-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">${rects.join('')}</svg>`;
  }

  // Render full GarageBand multi-track timeline
  function renderTimeline() {
    const rowsContainer = el['timeline-rows'];
    if (!rowsContainer || !compiledTimeline) return;

    const seq = getFlatBarSequence();
    const barW = getBarWidthPx();
    const totalW = seq.length * barW;
    el['timeline-canvas'].style.width = `${totalW}px`;

    const isMulti = Boolean(SongForm && state.songForm && SongForm.isMultiForm(state.songForm) && state.expandedMainSpecs.length);
    const html = [];

    // 1. Section Banner Row
    html.push('<div class="tl-row">');
    if (state.introEnabled) {
      const w = state.sections.intro.length * barW;
      const hasChords = (compiledTimeline.sections.intro || []).some((b) => b.hasChordsInBar);
      const statusLabel = hasChords ? '含和弦伴奏' : '仅架子鼓';
      const clearBtn = hasChords ? `<button type="button" class="mini-action-btn" data-clear-section="intro">清空为仅鼓</button>` : '';
      html.push(
        `<div class="section-band intro" style="width:${w}px;">` +
          `<span>INTRO</span>` +
          `<span class="section-band-actions"><span>${statusLabel}</span>${clearBtn}</span>` +
        `</div>`
      );
    }

    if (isMulti) {
      const groups = [];
      state.expandedMainSpecs.forEach((spec, flatIdx) => {
        const last = groups[groups.length - 1];
        if (last && last.chainIndex === spec.chainIndex && last.sectionId === spec.sectionId) {
          last.count += 1;
        } else {
          groups.push({
            sectionId: spec.sectionId,
            sectionLabel: spec.sectionLabel,
            chainIndex: spec.chainIndex,
            complexity: spec.complexity,
            startBar: flatIdx,
            count: 1
          });
        }
      });
      groups.forEach((g) => {
        const w = g.count * barW;
        const isFocused = state.songForm && state.songForm.activeSectionId === g.sectionId;
        html.push(
          `<div class="section-band main form-sec-${g.sectionId.toLowerCase()}${isFocused ? ' is-focused-form-sec' : ''}" style="width:${w}px;" data-focus-band="${g.sectionId}" title="点击切换编辑 ${g.sectionLabel}">` +
            `<span>${escapeHtml(g.sectionLabel)} · ${g.count} 小节</span>` +
            `<span class="section-band-actions"><span>Lv.${g.complexity}</span></span>` +
          `</div>`
        );
      });
    } else {
      const w = state.sections.main.length * barW;
      html.push(
        `<div class="section-band main" style="width:${w}px;">` +
          `<span>MAIN · ${state.sections.main.length} 小节</span>` +
          `<span class="section-band-actions"></span>` +
        `</div>`
      );
    }

    if (state.outroEnabled) {
      const w = state.sections.outro.length * barW;
      const hasChords = (compiledTimeline.sections.outro || []).some((b) => b.hasChordsInBar);
      const statusLabel = hasChords ? '含和弦伴奏' : '仅架子鼓';
      const clearBtn = hasChords ? `<button type="button" class="mini-action-btn" data-clear-section="outro">清空为仅鼓</button>` : '';
      html.push(
        `<div class="section-band outro" style="width:${w}px;">` +
          `<span>OUTRO</span>` +
          `<span class="section-band-actions"><span>${statusLabel}</span>${clearBtn}</span>` +
        `</div>`
      );
    }
    html.push('</div>');

    // 2. Bar Ruler Row
    html.push('<div class="tl-row">');
    seq.forEach((item, idx) => {
      const next = seq[idx + 1];
      const spec = item.section === 'main' && isMulti ? state.expandedMainSpecs[item.barIndex] : null;
      const nextSpec = next && next.section === 'main' && isMulti ? state.expandedMainSpecs[next.barIndex] : null;
      const isSectionEnd = !next || next.section !== item.section || (spec && nextSpec && spec.chainIndex !== nextSpec.chainIndex);
      const rulerLabel = item.section === 'intro'
        ? `I${item.barIndex + 1}`
        : (item.section === 'outro'
          ? `O${item.barIndex + 1}`
          : (spec ? `${spec.sectionId}${spec.barInSection + 1}` : `M${item.barIndex + 1}`));
      html.push(
        `<div class="bar-ruler-cell${isSectionEnd ? ' section-end' : ''}" ` +
        `style="width:${barW}px;" data-section="${item.section}" data-bar="${item.barIndex}" title="点击跳转播放 / 拖拽和弦替换整小节">` +
          `<span>${rulerLabel}</span>` +
          `<span style="opacity:0.45;font-size:10px;">${formatTimeSig(state.beatsPerBar)}</span>` +
        `</div>`
      );
    });
    html.push('</div>');

    // 3. Chord Track Row
    html.push('<div class="tl-row">');
    seq.forEach((item, idx) => {
      const next = seq[idx + 1];
      const isSectionEnd = !next || next.section !== item.section;
      const barOut = compiledTimeline.sections[item.section][item.barIndex];
      const rawBeats = state.sections[item.section][item.barIndex].beats;

      html.push(`<div class="chord-bar-cell${isSectionEnd ? ' section-end' : ''}" style="width:${barW}px;" data-section="${item.section}" data-bar="${item.barIndex}">`);
      for (let b = 0; b < state.beatsPerBar; b++) {
        const rb = barOut.resolvedBeats[b];
        const rawTok = rawBeats[b];
        const isSelected = state.selectedSlot.section === item.section
          && state.selectedSlot.barIndex === item.barIndex
          && state.selectedSlot.beatIndex === b;

        let pillClass = 'is-nc';
        let pillLabel = (item.section === 'intro' || item.section === 'outro') ? '鼓' : 'N.C.';
        let draggableAttr = '';
        let clearBtn = '';

        if (rb && rb.isChordAttack && rb.chord) {
          const displaySym = (rb.token && rb.token !== 'hold') ? rb.token : (rb.chord.tokenSymbol || rb.chord.symbol);
          pillClass = 'is-attack'
            + (displaySym.length >= 5 ? ' is-long' : '')
            + (rb.isStopHit ? ' is-stoptime' : '')
            + (rb.isAnticipated ? ' is-anticipate' : '')
            + (rb.isAccent ? ' is-accent' : '')
            + (rb.isSoft ? ' is-soft' : '');
          pillLabel = displaySym;
          draggableAttr = `draggable="true" data-drag-chord="${escapeAttr(displaySym)}"`;
          clearBtn = `<button type="button" class="chord-pill-clear" data-clear-beat="1" title="清除该拍和弦">×</button>`;
        } else if (rb && rb.chord && rawTok === 'hold') {
          pillClass = 'is-hold';
          pillLabel = rb.isStopSilence ? '·' : '—';
        }

        html.push(
          `<div class="beat-slot${isSelected ? ' selected' : ''}" ` +
          `data-section="${item.section}" data-bar="${item.barIndex}" data-beat="${b}">` +
            `<span class="beat-num-hint">${b + 1}</span>` +
            `<div class="chord-pill ${pillClass}" ${draggableAttr}>` +
              `<span>${escapeHtml(pillLabel)}</span>${clearBtn}` +
            `</div>` +
          `</div>`
        );
      }
      html.push('</div>');
    });
    html.push('</div>');

    // 4. Four Instrument Track Rows
    const mixer = engine.getMixerState();
    const anySolo = Object.values(mixer).some((m) => m.solo);
    const instruments = ['piano', 'guitar', 'bass', 'drums'];

    instruments.forEach((inst) => {
      const ch = mixer[inst];
      const isAudible = anySolo ? (ch.solo && !ch.muted) : !ch.muted;

      html.push('<div class="tl-row">');
      seq.forEach((item, idx) => {
        const next = seq[idx + 1];
        const isSectionEnd = !next || next.section !== item.section;
        const barOut = compiledTimeline.sections[item.section][item.barIndex];
        const isDrumsOnlySlot = inst !== 'drums' && !barOut.hasChordsInBar;

        html.push(
          `<div class="inst-bar-cell${isSectionEnd ? ' section-end' : ''}${isAudible ? '' : ' is-muted-lane'}" ` +
          `style="width:${barW}px;">`
        );

        if (isDrumsOnlySlot) {
          html.push(`<div class="inst-region empty-drums-only"><span class="empty-drums-label">仅鼓演奏</span></div>`);
        } else {
          html.push(
            `<div class="inst-region ${inst}">` +
              renderInstrumentRegionMiniSVG(inst, barOut) +
            `</div>`
          );
        }
        html.push('</div>');
      });
      html.push('</div>');
    });

    rowsContainer.innerHTML = html.join('');
    bindTimelineInteractions();
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function escapeAttr(str) {
    return escapeHtml(str);
  }

  // Assign a chord token to a specific beat or entire bar
  function setChordAtBeat(sectionName, barIndex, beatIndex, rawToken, wholeBar) {
    let targetBar = null;
    let prevBar = null;
    if (sectionName === 'main') {
      const target = resolveMainEditTarget(barIndex);
      if (!target) return false;
      targetBar = target.bar;
      prevBar = target.barInSection > 0 ? target.barsArr[target.barInSection - 1] : null;
      if (state.songForm) state.songForm.activeSectionId = target.sectionId;
    } else {
      targetBar = state.sections[sectionName]?.[barIndex];
      prevBar = barIndex > 0 ? state.sections[sectionName][barIndex - 1] : null;
    }
    if (!targetBar) return false;

    const parsed = Chords.parseChord(rawToken, state.songKey);
    if (!parsed.valid) {
      showToast(parsed.error);
      return false;
    }

    const chordTok = parsed.tokenSymbol || parsed.symbol;
    if (parsed.type === 'repeat') {
      if (prevBar) {
        targetBar.beats = prevBar.beats.slice();
      } else {
        showToast('第 1 小节无法使用 % 重复前一小节');
        return false;
      }
    } else if (wholeBar) {
      const val = parsed.type === 'nc' ? 'NC' : chordTok;
      targetBar.beats[0] = val;
      for (let b = 1; b < state.beatsPerBar; b++) {
        targetBar.beats[b] = val === 'NC' ? 'NC' : 'hold';
      }
    } else {
      const val = parsed.type === 'nc' ? 'NC' : (parsed.type === 'hold' ? 'hold' : chordTok);
      targetBar.beats[beatIndex] = val;
    }

    if (sectionName === 'main' && SongForm && state.songForm) {
      syncExpandedMainFromSongForm();
    }

    state.selectedSlot = { section: sectionName, barIndex, beatIndex: wholeBar ? 0 : beatIndex };
    syncDSLInputFromTimeline();
    refreshArrangementAndTimeline();
    if (parsed.type === 'chord') {
      engine.auditionChord(parsed);
    }
    return true;
  }

  function openInlineBeatEditor(slotEl, sectionName, barIndex, beatIndex) {
    if (slotEl.querySelector('.inline-chord-input')) return;
    const barObj = sectionName === 'main'
      ? (resolveMainEditTarget(barIndex) || {}).bar
      : state.sections[sectionName]?.[barIndex];
    const currentTok = barObj ? barObj.beats[beatIndex] : '';
    const initialVal = (!currentTok || currentTok === 'NC' || currentTok === 'hold') ? '' : currentTok;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-chord-input';
    input.value = initialVal;
    input.placeholder = 'Am7';

    const pill = slotEl.querySelector('.chord-pill');
    if (pill) pill.style.display = 'none';
    slotEl.appendChild(input);
    input.focus();
    input.select();

    let committed = false;
    const commit = (apply) => {
      if (committed) return;
      committed = true;
      const val = input.value.trim();
      if (apply) {
        if (val === '') {
          setChordAtBeat(sectionName, barIndex, beatIndex, 'NC', false);
        } else {
          const ok = setChordAtBeat(sectionName, barIndex, beatIndex, val, false);
          if (!ok && pill) pill.style.display = '';
        }
      } else if (pill) {
        pill.style.display = '';
      }
      input.remove();
    };

    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        commit(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        commit(false);
      }
    });
    input.addEventListener('blur', () => commit(true));
  }

  function bindTimelineInteractions() {
    const rows = el['timeline-rows'];

    // Click A/B/C form band header to focus that section for bar-count / complexity edits
    rows.querySelectorAll('[data-focus-band]').forEach((band) => {
      band.addEventListener('click', () => {
        if (!state.songForm) return;
        const id = band.dataset.focusBand;
        if (state.songForm.sections[id] && state.songForm.sections[id].enabled) {
          state.songForm.activeSectionId = id;
          syncControlsFromState();
          renderTimeline();
        }
      });
    });

    // Section quick clear to drums-only
    rows.querySelectorAll('[data-clear-section]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const sec = btn.dataset.clearSection;
        state.sections[sec] = state.sections[sec].map(() => Chords.createEmptyBar(state.beatsPerBar, 'nc'));
        syncDSLInputFromTimeline();
        refreshArrangementAndTimeline();
        showToast(`${sec.toUpperCase()} 已恢复为仅架子鼓演奏`);
      });
    });

    // Bar ruler click-to-jump & drag-drop whole bar
    rows.querySelectorAll('.bar-ruler-cell').forEach((cell) => {
      const sec = cell.dataset.section;
      const barIdx = Number(cell.dataset.bar);

      cell.addEventListener('click', () => {
        engine.play(sec, barIdx);
        updatePlayButtonUI();
      });

      cell.addEventListener('dragover', (e) => {
        e.preventDefault();
        cell.classList.add('drop-hover');
      });
      cell.addEventListener('dragleave', () => cell.classList.remove('drop-hover'));
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        cell.classList.remove('drop-hover');
        const chordStr = e.dataTransfer.getData('text/plain');
        if (chordStr) {
          setChordAtBeat(sec, barIdx, 0, chordStr, true);
        }
      });
    });

    // Beat slots: select, inline edit, clear, drag-start & drop
    rows.querySelectorAll('.beat-slot').forEach((slot) => {
      const sec = slot.dataset.section;
      const barIdx = Number(slot.dataset.bar);
      const beatIdx = Number(slot.dataset.beat);

      slot.addEventListener('click', (e) => {
        if (e.target.closest('[data-clear-beat]')) {
          e.stopPropagation();
          setChordAtBeat(sec, barIdx, beatIdx, 'NC', false);
          return;
        }
        state.selectedSlot = { section: sec, barIndex: barIdx, beatIndex: beatIdx };
        rows.querySelectorAll('.beat-slot.selected').forEach((s) => s.classList.remove('selected'));
        slot.classList.add('selected');
        updatePaletteTargetBadge();
        if (!engine.isPlaying()) updateSoloStageDisplay();
        if (state.paletteMode === 'advisor') renderPalette();
      });

      slot.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        openInlineBeatEditor(slot, sec, barIdx, beatIdx);
      });

      const dragPill = slot.querySelector('[data-drag-chord]');
      if (dragPill) {
        dragPill.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', dragPill.dataset.dragChord);
          e.dataTransfer.effectAllowed = 'copyMove';
        });
      }

      slot.addEventListener('dragover', (e) => {
        e.preventDefault();
        slot.classList.add('drop-hover');
      });
      slot.addEventListener('dragleave', () => slot.classList.remove('drop-hover'));
      slot.addEventListener('drop', (e) => {
        e.preventDefault();
        slot.classList.remove('drop-hover');
        const chordStr = e.dataTransfer.getData('text/plain');
        if (chordStr) {
          setChordAtBeat(sec, barIdx, beatIdx, chordStr, false);
        }
      });
    });
  }

  function getSelectedChordBeatTarget() {
    const sel = state.selectedSlot || { section: 'main', barIndex: 0, beatIndex: 0 };
    const barObj = sel.section === 'main'
      ? (resolveMainEditTarget(sel.barIndex) || {}).bar
      : state.sections[sel.section]?.[sel.barIndex];
    if (!barObj || !Array.isArray(barObj.beats)) return null;

    // Use the selected beat if it has an explicit chord; otherwise fall back to the nearest earlier chord attack in the bar
    for (let b = sel.beatIndex; b >= 0; b--) {
      const tok = barObj.beats[b];
      if (!tok || tok === 'hold') continue;
      if (tok === 'NC') return null;
      const parsed = Chords.parseChord(tok, state.songKey);
      if (parsed.valid && parsed.type === 'chord') {
        return { section: sel.section, barIndex: sel.barIndex, beatIndex: b, token: tok, parsed };
      }
      return null;
    }
    return null;
  }

  function updatePaletteTargetBadge() {
    const badge = el['palette-target-badge'];
    if (badge) {
      const sel = state.selectedSlot || { section: 'main', barIndex: 0, beatIndex: 0 };
      const isMulti = SongForm && state.songForm && SongForm.isMultiForm(state.songForm);
      const spec = (sel.section === 'main' && isMulti) ? state.expandedMainSpecs[sel.barIndex] : null;
      const secLabel = sel.section === 'intro'
        ? 'INTRO'
        : (sel.section === 'outro' ? 'OUTRO' : (spec ? `${spec.sectionId}段` : 'MAIN'));
      const barNum = spec ? (spec.barInSection + 1) : (sel.barIndex + 1);
      const posStr = state.paletteStepMode === 'bar'
        ? `${secLabel} 第${barNum}小节 (整小节)`
        : `${secLabel} ${barNum}.${sel.beatIndex + 1}`;
      badge.textContent = `写入目标：${posStr}`;
    }

    const dynBtn = el['btn-cycle-slot-dyn'];
    if (dynBtn) {
      const target = getSelectedChordBeatTarget();
      dynBtn.disabled = !target;
      dynBtn.classList.remove('is-accent', 'is-soft');
      if (!target) {
        dynBtn.textContent = '力度：—';
      } else if (target.parsed.isAccent) {
        dynBtn.textContent = '力度：> 重音';
        dynBtn.classList.add('is-accent');
      } else if (target.parsed.isSoft) {
        dynBtn.textContent = '力度：~ 轻弹';
        dynBtn.classList.add('is-soft');
      } else {
        dynBtn.textContent = '力度：常规';
      }
    }
  }

  function advanceSelectedSlot(stepByBar) {
    const sel = state.selectedSlot || { section: 'main', barIndex: 0, beatIndex: 0 };
    const secBars = state.sections[sel.section] || [];
    if (!secBars.length) return;

    let nextBar = sel.barIndex;
    let nextBeat = sel.beatIndex;
    if (stepByBar) {
      nextBar = (sel.barIndex + 1) % secBars.length;
      nextBeat = 0;
    } else {
      nextBeat = sel.beatIndex + 1;
      if (nextBeat >= state.beatsPerBar) {
        nextBeat = 0;
        nextBar = (sel.barIndex + 1) % secBars.length;
      }
    }

    state.selectedSlot = { section: sel.section, barIndex: nextBar, beatIndex: nextBeat };
    const rows = el['timeline-rows'];
    if (rows) {
      rows.querySelectorAll('.beat-slot.selected').forEach((s) => s.classList.remove('selected'));
      const nextSlot = rows.querySelector(
        `.beat-slot[data-section="${sel.section}"][data-bar="${nextBar}"][data-beat="${nextBeat}"]`
      );
      if (nextSlot) {
        nextSlot.classList.add('selected');
        if (typeof nextSlot.scrollIntoView === 'function') {
          nextSlot.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
    }
    updatePaletteTargetBadge();
    if (!engine.isPlaying()) updateSoloStageDisplay();
    if (state.paletteMode === 'advisor') renderPalette();
  }

  // Render Preset Chord Palette & Harmony Advisor (3rd tab)
  function renderPalette() {
    const rootsContainer = el['palette-root-tabs'];
    const chipsContainer = el['palette-chips'];
    if (!rootsContainer || !chipsContainer) return;
    updatePaletteTargetBadge();

    if (state.paletteMode === 'advisor' && HarmonyAdvisor) {
      const sel = state.selectedSlot || { section: 'main', barIndex: 0, beatIndex: 0 };
      const curChord = getEffectiveChordAt(sel.section, sel.barIndex, sel.beatIndex);
      const nextChord = findNextChordAfter(sel.section, sel.barIndex, sel.beatIndex);
      const rec = HarmonyAdvisor.getRecommendations({
        currentChord: curChord,
        nextChord,
        songKey: state.songKey,
        genre: state.genre
      }, Chords);

      const activeCat = state.advisorCategory || 'all';
      rootsContainer.innerHTML =
        `<div class="advisor-filter-row">` +
          `<span class="advisor-context-label">当前：${escapeHtml(rec.contextLabel)}</span>` +
          rec.categories.map((c) => (
            `<button type="button" class="root-tab${activeCat === c.id ? ' active' : ''}" data-advisor-cat="${c.id}">${escapeHtml(c.name)}</button>`
          )).join('') +
        `</div>`;

      rootsContainer.querySelectorAll('[data-advisor-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.advisorCategory = btn.dataset.advisorCat;
          renderPalette();
        });
      });

      const filtered = activeCat === 'all'
        ? rec.items
        : rec.items.filter((item) => item.category === activeCat);
      const catClsMap = {
        secondary: 'is-advisor-sec',
        tritone: 'is-advisor-tri',
        modal: 'is-advisor-mod'
      };
      const chips = filtered.map((item) => ({
        sym: item.symbol,
        sub: `${item.roman} · ${item.reason}`,
        extraClass: catClsMap[item.category] || ''
      }));
      renderChipElements(chipsContainer, chips);
      return;
    }

    if (state.paletteMode === 'diatonic') {
      rootsContainer.innerHTML = `<span style="font-size:12px;color:var(--text-secondary);">当前调性顺阶和弦：<strong>${state.songKey.root} ${state.songKey.mode === 'minor' ? '小调' : '大调'}</strong></span>`;
      const diatonics = Chords.getDiatonicChords(state.songKey.root, state.songKey.mode);
      const chips = [];
      diatonics.forEach((d) => {
        chips.push({ sym: d.triad, sub: `${d.degree} 三和弦` });
        chips.push({ sym: d.seventh, sub: `${d.degree} 七和弦` });
      });
      chips.push({ sym: 'NC', sub: '休止/空', special: true });
      chips.push({ sym: '%', sub: '重复上小节', special: true });
      renderChipElements(chipsContainer, chips);
      return;
    }

    // By-root mode
    const roots = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    rootsContainer.innerHTML = roots.map((r) => (
      `<button type="button" class="root-tab${state.paletteRoot === r ? ' active' : ''}" data-root="${r}">${r}</button>`
    )).join('');

    rootsContainer.querySelectorAll('.root-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.paletteRoot = btn.dataset.root;
        renderPalette();
      });
    });

    const chips = Chords.PALETTE_SUFFIXES.map((item) => ({
      sym: state.paletteRoot + item.label,
      sub: item.name
    }));
    chips.push({ sym: 'NC', sub: '休止/空', special: true });
    chips.push({ sym: '%', sub: '重复上小节', special: true });
    renderChipElements(chipsContainer, chips);
  }

  function renderChipElements(container, chips) {
    container.innerHTML = chips.map((c) => (
      `<div class="chord-chip${c.special ? ' is-special' : ''}${c.extraClass ? ' ' + c.extraClass : ''}" draggable="true" data-chord="${escapeAttr(c.sym)}">` +
        `<span class="chord-chip-sym">${escapeHtml(c.sym)}</span>` +
        `<span class="chord-chip-sub">${escapeHtml(c.sub)}</span>` +
      `</div>`
    )).join('');

    container.querySelectorAll('.chord-chip').forEach((chip) => {
      const sym = chip.dataset.chord;
      chip.addEventListener('click', () => {
        const sel = state.selectedSlot || { section: 'main', barIndex: 0, beatIndex: 0 };
        const wholeBar = state.paletteStepMode === 'bar';
        const ok = setChordAtBeat(sel.section, sel.barIndex, wholeBar ? 0 : sel.beatIndex, sym, wholeBar);
        if (ok) {
          advanceSelectedSlot(wholeBar || sym === '%');
        }
      });
      chip.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', sym);
        e.dataTransfer.effectAllowed = 'copy';
      });
    });
  }

  // Update Live Solo Stage & SVG Fretboard
  function updateSoloStageDisplay(visualPos) {
    const pos = visualPos || {
      playing: false,
      section: state.selectedSlot.section,
      barIndex: state.selectedSlot.barIndex,
      beatFloat: state.selectedSlot.beatIndex
    };

    const beatInt = Math.max(0, Math.min(state.beatsPerBar - 1, Math.floor(pos.beatFloat)));
    const spec = (pos.section === 'main' && SongForm && state.songForm && SongForm.isMultiForm(state.songForm))
      ? state.expandedMainSpecs[pos.barIndex]
      : null;
    const secCode = pos.section === 'intro' ? 'INTRO' : (pos.section === 'outro' ? 'OUTRO' : (spec ? `${spec.sectionId}段` : 'MAIN'));
    const barDisplay = spec ? `${spec.barInSection + 1}.${beatInt + 1}` : `${pos.barIndex + 1}.${beatInt + 1}`;
    el['live-position-badge'].textContent = `${pos.playing ? 'PLAYING' : 'SELECTED'} · ${secCode} ${barDisplay}`;
    if (spec && el['live-complexity-tag']) {
      const compMeta = Patterns.COMPLEXITY_LEVELS.find((c) => c.level === spec.complexity);
      el['live-complexity-tag'].textContent = compMeta ? compMeta.name : `Lv.${spec.complexity}`;
    }

    // Beat indicator dots
    const dotsHtml = [];
    for (let b = 0; b < state.beatsPerBar; b++) {
      const isActive = pos.playing && b === beatInt;
      dotsHtml.push(`<span class="beat-dot${b === 0 ? ' downbeat' : ''}${isActive ? ' active' : ''}"></span>`);
    }
    el['live-beat-dots'].innerHTML = dotsHtml.join('');

    const chord = getEffectiveChordAt(pos.section, pos.barIndex, beatInt);
    const nextChord = findNextChordAfter(pos.section, pos.barIndex, beatInt);
    const chordKey = chord ? chord.symbol : `DRUMS:${pos.section}`;

    el['next-chord-symbol'].textContent = nextChord ? nextChord.symbol : '—';

    if (chordKey !== lastVisualChordKey || !pos.playing) {
      lastVisualChordKey = chordKey;
      lastActiveChordObj = chord || null;

      if (chord && chord.type === 'chord') {
        el['live-chord-symbol'].classList.remove('is-drums-only');
        el['live-chord-symbol'].textContent = chord.symbol;
      } else {
        el['live-chord-symbol'].classList.add('is-drums-only');
        el['live-chord-symbol'].textContent = '仅架子鼓 (Drums)';
      }

      const scaleMeta = Fretboard.getActiveScaleForMode(chord, state.songKey, state.scaleMode);
      el['live-scale-name'].textContent = scaleMeta.scaleName;

      if (chord && chord.scaleInfo && chord.scaleInfo.chordTones.length) {
        el['live-chord-tones'].innerHTML = chord.scaleInfo.chordTones.map((ct) => (
          `<span class="tone-chip role-${ct.role.replace('#', 's')}">${ct.note} <small>${ct.role}</small></span>`
        )).join('');
      } else {
        el['live-chord-tones'].innerHTML = `<span class="tone-chip">自由节奏铺垫</span>`;
      }

      if (state.fretboardOpen) {
        const rendered = Fretboard.renderFretboardSVG(el['fretboard-container'], {
          chord,
          songKey: state.songKey,
          scaleMode: state.scaleMode,
          positionId: state.fretPosition,
          cagedShape: isBassMode() ? 'off' : state.cagedShape,
          instrument: state.instrumentMode
        });
        if (rendered) {
          const filterSuffix = rendered.filter && rendered.filter.active ? ` · 锁定 ${rendered.filter.label}` : '';
          el['fretboard-scale-caption'].textContent = `当前指板高亮：${rendered.scaleName}${filterSuffix}`;
        }
      }
    }
  }

  function updatePlayheadAndStageLoop() {
    if (!engine.isPlaying()) {
      el['timeline-playhead'].classList.remove('visible');
      rafId = null;
      return;
    }

    const pos = engine.getVisualPosition();
    if (pos.playing) {
      const seq = getFlatBarSequence();
      const flatIdx = seq.findIndex((s) => s.section === pos.section && s.barIndex === pos.barIndex);
      if (flatIdx >= 0) {
        const barW = getBarWidthPx();
        const xPx = (flatIdx + pos.beatFloat / state.beatsPerBar) * barW;
        el['timeline-playhead'].style.left = `${xPx.toFixed(1)}px`;
        el['timeline-playhead'].classList.add('visible');

        // Keep playhead comfortably scrolled in view when crossing bars in Create mode
        const barKey = `${pos.section}:${pos.barIndex}`;
        if (barKey !== lastVisualBarKey) {
          lastVisualBarKey = barKey;
          const vp = el['timeline-viewport'];
          if (state.workspaceMode === 'create' && vp && vp.clientWidth > 0) {
            if (xPx < vp.scrollLeft + 20 || xPx > vp.scrollLeft + vp.clientWidth - barW) {
              vp.scrollTo({ left: Math.max(0, xPx - 80), behavior: 'smooth' });
            }
          }
          el['timeline-rows'].querySelectorAll('.chord-bar-cell.is-active-bar').forEach((c) => c.classList.remove('is-active-bar'));
          const activeCell = el['timeline-rows'].querySelector(`.chord-bar-cell[data-section="${pos.section}"][data-bar="${pos.barIndex}"]`);
          if (activeCell) activeCell.classList.add('is-active-bar');
        }
      }
      updateStreamHighlights(pos);
      updateSoloStageDisplay(pos);
      if (state.workspaceMode === 'rhythm') {
        updateRhythmLiveVisuals(pos);
      }
    }

    rafId = requestAnimationFrame(updatePlayheadAndStageLoop);
  }

  function updatePlayButtonUI() {
    const playing = engine.isPlaying();
    el['btn-play'].classList.toggle('is-playing', playing);
    el['btn-play'].textContent = playing ? '⏸ 暂停' : '▶ 播放';
    syncControlsFromState();
    syncSpeedAndEarPanels();

    if (playing && !rafId) {
      rafId = requestAnimationFrame(updatePlayheadAndStageLoop);
    } else if (!playing) {
      el['timeline-playhead'].classList.remove('visible');
      el['timeline-rows']?.querySelectorAll('.chord-bar-cell.is-active-bar').forEach((c) => c.classList.remove('is-active-bar'));
      lastStreamActiveKey = '';
      updateStreamHighlights({
        playing: false,
        section: state.selectedSlot.section,
        barIndex: state.selectedSlot.barIndex,
        beatFloat: state.selectedSlot.beatIndex
      });
      updateSoloStageDisplay();
    }
  }

  function bindGlobalControls() {
    // Populate Presets (User Saved + Built-in) & Song Key options
    renderSavedLibraryUI();

    const keyRoots = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    el['key-root'].innerHTML = keyRoots.map((k) => `<option value="${k}">${k}</option>`).join('');

    el['preset-select'].addEventListener('change', (e) => {
      const wasPlaying = engine.isPlaying();
      if (wasPlaying) engine.stop();
      loadPreset(e.target.value);
      updatePlayButtonUI();
    });

    // Save & My Progressions Library Panel
    const toggleSavePanel = (forceOpen) => {
      if (!el['save-library-panel']) return;
      const shouldOpen = typeof forceOpen === 'boolean'
        ? forceOpen
        : el['save-library-panel'].classList.contains('hidden');
      el['save-library-panel'].classList.toggle('hidden', !shouldOpen);
      if (shouldOpen) {
        const activeSaved = storage ? storage.get(state.activePresetId) : null;
        if (el['save-prog-name'] && !el['save-prog-name'].value.trim()) {
          el['save-prog-name'].value = activeSaved ? activeSaved.name : Storage.suggestName(state);
        }
        renderSavedLibraryUI();
        if (el['save-prog-name']) {
          el['save-prog-name'].focus();
          el['save-prog-name'].select();
        }
      }
    };

    if (el['btn-open-save-bar']) {
      el['btn-open-save-bar'].addEventListener('click', () => toggleSavePanel());
    }
    if (el['btn-close-save-panel']) {
      el['btn-close-save-panel'].addEventListener('click', () => toggleSavePanel(false));
    }
    if (el['btn-save-new']) {
      el['btn-save-new'].addEventListener('click', () => saveCurrentProgression(false));
    }
    if (el['btn-save-overwrite']) {
      el['btn-save-overwrite'].addEventListener('click', () => saveCurrentProgression(true));
    }
    if (el['save-prog-name']) {
      el['save-prog-name'].addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveCurrentProgression(false);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          toggleSavePanel(false);
        }
      });
    }
    if (el['btn-export-json']) {
      el['btn-export-json'].addEventListener('click', () => {
        if (!storage) return;
        const items = storage.list();
        if (!items.length) {
          showToast('暂无已保存的和弦进行可导出');
          return;
        }
        const blob = new Blob([storage.exportJson()], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backing-tracks-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(`已导出 ${items.length} 条和弦进行备份`);
      });
    }
    if (el['btn-import-json'] && el['import-json-input']) {
      el['btn-import-json'].addEventListener('click', () => el['import-json-input'].click());
      el['import-json-input'].addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !storage) return;
        const reader = new FileReader();
        reader.onload = () => {
          const res = storage.importJson(String(reader.result || ''));
          if (res.ok) {
            renderSavedLibraryUI();
            showToast(`成功导入 ${res.importedCount} 条和弦进行`);
          } else {
            showToast(res.error || '导入失败');
          }
          el['import-json-input'].value = '';
        };
        reader.readAsText(file, 'utf-8');
      });
    }

    // Transport Controls
    el['btn-play'].addEventListener('click', () => {
      if (engine.isPlaying()) {
        engine.stop();
      } else {
        engine.play();
      }
      updatePlayButtonUI();
    });

    el['btn-stop'].addEventListener('click', () => {
      engine.stop();
      updatePlayButtonUI();
    });

    el['loop-mode'].addEventListener('change', (e) => {
      engine.setLoopMode(e.target.value);
      syncControlsFromState();
    });

    el['btn-arm-outro'].addEventListener('click', () => {
      engine.armOutro();
      syncControlsFromState();
      showToast('已预约：本遍主段落结束后自动切入 Outro');
    });

    el['btn-metronome'].addEventListener('click', () => {
      const next = !el['btn-metronome'].classList.contains('active');
      el['btn-metronome'].classList.toggle('active', next);
      engine.setMetronome(next);
      syncSpeedAndEarPanels();
    });

    el['btn-export-wav'].addEventListener('click', async () => {
      const btn = el['btn-export-wav'];
      btn.disabled = true;
      btn.textContent = '渲染中…';
      try {
        const res = await engine.exportWav(state);
        const url = URL.createObjectURL(res.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(`已导出 ${res.filename}`);
      } catch (err) {
        showToast('导出失败：' + (err && err.message ? err.message : '未知错误'));
      } finally {
        btn.disabled = false;
        btn.textContent = '导出 WAV';
      }
    });

    if (el['btn-export-midi'] && MidiExport) {
      el['btn-export-midi'].addEventListener('click', () => {
        try {
          const timeline = compiledTimeline || Patterns.generateTimelineEvents(state);
          const bytes = MidiExport.exportTimelineToMidiBytes(state, timeline);
          const filename = MidiExport.buildMidiFilename(state);
          const blob = new Blob([bytes], { type: 'audio/midi' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          showToast(`已导出多轨 MIDI：${filename}`);
        } catch (err) {
          showToast('MIDI 导出失败：' + (err && err.message ? err.message : '未知错误'));
        }
      });
    }

    if (el['btn-share-url'] && Storage && typeof Storage.encodeShareHash === 'function') {
      el['btn-share-url'].addEventListener('click', async () => {
        try {
          const hash = Storage.encodeShareHash(state, Chords);
          if (globalThis.history && typeof globalThis.history.replaceState === 'function') {
            globalThis.history.replaceState(null, '', hash);
          } else {
            globalThis.location.hash = hash;
          }
          const shareUrl = globalThis.location.href;
          let copied = false;
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            try {
              await navigator.clipboard.writeText(shareUrl);
              copied = true;
            } catch (_) {
              copied = false;
            }
          }
          if (!copied && typeof document.execCommand === 'function') {
            const ta = document.createElement('textarea');
            ta.value = shareUrl;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            try {
              copied = document.execCommand('copy');
            } catch (_) {
              copied = false;
            }
            ta.remove();
          }
          showToast(copied
            ? '分享链接已复制（打开链接即可还原当前和弦编曲）'
            : '已生成分享链接并更新地址栏（可手动复制分享）');
        } catch (err) {
          showToast('生成分享链接失败：' + (err && err.message ? err.message : '未知错误'));
        }
      });
    }

    // BPM Controls + Tap Tempo
    const setBpm = (val, opts) => {
      const clamped = Math.max(40, Math.min(240, Math.round(Number(val) || 100)));
      state.bpm = clamped;
      el['bpm-input'].value = clamped;
      el['bpm-range'].value = clamped;
      if (opts && opts.lightOnly) {
        engine.setBpm(clamped);
      } else {
        engine.updateArrangement(state);
      }
      syncSpeedAndEarPanels();
    };
    el['bpm-input'].addEventListener('change', (e) => setBpm(e.target.value));
    el['bpm-range'].addEventListener('input', (e) => setBpm(e.target.value));

    const tapTimes = [];
    el['btn-tap-tempo'].addEventListener('click', () => {
      const now = performance.now();
      if (tapTimes.length && now - tapTimes[tapTimes.length - 1] > 2000) {
        tapTimes.length = 0;
      }
      tapTimes.push(now);
      if (tapTimes.length > 4) tapTimes.shift();
      if (tapTimes.length >= 2) {
        let sum = 0;
        for (let i = 1; i < tapTimes.length; i++) sum += tapTimes[i] - tapTimes[i - 1];
        const avgMs = sum / (tapTimes.length - 1);
        setBpm(60000 / avgMs);
      }
    });

    // Main Bars Stepper (1..16) - edits currently focused A/B/C section
    el['btn-bars-dec'].addEventListener('click', () => {
      const sec = getActiveFormSection();
      const targetBars = sec ? sec.bars : state.sections.main;
      if (targetBars.length <= 1) return;
      targetBars.pop();
      if (SongForm && state.songForm) {
        syncExpandedMainFromSongForm();
      }
      if (state.selectedSlot.section === 'main' && state.selectedSlot.barIndex >= state.sections.main.length) {
        state.selectedSlot.barIndex = Math.max(0, state.sections.main.length - 1);
      }
      syncDSLInputFromTimeline();
      refreshArrangementAndTimeline();
    });

    el['btn-bars-inc'].addEventListener('click', () => {
      const sec = getActiveFormSection();
      const targetBars = sec ? sec.bars : state.sections.main;
      if (targetBars.length >= MAX_MAIN_BARS) return;
      const last = targetBars[targetBars.length - 1];
      const nextBar = last ? { beats: last.beats.slice() } : Chords.createEmptyBar(state.beatsPerBar, 'nc');
      targetBars.push(nextBar);
      if (SongForm && state.songForm) {
        syncExpandedMainFromSongForm();
      }
      syncDSLInputFromTimeline();
      refreshArrangementAndTimeline();
    });

    // Time signature (4/4, 3/4, 6/8 Slow Blues)
    el['time-sig'].addEventListener('change', (e) => {
      const val = Number(e.target.value);
      state.beatsPerBar = (val === 3 || val === 6) ? val : 4;
      state.sections.intro = resizeBarArray(state.sections.intro, state.introBars, state.beatsPerBar, 'nc');
      state.sections.outro = resizeBarArray(state.sections.outro, state.outroBars, state.beatsPerBar, 'nc');
      if (SongForm && state.songForm) {
        SongForm.SECTION_IDS.forEach((id) => {
          const sec = state.songForm.sections[id];
          if (sec && sec.bars.length) {
            sec.bars = resizeBarArray(sec.bars, sec.bars.length, state.beatsPerBar, 'nc');
          }
        });
        syncExpandedMainFromSongForm();
      } else {
        state.sections.main = resizeBarArray(state.sections.main, state.sections.main.length, state.beatsPerBar, 'nc');
      }
      if (state.selectedSlot.beatIndex >= state.beatsPerBar) state.selectedSlot.beatIndex = 0;
      syncDSLInputFromTimeline();
      refreshArrangementAndTimeline();
      syncRhythmPresetsForTimeSig();
      renderRhythmGrids();
    });

    // Song Key & Degree Transposition
    el['key-root'].addEventListener('change', (e) => {
      handleKeyChange(e.target.value, state.songKey.mode);
    });
    el['key-mode'].addEventListener('change', (e) => {
      handleKeyChange(state.songKey.root, e.target.value);
    });
    el['auto-transpose-toggle'].addEventListener('change', (e) => {
      state.autoTransposeOnKeyChange = e.target.checked;
      if (state.autoTransposeOnKeyChange && state.pendingTranspose) {
        executeTranspose(state.pendingTranspose.fromKey, state.pendingTranspose.toKey);
      }
    });
    el['btn-confirm-transpose'].addEventListener('click', () => {
      if (state.pendingTranspose) {
        executeTranspose(state.pendingTranspose.fromKey, state.pendingTranspose.toKey);
      }
    });
    el['btn-confirm-transpose-auto'].addEventListener('click', () => {
      state.autoTransposeOnKeyChange = true;
      el['auto-transpose-toggle'].checked = true;
      if (state.pendingTranspose) {
        executeTranspose(state.pendingTranspose.fromKey, state.pendingTranspose.toKey);
      }
    });
    el['btn-cancel-transpose'].addEventListener('click', () => {
      dismissPendingTranspose();
      showToast('已保留原有和弦');
    });

    // Genre, Swing, Keys Voice & Complexity
    el['genre-select'].addEventListener('change', (e) => {
      state.genre = e.target.value;
      refreshArrangementAndTimeline();
    });
    if (el['swing-select']) {
      el['swing-select'].addEventListener('change', (e) => {
        const val = e.target.value;
        state.swingAmount = val === 'auto' ? 'auto' : Number(val);
        refreshArrangementAndTimeline();
        showToast(val === 'auto' ? '摇摆度：随风格自动' : `摇摆度已设为 ${val}%`);
      });
    }

    if (el['dynamics-select']) {
      el['dynamics-select'].addEventListener('change', (e) => {
        const val = ['soft', 'natural', 'punchy', 'backbeat', 'offbeat'].includes(e.target.value) ? e.target.value : 'natural';
        state.dynamics = val;
        refreshArrangementAndTimeline();
        const labelMap = {
          soft: '柔和（弱拍轻拂）',
          natural: '自然（标准乐手律动）',
          punchy: '强律动（宽强弱对比）',
          backbeat: '反拍重音（2/4 拍满弦重击，1/3 拍轻拂）',
          offbeat: '切分反拍（八分 & 反拍重音，正拍轻拂）'
        };
        showToast(`轻重音动态：${labelMap[val]}`);
      });
    }
    if (el['keys-voice-select']) {
      el['keys-voice-select'].addEventListener('change', (e) => {
        const voice = e.target.value;
        state.keysVoice = ['piano', 'ep', 'organ'].includes(voice) ? voice : 'piano';
        refreshArrangementAndTimeline();
        const labels = { piano: '原声钢琴 (Piano)', ep: 'Rhodes 电钢琴', organ: 'Hammond 风琴' };
        showToast(`键盘轨音色：${labels[state.keysVoice]}`);
      });
    }

    el['complexity-pills'].querySelectorAll('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lv = Number(btn.dataset.level);
        if (SongForm && state.songForm) {
          const activeSec = getActiveFormSection();
          if (activeSec) {
            activeSec.complexity = lv;
            if (activeSec.id === 'A') state.complexity = lv;
            if (SongForm.isMultiForm(state.songForm)) {
              showToast(`${SongForm.SECTION_META[activeSec.id].name} 复杂度已设为 Lv.${lv}`);
            }
          }
          syncExpandedMainFromSongForm();
        } else {
          state.complexity = lv;
        }
        syncDSLInputFromTimeline();
        refreshArrangementAndTimeline();
      });
    });

    if (el['song-form-preset'] && SongForm) {
      el['song-form-preset'].addEventListener('change', (e) => {
        const presetId = e.target.value;
        state.songForm = SongForm.applyFormPreset(state.songForm, presetId, state, Chords);
        syncExpandedMainFromSongForm();
        state.selectedSlot = { section: 'main', barIndex: 0, beatIndex: 0 };
        syncDSLInputFromTimeline();
        refreshArrangementAndTimeline();
        const meta = SongForm.FORM_PRESETS.find((p) => p.id === presetId);
        showToast(`曲式已切换：${meta ? meta.name : SongForm.formatChainSummary(state.songForm)}`);
      });
    }

    // Intro / Outro toggles (default drums-only!)
    el['intro-toggle'].addEventListener('change', (e) => {
      state.introEnabled = e.target.checked;
      refreshArrangementAndTimeline();
    });
    el['intro-bars'].addEventListener('change', (e) => {
      state.introBars = Number(e.target.value) || 2;
      state.sections.intro = resizeBarArray(state.sections.intro, state.introBars, state.beatsPerBar, 'nc');
      refreshArrangementAndTimeline();
    });
    el['outro-toggle'].addEventListener('change', (e) => {
      state.outroEnabled = e.target.checked;
      refreshArrangementAndTimeline();
    });
    el['outro-bars'].addEventListener('change', (e) => {
      state.outroBars = Number(e.target.value) || 2;
      state.sections.outro = resizeBarArray(state.sections.outro, state.outroBars, state.beatsPerBar, 'nc');
      refreshArrangementAndTimeline();
    });

    // Solo Stage Scale & Fretboard Toggle
    el['scale-mode-group'].querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.scaleMode = btn.dataset.mode;
        el['scale-mode-group'].querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        lastVisualChordKey = '';
        updateSoloStageDisplay(engine.isPlaying() ? engine.getVisualPosition() : null);
      });
    });

    el['btn-toggle-fretboard'].addEventListener('click', () => {
      state.fretboardOpen = !state.fretboardOpen;
      el['fretboard-drawer'].classList.toggle('hidden', !state.fretboardOpen);
      el['btn-toggle-fretboard'].textContent = state.fretboardOpen ? '收起指板视图' : '展开指板视图';
      lastVisualChordKey = '';
      if (state.fretboardOpen) {
        updateSoloStageDisplay(engine.isPlaying() ? engine.getVisualPosition() : null);
      }
      syncLivePitchLoopState();
    });

    // Track Header Mixer Controls (M / S / Volume)
    document.querySelectorAll('.ms-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inst = btn.dataset.inst;
        const action = btn.dataset.action;
        const mixer = engine.getMixerState();
        if (action === 'mute') {
          const next = !mixer[inst].muted;
          engine.setMixerChannel(inst, { muted: next });
        } else {
          const next = !mixer[inst].solo;
          engine.setMixerChannel(inst, { solo: next });
        }
        syncMixerUIFromEngine();
        renderTimeline();
      });
    });

    document.querySelectorAll('.vol-slider').forEach((slider) => {
      slider.addEventListener('input', (e) => {
        const inst = slider.dataset.inst;
        engine.setMixerChannel(inst, { volume: Number(e.target.value) / 100 });
        syncMixerUIFromEngine();
      });
    });

    // Global Backing Track Master Volume & Collapsible 4-Track Mixer Drawer
    if (el['global-master-vol']) {
      el['global-master-vol'].addEventListener('input', (e) => {
        const pct = Number(e.target.value);
        if (typeof engine.setMasterVolume === 'function') {
          engine.setMasterVolume(pct / 100);
        }
        if (el['global-master-vol-val']) el['global-master-vol-val'].textContent = `${Math.round(pct)}%`;
      });
      el['global-master-vol'].addEventListener('dblclick', () => {
        if (typeof engine.setMasterVolume === 'function') {
          engine.setMasterVolume(0.88);
        }
        syncMixerUIFromEngine();
      });
    }

    if (el['btn-toggle-global-mixer'] && el['global-mixer-drawer']) {
      el['btn-toggle-global-mixer'].addEventListener('click', () => {
        const open = el['global-mixer-drawer'].classList.toggle('hidden') === false;
        el['btn-toggle-global-mixer'].classList.toggle('active', open);
        el['btn-toggle-global-mixer'].setAttribute('aria-expanded', open ? 'true' : 'false');
        el['btn-toggle-global-mixer'].textContent = open ? '调音台 ▴' : '调音台 ▾';
      });
    }

    if (el['btn-reset-global-mixer']) {
      el['btn-reset-global-mixer'].addEventListener('click', () => {
        if (typeof engine.setMasterVolume === 'function') {
          engine.setMasterVolume(0.88);
        }
        engine.setMixerChannel('piano', { volume: 0.78, muted: false, solo: false });
        engine.setMixerChannel('guitar', { volume: 0.85, muted: false, solo: false });
        engine.setMixerChannel('bass', { volume: 0.84, muted: false, solo: false });
        engine.setMixerChannel('drums', { volume: 0.88, muted: false, solo: false });
        syncMixerUIFromEngine();
        renderTimeline();
        showToast('已重置伴奏总音量与四轨均衡');
      });
    }

    // Workspace Mode Switch Tabs
    if (el['workspace-mode-tabs']) {
      el['workspace-mode-tabs'].querySelectorAll('[data-workspace-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          setWorkspaceMode(btn.dataset.workspaceMode);
        });
      });
    }

    // Solo Mode Quick Backing Track Mute/Unmute Pills
    if (el['solo-quick-mixer']) {
      el['solo-quick-mixer'].querySelectorAll('[data-quick-inst]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const inst = btn.dataset.quickInst;
          const mixer = engine.getMixerState();
          if (!mixer[inst]) return;
          engine.setMixerChannel(inst, { muted: !mixer[inst].muted });
          syncMixerUIFromEngine();
          renderTimeline();
        });
      });
    }

    // Speed Drill Mode Quick BPM Step Controls & Metronome Sync
    document.querySelectorAll('[data-bpm-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.bpmDelta) || 0;
        setBpm(state.bpm + delta);
      });
    });
    if (el['btn-speed-metronome']) {
      el['btn-speed-metronome'].addEventListener('click', () => {
        if (el['btn-metronome']) el['btn-metronome'].click();
      });
    }

    // A-B Loop Range Dropdowns & Clear Buttons (synced between Solo & Speed modes)
    const bindABPair = (startEl, endEl, clearEl) => {
      if (startEl) {
        startEl.addEventListener('change', (e) => {
          const val = e.target.value;
          if (val === '') {
            applyLoopRange(null);
            return;
          }
          const s = Number(val);
          const end = state.loopRange ? Math.max(s, state.loopRange.endBar) : s;
          applyLoopRange({ startBar: s, endBar: end });
        });
      }
      if (endEl) {
        endEl.addEventListener('change', (e) => {
          const val = e.target.value;
          if (val === '') {
            applyLoopRange(null);
            return;
          }
          const end = Number(val);
          const s = state.loopRange ? Math.min(state.loopRange.startBar, end) : end;
          applyLoopRange({ startBar: s, endBar: end });
        });
      }
      if (clearEl) {
        clearEl.addEventListener('click', () => applyLoopRange(null));
      }
    };
    bindABPair(el['solo-ab-start'], el['solo-ab-end'], el['btn-solo-ab-clear']);
    bindABPair(el['speed-ab-start'], el['speed-ab-end'], el['btn-speed-ab-clear']);
    bindABPair(el['rhythm-ab-start'], el['rhythm-ab-end'], el['btn-rhythm-ab-clear']);

    // Fretboard Position Range & CAGED 5-Shape Lock (mutually exclusive)
    if (el['fret-position-select']) {
      el['fret-position-select'].addEventListener('change', (e) => {
        state.fretPosition = e.target.value || 'all';
        if (state.fretPosition !== 'all') state.cagedShape = 'off';
        syncFretboardFilterUI();
        lastVisualChordKey = '';
        updateSoloStageDisplay(engine.isPlaying() ? engine.getVisualPosition() : null);
      });
    }
    if (el['caged-shape-group']) {
      el['caged-shape-group'].querySelectorAll('[data-caged]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextShape = btn.dataset.caged || 'off';
          state.cagedShape = nextShape;
          if (nextShape !== 'off') state.fretPosition = 'all';
          syncFretboardFilterUI();
          lastVisualChordKey = '';
          updateSoloStageDisplay(engine.isPlaying() ? engine.getVisualPosition() : null);
        });
      });
    }

    // Automatic BPM Speed Trainer & Subdivision Controls
    if (speedTrainer) {
      if (el['speed-start-bpm']) {
        el['speed-start-bpm'].addEventListener('change', (e) => {
          const st = speedTrainer.configure({ startBpm: Number(e.target.value) });
          syncSpeedTrainerUI();
          if (st.enabled) setBpm(st.currentBpm, { lightOnly: true });
        });
      }
      if (el['speed-target-bpm']) {
        el['speed-target-bpm'].addEventListener('change', (e) => {
          speedTrainer.configure({ targetBpm: Number(e.target.value) });
          syncSpeedTrainerUI();
        });
      }
      if (el['speed-step-bpm']) {
        el['speed-step-bpm'].addEventListener('change', (e) => {
          speedTrainer.configure({ stepBpm: Number(e.target.value) });
          syncSpeedTrainerUI();
        });
      }
      if (el['speed-loops-group']) {
        el['speed-loops-group'].querySelectorAll('[data-loops-step]').forEach((btn) => {
          btn.addEventListener('click', () => {
            speedTrainer.configure({ loopsPerStep: Number(btn.dataset.loopsStep) });
            syncSpeedTrainerUI();
          });
        });
      }
      if (el['speed-subdivision-group']) {
        el['speed-subdivision-group'].querySelectorAll('[data-subdiv]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const sub = Number(btn.dataset.subdiv) || 1;
            speedTrainer.configure({ subdivision: sub });
            engine.setMetronomeSubdivision(sub);
            // Auto-enable metronome when choosing eighth/triplet/sixteenth guide clicks
            if (sub > 1 && el['btn-metronome'] && !el['btn-metronome'].classList.contains('active')) {
              el['btn-metronome'].classList.add('active');
              engine.setMetronome(true);
            }
            syncSpeedAndEarPanels();
          });
        });
      }
      if (el['btn-speed-start']) {
        el['btn-speed-start'].addEventListener('click', () => {
          const st = speedTrainer.getState();
          if (st.enabled) {
            speedTrainer.stop();
            syncSpeedTrainerUI();
            showToast('已结束自动递增训练');
            return;
          }
          // Capture any edited start/target inputs right before starting
          speedTrainer.configure({
            startBpm: el['speed-start-bpm'] ? Number(el['speed-start-bpm'].value) : undefined,
            targetBpm: el['speed-target-bpm'] ? Number(el['speed-target-bpm'].value) : undefined,
            stepBpm: el['speed-step-bpm'] ? Number(el['speed-step-bpm'].value) : undefined
          });
          const next = speedTrainer.start();
          setBpm(next.currentBpm, { lightOnly: true });
          if (!engine.isPlaying()) {
            engine.play();
            updatePlayButtonUI();
          }
          syncSpeedTrainerUI();
          showToast(`已启动自动提速：${next.startBpm} → ${next.targetBpm} BPM`);
        });
      }
      if (el['btn-speed-pause']) {
        el['btn-speed-pause'].addEventListener('click', () => {
          const next = speedTrainer.togglePause();
          syncSpeedTrainerUI();
          showToast(next.paused ? `已暂停递增，锁定 ${next.currentBpm} BPM` : '已恢复自动递增');
        });
      }
      if (el['btn-speed-reset']) {
        el['btn-speed-reset'].addEventListener('click', () => {
          const next = speedTrainer.resetToStart();
          setBpm(next.currentBpm, { lightOnly: true });
          syncSpeedTrainerUI();
          showToast(`已重置回起始速度 ${next.startBpm} BPM`);
        });
      }
    }

    // Ear Training Mode Controls (3 sub-modes: progression / chord-color / interval-scale)
    const playEarSinglePrompt = () => {
      if (!earSession) return;
      const es = earSession.getState();
      const q = es.question;
      if (!q || !q.bars || !q.bars[0]) return;
      const target = q.bars[0];
      if (engine.isPlaying()) {
        engine.stop();
        updatePlayButtonUI();
      }
      if (q.quizMode === 'chord-color') {
        engine.auditionNoteSequence(target.midiNotes || [], {
          mode: 'arpeggioThenBlock',
          stepSec: 0.16,
          instrument: 'piano'
        });
      } else if (q.quizMode === 'interval-scale') {
        const isModes = q.subType === 'modes';
        engine.auditionNoteSequence(target.midiNotes || [], {
          mode: 'melodic',
          stepSec: isModes ? 0.28 : 0.45,
          durBeats: isModes ? 0.72 : 1.5,
          droneMidi: isModes ? target.droneMidi : null,
          instrument: 'piano'
        });
      }
    };

    const startNewEarQuiz = () => {
      if (!earSession) return;
      const curCfg = earSession.getState().config || { quizMode: 'progression', subType: 'default' };
      const quizMode = curCfg.quizMode || 'progression';

      if (quizMode === 'chord-color' || quizMode === 'interval-scale') {
        const subType = el['ear-subtype'] && !el['ear-subtype'].classList.contains('hidden') && el['ear-subtype'].value
          ? el['ear-subtype'].value
          : curCfg.subType;
        earSession.generateQuestion(state.songKey, { quizMode, subType });
        state.earRevealed = false;
        earSingleBarLoopOwned = false;
        applyLoopRange(null, { silent: true });
        syncSpeedAndEarPanels();
        renderChordStreams();
        playEarSinglePrompt();
        showToast(quizMode === 'chord-color'
          ? '已播放新和弦色彩题（先分解后柱式）'
          : (subType === 'modes' ? '已播放新调式色彩音阶题' : '已播放新音程听辨题'));
        return;
      }

      const difficulty = el['ear-difficulty'] ? el['ear-difficulty'].value : 'triads';
      const barCount = el['ear-bar-count'] ? Number(el['ear-bar-count'].value) : 4;
      const next = earSession.generateQuestion(state.songKey, { quizMode: 'progression', difficulty, barCount });
      const q = next.question;
      if (!q) return;

      earSingleBarLoopOwned = false;
      state.activePresetId = '';
      state.customTitle = '';
      state.introEnabled = false;
      state.outroEnabled = false;
      state.earRevealed = false;
      applyLoopRange(null, { silent: true });
      if (el['loop-mode']) el['loop-mode'].value = 'loopMain';
      if (el['dsl-input']) el['dsl-input'].value = q.dsl;
      applyDSLFromEditor({ silentToast: true, keepEdgeBars: false });
      syncControlsFromState();
      syncSpeedAndEarPanels();
      renderChordStreams();

      engine.play('main', 0);
      updatePlayButtonUI();
      showToast(`已生成 ${q.barCount} 小节盲听题（${formatKeyLabel(q.songKey)}）`);
    };

    if (el['ear-mode-switch']) {
      el['ear-mode-switch'].querySelectorAll('[data-ear-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!earSession) return;
          const nextMode = btn.dataset.earMode;
          const defaultSub = nextMode === 'chord-color' ? 'tonic' : (nextMode === 'interval-scale' ? 'intervals' : 'default');
          if (engine.isPlaying()) {
            engine.stop();
            updatePlayButtonUI();
          }
          earSession.configure({ quizMode: nextMode, subType: defaultSub });
          state.earRevealed = false;
          if (el['ear-subtype']) el['ear-subtype'].dataset.modeKey = '';
          if (nextMode === 'progression') {
            earSession.syncFromProgression(state);
          } else {
            earSession.generateQuestion(state.songKey, { quizMode: nextMode, subType: defaultSub });
            playEarSinglePrompt();
          }
          syncSpeedAndEarPanels();
          renderChordStreams();
        });
      });
    }

    if (el['ear-subtype']) {
      el['ear-subtype'].addEventListener('change', (e) => {
        if (!earSession) return;
        earSession.configure({ subType: e.target.value });
        if (state.workspaceMode === 'ear') startNewEarQuiz();
      });
    }

    if (el['btn-ear-new']) {
      el['btn-ear-new'].addEventListener('click', startNewEarQuiz);
    }
    if (el['ear-difficulty']) {
      el['ear-difficulty'].addEventListener('change', (e) => {
        if (earSession) earSession.configure({ difficulty: e.target.value });
        if (state.workspaceMode === 'ear') startNewEarQuiz();
      });
    }
    if (el['ear-bar-count']) {
      el['ear-bar-count'].addEventListener('change', (e) => {
        if (earSession) earSession.configure({ barCount: Number(e.target.value) });
        if (state.workspaceMode === 'ear') startNewEarQuiz();
      });
    }
    if (el['btn-ear-play']) {
      el['btn-ear-play'].addEventListener('click', () => {
        const cfg = earSession ? earSession.getState().config : null;
        if (cfg && (cfg.quizMode === 'chord-color' || cfg.quizMode === 'interval-scale')) {
          if (!earSession.getState().question) startNewEarQuiz();
          else playEarSinglePrompt();
          return;
        }
        if (el['btn-play']) el['btn-play'].click();
      });
    }
    if (el['btn-ear-tonic']) {
      el['btn-ear-tonic'].addEventListener('click', () => {
        const tonicSym = state.songKey.root + (state.songKey.mode === 'minor' ? 'm' : '');
        const parsed = Chords.parseChord(tonicSym, state.songKey);
        if (parsed && parsed.valid) {
          engine.auditionChord(parsed);
          showToast(`主和弦基准：${parsed.symbol}`);
        }
      });
    }
    if (el['btn-ear-loop-bar']) {
      el['btn-ear-loop-bar'].addEventListener('click', () => {
        if (!earSession) return;
        const loopBar = earSession.toggleSingleBarLoop();
        if (loopBar !== null) {
          earSingleBarLoopOwned = true;
          applyLoopRange({ startBar: loopBar, endBar: loopBar }, { silent: true });
          if (engine.isPlaying()) {
            engine.play('main', loopBar);
            updatePlayButtonUI();
          }
          showToast(`已锁定循环第 ${loopBar + 1} 小节`);
        } else {
          earSingleBarLoopOwned = false;
          applyLoopRange(null, { silent: true });
          showToast('已恢复全段盲听循环');
        }
        syncSpeedAndEarPanels();
        renderChordStreams();
      });
    }
    if (el['btn-ear-toggle-reveal']) {
      el['btn-ear-toggle-reveal'].addEventListener('click', () => {
        if (earSession && earSession.getState().question) {
          state.earRevealed = earSession.toggleReveal();
        } else {
          state.earRevealed = !state.earRevealed;
        }
        syncSpeedAndEarPanels();
        renderChordStreams();
      });
    }

    // Printable Lead Sheet Modal Controls (Phase 7)
    const renderLeadSheetModal = () => {
      if (!LeadSheet || !el['lead-sheet-viewport']) return;
      const presetObj = Chords.PRESETS.find((p) => p.id === state.activePresetId);
      const userObj = (storage && state.activePresetId) ? storage.get(state.activePresetId) : null;
      const model = LeadSheet.buildLeadSheetModel(Object.assign({}, state, {
        presetName: (userObj && userObj.name) || (presetObj && presetObj.name) || ''
      }));
      el['lead-sheet-viewport'].innerHTML = LeadSheet.renderLeadSheetHTML(model, {
        paperMode: state.leadSheetPaperMode
      });
      if (el['btn-leadsheet-theme']) {
        el['btn-leadsheet-theme'].textContent = state.leadSheetPaperMode ? '切换暗色谱架' : '切换白底打印纸';
      }
    };

    const closeLeadSheetModal = () => {
      if (el['lead-sheet-modal']) el['lead-sheet-modal'].classList.add('hidden');
    };

    if (el['btn-lead-sheet'] && el['lead-sheet-modal']) {
      el['btn-lead-sheet'].addEventListener('click', () => {
        renderLeadSheetModal();
        el['lead-sheet-modal'].classList.remove('hidden');
      });
    }
    if (el['btn-leadsheet-theme']) {
      el['btn-leadsheet-theme'].addEventListener('click', () => {
        state.leadSheetPaperMode = !state.leadSheetPaperMode;
        renderLeadSheetModal();
      });
    }
    if (el['btn-leadsheet-print']) {
      el['btn-leadsheet-print'].addEventListener('click', () => {
        if (typeof window !== 'undefined' && typeof window.print === 'function') {
          window.print();
        }
      });
    }
    if (el['btn-leadsheet-close']) {
      el['btn-leadsheet-close'].addEventListener('click', closeLeadSheetModal);
    }
    if (el['lead-sheet-modal']) {
      el['lead-sheet-modal'].addEventListener('click', (e) => {
        if (e.target === el['lead-sheet-modal']) closeLeadSheetModal();
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && el['lead-sheet-modal'] && !el['lead-sheet-modal'].classList.contains('hidden')) {
        closeLeadSheetModal();
      }
    });

    // Palette Mode Switch
    el['palette-mode-switch'].querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.paletteMode = btn.dataset.pmode;
        el['palette-mode-switch'].querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderPalette();
      });
    });

    // Palette Step Mode Switch (beat-by-beat vs whole-bar auto-advance)
    if (el['palette-step-switch']) {
      el['palette-step-switch'].querySelectorAll('.seg-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.paletteStepMode = btn.dataset.step === 'bar' ? 'bar' : 'beat';
          el['palette-step-switch'].querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          updatePaletteTargetBadge();
        });
      });
    }

    // Per-Slot Dynamic Cycle Button (normal -> > accent -> ~ soft -> normal)
    if (el['btn-cycle-slot-dyn']) {
      el['btn-cycle-slot-dyn'].addEventListener('click', () => {
        const target = getSelectedChordBeatTarget();
        if (!target) return;
        const nextDyn = target.parsed.isAccent ? 'soft' : (target.parsed.isSoft ? 'normal' : 'accent');
        const nextTok = Chords.setTokenDynamic(target.token, nextDyn, state.songKey);
        if (nextTok && nextTok !== target.token) {
          setChordAtBeat(target.section, target.barIndex, target.beatIndex, nextTok, false);
          updatePaletteTargetBadge();
          const desc = nextDyn === 'accent'
            ? `${nextTok}（重音满弦）`
            : (nextDyn === 'soft' ? `${nextTok}（轻弹减音）` : `${nextTok}（常规力度）`);
          showToast(`已切换为 ${desc}`);
        }
      });
    }

    // DSL Panel Actions
    el['btn-apply-dsl'].addEventListener('click', () => applyDSLFromEditor());
    el['btn-sync-dsl'].addEventListener('click', () => {
      syncDSLInputFromTimeline();
      showToast('已从时间轴同步和弦文本');
    });
    el['btn-dsl-help'].addEventListener('click', () => {
      el['dsl-help-box'].classList.toggle('hidden');
    });
    el['btn-dsl-ir'].addEventListener('click', () => {
      state.irPreviewOpen = !state.irPreviewOpen;
      el['dsl-ir-preview'].classList.toggle('hidden', !state.irPreviewOpen);
      if (state.irPreviewOpen) renderIRPreview();
    });
    el['dsl-input'].addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        applyDSLFromEditor();
      }
    });

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const modeByKey = { '1': 'create', '2': 'solo', '3': 'speed', '4': 'ear', '5': 'rhythm' };
        if (modeByKey[e.key]) {
          e.preventDefault();
          setWorkspaceMode(modeByKey[e.key]);
          return;
        }
      }

      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.code === 'Space') {
        e.preventDefault();
        el['btn-play'].click();
      } else if (state.workspaceMode === 'create' && (e.key === 'Backspace' || e.key === 'Delete')) {
        const sel = state.selectedSlot;
        setChordAtBeat(sel.section, sel.barIndex, sel.beatIndex, 'NC', false);
      } else if (state.workspaceMode === 'create' && e.key === 'Enter') {
        const sel = state.selectedSlot;
        const slotEl = el['timeline-rows'].querySelector(
          `.beat-slot[data-section="${sel.section}"][data-bar="${sel.barIndex}"][data-beat="${sel.beatIndex}"]`
        );
        if (slotEl) openInlineBeatEditor(slotEl, sel.section, sel.barIndex, sel.beatIndex);
      }
    });

    function updateSampleBadge(status) {
      const badge = el['sample-status-badge'];
      if (!badge) return;
      const mode = engine.getSoundMode();
      badge.classList.remove('is-ready', 'is-fallback');
      if (mode === 'synth') {
        badge.textContent = '合成模式';
        return;
      }
      if (!status || status.state === 'idle' || status.state === 'loading') {
        const loaded = status ? status.loaded : 0;
        const total = status ? status.total : 48;
        badge.textContent = `采样加载 ${loaded}/${total}`;
      } else if (status.state === 'ready') {
        badge.textContent = 'FluidR3 就绪';
        badge.classList.add('is-ready');
      } else {
        badge.textContent = '已回退合成';
        badge.classList.add('is-fallback');
      }
    }

    if (el['sound-mode']) {
      el['sound-mode'].addEventListener('change', (e) => {
        const mode = e.target.value;
        engine.setSoundMode(mode);
        updateSampleBadge(engine.getSampleStatus());
        showToast(mode === 'sampled' ? '已切换至 FluidR3_GM 真实采样音色' : '已切换至轻量合成器音色');
      });
    }

    // Engine callbacks: activity LEDs + clean auto-stop sync + sample status + speed loop hook
    const ledTimers = {};
    engine.setCallbacks({
      onStateChange: () => updatePlayButtonUI(),
      onStop: () => {
        if (recorder && recorder.getInfo().status === 'recording') {
          const take = recorder.stopTake();
          if (typeof syncTakeUIRef === 'function') syncTakeUIRef();
          showToast(`跟录完成：${take ? take.durationSec.toFixed(1) : '0'}s（可随时切换 NAM 箱头回放 Re-amp）`);
        }
        updatePlayButtonUI();
      },
      onSampleStatusChange: (status) => updateSampleBadge(status),
      onMainLoopCycle: () => {
        if (!speedTrainer) return;
        const res = speedTrainer.onLoopCompleted();
        if (res.changedBpm) {
          setBpm(res.bpm, { lightOnly: true });
          showToast(res.justReachedTarget
            ? `恭喜达到目标速度 ${res.bpm} BPM！`
            : `自动提速至 ${res.bpm} BPM`);
        } else {
          syncSpeedTrainerUI();
        }
      },
      onActivity: (inst) => {
        const led = document.getElementById(`led-${inst}`);
        if (!led) return;
        led.classList.add('lit');
        clearTimeout(ledTimers[inst]);
        ledTimers[inst] = setTimeout(() => led.classList.remove('lit'), 95);
      }
    });
  }

  function bindGuitarRigControls() {
    if (!rig || !recorder) return;

    const renderRigLists = () => {
      const cur = rig.getParams();
      if (el['rig-amp-select']) {
        el['rig-amp-select'].innerHTML = rig.getAmpList()
          .map((a) => `<option value="${escapeAttr(a.id)}">${escapeHtml(a.name)}</option>`)
          .join('');
        el['rig-amp-select'].value = cur.ampId;
      }
      if (el['rig-cab-select']) {
        el['rig-cab-select'].innerHTML = rig.getCabList()
          .map((c) => `<option value="${escapeAttr(c.id)}">${escapeHtml(c.name)}</option>`)
          .join('');
        el['rig-cab-select'].value = cur.cabId;
      }
    };
    syncRigSelectsRef = renderRigLists;

    const syncRigStatusUI = (st) => {
      const status = st || rig.getStatus();
      if (el['rig-engine-badge']) {
        el['rig-engine-badge'].classList.remove('is-ready', 'is-fallback');
        const baseLabel = status.engineStatusLabel || 'NAM 待命';
        const lat = status.latencyInfo;
        const latParts = [];
        if (lat && lat.totalLatencyMs !== null) latParts.push(`~${Math.round(lat.totalLatencyMs)}ms`);
        if (lat && lat.sampleRate) latParts.push(`${(lat.sampleRate / 1000).toFixed(lat.sampleRate % 1000 === 0 ? 0 : 1)}kHz`);
        el['rig-engine-badge'].textContent = latParts.length ? `${baseLabel} · ${latParts.join(' @')}` : baseLabel;
        if (lat && lat.totalLatencyMs !== null) {
          el['rig-engine-badge'].title =
            `浏览器音频链路估测延迟：${lat.totalLatencyMs}ms（Base ${lat.baseLatencyMs ?? '—'}ms / Out ${lat.outputLatencyMs ?? '—'}ms / In ${lat.trackLatencyMs ?? '—'}ms，${lat.sampleRate || 48000}Hz）。` +
            `请确保系统音频输出也设为声卡耳机口；Windows 若高于 20ms 建议切换「硬件直通监听 (仅录DI)」`;
        }
        if (status.engineStatus === 'nam-wasm-ready') {
          el['rig-engine-badge'].classList.add('is-ready');
        } else if (status.engineStatus === 'fallback-waveshaper') {
          el['rig-engine-badge'].classList.add('is-fallback');
        }
      }
      if (el['btn-rig-input']) {
        el['btn-rig-input'].textContent = status.inputConnected ? '断开声卡' : '连接声卡输入';
        el['btn-rig-input'].classList.toggle('btn-toggle', true);
        el['btn-rig-input'].classList.toggle('active', status.inputConnected);
      }
      if (el['btn-tuner-input']) {
        el['btn-tuner-input'].textContent = status.inputConnected ? '已连接 (断开)' : '连接声卡 / 麦';
        el['btn-tuner-input'].classList.toggle('active', status.inputConnected);
      }
      if (el['btn-rhythm-input']) {
        el['btn-rhythm-input'].textContent = status.inputConnected ? '已连接 (断开)' : '连接声卡 / 麦';
        el['btn-rhythm-input'].classList.toggle('active', status.inputConnected);
      }
      if (el['rig-capture-profile'] && status.inputProfile) {
        el['rig-capture-profile'].value = status.inputProfile;
      }
      if (el['tuner-capture-profile'] && status.inputProfile) {
        el['tuner-capture-profile'].value = status.inputProfile;
      }
      if (el['rhythm-capture-profile'] && status.inputProfile) {
        el['rhythm-capture-profile'].value = status.inputProfile;
      }
      if (el['rig-monitor-mode'] && status.monitorMode) {
        el['rig-monitor-mode'].value = status.monitorMode;
      }
      if (el['tuner-status-badge']) {
        if (status.inputConnected) {
          const profLabel = status.inputProfile === 'mic' ? '木吉他 Mic' : '电吉他 DI';
          el['tuner-status-badge'].textContent = status.tunerMuted
            ? `已连接 (${profLabel}) · 监听已静音`
            : `已连接 (${profLabel})`;
        } else {
          el['tuner-status-badge'].textContent = '待机 · 可直接点右侧弦试听标准音';
        }
      }
    };
    syncRigStatusUIRef = syncRigStatusUI;

    const syncTakeUI = () => {
      const info = recorder.getInfo();
      if (el['btn-rig-record']) {
        el['btn-rig-record'].classList.toggle('is-recording', info.status === 'recording');
        el['btn-rig-record'].textContent = info.status === 'recording' ? '■ 停止跟录' : '● 跟录 Take';
      }
      if (el['btn-rig-reamp']) {
        el['btn-rig-reamp'].disabled = !info.hasTake || info.status === 'recording';
        el['btn-rig-reamp'].textContent = info.status === 'reamping' ? '■ 停止 Re-amp' : '▶ 回放 Re-amp';
        el['btn-rig-reamp'].classList.toggle('is-playing', info.status === 'reamping');
      }
      if (el['btn-rig-clear-take']) {
        el['btn-rig-clear-take'].disabled = !info.hasTake && info.status !== 'recording';
      }
      if (el['btn-rig-export']) {
        el['btn-rig-export'].disabled = !info.hasTake || info.status === 'recording';
      }
      if (el['btn-rig-transcribe']) {
        el['btn-rig-transcribe'].disabled = !info.hasTake || info.status === 'recording';
      }
      if (el['rig-take-badge']) {
        if (info.status === 'recording') {
          el['rig-take-badge'].textContent = '正在同步跟录…';
        } else if (info.status === 'reamping') {
          el['rig-take-badge'].textContent = `Re-amp 中 (${info.durationSec.toFixed(1)}s)`;
        } else if (info.hasTake) {
          el['rig-take-badge'].textContent = `${info.label} · ${info.durationSec.toFixed(1)}s`;
        } else {
          el['rig-take-badge'].textContent = '暂无录音';
        }
      }
      syncLivePitchLoopState();
    };
    syncTakeUIRef = syncTakeUI;

    const startMeterLoop = () => {
      if (rigMeterTimerId) return;
      rigMeterTimerId = setInterval(() => {
        if (!el['rig-meter-fill']) return;
        const m = rig.getInputMeter();
        const pct = Math.max(0, Math.min(100, Math.round(((m.rmsDb + 60) / 60) * 100)));
        el['rig-meter-fill'].style.width = `${pct}%`;
        el['rig-meter-fill'].classList.toggle('hot', m.rmsDb > -12 && !m.clipping);
        el['rig-meter-fill'].classList.toggle('clip', m.clipping);
        if (el['rig-clip-led']) {
          el['rig-clip-led'].classList.toggle('clip-lit', m.clipping);
        }
      }, 65);
    };

    const refreshInputDevices = async () => {
      if (!el['rig-device-select']) return;
      const devices = await rig.enumerateInputDevices();
      if (!devices.length) return;
      const prev = el['rig-device-select'].value;
      el['rig-device-select'].innerHTML = [
        '<option value="">默认声卡输入</option>',
        ...devices.map((d, idx) => `<option value="${escapeAttr(d.deviceId)}">${escapeHtml(d.label || `声卡输入 #${idx + 1}`)}</option>`)
      ].join('');
      if (prev && devices.some((d) => d.deviceId === prev)) {
        el['rig-device-select'].value = prev;
      }
    };

    const handleCustomFile = async (file) => {
      if (!file) return;
      const lower = String(file.name || '').toLowerCase();
      if (lower.endsWith('.nam') || lower.endsWith('.json')) {
        const text = await file.text();
        const res = await rig.loadCustomNam(file.name, text);
        if (res.ok) {
          renderRigLists();
          showToast(`已加载自定义 NAM 模型：${res.entry.name}`);
        } else {
          showToast(res.error || 'NAM 模型加载失败');
        }
      } else if (lower.endsWith('.wav')) {
        const ab = await file.arrayBuffer();
        const res = await rig.loadCustomIr(file.name, ab);
        if (res.ok) {
          renderRigLists();
          showToast(`已加载自定义箱体 IR：${res.entry.name}`);
        } else {
          showToast(res.error || 'IR 文件加载失败');
        }
      } else {
        showToast('请上传或拖入 .nam 模型文件或 .wav 箱体 IR 文件');
      }
    };

    rig.setStatusCallback((st) => syncRigStatusUI(st));
    renderRigLists();
    syncRigStatusUI();
    syncTakeUI();
    refreshInputDevices();

    if (el['btn-rig-input']) {
      el['btn-rig-input'].addEventListener('click', async () => {
        if (rig.isInputConnected()) {
          rig.disconnectLiveInput();
          syncLivePitchLoopState();
          showToast('已断开声卡输入');
          return;
        }
        try {
          const info = await rig.connectLiveInput({
            deviceId: el['rig-device-select'] ? el['rig-device-select'].value : '',
            channel: el['rig-channel-select'] ? Number(el['rig-channel-select'].value) : 0
          });
          await refreshInputDevices();
          startMeterLoop();
          ensureLiveAnalyzer();
          syncLivePitchLoopState();
          showToast(`已连接：${info.label}（Ch ${info.channel + 1}）`);
        } catch (err) {
          showToast('声卡连接失败：' + ((err && err.message) || '未授权或无输入设备'));
        }
      });
    }

    if (el['rig-channel-select']) {
      el['rig-channel-select'].addEventListener('change', (e) => {
        const ch = Number(e.target.value) || 0;
        rig.selectInputChannel(ch);
        if (el['tuner-channel-select']) el['tuner-channel-select'].value = String(ch);
      });
    }

    if (el['rig-capture-profile']) {
      el['rig-capture-profile'].addEventListener('change', (e) => {
        setGlobalCaptureProfile(e.target.value);
      });
    }

    if (el['rig-monitor-mode']) {
      el['rig-monitor-mode'].addEventListener('change', (e) => {
        const mode = e.target.value === 'diOnly' ? 'diOnly' : 'wet';
        rig.setParams({ monitorMode: mode });
        showToast(mode === 'diOnly' ? '已切至硬件直通监听（仅录干声 DI）' : '已切至软件实时监听（Wet）');
      });
    }

    if (el['rig-amp-select']) {
      el['rig-amp-select'].addEventListener('change', async (e) => {
        try {
          await rig.ensureInitialized();
          const chosen = await rig.selectAmpModel(e.target.value);
          if (chosen && chosen.defaultCabId && !chosen.isCustom && el['rig-cab-select']) {
            await rig.selectCabIr(chosen.defaultCabId);
            el['rig-cab-select'].value = chosen.defaultCabId;
          }
          startMeterLoop();
          showToast(`箱头已切换：${chosen ? chosen.name : e.target.value}`);
        } catch (err) {
          showToast('箱头加载失败：' + ((err && err.message) || '未知错误'));
        }
      });
    }

    if (el['rig-cab-select']) {
      el['rig-cab-select'].addEventListener('change', async (e) => {
        try {
          await rig.ensureInitialized();
          const chosen = await rig.selectCabIr(e.target.value);
          showToast(`箱体 IR 已切换：${chosen ? chosen.name : e.target.value}`);
        } catch (err) {
          showToast('IR 加载失败：' + ((err && err.message) || '未知错误'));
        }
      });
    }

    // Custom .nam & .wav loaders
    if (el['btn-rig-load-nam'] && el['rig-nam-file']) {
      el['btn-rig-load-nam'].addEventListener('click', () => el['rig-nam-file'].click());
      el['rig-nam-file'].addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        await handleCustomFile(file);
        el['rig-nam-file'].value = '';
      });
    }
    if (el['btn-rig-load-ir'] && el['rig-ir-file']) {
      el['btn-rig-load-ir'].addEventListener('click', () => el['rig-ir-file'].click());
      el['rig-ir-file'].addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        await handleCustomFile(file);
        el['rig-ir-file'].value = '';
      });
    }

    // Drag-and-drop .nam / .wav onto #solo-rig-panel
    if (el['solo-rig-panel']) {
      el['solo-rig-panel'].addEventListener('dragover', (e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
          e.preventDefault();
          el['solo-rig-panel'].classList.add('drag-over');
        }
      });
      el['solo-rig-panel'].addEventListener('dragleave', () => {
        el['solo-rig-panel'].classList.remove('drag-over');
      });
      el['solo-rig-panel'].addEventListener('drop', async (e) => {
        if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
        e.preventDefault();
        el['solo-rig-panel'].classList.remove('drag-over');
        for (const f of Array.from(e.dataTransfer.files)) {
          await handleCustomFile(f);
        }
      });
    }

    // Tone & FX Sliders
    // Tactile SVG Rotary Knobs (touch/mouse drag up-down/left-right, wheel, keyboard, double-tap reset)
    const knobPolarToXY = (cx, cy, r, deg) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
    };

    const knobArcPath = (cx, cy, r, startDeg, endDeg) => {
      const span = endDeg - startDeg;
      if (Math.abs(span) < 0.5) return '';
      const s = knobPolarToXY(cx, cy, r, startDeg);
      const e = knobPolarToXY(cx, cy, r, endDeg);
      const largeArc = Math.abs(span) > 180 ? 1 : 0;
      const sweep = span >= 0 ? 1 : 0;
      return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
    };

    const bindRigKnob = (id, key, scale) => {
      const node = el[id];
      if (!node) return;

      const min = Number(node.dataset.min);
      const max = Number(node.dataset.max);
      const defVal = Number(node.dataset.default);
      const unit = node.dataset.unit || '';
      const label = node.dataset.label || id;
      const isBipolar = node.dataset.bipolar === '1';
      let currentVal = Number(node.dataset.value);

      const ticksMarkup = [];
      for (let i = 0; i <= 10; i++) {
        const deg = -135 + i * 27;
        const isMajor = i === 0 || i === 5 || i === 10;
        const outer = knobPolarToXY(28, 28, 25.2, deg);
        const inner = knobPolarToXY(28, 28, isMajor ? 21.4 : 22.6, deg);
        ticksMarkup.push(
          `<line class="knob-tick${isMajor ? ' is-major' : ''}" x1="${inner.x.toFixed(1)}" y1="${inner.y.toFixed(1)}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}"/>`
        );
      }

      const bgArc = knobArcPath(28, 28, 18.6, -135, 135);
      node.innerHTML =
        `<svg class="rotary-knob-svg" viewBox="0 0 56 56" aria-hidden="true">` +
          ticksMarkup.join('') +
          `<path class="knob-track-arc" d="${bgArc}"/>` +
          `<path class="knob-value-arc" d=""/>` +
          `<circle class="knob-cap" cx="28" cy="28" r="14.2"/>` +
          `<g class="knob-rotor" transform="rotate(0 28 28)">` +
            `<line class="knob-pointer" x1="28" y1="26" x2="28" y2="16.5"/>` +
          `</g>` +
        `</svg>` +
        `<span class="rotary-knob-label">${escapeHtml(label)}</span>` +
        `<span class="rotary-knob-val"></span>`;

      const arcEl = node.querySelector('.knob-value-arc');
      const rotorEl = node.querySelector('.knob-rotor');
      const valEl = node.querySelector('.rotary-knob-val');

      const formatVal = (v) => {
        if (unit === 'dB') {
          if (isBipolar && v > 0) return `+${v}dB`;
          return `${v}dB`;
        }
        return `${v}${unit}`;
      };

      const renderKnobVisual = (v) => {
        const norm = (v - min) / Math.max(1, max - min);
        const deg = -135 + norm * 270;
        if (rotorEl) rotorEl.setAttribute('transform', `rotate(${deg.toFixed(1)} 28 28)`);
        if (arcEl) {
          const originDeg = isBipolar
            ? (-135 + ((0 - min) / Math.max(1, max - min)) * 270)
            : -135;
          arcEl.setAttribute('d', knobArcPath(28, 28, 18.6, originDeg, deg));
        }
        if (valEl) valEl.textContent = formatVal(v);
        node.dataset.value = String(v);
        node.setAttribute('aria-valuenow', String(v));
        node.setAttribute('aria-valuetext', formatVal(v));
      };

      const setKnobValue = (nextRaw, emitToRig) => {
        const clamped = Math.max(min, Math.min(max, Math.round(Number(nextRaw))));
        if (clamped === currentVal && emitToRig) return;
        currentVal = clamped;
        renderKnobVisual(currentVal);
        if (emitToRig) {
          rig.setParams({ [key]: currentVal * (scale || 1) });
        }
      };

      renderKnobVisual(currentVal);

      let dragging = false;
      let startY = 0;
      let startX = 0;
      let startVal = currentVal;
      let lastTapTime = 0;

      node.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.preventDefault();
        const now = Date.now();
        if (now - lastTapTime < 280) {
          lastTapTime = 0;
          setKnobValue(defVal, true);
          return;
        }
        lastTapTime = now;
        dragging = true;
        startY = e.clientY;
        startX = e.clientX;
        startVal = currentVal;
        node.classList.add('is-dragging');
        if (typeof node.setPointerCapture === 'function') {
          try { node.setPointerCapture(e.pointerId); } catch (_) {}
        }
      });

      node.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        e.preventDefault();
        const deltaPx = (startY - e.clientY) + (e.clientX - startX) * 0.45;
        const nextVal = startVal + (deltaPx / 130) * (max - min);
        setKnobValue(nextVal, true);
      });

      const stopDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        node.classList.remove('is-dragging');
        if (e && typeof node.releasePointerCapture === 'function') {
          try { node.releasePointerCapture(e.pointerId); } catch (_) {}
        }
      };
      node.addEventListener('pointerup', stopDrag);
      node.addEventListener('pointercancel', stopDrag);

      node.addEventListener('dblclick', (e) => {
        e.preventDefault();
        setKnobValue(defVal, true);
      });

      node.addEventListener('wheel', (e) => {
        e.preventDefault();
        const dir = e.deltaY < 0 ? 1 : -1;
        setKnobValue(currentVal + dir, true);
      }, { passive: false });

      node.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          setKnobValue(currentVal + 1, true);
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          setKnobValue(currentVal - 1, true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          setKnobValue(min, true);
        } else if (e.key === 'End') {
          e.preventDefault();
          setKnobValue(max, true);
        } else if (e.key === '0' || e.key === 'Backspace') {
          e.preventDefault();
          setKnobValue(defVal, true);
        }
      });
    };

    bindRigKnob('rig-drive', 'driveDb', 1);
    bindRigKnob('rig-gate', 'gateThresholdDb', 1);
    bindRigKnob('rig-eq-bass', 'bassDb', 1);
    bindRigKnob('rig-eq-mid', 'midDb', 1);
    bindRigKnob('rig-eq-treble', 'trebleDb', 1);
    bindRigKnob('rig-delay', 'delayMix', 0.01);
    bindRigKnob('rig-reverb', 'reverbMix', 0.01);
    bindRigKnob('rig-level', 'masterLevel', 0.01);

    // Demo DI, Synchronized Recording, Re-amp & Export WAV
    if (el['btn-rig-demo-di']) {
      el['btn-rig-demo-di'].addEventListener('click', async () => {
        const btn = el['btn-rig-demo-di'];
        btn.disabled = true;
        try {
          await recorder.loadDemoTake(state, () => {
            syncTakeUI();
            syncLivePitchLoopState();
          });
          startMeterLoop();
          ensureLiveAnalyzer();
          syncRigStatusUI();
          syncTakeUI();
          syncLivePitchLoopState();
          showToast('正在用内置示例 DI 试听当前 NAM 箱头与 IR（指板同步实时追踪）');
        } catch (err) {
          showToast('试听失败：' + ((err && err.message) || '未知错误'));
        } finally {
          btn.disabled = false;
        }
      });
    }

    if (el['btn-rig-record']) {
      el['btn-rig-record'].addEventListener('click', async () => {
        const info = recorder.getInfo();
        if (info.status === 'recording') {
          const take = recorder.stopTake();
          updatePlayButtonUI();
          syncTakeUI();
          showToast(`跟录完成：${take ? take.durationSec.toFixed(1) : '0'}s（可随时切换 NAM 箱头回放 Re-amp）`);
          return;
        }
        try {
          await recorder.startTake(state);
          startMeterLoop();
          updatePlayButtonUI();
          syncRigStatusUI();
          syncTakeUI();
          showToast(rig.isInputConnected() ? '已开始同步跟录（声卡 DI + 伴奏）' : '未连接声卡，已自动注入示例 DI 跟录演示');
        } catch (err) {
          showToast('跟录启动失败：' + ((err && err.message) || '未知错误'));
        }
      });
    }

    if (el['btn-rig-reamp']) {
      el['btn-rig-reamp'].addEventListener('click', () => {
        const info = recorder.getInfo();
        if (info.status === 'reamping') {
          recorder.stopReamp();
          syncTakeUI();
          return;
        }
        if (recorder.playReamp(() => syncTakeUI())) {
          updatePlayButtonUI();
          syncTakeUI();
          showToast('正在实时 Re-amp 回放，可直接切换不同箱头 / IR 对比音色');
        }
      });
    }

    if (el['btn-rig-clear-take']) {
      el['btn-rig-clear-take'].addEventListener('click', () => {
        if (typeof recorder.clearTake === 'function') {
          recorder.clearTake();
        }
        updatePlayButtonUI();
        syncTakeUI();
        showToast('已重置跟录内容，可重新开始录制');
      });
    }

    if (el['btn-rig-export']) {
      el['btn-rig-export'].addEventListener('click', async () => {
        const btn = el['btn-rig-export'];
        btn.disabled = true;
        btn.textContent = '导出中…';
        try {
          const res = await recorder.exportTakeWav('mix');
          const url = URL.createObjectURL(res.blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = res.filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          showToast(`已导出 ${res.filename}`);
        } catch (err) {
          showToast('导出混音失败：' + ((err && err.message) || '未知错误'));
        } finally {
          btn.disabled = false;
          btn.textContent = '导出混音 WAV';
          syncTakeUI();
        }
      });
    }

    // Solo Dry DI -> Guitar TAB & Solo MIDI Modal
    let lastSoloTabResult = null;
    let soloTabPaperMode = false;

    const resolvePreferredTabZone = () => {
      if (Fretboard && typeof Fretboard.resolveNeckWindow === 'function') {
        const keyPc = Chords.parseNoteName((state.songKey && state.songKey.root) || 'A');
        const win = Fretboard.resolveNeckWindow({
          positionId: state.fretPosition || 'all',
          cagedShape: state.cagedShape || 'off',
          rootPc: keyPc >= 0 ? keyPc : 9
        });
        if (win && typeof win.minFret === 'number' && typeof win.maxFret === 'number' && (win.minFret > 0 || win.maxFret < 15)) {
          return { minFret: win.minFret, maxFret: win.maxFret };
        }
      }
      return { minFret: 5, maxFret: 12 };
    };

    const renderSoloTabModal = () => {
      if (!SoloTranscriber || !el['solo-tab-viewport']) return;
      const take = recorder.getLastTake();
      if (!take) {
        lastSoloTabResult = null;
        el['solo-tab-viewport'].innerHTML = '<div class="tab-empty">暂无可转谱的跟录内容。</div>';
        if (el['solo-tab-summary']) el['solo-tab-summary'].textContent = '暂无录音';
        return;
      }
      const quantizeMode = (el['tab-quantize-select'] && el['tab-quantize-select'].value) || '16th';
      const sensitivity = (el['tab-sensitivity-select'] && el['tab-sensitivity-select'].value) || 'medium';
      const preferredZone = resolvePreferredTabZone();

      const activeInst = (take && take.instrumentMode) || state.instrumentMode;
      const res = SoloTranscriber.transcribeTake(take, {
        quantizeMode,
        sensitivity,
        preferredZone,
        instrument: activeInst
      }, Chords);
      lastSoloTabResult = res;

      el['solo-tab-viewport'].innerHTML = res.html;
      el['solo-tab-viewport'].classList.toggle('is-paper', soloTabPaperMode);
      if (el['solo-tab-summary']) {
        const keyLabel = res.songKey ? `${res.songKey.root}${res.songKey.mode === 'minor' ? 'm' : ''}` : '';
        el['solo-tab-summary'].textContent = res.noteCount > 0
          ? `识别 ${res.noteCount} 个音符 · ${res.totalBars} 小节 · ${res.bpm} BPM (${keyLabel}) · 把位 ${preferredZone.minFret}–${preferredZone.maxFret}品`
          : '未检测到清晰单音，请尝试调高灵敏度';
      }
      const noNotes = !res.noteCount;
      if (el['btn-tab-export-solo-midi']) el['btn-tab-export-solo-midi'].disabled = noNotes;
      if (el['btn-tab-export-full-midi']) el['btn-tab-export-full-midi'].disabled = noNotes;
      if (el['btn-tab-copy-ascii']) el['btn-tab-copy-ascii'].disabled = noNotes;
    };

    const openSoloTabModal = () => {
      if (!el['solo-tab-modal']) return;
      renderSoloTabModal();
      el['solo-tab-modal'].classList.remove('hidden');
    };

    const closeSoloTabModal = () => {
      if (el['solo-tab-modal']) el['solo-tab-modal'].classList.add('hidden');
    };

    const triggerBinaryDownload = (bytes, mime, filename) => {
      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    };

    if (el['btn-rig-transcribe']) {
      el['btn-rig-transcribe'].addEventListener('click', () => {
        if (!SoloTranscriber) {
          showToast('转谱模块未加载');
          return;
        }
        openSoloTabModal();
      });
    }

    if (el['tab-quantize-select']) {
      el['tab-quantize-select'].addEventListener('change', () => renderSoloTabModal());
    }
    if (el['tab-sensitivity-select']) {
      el['tab-sensitivity-select'].addEventListener('change', () => renderSoloTabModal());
    }

    if (el['btn-tab-export-solo-midi']) {
      el['btn-tab-export-solo-midi'].addEventListener('click', () => {
        if (!MidiExport || !lastSoloTabResult || !lastSoloTabResult.notes.length) return;
        const take = recorder.getLastTake();
        const activeInst = (take && take.instrumentMode) || state.instrumentMode;
        const bassTake = isBassMode(activeInst);
        const stamp = Recorder && typeof Recorder.formatTakeTimestamp === 'function'
          ? Recorder.formatTakeTimestamp(take && take.recordedAt)
          : String(Date.now());
        const bytes = MidiExport.exportSoloToMidiBytes({
          bpm: lastSoloTabResult.bpm,
          beatsPerBar: lastSoloTabResult.beatsPerBar,
          soloNotes: lastSoloTabResult.notes,
          soloInstrument: activeInst,
          name: bassTake ? `Bass Take ${stamp}` : `Solo Take ${stamp}`
        });
        const filename = `${bassTake ? 'bass' : 'solo'}-midi-${stamp}.mid`;
        triggerBinaryDownload(bytes, 'audio/midi', filename);
        showToast(`已导出${bassTake ? '贝斯' : '电吉他 Solo'} MIDI：${filename}`);
      });
    }

    if (el['btn-tab-export-full-midi']) {
      el['btn-tab-export-full-midi'].addEventListener('click', () => {
        if (!MidiExport || !lastSoloTabResult || !lastSoloTabResult.notes.length) return;
        const take = recorder.getLastTake();
        const activeInst = (take && take.instrumentMode) || state.instrumentMode;
        const bassTake = isBassMode(activeInst);
        const stamp = Recorder && typeof Recorder.formatTakeTimestamp === 'function'
          ? Recorder.formatTakeTimestamp(take && take.recordedAt)
          : String(Date.now());
        const bytes = MidiExport.exportTimelineToMidiBytes(state, compiledTimeline, {
          soloNotes: lastSoloTabResult.notes,
          soloInstrument: activeInst
        });
        const filename = `${bassTake ? 'bass' : 'solo'}-fullmix-${stamp}.mid`;
        triggerBinaryDownload(bytes, 'audio/midi', filename);
        showToast(`已导出伴奏+${bassTake ? '贝斯' : 'Solo'} 完整多轨 MIDI：${filename}`);
      });
    }

    if (el['btn-tab-copy-ascii']) {
      el['btn-tab-copy-ascii'].addEventListener('click', async () => {
        if (!lastSoloTabResult || !lastSoloTabResult.ascii) return;
        const take = recorder.getLastTake();
        const activeInst = (take && take.instrumentMode) || state.instrumentMode;
        const lineCount = activeInst === 'bass4' ? 4 : (activeInst === 'bass5' ? 5 : 6);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(lastSoloTabResult.ascii);
            showToast(`已复制 ${lineCount} 线谱 ASCII TAB 到剪贴板`);
          } else {
            showToast('当前环境不支持自动复制，请直接打印或导出 MIDI');
          }
        } catch (_) {
          showToast('复制失败，请手动选中复制');
        }
      });
    }

    if (el['btn-tab-theme']) {
      el['btn-tab-theme'].addEventListener('click', () => {
        soloTabPaperMode = !soloTabPaperMode;
        if (el['solo-tab-viewport']) el['solo-tab-viewport'].classList.toggle('is-paper', soloTabPaperMode);
        el['btn-tab-theme'].textContent = soloTabPaperMode ? '暗色谱架' : '白底打印纸';
      });
    }

    if (el['btn-tab-print']) {
      el['btn-tab-print'].addEventListener('click', () => {
        if (typeof window !== 'undefined' && typeof window.print === 'function') window.print();
      });
    }

    if (el['btn-tab-close']) {
      el['btn-tab-close'].addEventListener('click', closeSoloTabModal);
    }

    if (el['solo-tab-modal']) {
      el['solo-tab-modal'].addEventListener('click', (e) => {
        if (e.target === el['solo-tab-modal']) closeSoloTabModal();
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && el['solo-tab-modal'] && !el['solo-tab-modal'].classList.contains('hidden')) {
        closeSoloTabModal();
      }
    });
  }

  function tryLoadFromUrlHash() {
    if (!Storage || typeof Storage.decodeShareHash !== 'function') return false;
    const hash = (globalThis.location && globalThis.location.hash) || '';
    if (!hash || !hash.includes('share=')) return false;
    const decoded = Storage.decodeShareHash(hash, Chords);
    if (!decoded) return false;
    if (!decoded.ok) {
      showToast(decoded.error || '无法加载分享链接');
      return false;
    }

    const d = decoded.data;
    state.activePresetId = '';
    state.customTitle = d.name || '';
    state.bpm = d.bpm;
    state.beatsPerBar = d.beatsPerBar;
    state.genre = d.genre;
    state.keysVoice = d.keysVoice || 'piano';
    state.swingAmount = d.swingAmount !== undefined ? d.swingAmount : 'auto';
    state.dynamics = d.dynamics || 'natural';
    state.complexity = d.complexity;
    state.songKey = Object.assign({}, d.songKey);
    state.introEnabled = d.introEnabled;
    state.introBars = d.introBars;
    state.outroEnabled = d.outroEnabled;
    state.outroBars = d.outroBars;
    state.paletteRoot = d.songKey.root;
    state.loopRange = null;
    earSingleBarLoopOwned = false;
    dismissPendingTranspose();

    state.sections.intro = resizeBarArray(d.transpiled.sections.intro, state.introBars, state.beatsPerBar, 'nc');
    state.sections.main = resizeBarArray(d.transpiled.sections.main, Math.max(1, Math.min(MAX_MAIN_BARS * 8, d.transpiled.mainBars || 4)), state.beatsPerBar, 'nc');
    state.sections.outro = resizeBarArray(d.transpiled.sections.outro, state.outroBars, state.beatsPerBar, 'nc');
    if (SongForm) {
      state.songForm = d.songForm
        ? SongForm.normalizeSongForm(d.songForm, state)
        : SongForm.createDefaultSongForm({ beatsPerBar: state.beatsPerBar, complexity: state.complexity, mainBars: state.sections.main });
      syncExpandedMainFromSongForm();
    }
    if (el['dsl-input']) el['dsl-input'].value = d.dsl;
    if (earSession && state.workspaceMode === 'ear') {
      earSession.syncFromProgression(state);
    }
    refreshArrangementAndTimeline();
    showToast('已从分享链接加载伴奏编曲');
    return true;
  }

  function ensureLiveAnalyzer() {
    if (!PitchAnalyzer || !rig) return null;
    const dryTap = rig.getDryTapNode();
    if (!dryTap) return null;
    if (!liveAnalyzer) {
      liveAnalyzer = PitchAnalyzer.createLiveAnalyzer(engine.getContext(), dryTap, { fftSize: 4096 });
    }
    return liveAnalyzer;
  }

  function setGlobalCaptureProfile(profileId, opts) {
    const next = profileId === 'mic' ? 'mic' : 'di';
    state.captureProfile = next;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(CAPTURE_PROFILE_KEY, next);
    } catch (_) {}
    if (rig && typeof rig.setInputProfile === 'function') {
      const res = rig.setInputProfile(next);
      if (next === 'mic' && !(opts && opts.silent)) {
        showToast(`已切至「木吉他 Mic」收音预设（监听已自动切为 ${res.monitorMode === 'diOnly' ? '硬件直通防啸叫' : res.monitorMode}）`);
      } else if (!(opts && opts.silent)) {
        showToast('已切至「电吉他 DI (声卡直连)」收音预设');
      }
    }
    if (el['rig-capture-profile']) el['rig-capture-profile'].value = next;
    if (el['tuner-capture-profile']) el['tuner-capture-profile'].value = next;
    if (el['rhythm-capture-profile']) el['rhythm-capture-profile'].value = next;
    if (syncRigStatusUIRef) syncRigStatusUIRef();
  }

  function renderTunerStringPegs(activeEval) {
    if (!Tuner || !el['tuner-string-buttons']) return;
    const preset = Tuner.getTuningPreset(state.tunerPresetId);
    el['tuner-string-buttons'].innerHTML = preset.strings.map((s, idx) => {
      const isLocked = state.tunerLockedStringIdx === idx;
      const isTarget = activeEval && activeEval.active && activeEval.matchedStringIndex === idx;
      const isInTune = isTarget && activeEval.status === 'in-tune';
      const cls = ['tuner-peg-btn'];
      if (isLocked) cls.push('is-locked');
      if (isTarget) cls.push('is-target');
      if (isInTune) cls.push('is-in-tune');
      return `<button type="button" class="${cls.join(' ')}" data-tuner-str="${idx}" title="点击试听 ${s.label} (${s.note}) 标准音并锁定目标弦">${escapeHtml(s.label)}<small>${escapeHtml(s.note)}</small></button>`;
    }).join('');
  }

  function updateTunerDisplay(ev) {
    if (!ev || !el['tuner-note-name']) return;
    const statusCls = ev.active ? `is-${ev.status}` : '';
    const noteEl = el['tuner-note-name'];
    noteEl.textContent = ev.active ? ev.noteName : '--';
    noteEl.className = `tuner-note-hero ${statusCls}`.trim();

    if (el['tuner-freq-hz']) {
      el['tuner-freq-hz'].textContent = ev.active ? `${ev.freq.toFixed(1)} Hz` : '0.0 Hz';
    }
    if (el['tuner-cents-badge']) {
      const sign = ev.cents > 0 ? '+' : '';
      el['tuner-cents-badge'].textContent = ev.active ? `${sign}${ev.cents.toFixed(1)}¢` : '0.0¢';
      el['tuner-cents-badge'].className = `tuner-cents-badge ${statusCls}`.trim();
    }
    if (el['tuner-guidance']) {
      el['tuner-guidance'].textContent = ev.guidanceText || '请拨响琴弦…';
      el['tuner-guidance'].className = `tuner-guidance ${statusCls}`.trim();
    }
    if (el['tuner-needle']) {
      const pct = ev.active ? (50 + (ev.displayCents / 50) * 48) : 50;
      el['tuner-needle'].style.left = `${Math.max(2, Math.min(98, pct)).toFixed(1)}%`;
      el['tuner-needle'].className = `tuner-needle ${statusCls}`.trim();
    }
    renderTunerStringPegs(ev);
  }

  function stopTunerLoop() {
    if (tunerRafId) {
      cancelAnimationFrame(tunerRafId);
      tunerRafId = null;
    }
  }

  function refreshTunerPresetsForInstrument(mode) {
    if (!Tuner || !el['tuner-preset-select']) return;
    const list = typeof Tuner.getPresetsForInstrument === 'function'
      ? Tuner.getPresetsForInstrument(mode)
      : Tuner.TUNING_PRESETS;
    el['tuner-preset-select'].innerHTML = list
      .map((p) => `<option value="${escapeAttr(p.id)}">${escapeHtml(p.label)}</option>`)
      .join('');
    if (!list.some((p) => p.id === state.tunerPresetId) && list.length) {
      state.tunerPresetId = list[0].id;
    }
    state.tunerLockedStringIdx = null;
    el['tuner-preset-select'].value = state.tunerPresetId;
    renderTunerStringPegs(null);
  }

  function setInstrumentMode(mode, opts) {
    const next = (mode === 'bass4' || mode === 'bass5') ? mode : 'guitar';
    const wasBass = isBassMode(state.instrumentMode);
    const nowBass = isBassMode(next);
    const isInitial = Boolean(opts && opts.initial);
    state.instrumentMode = next;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(INSTRUMENT_MODE_KEY, next);
    } catch (_) {}

    // Auto-mute backing bass when entering Bass mode, restore on exit to Guitar
    if (nowBass && (!wasBass || isInitial)) {
      if (prevBackingBassMuted === null) {
        prevBackingBassMuted = Boolean(engine.getMixerState().bass.muted);
      }
      engine.setMixerChannel('bass', { muted: true });
      syncMixerUIFromEngine();
    } else if (!nowBass && wasBass) {
      if (prevBackingBassMuted !== null) {
        engine.setMixerChannel('bass', { muted: prevBackingBassMuted });
        prevBackingBassMuted = null;
        syncMixerUIFromEngine();
      }
    }

    if (rig && typeof rig.setInstrumentMode === 'function') {
      rig.setInstrumentMode(next);
    }
    if (syncRigSelectsRef) syncRigSelectsRef();

    if (el.studioShell) {
      el.studioShell.classList.toggle('is-bass-mode', nowBass);
    }
    if (el['instrument-mode-select']) {
      el['instrument-mode-select'].value = next;
    }
    if (el['brand-sub-text']) {
      el['brand-sub-text'].textContent = next === 'bass4'
        ? '4弦贝斯伴奏与律动工作站'
        : (next === 'bass5' ? '5弦贝斯伴奏与律动工作站' : '电吉他 Solo 伴奏工作站');
    }
    if (el['solo-stream-title']) {
      el['solo-stream-title'].textContent = nowBass ? 'Bass 视奏和弦谱' : 'Solo 视奏和弦谱';
    }

    refreshTunerPresetsForInstrument(next);

    if (el['caged-shape-group']) {
      el['caged-shape-group'].classList.toggle('hidden', nowBass);
    }
    if (nowBass && state.cagedShape !== 'off') {
      state.cagedShape = 'off';
      syncFretboardFilterUI();
    }

    livePrevPos = null;
    livePrevPosTimeMs = 0;
    liveNoteTrail = [];
    renderLiveNoteTrail();
    lastVisualChordKey = '';
    updateSoloStageDisplay(engine.isPlaying() ? engine.getVisualPosition() : null);

    if (wasBass !== nowBass) {
      stopRhythmDemo();
      if (state.rhythmCoachingActive) stopRhythmCoaching({ silent: true });
    }
    syncRhythmCoachForInstrument();

    if (!(opts && opts.silent)) {
      const label = next === 'bass4' ? '4弦贝斯 (EADG)' : (next === 'bass5' ? '5弦贝斯 (BEADG)' : '吉他 (6弦)');
      showToast(nowBass
        ? `已切换至「${label}」· 已自动静音伴奏贝斯与 CAGED`
        : `已切换至「${label}」· 已恢复伴奏贝斯与 6 弦指板`);
    }
  }

  function startTunerLoop() {
    if (tunerRafId || !state.tunerOpen || !Tuner || !PitchAnalyzer) return;
    const tick = () => {
      if (!state.tunerOpen) {
        tunerRafId = null;
        return;
      }
      const analyzer = ensureLiveAnalyzer();
      if (analyzer) {
        const pitch = analyzer.readPitchFrame(state.captureProfile, state.tunerA4Hz, state.instrumentMode);
        const ev = Tuner.evaluateTuning(pitch, {
          mode: state.tunerMode,
          tuningId: state.tunerPresetId,
          lockedStringIdx: state.tunerMode === 'guitar' ? state.tunerLockedStringIdx : null,
          a4Hz: state.tunerA4Hz
        });
        updateTunerDisplay(ev);
      }
      tunerRafId = requestAnimationFrame(tick);
    };
    tunerRafId = requestAnimationFrame(tick);
  }

  function bindTunerControls() {
    if (!Tuner || !el['btn-toggle-tuner'] || !el['global-tuner-drawer']) return;

    refreshTunerPresetsForInstrument(state.instrumentMode);
    if (el['tuner-capture-profile']) {
      el['tuner-capture-profile'].value = state.captureProfile;
    }

    el['btn-toggle-tuner'].addEventListener('click', () => {
      state.tunerOpen = !state.tunerOpen;
      el['global-tuner-drawer'].classList.toggle('hidden', !state.tunerOpen);
      el['btn-toggle-tuner'].classList.toggle('active', state.tunerOpen);
      el['btn-toggle-tuner'].setAttribute('aria-expanded', state.tunerOpen ? 'true' : 'false');
      el['btn-toggle-tuner'].textContent = state.tunerOpen ? '调音器 ▴' : '调音器 ▾';
      if (rig && typeof rig.setTunerMute === 'function') {
        rig.setTunerMute(state.tunerOpen && state.tunerMuteRig);
      }
      if (state.tunerOpen) {
        if (liveAnalyzer) liveAnalyzer.resetTracker();
        startTunerLoop();
      } else {
        stopTunerLoop();
      }
    });

    if (el['btn-tuner-input'] && rig) {
      el['btn-tuner-input'].addEventListener('click', async () => {
        if (rig.isInputConnected()) {
          rig.disconnectLiveInput();
          showToast('已断开声卡 / 麦克风输入');
          return;
        }
        try {
          // Invoke getUserMedia synchronously on the user click tick (iPadOS safe)
          const info = await rig.connectLiveInput({
            deviceId: el['rig-device-select'] ? el['rig-device-select'].value : '',
            channel: el['tuner-channel-select'] ? Number(el['tuner-channel-select'].value) : 0
          });
          if (state.tunerOpen && state.tunerMuteRig && typeof rig.setTunerMute === 'function') {
            rig.setTunerMute(true);
          }
          ensureLiveAnalyzer();
          startTunerLoop();
          showToast(`调音器已连接：${info.label}（Ch ${info.channel + 1}）`);
        } catch (err) {
          showToast('输入连接失败：' + ((err && err.message) || '未授权或无输入设备'));
        }
      });
    }

    if (el['tuner-capture-profile']) {
      el['tuner-capture-profile'].addEventListener('change', (e) => {
        setGlobalCaptureProfile(e.target.value);
      });
    }

    if (el['tuner-channel-select'] && rig) {
      el['tuner-channel-select'].addEventListener('change', (e) => {
        const ch = Number(e.target.value) || 0;
        rig.selectInputChannel(ch);
        if (el['rig-channel-select']) el['rig-channel-select'].value = String(ch);
      });
    }

    if (el['tuner-mute-rig']) {
      el['tuner-mute-rig'].addEventListener('change', (e) => {
        state.tunerMuteRig = Boolean(e.target.checked);
        if (rig && typeof rig.setTunerMute === 'function') {
          rig.setTunerMute(state.tunerOpen && state.tunerMuteRig);
        }
      });
    }

    if (el['tuner-mode-switch']) {
      el['tuner-mode-switch'].addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tuner-mode]');
        if (!btn) return;
        state.tunerMode = btn.dataset.tunerMode === 'chromatic' ? 'chromatic' : 'guitar';
        if (state.tunerMode === 'chromatic') state.tunerLockedStringIdx = null;
        el['tuner-mode-switch'].querySelectorAll('[data-tuner-mode]').forEach((b) => {
          b.classList.toggle('active', b.dataset.tunerMode === state.tunerMode);
        });
        renderTunerStringPegs(null);
      });
    }

    if (el['tuner-preset-select']) {
      el['tuner-preset-select'].addEventListener('change', (e) => {
        state.tunerPresetId = e.target.value || 'standard';
        state.tunerLockedStringIdx = null;
        renderTunerStringPegs(null);
      });
    }

    if (el['tuner-a4-select']) {
      el['tuner-a4-select'].addEventListener('change', (e) => {
        state.tunerA4Hz = Number(e.target.value) || 440;
      });
    }

    if (el['tuner-string-buttons']) {
      el['tuner-string-buttons'].addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tuner-str]');
        if (!btn) return;
        const idx = Number(btn.dataset.tunerStr);
        const preset = Tuner.getTuningPreset(state.tunerPresetId);
        const str = preset.strings[idx];
        if (!str) return;
        state.tunerLockedStringIdx = state.tunerLockedStringIdx === idx ? null : idx;
        Tuner.playReferenceTone(engine.getContext(), str.midi, state.tunerA4Hz, 1.5);
        const ev = Tuner.evaluateTuning(null, {
          mode: state.tunerMode,
          tuningId: state.tunerPresetId,
          lockedStringIdx: state.tunerLockedStringIdx,
          a4Hz: state.tunerA4Hz
        });
        updateTunerDisplay(ev);
      });
    }

    // Apply saved capture profile quietly on startup
    setGlobalCaptureProfile(state.captureProfile, { silent: true });
  }

  function shouldRunLivePitch() {
    if (state.workspaceMode !== 'solo' || !state.fretboardOpen || !state.livePitchEnabled) return false;
    const hasInput = Boolean(rig && rig.isInputConnected());
    const isReamping = Boolean(recorder && recorder.getInfo().status === 'reamping');
    return hasInput || isReamping;
  }

  function renderLiveNoteTrail() {
    if (!el['live-pitch-trail']) return;
    el['live-pitch-trail'].innerHTML = liveNoteTrail.map((item) => (
      `<span class="lp-trail-chip" style="border-color:${item.color};color:${item.color === '#C8BEB0' || item.color === '#E59A3B' || item.color === '#3EA89C' || item.color === '#9EB6D4' ? item.color : '#FF968B'}">${escapeHtml(item.fullName)}</span>`
    )).join('');
  }

  function updateLivePitchHUD(pitch, positions, harmony) {
    if (!el['live-pitch-note']) return;
    if (!pitch || !pitch.detected || !positions || !positions.primary || !harmony) {
      el['live-pitch-note'].textContent = '--';
      el['live-pitch-note'].classList.remove('is-active');
      el['live-pitch-note'].style.background = '';
      if (el['live-pitch-position']) {
        el['live-pitch-position'].textContent = shouldRunLivePitch() ? '聆听琴弦中…' : '等待输入信号…';
      }
      if (el['live-pitch-freq']) {
        el['live-pitch-freq'].textContent = shouldRunLivePitch()
          ? '拨响单音即可在指板高亮主推把位'
          : '连接声卡/麦或点下方「试听示例 DI」即可实时追踪';
      }
      if (el['live-pitch-role']) {
        el['live-pitch-role'].textContent = '待机';
        el['live-pitch-role'].style.background = '';
        el['live-pitch-role'].style.color = '';
        el['live-pitch-role'].style.borderColor = '';
      }
      if (el['live-pitch-cents-dot']) {
        el['live-pitch-cents-dot'].style.left = '50%';
        el['live-pitch-cents-dot'].classList.remove('is-active', 'is-bend');
      }
      if (el['live-pitch-cents-label']) {
        el['live-pitch-cents-label'].textContent = '0¢';
        el['live-pitch-cents-label'].classList.remove('is-bend');
      }
      return;
    }

    const p = positions.primary;
    const eqList = (positions.equivalents || []).slice(0, 3).map((e) => `${e.stringNumber}弦${e.fret}品`);
    el['live-pitch-note'].textContent = harmony.fullName;
    el['live-pitch-note'].classList.add('is-active');
    el['live-pitch-note'].style.background = harmony.color;
    el['live-pitch-note'].style.color = (harmony.color === '#D94E43') ? '#FFFFFF' : '#141517';

    if (el['live-pitch-position']) {
      el['live-pitch-position'].textContent = `主推：${p.stringNumber}弦 ${p.fret}品 (${p.stringLabel})`;
    }
    if (el['live-pitch-freq']) {
      const eqText = eqList.length ? ` · 同音: ${eqList.join(' / ')}` : '';
      el['live-pitch-freq'].textContent = `${pitch.freq.toFixed(1)} Hz${eqText}`;
    }
    if (el['live-pitch-role']) {
      el['live-pitch-role'].textContent = harmony.roleLabel;
      el['live-pitch-role'].style.borderColor = harmony.color;
      el['live-pitch-role'].style.color = harmony.color === '#D94E43' ? '#FF968B' : harmony.color;
      el['live-pitch-role'].style.background = 'rgba(255,255,255,0.04)';
    }

    const cents = Number(pitch.cents) || 0;
    const isBend = cents >= 35;
    if (el['live-pitch-cents-dot']) {
      const pct = 50 + (Math.max(-50, Math.min(50, cents)) / 50) * 46;
      el['live-pitch-cents-dot'].style.left = `${pct.toFixed(1)}%`;
      el['live-pitch-cents-dot'].classList.toggle('is-active', !isBend);
      el['live-pitch-cents-dot'].classList.toggle('is-bend', isBend);
    }
    if (el['live-pitch-cents-label']) {
      el['live-pitch-cents-label'].textContent = isBend
        ? `Bend +${(cents / 100).toFixed(1)}`
        : `${cents > 0 ? '+' : ''}${Math.round(cents)}¢`;
      el['live-pitch-cents-label'].classList.toggle('is-bend', isBend);
    }

    const last = liveNoteTrail[liveNoteTrail.length - 1];
    if (!last || last.midi !== harmony.midi) {
      liveNoteTrail.push({ midi: harmony.midi, fullName: harmony.fullName, color: harmony.color });
      if (liveNoteTrail.length > 8) liveNoteTrail.shift();
      renderLiveNoteTrail();
    }
  }

  function stopLivePitchLoop() {
    if (livePitchRafId) {
      cancelAnimationFrame(livePitchRafId);
      livePitchRafId = null;
    }
  }

  function syncLivePitchLoopState() {
    if (el['live-pitch-panel']) {
      el['live-pitch-panel'].classList.toggle('hidden', !state.livePitchEnabled);
    }
    if (el['btn-toggle-live-pitch']) {
      el['btn-toggle-live-pitch'].classList.toggle('active', state.livePitchEnabled);
    }
    if (el['btn-toggle-live-equivalents']) {
      el['btn-toggle-live-equivalents'].classList.toggle('active', state.livePitchEquivalents);
    }

    if (!shouldRunLivePitch()) {
      stopLivePitchLoop();
      if (Fretboard && el['fretboard-container']) {
        Fretboard.updateLivePitchOverlay(el['fretboard-container'], null);
      }
      updateLivePitchHUD(null, null, null);
      return;
    }

    if (livePitchRafId) return;
    const tick = () => {
      if (!shouldRunLivePitch()) {
        livePitchRafId = null;
        if (Fretboard && el['fretboard-container']) {
          Fretboard.updateLivePitchOverlay(el['fretboard-container'], null);
        }
        updateLivePitchHUD(null, null, null);
        return;
      }
      const analyzer = ensureLiveAnalyzer();
      if (analyzer && Fretboard) {
        const pitch = analyzer.readPitchFrame(state.captureProfile, state.tunerA4Hz, state.instrumentMode);
        const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (pitch && pitch.detected) {
          const filter = Fretboard.resolveFretFilter({
            positionId: state.fretPosition,
            cagedShape: isBassMode() ? 'off' : state.cagedShape,
            songKey: state.songKey
          });
          const prevPos = (livePrevPos && (nowMs - livePrevPosTimeMs) < 2500) ? livePrevPos : null;
          const positions = Fretboard.resolveLiveNotePositions(pitch.midi, {
            filterWindows: filter.active ? filter.windows : null,
            prevPosition: prevPos,
            showAllEquivalents: state.livePitchEquivalents,
            instrument: state.instrumentMode
          });
          if (positions.primary) {
            livePrevPos = positions.primary;
            livePrevPosTimeMs = nowMs;
          }
          const harmony = Fretboard.classifyLiveNoteHarmony(pitch.midi, lastActiveChordObj, state.songKey);
          Fretboard.updateLivePitchOverlay(el['fretboard-container'], {
            positions,
            harmony,
            showAllEquivalents: state.livePitchEquivalents
          });
          updateLivePitchHUD(pitch, positions, harmony);
        } else {
          Fretboard.updateLivePitchOverlay(el['fretboard-container'], null);
          updateLivePitchHUD(null, null, null);
        }
      }
      livePitchRafId = requestAnimationFrame(tick);
    };
    livePitchRafId = requestAnimationFrame(tick);
  }

  function bindLivePitchControls() {
    if (el['btn-toggle-live-pitch']) {
      el['btn-toggle-live-pitch'].addEventListener('click', () => {
        state.livePitchEnabled = !state.livePitchEnabled;
        syncLivePitchLoopState();
        showToast(state.livePitchEnabled ? '已开启实时指板追踪' : '已关闭实时指板追踪');
      });
    }
    if (el['btn-toggle-live-equivalents']) {
      el['btn-toggle-live-equivalents'].addEventListener('click', () => {
        state.livePitchEquivalents = !state.livePitchEquivalents;
        el['btn-toggle-live-equivalents'].classList.toggle('active', state.livePitchEquivalents);
        showToast(state.livePitchEquivalents ? '已显示等价同音位虚线环' : '仅显示主推把位');
      });
    }
  }

  function getRhythmActiveChord(barIdx) {
    const mainBars = (compiledTimeline && compiledTimeline.sections && compiledTimeline.sections.main) || [];
    const entry = mainBars[barIdx % Math.max(1, mainBars.length)];
    if (entry && entry.resolvedBeats) {
      const rb = entry.resolvedBeats.find((b) => b && b.chord && b.chord.type === 'chord');
      if (rb) return rb.chord;
    }
    return Chords.parseChord('Am', state.songKey);
  }

  function syncRhythmPresetsForTimeSig() {
    const bass = isBassMode();
    const mod = bass ? BassGrooves : RhythmPatterns;
    if (!mod) return;
    const list = mod.getPresetsForTimeSig(state.beatsPerBar);
    const optsHtml = list.map((p) => (
      `<option value="${escapeAttr(p.id)}">[${escapeHtml(p.genre)}] ${escapeHtml(p.name)}</option>`
    )).join('');

    if (bass) {
      if (el['rhythm-preset-select']) {
        el['rhythm-preset-select'].innerHTML = optsHtml;
        if (!list.some((p) => p.id === state.bassPresetAId)) {
          state.bassPresetAId = list[0].id;
          state.bassStepsA = list[0].steps.slice();
        }
        el['rhythm-preset-select'].value = state.bassPresetAId;
      }
      if (el['rhythm-preset-b-select']) {
        el['rhythm-preset-b-select'].innerHTML = optsHtml;
        if (!list.some((p) => p.id === state.bassPresetBId)) {
          const fallbackB = list[Math.min(1, list.length - 1)] || list[0];
          state.bassPresetBId = fallbackB.id;
          state.bassStepsB = fallbackB.steps.slice();
        }
        el['rhythm-preset-b-select'].value = state.bassPresetBId;
        el['rhythm-preset-b-select'].classList.toggle('hidden', !state.rhythmComboEnabled);
      }
      state.bassStepsA = mod.adaptStepsLength(state.bassStepsA, state.beatsPerBar);
      state.bassStepsB = mod.adaptStepsLength(state.bassStepsB, state.beatsPerBar);
    } else {
      if (el['rhythm-preset-select']) {
        el['rhythm-preset-select'].innerHTML = optsHtml;
        if (!list.some((p) => p.id === state.rhythmPresetAId)) {
          state.rhythmPresetAId = list[0].id;
          state.rhythmStepsA = list[0].steps.slice();
        }
        el['rhythm-preset-select'].value = state.rhythmPresetAId;
      }
      if (el['rhythm-preset-b-select']) {
        el['rhythm-preset-b-select'].innerHTML = optsHtml;
        if (!list.some((p) => p.id === state.rhythmPresetBId)) {
          const fallbackB = list[Math.min(1, list.length - 1)] || list[0];
          state.rhythmPresetBId = fallbackB.id;
          state.rhythmStepsB = fallbackB.steps.slice();
        }
        el['rhythm-preset-b-select'].value = state.rhythmPresetBId;
        el['rhythm-preset-b-select'].classList.toggle('hidden', !state.rhythmComboEnabled);
      }
      state.rhythmStepsA = mod.adaptStepsLength(state.rhythmStepsA, state.beatsPerBar);
      state.rhythmStepsB = mod.adaptStepsLength(state.rhythmStepsB, state.beatsPerBar);
    }
    if (el['rhythm-grid-b-wrap']) {
      el['rhythm-grid-b-wrap'].classList.toggle('hidden', !state.rhythmComboEnabled);
    }
    if (el['rhythm-combo-toggle']) {
      el['rhythm-combo-toggle'].classList.toggle('active', state.rhythmComboEnabled);
    }
  }

  function stepTokenClass(tok) {
    if (tok === 'D>') return 'tok-Da';
    if (tok === 'U>') return 'tok-Ua';
    if (tok === 'D') return 'tok-D';
    if (tok === 'U') return 'tok-U';
    if (tok === 'X') return 'tok-X';
    if (tok === 'R') return 'tok-R';
    if (tok === '5') return 'tok-5';
    if (tok === '8') return 'tok-8';
    if (tok === '3') return 'tok-3';
    if (tok === '7') return 'tok-7';
    return '';
  }

  function renderSingleRhythmGrid(container, steps, gridId) {
    const bass = isBassMode();
    const mod = bass ? BassGrooves : RhythmPatterns;
    if (!container || !mod) return;
    const labels = mod.getStepLabels(state.beatsPerBar);
    const stepCount = steps.length;
    const subsPerBeat = Math.max(1, Math.round(stepCount / state.beatsPerBar));
    const activeChord = bass ? getRhythmActiveChord(0) : null;
    container.classList.toggle('cols-12', stepCount === 12);
    container.innerHTML = steps.map((tok, idx) => {
      const sym = mod.getStepDisplaySymbol(tok);
      const isBeatStart = (idx % subsPerBeat) === 0;
      const cls = ['rhythm-step-cell', stepTokenClass(tok)];
      if (isBeatStart) cls.push('is-beat-start');
      let subLabel = '';
      if (bass && BassGrooves) {
        const tgt = BassGrooves.resolveTargetNoteForToken(tok, activeChord, state.instrumentMode);
        subLabel = tgt ? (tgt.isMute ? '闷' : tgt.noteName) : '';
      } else {
        const isAccent = tok === 'D>' || tok === 'U>';
        subLabel = isAccent ? '>' : (tok === 'X' ? '闷' : '');
      }
      const title = bass ? '点击切换该拍贝斯音级 / 闷音' : '点击切换该拍扫弦动作';
      return (
        `<button type="button" class="${cls.join(' ')}" data-rhythm-grid="${gridId}" data-step-idx="${idx}" title="${title}">` +
        `<span class="rhythm-step-lbl">${escapeHtml(labels[idx] || '')}</span>` +
        `<span class="rhythm-step-sym">${sym}</span>` +
        `<span class="rhythm-step-accent">${escapeHtml(subLabel)}</span>` +
        `</button>`
      );
    }).join('');
  }

  function renderRhythmGrids() {
    if (isBassMode()) {
      renderSingleRhythmGrid(el['rhythm-grid-a'], state.bassStepsA, 'A');
      renderSingleRhythmGrid(el['rhythm-grid-b'], state.bassStepsB, 'B');
    } else {
      renderSingleRhythmGrid(el['rhythm-grid-a'], state.rhythmStepsA, 'A');
      renderSingleRhythmGrid(el['rhythm-grid-b'], state.rhythmStepsB, 'B');
    }
  }

  function clearRhythmStepHitMarks() {
    [el['rhythm-grid-a'], el['rhythm-grid-b']].forEach((g) => {
      if (!g) return;
      g.querySelectorAll('.rhythm-step-cell').forEach((cell) => {
        cell.classList.remove('hit-perfect', 'hit-early', 'hit-late', 'hit-miss', 'hit-wrong-dir', 'hit-wrong-pitch', 'is-playhead');
      });
    });
  }

  function markRhythmStepJudgment(gridId, judgment) {
    const grid = gridId === 'B' ? el['rhythm-grid-b'] : el['rhythm-grid-a'];
    if (!grid || !judgment || judgment.stepIndex < 0) return;
    const cell = grid.querySelector(`[data-step-idx="${judgment.stepIndex}"]`);
    if (!cell) return;
    cell.classList.remove('hit-perfect', 'hit-early', 'hit-late', 'hit-miss', 'hit-wrong-dir', 'hit-wrong-pitch');
    if (judgment.pitchOk === false) {
      cell.classList.add('hit-wrong-pitch');
    } else if (judgment.directionOk === false) {
      cell.classList.add('hit-wrong-dir');
    } else if (judgment.kind === 'perfect') {
      cell.classList.add('hit-perfect');
    } else if (judgment.kind === 'early') {
      cell.classList.add('hit-early');
    } else if (judgment.kind === 'late') {
      cell.classList.add('hit-late');
    } else if (judgment.kind === 'miss') {
      cell.classList.add('hit-miss');
    }
  }

  function renderRhythmTimingRail(judgments) {
    const rail = el['rhythm-timing-rail'];
    if (!rail) return;
    rail.querySelectorAll('.rhythm-rail-dot').forEach((d) => d.remove());
    const recent = (judgments || []).filter((j) => typeof j.deltaMs === 'number' && j.kind !== 'miss').slice(-16);
    recent.forEach((j, idx) => {
      const clamped = Math.max(-75, Math.min(75, j.deltaMs));
      const pct = 50 + (clamped / 75) * 46;
      const dot = document.createElement('div');
      dot.className = `rhythm-rail-dot is-${j.kind}`;
      dot.style.left = `${pct.toFixed(1)}%`;
      dot.style.opacity = (0.4 + ((idx + 1) / Math.max(1, recent.length)) * 0.6).toFixed(2);
      dot.title = `${j.beatLabel}拍: ${j.deltaMs > 0 ? '+' : ''}${j.deltaMs}ms`;
      rail.appendChild(dot);
    });
  }

  function renderRhythmReport(report) {
    if (!report) return;
    const bass = report.coachKind === 'bass';
    const hasData = report.totalExpected > 0 || report.extraCount > 0;
    if (el['rhythm-score-overall']) el['rhythm-score-overall'].textContent = hasData ? `${report.overallScore}` : '—';
    if (el['rhythm-score-timing']) el['rhythm-score-timing'].textContent = hasData ? `${report.timingScore}` : '—';
    if (el['rhythm-score-direction']) {
      if (bass) {
        el['rhythm-score-direction'].textContent = report.muteScore !== null && report.muteScore !== undefined ? `${report.muteScore}%` : '—';
      } else {
        el['rhythm-score-direction'].textContent = report.directionScore !== null ? `${report.directionScore}%` : '—';
      }
    }
    if (el['rhythm-score-chord']) {
      if (bass) {
        el['rhythm-score-chord'].textContent = report.pitchScore !== null && report.pitchScore !== undefined ? `${report.pitchScore}%` : '—';
      } else {
        el['rhythm-score-chord'].textContent = report.chordScore !== null ? `${report.chordScore}%` : '—';
      }
    }
    if (el['rhythm-score-hits']) {
      el['rhythm-score-hits'].textContent = `${report.hitCount} / ${report.missCount}`;
    }
    renderRhythmTimingRail(report.recentJudgments);

    if (el['rhythm-suggestions-list']) {
      const list = report.suggestions || [];
      el['rhythm-suggestions-list'].innerHTML = list.map((s) => (
        `<li class="rhythm-sug-${escapeAttr(s.type || 'info')}">${escapeHtml(s.text)}</li>`
      )).join('');
    }
  }

  function updateRhythmPlayheadUI(gridId, stepIndex) {
    const key = `${gridId}:${stepIndex}:${state.instrumentMode}`;
    if (key === rhythmLastStepHighlight) return;
    rhythmLastStepHighlight = key;

    [el['rhythm-grid-a'], el['rhythm-grid-b']].forEach((g) => {
      if (!g) return;
      g.querySelectorAll('.rhythm-step-cell.is-playhead').forEach((c) => c.classList.remove('is-playhead'));
    });
    const targetGrid = gridId === 'B' ? el['rhythm-grid-b'] : el['rhythm-grid-a'];
    if (targetGrid && stepIndex >= 0) {
      const cell = targetGrid.querySelector(`[data-step-idx="${stepIndex}"]`);
      if (cell) cell.classList.add('is-playhead');
    }
    if (isBassMode() && BassGrooves && el['rhythm-hand-indicator']) {
      const steps = gridId === 'B' ? state.bassStepsB : state.bassStepsA;
      const labels = BassGrooves.getStepLabels(state.beatsPerBar);
      const tok = steps[stepIndex] || '-';
      const ch = getRhythmActiveChord(0);
      const tgt = BassGrooves.resolveTargetNoteForToken(tok, ch, state.instrumentMode);
      el['rhythm-hand-indicator'].classList.toggle('is-down', tok !== '-');
      el['rhythm-hand-indicator'].classList.toggle('is-up', tok === '-');
      el['rhythm-hand-indicator'].textContent = labels[stepIndex] || String(stepIndex + 1);
      if (el['rhythm-hand-label']) {
        el['rhythm-hand-label'].textContent = tgt ? (tgt.isMute ? '闷音 Ghost' : `目标 ${tgt.noteName}`) : '底鼓口袋';
      }
      return;
    }
    if (RhythmPatterns && el['rhythm-hand-indicator']) {
      const dir = RhythmPatterns.getPendulumDirection(stepIndex);
      el['rhythm-hand-indicator'].classList.toggle('is-down', dir === 'down');
      el['rhythm-hand-indicator'].classList.toggle('is-up', dir === 'up');
      el['rhythm-hand-indicator'].textContent = dir === 'down' ? '↓' : '↑';
      if (el['rhythm-hand-label']) {
        el['rhythm-hand-label'].textContent = dir === 'down' ? '右手下' : '右手上';
      }
    }
  }

  function syncRhythmCoachForInstrument() {
    const bass = isBassMode();
    if (el['tab-btn-rhythm']) {
      el['tab-btn-rhythm'].textContent = bass ? '贝斯律动' : '节奏扫弦';
      el['tab-btn-rhythm'].title = bass ? '贝斯律动与音高口袋纠错 (Alt+5)' : '扫弦律动与声音纠错 (Alt+5)';
    }
    if (el['rhythm-panel-title']) {
      el['rhythm-panel-title'].textContent = bass ? '贝斯律动练习谱' : '节奏扫弦练习谱';
    }
    if (el['btn-rhythm-mute-backing-gtr']) {
      el['btn-rhythm-mute-backing-gtr'].textContent = bass ? '静音伴奏贝斯' : '静音伴奏吉他';
      el['btn-rhythm-mute-backing-gtr'].title = bass
        ? '检测时静音伴奏贝斯轨，保留鼓/吉他/键盘作为纯净律动参考'
        : '检测时静音伴奏木吉他轨，仅保留鼓/贝斯/键盘，防止串音干扰';
      const isMuted = bass ? Boolean(engine.getMixerState().bass.muted) : Boolean(state.rhythmMuteBackingGuitar);
      el['btn-rhythm-mute-backing-gtr'].classList.toggle('active', isMuted);
    }
    if (el['rhythm-capture-profile']) {
      const diOpt = el['rhythm-capture-profile'].querySelector('option[value="di"]');
      const micOpt = el['rhythm-capture-profile'].querySelector('option[value="mic"]');
      if (diOpt) diOpt.textContent = bass ? '电贝斯 DI' : '电吉他 DI';
      if (micOpt) micOpt.textContent = bass ? '贝斯箱 / Mic' : '木吉他 Mic';
    }
    if (el['rhythm-detect-mode']) {
      const fullOpt = el['rhythm-detect-mode'].querySelector('option[value="full"]');
      if (fullOpt) fullOpt.textContent = bass ? '全维检测 (律动+音高+闷音)' : '全维检测 (节奏+方向+和弦)';
    }
    if (el['btn-rhythm-preview']) {
      el['btn-rhythm-preview'].textContent = bass ? '♪ 示范听贝斯线' : '♪ 示范听扫弦';
    }
    if (el['btn-rhythm-demo']) {
      el['btn-rhythm-demo'].textContent = bass ? '模拟贝斯律动演示' : '模拟扫弦演示';
    }
    if (el['btn-rhythm-coach-toggle'] && !state.rhythmCoachingActive) {
      el['btn-rhythm-coach-toggle'].textContent = bass ? '● 开始贝斯检测' : '● 开始节奏检测';
    }
    if (el['rhythm-score-lbl-3']) {
      el['rhythm-score-lbl-3'].textContent = bass ? '闷音' : '方向';
    }
    if (el['rhythm-score-lbl-4']) {
      el['rhythm-score-lbl-4'].textContent = bass ? '音高' : '和弦';
    }
    if (el['rhythm-pattern-hint']) {
      el['rhythm-pattern-hint'].textContent = bass
        ? '点击任意格子切换：· → R(根) → 5 → 8(八度) → 3 → 7 → ✕(闷音)'
        : '点击任意格子自由切换：· → ↓ → ↓> → ↑ → ↑> → ✕';
    }

    if (rhythmSession) {
      rhythmSession.reset();
      rhythmSession.configure({
        coachKind: bass ? 'bass' : 'guitar',
        detectionMode: state.rhythmDetectMode,
        latencyOffsetMs: state.rhythmLatencyMs
      });
    }
    syncRhythmPresetsForTimeSig();
    renderRhythmGrids();
    clearRhythmStepHitMarks();
    rhythmLastStepHighlight = '';
    updateRhythmPlayheadUI('A', 0);
    if (rhythmSession) renderRhythmReport(rhythmSession.getReport());
  }

  function updateRhythmLiveVisuals(pos) {
    const bass = isBassMode();
    if (!bass && !RhythmPatterns) return;
    if (bass && !BassGrooves) return;
    const p = pos || (engine.isPlaying() ? engine.getVisualPosition() : null);
    if (!p || !p.playing) {
      const ch = getRhythmActiveChord(0);
      const nx = getRhythmActiveChord(1);
      if (el['rhythm-live-chord']) el['rhythm-live-chord'].textContent = ch ? ch.symbol : 'Am';
      if (el['rhythm-next-chord']) el['rhythm-next-chord'].textContent = `下一：${nx ? nx.symbol : '—'}`;
      return;
    }

    const barIdx = p.barIndex || 0;
    const ch = getRhythmActiveChord(barIdx);
    const nx = getRhythmActiveChord(barIdx + 1);
    if (el['rhythm-live-chord']) el['rhythm-live-chord'].textContent = ch ? ch.symbol : 'Am';
    if (el['rhythm-next-chord']) el['rhythm-next-chord'].textContent = `下一：${nx ? nx.symbol : '—'}`;

    const useB = state.rhythmComboEnabled && (barIdx % 2 === 1);
    const gridId = useB ? 'B' : 'A';
    const steps = bass
      ? (useB ? state.bassStepsB : state.bassStepsA)
      : (useB ? state.rhythmStepsB : state.rhythmStepsA);
    const stepIdx = Math.max(0, Math.min(steps.length - 1, Math.floor((p.beatFloat / state.beatsPerBar) * steps.length)));
    updateRhythmPlayheadUI(gridId, stepIdx);

    if (state.rhythmCoachingActive && rhythmSession && typeof p.barStartSec === 'number') {
      const barKey = `${p.section}:${barIdx}:${p.barStartSec.toFixed(2)}`;
      if (barKey !== rhythmRegisteredBarKey && p.section === 'main') {
        rhythmRegisteredBarKey = barKey;
        const expected = bass
          ? BassGrooves.getExpectedBassEventsForBar(steps, p.barStartSec, p.secPerBeat, state.beatsPerBar, ch, state.instrumentMode)
          : RhythmPatterns.getExpectedEventsForBar(steps, p.barStartSec, p.secPerBeat, state.beatsPerBar, ch);
        expected.forEach((ev) => { ev.gridId = gridId; });
        rhythmSession.registerExpectedEvents(expected);
      }
      if (typeof p.nowSec === 'number') {
        const expired = rhythmSession.flushExpired(p.nowSec);
        if (expired.length) {
          expired.forEach((j) => markRhythmStepJudgment(gridId, j));
          renderRhythmReport(rhythmSession.getReport());
        }
      }
    }
  }

  function applyBackingGuitarMuteForCoach(enable) {
    if (isBassMode()) return; // Global setInstrumentMode owns backing bass mute in Bass mode
    if (enable) {
      if (rhythmPrevBackingGuitarMuted === null) {
        rhythmPrevBackingGuitarMuted = Boolean(engine.getMixerState().guitar.muted);
      }
      engine.setMixerChannel('guitar', { muted: true });
      syncMixerUIFromEngine();
    } else if (rhythmPrevBackingGuitarMuted !== null) {
      engine.setMixerChannel('guitar', { muted: rhythmPrevBackingGuitarMuted });
      rhythmPrevBackingGuitarMuted = null;
      syncMixerUIFromEngine();
    }
  }

  function stopRhythmDemo() {
    rhythmDemoTimerIds.forEach((id) => clearTimeout(id));
    rhythmDemoTimerIds = [];
  }

  function stopRhythmCoaching(opts) {
    state.rhythmCoachingActive = false;
    rhythmRegisteredBarKey = '';
    if (rhythmDetectorHandle) {
      rhythmDetectorHandle.stop();
      rhythmDetectorHandle = null;
    }
    applyBackingGuitarMuteForCoach(false);
    if (el['btn-rhythm-coach-toggle']) {
      el['btn-rhythm-coach-toggle'].textContent = isBassMode() ? '● 开始贝斯检测' : '● 开始节奏检测';
      el['btn-rhythm-coach-toggle'].classList.remove('is-playing');
    }
    if (el['rhythm-detector-badge']) {
      el['rhythm-detector-badge'].textContent = '检测待机';
      el['rhythm-detector-badge'].classList.remove('is-ready');
    }
    if (rhythmSession && !(opts && opts.silent)) {
      renderRhythmReport(rhythmSession.getReport());
    }
  }

  async function startRhythmCoaching() {
    if (!RhythmDetector || !RhythmCoach || !rhythmSession) return;
    const bass = isBassMode();
    stopRhythmDemo();
    if (rig && !rig.isInputConnected()) {
      showToast(bass
        ? '未检测到声卡/麦克风输入，请先点「连接声卡 / 麦」，或直接点「模拟贝斯律动演示」体验'
        : '未检测到声卡/麦克风输入，请先点「连接声卡 / 麦」，或直接点「模拟扫弦演示」体验');
      return;
    }
    await rig.ensureInitialized();
    const dryTap = rig.getDryTapNode();
    if (!dryTap) {
      showToast('干声链路未就绪，请重新连接输入');
      return;
    }

    rhythmSession.reset();
    rhythmSession.configure({
      coachKind: bass ? 'bass' : 'guitar',
      detectionMode: state.rhythmDetectMode,
      latencyOffsetMs: state.rhythmLatencyMs
    });
    clearRhythmStepHitMarks();
    rhythmRegisteredBarKey = '';
    state.rhythmCoachingActive = true;
    if (!bass && state.rhythmMuteBackingGuitar) applyBackingGuitarMuteForCoach(true);

    rhythmDetectorHandle = await RhythmDetector.attachRealtimeDetector(engine.getContext(), dryTap, {
      profile: state.captureProfile,
      instrument: state.instrumentMode,
      onOnset(raw) {
        if (!state.rhythmCoachingActive || !rhythmSession) return;
        const pos = engine.getVisualPosition();
        const barIdx = pos.barIndex || 0;
        const chord = getRhythmActiveChord(barIdx);
        const useB = state.rhythmComboEnabled && (barIdx % 2 === 1);
        const gridId = useB ? 'B' : 'A';
        let features;
        if (isBassMode() && BassGrooves) {
          const steps = useB ? state.bassStepsB : state.bassStepsA;
          const rawIdx = Math.round(((pos.beatFloat || 0) / state.beatsPerBar) * steps.length);
          const sIdx = Math.max(0, Math.min(steps.length - 1, rawIdx));
          const target = BassGrooves.resolveTargetNoteForToken(steps[sIdx], chord, state.instrumentMode);
          features = RhythmDetector.analyzeBassGrooveSnippet(raw.snippet, engine.getContext().sampleRate, {
            preSamples: raw.preSamples,
            instrument: state.instrumentMode,
            profile: state.captureProfile,
            a4Hz: state.tunerA4Hz,
            targetPc: (target && !target.isMute) ? target.pc : -1,
            chordPcs: chord && Array.isArray(chord.pitchClasses) ? chord.pitchClasses : []
          });
        } else {
          const profile = RhythmPatterns.getChordStringProfile(chord);
          features = RhythmDetector.analyzeStrumSnippet(raw.snippet, engine.getContext().sampleRate, {
            preSamples: raw.preSamples,
            chord,
            forbiddenLowPcs: profile.forbiddenLowPcs
          });
        }
        const j = rhythmSession.ingestHit(Object.assign({ onsetTimeSec: raw.onsetTimeSec }, features));
        if (j) {
          markRhythmStepJudgment(gridId, j);
          renderRhythmReport(rhythmSession.getReport());
        }
      }
    });

    if (el['btn-rhythm-coach-toggle']) {
      el['btn-rhythm-coach-toggle'].textContent = '■ 结束并生成建议';
      el['btn-rhythm-coach-toggle'].classList.add('is-playing');
    }
    if (el['rhythm-detector-badge']) {
      const modeLbl = rhythmDetectorHandle.mode === 'worklet' ? 'Worklet 实时检测中' : '实时检测中 (兼容模式)';
      el['rhythm-detector-badge'].textContent = modeLbl;
      el['rhythm-detector-badge'].classList.add('is-ready');
    }
    if (!engine.isPlaying()) {
      engine.play('main', 0);
      updatePlayButtonUI();
    }
    showToast(bass
      ? '已开始贝斯律动检测！跟随底鼓弹奏，点击结束查看口袋与音准诊断'
      : '已开始节奏扫弦检测！跟随鼓组扫弦，点击结束查看完整诊断');
  }

  function startRhythmDemoSimulation() {
    const bass = isBassMode();
    if (!RhythmDetector || !rhythmSession) return;
    if (bass ? !BassGrooves : !RhythmPatterns) return;
    stopRhythmDemo();
    if (state.rhythmCoachingActive) stopRhythmCoaching({ silent: true });

    rhythmSession.reset();
    rhythmSession.configure({
      coachKind: bass ? 'bass' : 'guitar',
      detectionMode: state.rhythmDetectMode,
      latencyOffsetMs: 0
    });
    clearRhythmStepHitMarks();
    renderRhythmReport(rhythmSession.getReport());

    const bpb = state.beatsPerBar;
    const demoBpm = Math.max(85, Math.min(130, state.bpm));
    const secPerBeat = 60 / demoBpm;
    const barDurSec = secPerBeat * bpb;
    const sr = 48000;
    const baseT = 1.0;

    if (el['rhythm-detector-badge']) {
      el['rhythm-detector-badge'].textContent = bass ? '贝斯演示运行中…' : '模拟演示运行中…';
      el['rhythm-detector-badge'].classList.add('is-ready');
    }

    const totalBars = 2;
    for (let bar = 0; bar < totalBars; bar++) {
      const useB = state.rhythmComboEnabled && bar === 1;
      const gridId = useB ? 'B' : 'A';
      const chord = bar === 1
        ? Chords.parseChord('D', { root: 'D', mode: 'major' })
        : getRhythmActiveChord(0);

      if (bass) {
        const steps = useB ? state.bassStepsB : state.bassStepsA;
        const expected = BassGrooves.getExpectedBassEventsForBar(steps, baseT + bar * barDurSec, secPerBeat, bpb, chord, state.instrumentMode);
        rhythmSession.registerExpectedEvents(expected);

        const lateTarget = expected[1] ? expected[1].stepIndex : -1;
        const wrongPitchCandidate = bar === 1 ? expected.find((e) => e.direction !== 'mute') : null;
        const wrongTarget = wrongPitchCandidate ? wrongPitchCandidate.stepIndex : -1;

        steps.forEach((tok, sIdx) => {
          const delayMs = Math.round(((bar * barDurSec) + (sIdx / steps.length) * barDurSec) * 1000 * 0.42);
          const tId = setTimeout(() => {
            if (state.workspaceMode !== 'rhythm') return;
            if (el['rhythm-live-chord']) el['rhythm-live-chord'].textContent = chord.symbol;
            updateRhythmPlayheadUI(gridId, sIdx);
          }, delayMs);
          rhythmDemoTimerIds.push(tId);
        });

        expected.forEach((ev, evIdx) => {
          const isLate = ev.stepIndex === lateTarget && bar === 0;
          const isWrong = ev.stepIndex === wrongTarget;
          const timingErrMs = isLate ? 38 : (evIdx % 3 === 0 ? -5 : 4);
          const isMute = ev.direction === 'mute';
          const synthMidi = isMute ? 28 : (isWrong ? ev.targetMidi + 1 : ev.targetMidi);

          const snippet = RhythmDetector.synthesizeSingleBassNote(sr, synthMidi, {
            isMute,
            durationSec: 0.165,
            seed: 900 + bar * 71 + evIdx * 17
          });
          const features = RhythmDetector.analyzeBassGrooveSnippet(snippet, sr, {
            instrument: state.instrumentMode,
            targetPc: isMute ? -1 : ev.targetPc,
            chordPcs: ev.chordPcs
          });

          const delayMs = Math.round(((ev.expectedTimeSec - baseT) * 1000) * 0.42) + 25;
          const tId = setTimeout(() => {
            if (state.workspaceMode !== 'rhythm') return;
            const j = rhythmSession.ingestHit(Object.assign({
              onsetTimeSec: ev.expectedTimeSec + timingErrMs / 1000
            }, features));
            if (j) {
              markRhythmStepJudgment(gridId, j);
              renderRhythmReport(rhythmSession.getReport());
            }
          }, delayMs);
          rhythmDemoTimerIds.push(tId);
        });
      } else {
        const steps = useB ? state.rhythmStepsB : state.rhythmStepsA;
        const chordNotes = Chords.buildGuitarVoicing(chord);
        const profile = RhythmPatterns.getChordStringProfile(chord);
        const expected = RhythmPatterns.getExpectedEventsForBar(steps, baseT + bar * barDurSec, secPerBeat, bpb, chord);
        rhythmSession.registerExpectedEvents(expected);

        const upIdx = expected.findIndex((e) => e.direction === 'up');
        const lateTarget = upIdx >= 0 ? expected[upIdx].stepIndex : (expected[1] ? expected[1].stepIndex : -1);
        const revTarget = (upIdx >= 0 && expected[upIdx + 1] && expected[upIdx + 1].direction !== 'mute')
          ? expected[upIdx + 1].stepIndex
          : -1;

        steps.forEach((tok, sIdx) => {
          const delayMs = Math.round(((bar * barDurSec) + (sIdx / steps.length) * barDurSec) * 1000 * 0.42);
          const tId = setTimeout(() => {
            if (state.workspaceMode !== 'rhythm') return;
            if (el['rhythm-live-chord']) el['rhythm-live-chord'].textContent = chord.symbol;
            updateRhythmPlayheadUI(gridId, sIdx);
          }, delayMs);
          rhythmDemoTimerIds.push(tId);
        });

        expected.forEach((ev, evIdx) => {
          const isLate = ev.stepIndex === lateTarget;
          const isRev = ev.stepIndex === revTarget;
          const isBleed = bar === 1 && profile.forbiddenLowPcs.includes(4) && evIdx === 0 && ev.direction !== 'mute';
          const timingErrMs = isLate ? 38 : (evIdx % 3 === 0 ? -6 : 5);
          const dir = ev.direction === 'mute'
            ? 'down'
            : (isRev ? (ev.direction === 'up' ? 'down' : 'up') : ev.direction);

          const snippet = RhythmDetector.synthesizeSingleStrum(sr, chordNotes, dir, {
            durationSec: ev.direction === 'mute' ? 0.16 : 0.25,
            isMute: ev.direction === 'mute',
            isAccent: ev.isAccent,
            injectLowEBleed: isBleed,
            seed: 700 + bar * 97 + evIdx * 13
          });
          const features = RhythmDetector.analyzeStrumSnippet(snippet, sr, {
            chord,
            forbiddenLowPcs: profile.forbiddenLowPcs
          });

          const delayMs = Math.round(((ev.expectedTimeSec - baseT) * 1000) * 0.42) + 25;
          const tId = setTimeout(() => {
            if (state.workspaceMode !== 'rhythm') return;
            const j = rhythmSession.ingestHit(Object.assign({
              onsetTimeSec: ev.expectedTimeSec + timingErrMs / 1000
            }, features));
            if (j) {
              markRhythmStepJudgment(gridId, j);
              renderRhythmReport(rhythmSession.getReport());
            }
          }, delayMs);
          rhythmDemoTimerIds.push(tId);
        });
      }
    }

    const doneId = setTimeout(() => {
      if (state.workspaceMode !== 'rhythm') return;
      if (el['rhythm-detector-badge']) el['rhythm-detector-badge'].textContent = bass ? '贝斯演示完成' : '模拟演示完成';
      renderRhythmReport(rhythmSession.getReport());
      showToast(bass
        ? '贝斯律动演示完成！已生成口袋评分与音高纠错建议'
        : '模拟扫弦演示完成！已生成实测评分与改进建议');
    }, Math.round(totalBars * barDurSec * 1000 * 0.42) + 180);
    rhythmDemoTimerIds.push(doneId);
  }

  function runRhythmLatencyCalibration() {
    if (!RhythmDetector) return;
    const ctx = engine.getContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const bpm = 100;
    const interval = 60 / bpm;
    const startSec = ctx.currentTime + 0.25;
    const clickTimes = [0, 1, 2, 3].map((i) => startSec + i * interval);
    const tapTimes = [];

    // Play 4 crisp woodblock/sine clicks
    clickTimes.forEach((t, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 1200 : 880, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.07);
    });

    const onKey = (e) => {
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        tapTimes.push(ctx.currentTime);
      }
    };
    document.addEventListener('keydown', onKey);
    showToast('请跟随 4 声节拍器按「空格键」4 下完成延迟校准…');

    setTimeout(() => {
      document.removeEventListener('keydown', onKey);
      if (tapTimes.length < 2) {
        // Auto-estimate from hardware AudioContext latency if user didn't tap
        const lat = rig && typeof rig.getLatencyInfo === 'function' ? rig.getLatencyInfo() : null;
        const est = (lat && typeof lat.totalLatencyMs === 'number') ? Math.round(lat.totalLatencyMs) : 0;
        state.rhythmLatencyMs = Math.max(-150, Math.min(150, est));
        showToast(`未收到足够敲击，已按声卡估测延迟填入 ${state.rhythmLatencyMs}ms`);
      } else {
        state.rhythmLatencyMs = RhythmDetector.calibrateLatencyFromTaps(tapTimes, clickTimes);
        showToast(`延迟校准完成：${state.rhythmLatencyMs > 0 ? '+' : ''}${state.rhythmLatencyMs}ms`);
      }
      if (el['rhythm-latency-ms']) el['rhythm-latency-ms'].value = String(state.rhythmLatencyMs);
      if (el['rhythm-latency-val']) el['rhythm-latency-val'].textContent = `${state.rhythmLatencyMs}ms`;
      if (rhythmSession) rhythmSession.configure({ latencyOffsetMs: state.rhythmLatencyMs });
    }, Math.round((4.5 * interval + 0.3) * 1000));
  }

  function bindRhythmControls() {
    if ((!RhythmPatterns && !BassGrooves) || !el['mode-panel-rhythm']) return;
    syncRhythmCoachForInstrument();

    if (el['rhythm-preset-select']) {
      el['rhythm-preset-select'].addEventListener('change', (e) => {
        if (isBassMode() && BassGrooves) {
          const preset = BassGrooves.getPresetById(e.target.value);
          state.bassPresetAId = preset.id;
          state.bassStepsA = BassGrooves.adaptStepsLength(preset.steps, state.beatsPerBar);
          if (el['rhythm-pattern-hint']) el['rhythm-pattern-hint'].textContent = preset.hint || '';
        } else if (RhythmPatterns) {
          const preset = RhythmPatterns.getPresetById(e.target.value);
          state.rhythmPresetAId = preset.id;
          state.rhythmStepsA = RhythmPatterns.adaptStepsLength(preset.steps, state.beatsPerBar);
          if (el['rhythm-pattern-hint']) el['rhythm-pattern-hint'].textContent = preset.hint || '';
        }
        renderRhythmGrids();
      });
    }

    if (el['rhythm-preset-b-select']) {
      el['rhythm-preset-b-select'].addEventListener('change', (e) => {
        if (isBassMode() && BassGrooves) {
          const preset = BassGrooves.getPresetById(e.target.value);
          state.bassPresetBId = preset.id;
          state.bassStepsB = BassGrooves.adaptStepsLength(preset.steps, state.beatsPerBar);
        } else if (RhythmPatterns) {
          const preset = RhythmPatterns.getPresetById(e.target.value);
          state.rhythmPresetBId = preset.id;
          state.rhythmStepsB = RhythmPatterns.adaptStepsLength(preset.steps, state.beatsPerBar);
        }
        renderRhythmGrids();
      });
    }

    if (el['rhythm-combo-toggle']) {
      el['rhythm-combo-toggle'].addEventListener('click', () => {
        state.rhythmComboEnabled = !state.rhythmComboEnabled;
        syncRhythmPresetsForTimeSig();
        renderRhythmGrids();
        showToast(state.rhythmComboEnabled ? '已开启 A+B 双小节交替组合' : '已切回单小节循环模式');
      });
    }

    const handleGridClick = (e) => {
      const cell = e.target.closest('[data-step-idx]');
      if (!cell) return;
      const gId = cell.dataset.rhythmGrid;
      const idx = Number(cell.dataset.stepIdx);
      if (isBassMode() && BassGrooves) {
        const arr = gId === 'B' ? state.bassStepsB : state.bassStepsA;
        if (!arr || idx < 0 || idx >= arr.length) return;
        arr[idx] = BassGrooves.cycleStepToken(arr[idx]);
      } else if (RhythmPatterns) {
        const arr = gId === 'B' ? state.rhythmStepsB : state.rhythmStepsA;
        if (!arr || idx < 0 || idx >= arr.length) return;
        arr[idx] = RhythmPatterns.cycleStepToken(arr[idx]);
      }
      renderRhythmGrids();
    };
    if (el['rhythm-grid-a']) el['rhythm-grid-a'].addEventListener('click', handleGridClick);
    if (el['rhythm-grid-b']) el['rhythm-grid-b'].addEventListener('click', handleGridClick);

    if (el['btn-rhythm-clear-pattern']) {
      el['btn-rhythm-clear-pattern'].addEventListener('click', () => {
        if (isBassMode() && BassGrooves) {
          const n = BassGrooves.getStepCount(state.beatsPerBar);
          state.bassStepsA = new Array(n).fill('-');
          if (state.rhythmComboEnabled) state.bassStepsB = new Array(n).fill('-');
          renderRhythmGrids();
          showToast('已清空贝斯律动格子，可逐拍点击定制');
        } else if (RhythmPatterns) {
          const n = RhythmPatterns.getStepCount(state.beatsPerBar);
          state.rhythmStepsA = new Array(n).fill('-');
          if (state.rhythmComboEnabled) state.rhythmStepsB = new Array(n).fill('-');
          renderRhythmGrids();
          showToast('已清空扫弦格子，可逐拍点击定制');
        }
      });
    }

    if (el['btn-rhythm-preview']) {
      el['btn-rhythm-preview'].addEventListener('click', () => {
        const ch = getRhythmActiveChord(0);
        if (isBassMode() && typeof engine.auditionBassPattern === 'function') {
          engine.auditionBassPattern(state.bassStepsA, ch, state.bpm, state.beatsPerBar, state.instrumentMode);
          showToast(`正在示范贝斯线（${ch.symbol} · ${state.bpm} BPM）`);
        } else if (typeof engine.auditionStrumPattern === 'function') {
          engine.auditionStrumPattern(state.rhythmStepsA, ch, state.bpm, state.beatsPerBar);
          showToast(`正在示范扫弦（${ch.symbol} · ${state.bpm} BPM）`);
        }
      });
    }

    if (el['btn-rhythm-input'] && rig) {
      el['btn-rhythm-input'].addEventListener('click', async () => {
        if (rig.isInputConnected()) {
          if (state.rhythmCoachingActive) stopRhythmCoaching();
          rig.disconnectLiveInput();
          showToast('已断开声卡 / 麦克风输入');
          return;
        }
        try {
          // Synchronous click gesture call for iPadOS safety
          const info = await rig.connectLiveInput({
            deviceId: el['rig-device-select'] ? el['rig-device-select'].value : '',
            channel: el['rig-channel-select'] ? Number(el['rig-channel-select'].value) : 0
          });
          showToast(`节奏教练已连接：${info.label}（Ch ${info.channel + 1}）`);
        } catch (err) {
          showToast('输入连接失败：' + ((err && err.message) || '未授权或无输入设备'));
        }
      });
    }

    if (el['rhythm-capture-profile']) {
      el['rhythm-capture-profile'].value = state.captureProfile;
      el['rhythm-capture-profile'].addEventListener('change', (e) => {
        setGlobalCaptureProfile(e.target.value);
        if (rhythmDetectorHandle && typeof rhythmDetectorHandle.setProfile === 'function') {
          rhythmDetectorHandle.setProfile(e.target.value);
        }
      });
    }

    if (el['rhythm-detect-mode']) {
      el['rhythm-detect-mode'].addEventListener('change', (e) => {
        state.rhythmDetectMode = e.target.value === 'timing' ? 'timing' : 'full';
        if (rhythmSession) rhythmSession.configure({ detectionMode: state.rhythmDetectMode });
        showToast(state.rhythmDetectMode === 'timing'
          ? '已切至「仅节奏时机」模式（麦/嘈杂环境最稳）'
          : (isBassMode() ? '已切至「全维检测（律动+音高+闷音）」模式' : '已切至「全维检测（节奏+方向+和弦）」模式'));
      });
    }

    if (el['rhythm-latency-ms']) {
      el['rhythm-latency-ms'].addEventListener('input', (e) => {
        state.rhythmLatencyMs = Number(e.target.value) || 0;
        if (el['rhythm-latency-val']) el['rhythm-latency-val'].textContent = `${state.rhythmLatencyMs}ms`;
        if (rhythmSession) rhythmSession.configure({ latencyOffsetMs: state.rhythmLatencyMs });
      });
    }

    if (el['btn-rhythm-mute-backing-gtr']) {
      el['btn-rhythm-mute-backing-gtr'].addEventListener('click', () => {
        if (isBassMode()) {
          const curMuted = Boolean(engine.getMixerState().bass.muted);
          engine.setMixerChannel('bass', { muted: !curMuted });
          el['btn-rhythm-mute-backing-gtr'].classList.toggle('active', !curMuted);
          syncMixerUIFromEngine();
        } else {
          state.rhythmMuteBackingGuitar = !state.rhythmMuteBackingGuitar;
          el['btn-rhythm-mute-backing-gtr'].classList.toggle('active', state.rhythmMuteBackingGuitar);
          if (state.rhythmCoachingActive) {
            applyBackingGuitarMuteForCoach(state.rhythmMuteBackingGuitar);
          }
        }
      });
    }

    if (el['btn-rhythm-coach-toggle']) {
      el['btn-rhythm-coach-toggle'].addEventListener('click', () => {
        if (state.rhythmCoachingActive) {
          stopRhythmCoaching();
          showToast('已结束检测，请查看下方评分与改进建议');
        } else {
          startRhythmCoaching();
        }
      });
    }

    if (el['btn-rhythm-calibrate']) {
      el['btn-rhythm-calibrate'].addEventListener('click', () => runRhythmLatencyCalibration());
    }

    if (el['btn-rhythm-demo']) {
      el['btn-rhythm-demo'].addEventListener('click', () => startRhythmDemoSimulation());
    }

    if (el['btn-rhythm-reset']) {
      el['btn-rhythm-reset'].addEventListener('click', () => {
        stopRhythmDemo();
        if (rhythmSession) rhythmSession.reset();
        clearRhythmStepHitMarks();
        if (el['rhythm-detector-badge'] && !state.rhythmCoachingActive) {
          el['rhythm-detector-badge'].textContent = '检测待机';
          el['rhythm-detector-badge'].classList.remove('is-ready');
        }
        if (rhythmSession) renderRhythmReport(rhythmSession.getReport());
      });
    }
  }

  function init() {
    cacheElements();
    bindGlobalControls();
    bindGuitarRigControls();
    bindTunerControls();
    bindLivePitchControls();
    bindRhythmControls();
    if (el['instrument-mode-select']) {
      el['instrument-mode-select'].addEventListener('change', (e) => {
        setInstrumentMode(e.target.value);
      });
    }
    const loadedFromHash = tryLoadFromUrlHash();
    if (!loadedFromHash) {
      loadPreset('rock-am');
    }
    renderPalette();
    syncMixerUIFromEngine();
    syncLoopRangeDropdowns();
    syncFretboardFilterUI();
    syncSpeedTrainerUI();
    setInstrumentMode(state.instrumentMode, { silent: true, initial: true });
    setWorkspaceMode(state.workspaceMode);
    if (globalThis.addEventListener) {
      globalThis.addEventListener('hashchange', () => {
        tryLoadFromUrlHash();
      });
    }
    engine.preloadSamples();
    rig.preloadAssets();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
