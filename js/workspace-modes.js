(function (root) {
  'use strict';

  const MODES = [
    { id: 'create', label: '创作编曲', subtitle: '多轨编排与转译', shortcut: 'Alt+1' },
    { id: 'solo',   label: 'Solo 即兴', subtitle: '大谱视奏与指板', shortcut: 'Alt+2' },
    { id: 'speed',  label: '弹速训练', subtitle: '循环递增提速',   shortcut: 'Alt+3' },
    { id: 'ear',    label: '盲听练耳', subtitle: '和弦级数听辨',   shortcut: 'Alt+4' },
    { id: 'rhythm', label: '节奏扫弦', subtitle: '扫弦律动与纠错', shortcut: 'Alt+5' }
  ];

  const VALID_MODE_IDS = new Set(MODES.map((m) => m.id));
  const DEFAULT_MODE = 'create';
  const STORAGE_KEY = 'transistor_backing_workspace_mode_v1';

  function normalizeMode(mode) {
    return VALID_MODE_IDS.has(mode) ? mode : DEFAULT_MODE;
  }

  function resolveBackend(backend) {
    if (backend) return backend;
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch (_) {
      return null;
    }
  }

  function loadSavedMode(backend) {
    const store = resolveBackend(backend);
    if (!store || typeof store.getItem !== 'function') return DEFAULT_MODE;
    try {
      return normalizeMode(store.getItem(STORAGE_KEY));
    } catch (_) {
      return DEFAULT_MODE;
    }
  }

  function saveMode(mode, backend) {
    const normalized = normalizeMode(mode);
    const store = resolveBackend(backend);
    if (!store || typeof store.setItem !== 'function') return normalized;
    try {
      store.setItem(STORAGE_KEY, normalized);
    } catch (_) {}
    return normalized;
  }

  function getModeVisibility(mode) {
    const m = normalizeMode(mode);
    return {
      mode: m,
      createPanel: m === 'create',
      arrangementParams: m === 'create',
      dawTimeline: m === 'create',
      workbench: m === 'create',
      soloPanel: m === 'solo',
      speedPanel: m === 'speed',
      earPanel: m === 'ear',
      rhythmPanel: m === 'rhythm'
    };
  }

  function buildSegmentsFromResolvedBeats(resolvedBeats, beatsPerBar) {
    const segments = [];
    for (let b = 0; b < beatsPerBar; b++) {
      const rb = resolvedBeats && resolvedBeats[b];
      const hasChord = Boolean(rb && rb.chord);
      const isAttack = Boolean(rb && rb.isChordAttack);
      const sym = hasChord ? (rb.token && rb.token !== 'hold' ? rb.token : (rb.chord.tokenSymbol || rb.chord.symbol)) : 'N.C.';

      if (b === 0) {
        segments.push({ startBeat: b, span: 1, symbol: sym, isChord: hasChord });
      } else if (isAttack) {
        segments.push({ startBeat: b, span: 1, symbol: sym, isChord: hasChord });
      } else if (hasChord) {
        segments[segments.length - 1].span += 1;
      } else {
        const prev = segments[segments.length - 1];
        if (!prev.isChord) {
          prev.span += 1;
        } else {
          segments.push({ startBeat: b, span: 1, symbol: 'N.C.', isChord: false });
        }
      }
    }
    return segments;
  }

  function buildSegmentsFromRawBeats(rawBeats, beatsPerBar) {
    const segments = [];
    for (let b = 0; b < beatsPerBar; b++) {
      const tok = rawBeats && rawBeats[b];
      if (!tok || tok === 'NC') {
        if (b === 0 || segments[segments.length - 1].isChord) {
          segments.push({ startBeat: b, span: 1, symbol: 'N.C.', isChord: false });
        } else {
          segments[segments.length - 1].span += 1;
        }
      } else if (tok === 'hold') {
        if (b === 0) {
          segments.push({ startBeat: b, span: 1, symbol: 'N.C.', isChord: false });
        } else {
          segments[segments.length - 1].span += 1;
        }
      } else {
        segments.push({ startBeat: b, span: 1, symbol: tok, isChord: true });
      }
    }
    return segments;
  }

  function buildChordStreamModel(state, compiledTimeline, opts) {
    const options = opts || {};
    const beatsPerBar = (state && state.beatsPerBar) || 4;
    const timelineMain = (compiledTimeline && compiledTimeline.sections && compiledTimeline.sections.main) || null;
    const rawMain = (state && state.sections && state.sections.main) || [];
    const barsSource = timelineMain || rawMain;
    const lr = options.loopRange && typeof options.loopRange.startBar === 'number' && typeof options.loopRange.endBar === 'number'
      ? {
          startBar: Math.min(options.loopRange.startBar, options.loopRange.endBar),
          endBar: Math.max(options.loopRange.startBar, options.loopRange.endBar)
        }
      : null;

    return barsSource.map((barEntry, barIndex) => {
      let segments;
      let hasChords;
      if (timelineMain && barEntry && Array.isArray(barEntry.resolvedBeats)) {
        segments = buildSegmentsFromResolvedBeats(barEntry.resolvedBeats, beatsPerBar);
        hasChords = Boolean(barEntry.hasChordsInBar);
      } else {
        segments = buildSegmentsFromRawBeats(barEntry && barEntry.beats, beatsPerBar);
        hasChords = segments.some((s) => s.isChord);
      }

      const chordSegCount = segments.filter((s) => s.isChord).length;
      const isSplitBar = chordSegCount > 1 || (segments.length > 1 && hasChords);
      const unmaskedText = !hasChords ? 'N.C.' : segments.map((s) => s.symbol).join(' · ');
      const primarySymbol = hasChords
        ? ((segments.find((s) => s.isChord) && segments.find((s) => s.isChord).symbol) || 'N.C.')
        : 'N.C.';
      const isActiveBar = options.activeSection === 'main' && options.activeBarIndex === barIndex;

      const isMulti = Boolean(barEntry && barEntry.isMultiForm);
      const secId = (barEntry && barEntry.formSectionId) || 'A';
      const barNumInSec = isMulti ? (barEntry.barInSection + 1) : (barIndex + 1);
      const secComp = (barEntry && barEntry.sectionComplexity) || (state && state.complexity) || 3;
      const isFormStart = Boolean(isMulti && barEntry.isFormSectionStart);

      return {
        barIndex,
        barNumber: barIndex + 1,
        label: isMulti ? `${secId}${barNumInSec}` : `M${barIndex + 1}`,
        formSectionId: secId,
        sectionComplexity: secComp,
        isFormSectionStart: isFormStart,
        isMultiForm: isMulti,
        sectionBadge: isFormStart ? `${secId}·Lv.${secComp}` : '',
        hasChords,
        isSplitBar,
        segments,
        primarySymbol,
        displayText: options.masked ? '?' : unmaskedText,
        unmaskedText,
        isActiveBar,
        activeBeatIndex: isActiveBar ? (typeof options.activeBeatIndex === 'number' ? options.activeBeatIndex : 0) : -1,
        inLoopRange: Boolean(lr && barIndex >= lr.startBar && barIndex <= lr.endBar),
        isLoopStart: Boolean(lr && barIndex === lr.startBar),
        isLoopEnd: Boolean(lr && barIndex === lr.endBar),
        outsideLoopRange: Boolean(lr && (barIndex < lr.startBar || barIndex > lr.endBar))
      };
    });
  }

  const WorkspaceModesAPI = {
    MODES,
    DEFAULT_MODE,
    STORAGE_KEY,
    normalizeMode,
    loadSavedMode,
    saveMode,
    getModeVisibility,
    buildChordStreamModel
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.WorkspaceModes = WorkspaceModesAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WorkspaceModesAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
