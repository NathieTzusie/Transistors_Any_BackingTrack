(function (root) {
  'use strict';

  const Chords = root.BackingTrack ? root.BackingTrack.Chords : require('./chords.js');

  // Top-to-bottom string display per instrument (highest string -> lowest string)
  const INSTRUMENT_STRINGS = {
    guitar: [
      { label: 'e', openPc: 4, openMidi: 64, gauge: 1.1 },
      { label: 'B', openPc: 11, openMidi: 59, gauge: 1.3 },
      { label: 'G', openPc: 7, openMidi: 55, gauge: 1.6 },
      { label: 'D', openPc: 2, openMidi: 50, gauge: 2.0 },
      { label: 'A', openPc: 9, openMidi: 45, gauge: 2.4 },
      { label: 'E', openPc: 4, openMidi: 40, gauge: 2.8 }
    ],
    bass4: [
      { label: 'G', openPc: 7, openMidi: 43, gauge: 2.0 },
      { label: 'D', openPc: 2, openMidi: 38, gauge: 2.6 },
      { label: 'A', openPc: 9, openMidi: 33, gauge: 3.3 },
      { label: 'E', openPc: 4, openMidi: 28, gauge: 4.1 }
    ],
    bass5: [
      { label: 'G', openPc: 7, openMidi: 43, gauge: 1.9 },
      { label: 'D', openPc: 2, openMidi: 38, gauge: 2.4 },
      { label: 'A', openPc: 9, openMidi: 33, gauge: 3.0 },
      { label: 'E', openPc: 4, openMidi: 28, gauge: 3.6 },
      { label: 'B', openPc: 11, openMidi: 23, gauge: 4.4 }
    ]
  };
  const STRINGS = INSTRUMENT_STRINGS.guitar;

  function getStringsForInstrument(instrument) {
    return INSTRUMENT_STRINGS[instrument] || INSTRUMENT_STRINGS.guitar;
  }

  const MAX_FRET = 15;
  const SINGLE_DOT_FRETS = new Set([3, 5, 7, 9, 15]);
  const DOUBLE_DOT_FRETS = new Set([12]);

  function getActiveScaleForMode(chord, songKey, scaleMode) {
    const keyRoot = (songKey && songKey.root) || 'A';
    const keyPc = Math.max(0, Chords.parseNoteName(keyRoot));
    const isMinor = !songKey || songKey.mode !== 'major';
    const preferFlat = keyRoot.includes('b') || ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'D', 'G', 'C'].includes(keyRoot) && isMinor;

    if (scaleMode === 'pentatonic') {
      const ivs = isMinor ? Chords.SCALES.minPentatonic.intervals : Chords.SCALES.majPentatonic.intervals;
      const name = `${Chords.pcToName(keyPc, preferFlat)} ${isMinor ? '小调五声音阶' : '大调五声音阶'}`;
      return {
        scaleName: name,
        scaleRootPc: keyPc,
        scaleIntervals: ivs,
        preferFlat
      };
    }

    if (scaleMode === 'blues') {
      const ivs = isMinor ? Chords.SCALES.blues.intervals : [0, 2, 3, 4, 7, 9];
      const name = `${Chords.pcToName(keyPc, preferFlat)} ${isMinor ? '布鲁斯音阶' : '大调布鲁斯音阶'}`;
      return {
        scaleName: name,
        scaleRootPc: keyPc,
        scaleIntervals: ivs,
        preferFlat
      };
    }

    // 'chord' mode: follow active chord's recommended scale
    const info = Chords.getScaleInfoForChord(chord, songKey);
    return {
      scaleName: info.primaryName,
      scaleRootPc: info.primaryRootPc,
      scaleIntervals: info.primaryIntervals,
      preferFlat: chord && chord.type === 'chord' ? chord.rootName.includes('b') : preferFlat
    };
  }

  const POSITION_PRESETS = [
    { id: 'all',   label: '全指板 (0–15)', minFret: 0,  maxFret: 15 },
    { id: 'open',  label: '开放把位 (0–4)', minFret: 0,  maxFret: 4  },
    { id: 'pos5',  label: '第5把位 (5–9)',  minFret: 5,  maxFret: 9  },
    { id: 'pos9',  label: '第9把位 (9–13)', minFret: 9,  maxFret: 13 },
    { id: 'pos12', label: '高把位 (12–15)', minFret: 12, maxFret: 15 }
  ];

  const CAGED_SHAPES = ['off', 'C', 'A', 'G', 'E', 'D'];

  function mergeWindows(windows) {
    const sorted = windows.slice().sort((a, b) => a.minFret - b.minFret);
    const merged = [];
    for (const w of sorted) {
      if (!merged.length || w.minFret > merged[merged.length - 1].maxFret + 1) {
        merged.push({ minFret: w.minFret, maxFret: w.maxFret });
      } else {
        merged[merged.length - 1].maxFret = Math.max(merged[merged.length - 1].maxFret, w.maxFret);
      }
    }
    return merged;
  }

  function getCagedFretWindows(rootName, shape) {
    if (!shape || shape === 'off' || !CAGED_SHAPES.includes(shape)) {
      return [{ minFret: 0, maxFret: MAX_FRET }];
    }
    const rootPc = Math.max(0, Chords.parseNoteName(rootName || 'A'));
    const rA = (rootPc - 9 + 12) % 12;
    const rE = (rootPc - 4 + 12) % 12;
    const rD = (rootPc - 2 + 12) % 12;

    let baseMin = 0;
    let baseMax = 3;
    if (shape === 'C') { baseMin = rA - 3; baseMax = rA; }
    else if (shape === 'A') { baseMin = rA; baseMax = rA + 3; }
    else if (shape === 'G') { baseMin = rE - 3; baseMax = rE; }
    else if (shape === 'E') { baseMin = rE; baseMax = rE + 3; }
    else if (shape === 'D') { baseMin = rD; baseMax = rD + 3; }

    const validWide = [];
    const validAny = [];
    for (const shift of [-12, 0, 12]) {
      const lo = Math.max(0, baseMin + shift);
      const hi = Math.min(MAX_FRET, baseMax + shift);
      if (hi >= lo) {
        const win = { minFret: lo, maxFret: hi };
        validAny.push(win);
        if (hi - lo >= 2) validWide.push(win);
      }
    }

    const picked = validWide.length ? validWide : validAny;
    return picked.length ? mergeWindows(picked) : [{ minFret: 0, maxFret: MAX_FRET }];
  }

  function resolveFretFilter(opts) {
    const options = opts || {};
    const cagedShape = CAGED_SHAPES.includes(options.cagedShape) ? options.cagedShape : 'off';
    const keyRoot = (options.songKey && options.songKey.root) || 'A';

    if (cagedShape !== 'off') {
      return {
        active: true,
        mode: 'caged',
        cagedShape,
        positionId: 'all',
        label: `${keyRoot} · ${cagedShape} 指型`,
        windows: getCagedFretWindows(keyRoot, cagedShape)
      };
    }

    const preset = POSITION_PRESETS.find((p) => p.id === options.positionId) || POSITION_PRESETS[0];
    if (preset.id === 'all') {
      return {
        active: false,
        mode: 'all',
        cagedShape: 'off',
        positionId: 'all',
        label: preset.label,
        windows: [{ minFret: 0, maxFret: MAX_FRET }]
      };
    }

    return {
      active: true,
      mode: 'position',
      cagedShape: 'off',
      positionId: preset.id,
      label: preset.label,
      windows: [{ minFret: preset.minFret, maxFret: preset.maxFret }]
    };
  }

  function isFretInWindows(fret, windows) {
    if (!windows || !windows.length) return true;
    return windows.some((w) => fret >= w.minFret && fret <= w.maxFret);
  }

  function renderFretboardSVG(container, opts) {
    if (!container) return;
    const options = opts || {};
    const chord = options.chord || null;
    const songKey = options.songKey || { root: 'A', mode: 'minor' };
    const scaleMode = options.scaleMode || 'chord';

    const instrument = options.instrument || 'guitar';
    const activeStrings = getStringsForInstrument(instrument);
    const isBass = instrument === 'bass4' || instrument === 'bass5';
    const scaleData = getActiveScaleForMode(chord, songKey, scaleMode);
    const filter = resolveFretFilter(isBass ? Object.assign({}, options, { cagedShape: 'off' }) : options);
    const scalePcSet = new Set(scaleData.scaleIntervals.map((iv) => (scaleData.scaleRootPc + iv) % 12));

    // Map pitch class -> chord tone role for highlighting target notes
    const chordToneRoleByPc = new Map();
    if (chord && chord.type === 'chord' && chord.scaleInfo && chord.scaleInfo.chordTones) {
      for (const ct of chord.scaleInfo.chordTones) {
        if (!chordToneRoleByPc.has(ct.pc)) {
          chordToneRoleByPc.set(ct.pc, ct.role);
        }
      }
    }

    // Layout geometry
    const width = 940;
    const height = activeStrings.length === 4 ? 192 : (activeStrings.length === 5 ? 206 : 216);
    const padLeft = 46;
    const padRight = 24;
    const padTop = 26;
    const padBottom = 34;
    const boardW = width - padLeft - padRight;
    const boardH = height - padTop - padBottom;

    // Slight realistic progressive fret narrowing or crisp readable spacing
    const fretWidths = [];
    let weightSum = 0;
    for (let f = 1; f <= MAX_FRET; f++) {
      const w = 1 - (f - 1) * 0.022;
      fretWidths.push(w);
      weightSum += w;
    }

    const fretX = [padLeft];
    let acc = padLeft;
    for (let f = 1; f <= MAX_FRET; f++) {
      acc += (fretWidths[f - 1] / weightSum) * boardW;
      fretX.push(acc);
    }

    const stringSpacing = boardH / (activeStrings.length - 1);
    const stringY = activeStrings.map((_, idx) => padTop + idx * stringSpacing);

    const parts = [];
    const ariaLabel = isBass ? `${activeStrings.length}弦贝斯指板音阶视图` : '电吉他指板音阶视图';
    parts.push(`<svg class="fretboard-svg" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${ariaLabel}">`);

    // Fretboard rosewood surface
    parts.push(`<rect x="${padLeft}" y="${padTop - 8}" width="${boardW}" height="${boardH + 16}" rx="4" fill="#1F1B18" stroke="#362E28" stroke-width="1.5"/>`);

    // Nut (Fret 0 bar)
    parts.push(`<rect x="${padLeft - 5}" y="${padTop - 8}" width="6" height="${boardH + 16}" rx="1" fill="#D8CFC2"/>`);

    // Highlighted Position / CAGED zone box
    if (filter.active) {
      for (const w of filter.windows) {
        const x0 = w.minFret === 0 ? (padLeft - 24) : fretX[w.minFret - 1];
        const x1 = fretX[w.maxFret];
        parts.push(
          `<rect class="fret-zone-highlight" x="${x0.toFixed(1)}" y="${(padTop - 10).toFixed(1)}" ` +
          `width="${Math.max(12, x1 - x0).toFixed(1)}" height="${(boardH + 20).toFixed(1)}" rx="4" ` +
          `fill="rgba(229, 154, 59, 0.11)" stroke="rgba(229, 154, 59, 0.55)" stroke-width="1.4" stroke-dasharray="4 3"/>`
        );
      }
    }

    // Fret inlay dots & fret wires
    for (let f = 1; f <= MAX_FRET; f++) {
      const x = fretX[f];
      const prevX = fretX[f - 1];
      const midX = (prevX + x) * 0.5;
      const midY = padTop + boardH * 0.5;

      // Fret wire
      parts.push(`<line x1="${x.toFixed(1)}" y1="${padTop - 8}" x2="${x.toFixed(1)}" y2="${padTop + boardH + 8}" stroke="#686058" stroke-width="1.8"/>`);

      if (SINGLE_DOT_FRETS.has(f)) {
        parts.push(`<circle cx="${midX.toFixed(1)}" cy="${midY.toFixed(1)}" r="5" fill="#463E37"/>`);
      } else if (DOUBLE_DOT_FRETS.has(f)) {
        parts.push(`<circle cx="${midX.toFixed(1)}" cy="${(padTop + boardH * 0.3).toFixed(1)}" r="4.5" fill="#463E37"/>`);
        parts.push(`<circle cx="${midX.toFixed(1)}" cy="${(padTop + boardH * 0.7).toFixed(1)}" r="4.5" fill="#463E37"/>`);
      }

      // Fret number label below board
      const isMarked = SINGLE_DOT_FRETS.has(f) || DOUBLE_DOT_FRETS.has(f);
      const inZoneLabel = !filter.active || isFretInWindows(f, filter.windows);
      parts.push(`<text x="${midX.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="11" font-weight="${isMarked ? '700' : '400'}" fill="${inZoneLabel ? (isMarked ? '#D6B88D' : '#9CA3AF') : '#4D525C'}">${f}</text>`);
    }

    // Open nut label
    parts.push(`<text x="${padLeft - 14}" y="${height - 10}" text-anchor="middle" font-size="11" fill="${(!filter.active || isFretInWindows(0, filter.windows)) ? '#9CA3AF' : '#4D525C'}">0</text>`);

    // Strings & tuning labels
    activeStrings.forEach((str, sIdx) => {
      const y = stringY[sIdx];
      parts.push(`<text x="16" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="#9CA3AF">${str.label}</text>`);
      parts.push(`<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${padLeft + boardW}" y2="${y.toFixed(1)}" stroke="#9E9385" stroke-width="${str.gauge}" opacity="0.72"/>`);
    });

    // Note markers across strings and frets 0..15
    for (let sIdx = 0; sIdx < activeStrings.length; sIdx++) {
      const str = activeStrings[sIdx];
      const cy = stringY[sIdx];

      for (let f = 0; f <= MAX_FRET; f++) {
        const pc = (str.openPc + f) % 12;
        const role = chordToneRoleByPc.get(pc);
        const inScale = scalePcSet.has(pc);
        if (!role && !inScale) continue;

        const cx = f === 0
          ? padLeft - 14
          : (fretX[f - 1] + fretX[f]) * 0.5;
        const noteLabel = Chords.pcToName(pc, scaleData.preferFlat);

        let fill = '#262930';
        let stroke = '#7E8694';
        let strokeW = 1.5;
        let textColor = '#C7CDD8';
        let radius = isBass ? 10.2 : 9.5;

        if (role === 'R') {
          fill = '#D94E43';
          stroke = '#F6B8B3';
          strokeW = 1.8;
          textColor = '#FFFFFF';
          radius = isBass ? 11.6 : 10.8;
        } else if (role === '3' || role === 'b3') {
          fill = '#E59A3B';
          stroke = '#FCE0B6';
          strokeW = 1.6;
          textColor = '#181410';
          radius = isBass ? 10.8 : 10.2;
        } else if (role === '5' || role === 'b5' || role === '#5' || role === '6') {
          fill = '#C8BEB0';
          stroke = '#EFEAE2';
          strokeW = 1.4;
          textColor = '#181614';
          radius = isBass ? 10.6 : 9.8;
        } else if (role === '7' || role === 'b7' || role === '9' || role === 'b9' || role === '#9' || role === '2' || role === '4' || role === 'Ext') {
          fill = '#3EA89C';
          stroke = '#AEE7DF';
          strokeW = 1.5;
          textColor = '#0D1E1C';
          radius = isBass ? 10.6 : 9.8;
        }

        const inZone = !filter.active || isFretInWindows(f, filter.windows);
        const opacity = inZone ? '1' : '0.14';
        parts.push(`<g class="fret-note-marker" data-fret="${f}" data-in-zone="${inZone}" opacity="${opacity}">`);
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>`);
        parts.push(`<text x="${cx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" font-size="${noteLabel.length > 1 ? '9' : '10'}" font-weight="700" fill="${textColor}">${noteLabel}</text>`);
        parts.push(`</g>`);
      }
    }

    parts.push(`<g class="fretboard-live-layer" id="fretboard-live-layer"></g>`);
    parts.push(`</svg>`);
    container.innerHTML = parts.join('');
    const geom = { fretX, stringY, padLeft, maxFret: MAX_FRET, instrument, strings: activeStrings };
    if (container && typeof container === 'object') {
      boardGeomCache.set(container, geom);
    }
    return Object.assign({}, scaleData, { filter, geom, instrument });
  }

  const STRING_OPEN_MIDI = [64, 59, 55, 50, 45, 40]; // high e (0) -> low E (5)
  const boardGeomCache = new WeakMap();

  function computeBoardGeometry(instrument) {
    const activeStrings = getStringsForInstrument(instrument);
    const width = 940;
    const height = activeStrings.length === 4 ? 192 : (activeStrings.length === 5 ? 206 : 216);
    const padLeft = 46;
    const padRight = 24;
    const padTop = 26;
    const padBottom = 34;
    const boardW = width - padLeft - padRight;
    const boardH = height - padTop - padBottom;
    const fretWidths = [];
    let weightSum = 0;
    for (let f = 1; f <= MAX_FRET; f++) {
      const w = 1 - (f - 1) * 0.022;
      fretWidths.push(w);
      weightSum += w;
    }
    const fretX = [padLeft];
    let acc = padLeft;
    for (let f = 1; f <= MAX_FRET; f++) {
      acc += (fretWidths[f - 1] / weightSum) * boardW;
      fretX.push(acc);
    }
    const stringSpacing = boardH / (activeStrings.length - 1);
    const stringY = activeStrings.map((_, idx) => padTop + idx * stringSpacing);
    return { fretX, stringY, padLeft, maxFret: MAX_FRET, instrument: instrument || 'guitar', strings: activeStrings };
  }

  function resolveLiveNotePositions(midi, opts) {
    const options = opts || {};
    const activeStrings = getStringsForInstrument(options.instrument);
    const maxFret = typeof options.maxFret === 'number' ? options.maxFret : MAX_FRET;
    const filterWindows = Array.isArray(options.filterWindows) ? options.filterWindows : null;
    const prevPos = options.prevPosition || null;
    const showAllEquivalents = options.showAllEquivalents !== false;
    const targetMidi = Math.round(Number(midi));
    if (!Number.isFinite(targetMidi)) {
      return { primary: null, equivalents: [], all: [] };
    }

    const candidates = [];
    for (let sIdx = 0; sIdx < activeStrings.length; sIdx++) {
      const fret = targetMidi - activeStrings[sIdx].openMidi;
      if (fret >= 0 && fret <= maxFret) {
        candidates.push({
          stringIdx: sIdx,
          stringNumber: sIdx + 1,
          stringLabel: activeStrings[sIdx].label,
          fret,
          inZone: filterWindows ? isFretInWindows(fret, filterWindows) : true
        });
      }
    }

    if (!candidates.length) {
      return { primary: null, equivalents: [], all: [] };
    }

    const scoreCandidate = (cand) => {
      let score = 0;
      // 1. Strongly prefer locked Position / CAGED zone
      if (filterWindows && filterWindows.length) {
        score += cand.inZone ? 0 : 120;
      }
      // 2. Left-hand continuity relative to previous note
      if (prevPos && typeof prevPos.fret === 'number' && typeof prevPos.stringIdx === 'number') {
        const fretDist = (cand.fret === 0 || prevPos.fret === 0) ? 1.5 : Math.abs(cand.fret - prevPos.fret);
        const strDist = Math.abs(cand.stringIdx - prevPos.stringIdx);
        score += fretDist * 3.0 + strDist * 1.4;
      }
      // 3. Comfortable middle-fret tie-breaker (5..12 preferred when unlocked)
      const zoneCenter = (options.instrument === 'bass4' || options.instrument === 'bass5') ? 5.0 : 7.5;
      score += Math.abs(cand.fret - zoneCenter) * 0.35;
      if (cand.fret === 0 && (!filterWindows || !isFretInWindows(0, filterWindows))) {
        score += (options.instrument === 'bass4' || options.instrument === 'bass5') ? 1.5 : 3.5;
      }
      return score;
    };

    candidates.sort((a, b) => scoreCandidate(a) - scoreCandidate(b));
    const primary = Object.assign({}, candidates[0], { isPrimary: true });
    const equivalents = showAllEquivalents
      ? candidates.slice(1).map((c) => Object.assign({}, c, { isPrimary: false }))
      : [];

    return {
      primary,
      equivalents,
      all: candidates
    };
  }

  function classifyLiveNoteHarmony(midi, chord, songKey) {
    const m = Math.round(Number(midi));
    if (!Number.isFinite(m)) return null;
    const pc = ((m % 12) + 12) % 12;
    const octave = Math.floor(m / 12) - 1;
    const keyRoot = (songKey && songKey.root) || 'A';
    const isMinor = !songKey || songKey.mode !== 'major';
    const preferFlat = keyRoot.includes('b') || (['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'D', 'G', 'C'].includes(keyRoot) && isMinor);
    const noteName = Chords.pcToName(pc, preferFlat);
    const fullName = `${noteName}${octave}`;

    let role = 'outside';
    let roleLabel = '和弦外音';
    let color = '#9CA3AF';

    if (chord && chord.type === 'chord' && chord.scaleInfo) {
      const ct = (chord.scaleInfo.chordTones || []).find((t) => t.pc === pc);
      if (ct) {
        role = ct.role;
        if (role === 'R') {
          roleLabel = '根音 R';
          color = '#D94E43';
        } else if (role === '3') {
          roleLabel = '大三音 3';
          color = '#E59A3B';
        } else if (role === 'b3') {
          roleLabel = '小三音 b3';
          color = '#E59A3B';
        } else if (role === '5' || role === 'b5' || role === '#5') {
          roleLabel = `五音 ${role}`;
          color = '#C8BEB0';
        } else if (role === '7' || role === 'b7') {
          roleLabel = `七音 ${role}`;
          color = '#3EA89C';
        } else {
          roleLabel = `延伸音 ${role}`;
          color = '#3EA89C';
        }
        return { midi: m, pc, noteName, octave, fullName, role, roleLabel, color };
      }
      const scaleIntervals = chord.scaleInfo.primaryIntervals || [];
      const scaleRootPc = chord.scaleInfo.primaryRootPc || 0;
      const inScale = scaleIntervals.some((iv) => (scaleRootPc + iv) % 12 === pc);
      if (inScale) {
        role = 'scale';
        roleLabel = '音阶经过音';
        color = '#9EB6D4';
      }
    }

    return { midi: m, pc, noteName, octave, fullName, role, roleLabel, color };
  }

  // Fast DOM overlay updater: touches ONLY .fretboard-live-layer (no full-SVG rebuild!)
  function updateLivePitchOverlay(container, liveState) {
    if (!container) return false;
    let layer = null;
    if (typeof container.querySelector === 'function') {
      layer = container.querySelector('.fretboard-live-layer');
    } else if (container.liveLayer) {
      layer = container.liveLayer;
    }
    if (!layer) return false;

    if (!liveState || !liveState.positions || !liveState.positions.primary) {
      layer.innerHTML = '';
      return true;
    }

    const geom = (typeof container === 'object' && boardGeomCache.get(container)) || computeBoardGeometry();
    const { fretX, stringY, padLeft } = geom;
    const xForFret = (f) => (f === 0 ? padLeft - 14 : (fretX[f - 1] + fretX[f]) * 0.5);

    const primary = liveState.positions.primary;
    const eqs = Array.isArray(liveState.positions.equivalents) ? liveState.positions.equivalents : [];
    const harmony = liveState.harmony || { noteName: '', color: '#E59A3B' };
    const ringColor = harmony.color || '#E59A3B';
    const noteLabel = harmony.noteName || '';

    const parts = [];
    // Secondary equivalent positions (subtle dashed rings)
    if (liveState.showAllEquivalents !== false) {
      for (const eq of eqs) {
        const cx = xForFret(eq.fret);
        const cy = stringY[eq.stringIdx];
        if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
        parts.push(
          `<g class="live-eq-marker" data-string="${eq.stringNumber}" data-fret="${eq.fret}">` +
          `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="13.5" fill="none" stroke="${ringColor}" stroke-width="2" stroke-dasharray="3.5 2.5" opacity="0.72"/>` +
          `</g>`
        );
      }
    }

    // Primary active position (crisp pulsing halo + high-contrast filled badge)
    const px = xForFret(primary.fret);
    const py = stringY[primary.stringIdx];
    parts.push(
      `<g class="live-primary-marker" data-string="${primary.stringNumber}" data-fret="${primary.fret}">` +
      `<circle class="live-pulse-ring" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="18" fill="none" stroke="#F2EFE9" stroke-width="2.2" opacity="0.85"/>` +
      `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="13" fill="${ringColor}" stroke="#FFFFFF" stroke-width="2.6"/>` +
      `<text x="${px.toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="middle" font-size="${noteLabel.length > 1 ? '9.5' : '10.5'}" font-weight="800" fill="${ringColor === '#C8BEB0' || ringColor === '#E59A3B' || ringColor === '#3EA89C' || ringColor === '#9EB6D4' ? '#141517' : '#FFFFFF'}">${noteLabel}</text>` +
      `</g>`
    );

    layer.innerHTML = parts.join('');
    return true;
  }

  const FretboardAPI = {
    INSTRUMENT_STRINGS,
    STRING_OPEN_MIDI,
    POSITION_PRESETS,
    CAGED_SHAPES,
    getStringsForInstrument,
    getCagedFretWindows,
    resolveFretFilter,
    isFretInWindows,
    getActiveScaleForMode,
    renderFretboardSVG,
    resolveLiveNotePositions,
    classifyLiveNoteHarmony,
    updateLivePitchOverlay
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Fretboard = FretboardAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = FretboardAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
