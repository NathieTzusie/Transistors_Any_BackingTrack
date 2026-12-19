(function (root) {
  'use strict';

  const Chords = root.BackingTrack ? root.BackingTrack.Chords : require('./chords.js');

  // Top-to-bottom string display: high e -> low E
  const STRINGS = [
    { label: 'e', openPc: 4, gauge: 1.1 },
    { label: 'B', openPc: 11, gauge: 1.3 },
    { label: 'G', openPc: 7, gauge: 1.6 },
    { label: 'D', openPc: 2, gauge: 2.0 },
    { label: 'A', openPc: 9, gauge: 2.4 },
    { label: 'E', openPc: 4, gauge: 2.8 }
  ];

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

    const scaleData = getActiveScaleForMode(chord, songKey, scaleMode);
    const filter = resolveFretFilter(options);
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
    const height = 216;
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

    const stringSpacing = boardH / (STRINGS.length - 1);
    const stringY = STRINGS.map((_, idx) => padTop + idx * stringSpacing);

    const parts = [];
    parts.push(`<svg class="fretboard-svg" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="电吉他指板音阶视图">`);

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
    STRINGS.forEach((str, sIdx) => {
      const y = stringY[sIdx];
      parts.push(`<text x="16" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="600" fill="#9CA3AF">${str.label}</text>`);
      parts.push(`<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${padLeft + boardW}" y2="${y.toFixed(1)}" stroke="#9E9385" stroke-width="${str.gauge}" opacity="0.72"/>`);
    });

    // Note markers across strings and frets 0..15
    for (let sIdx = 0; sIdx < STRINGS.length; sIdx++) {
      const str = STRINGS[sIdx];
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
        let radius = 9.5;

        if (role === 'R') {
          fill = '#D94E43';
          stroke = '#F6B8B3';
          strokeW = 1.8;
          textColor = '#FFFFFF';
          radius = 10.8;
        } else if (role === '3' || role === 'b3') {
          fill = '#E59A3B';
          stroke = '#FCE0B6';
          strokeW = 1.6;
          textColor = '#181410';
          radius = 10.2;
        } else if (role === '5' || role === 'b5' || role === '#5' || role === '6') {
          fill = '#C8BEB0';
          stroke = '#EFEAE2';
          strokeW = 1.4;
          textColor = '#181614';
          radius = 9.8;
        } else if (role === '7' || role === 'b7' || role === '9' || role === 'b9' || role === '#9' || role === '2' || role === '4' || role === 'Ext') {
          fill = '#3EA89C';
          stroke = '#AEE7DF';
          strokeW = 1.5;
          textColor = '#0D1E1C';
          radius = 9.8;
        }

        const inZone = !filter.active || isFretInWindows(f, filter.windows);
        const opacity = inZone ? '1' : '0.14';
        parts.push(`<g class="fret-note-marker" data-fret="${f}" data-in-zone="${inZone}" opacity="${opacity}">`);
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>`);
        parts.push(`<text x="${cx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" font-size="${noteLabel.length > 1 ? '9' : '10'}" font-weight="700" fill="${textColor}">${noteLabel}</text>`);
        parts.push(`</g>`);
      }
    }

    parts.push(`</svg>`);
    container.innerHTML = parts.join('');
    return Object.assign({}, scaleData, { filter });
  }

  const FretboardAPI = {
    POSITION_PRESETS,
    CAGED_SHAPES,
    getCagedFretWindows,
    resolveFretFilter,
    isFretInWindows,
    getActiveScaleForMode,
    renderFretboardSVG
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Fretboard = FretboardAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = FretboardAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
