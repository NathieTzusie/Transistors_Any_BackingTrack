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

  function renderFretboardSVG(container, opts) {
    if (!container) return;
    const chord = opts.chord || null;
    const songKey = opts.songKey || { root: 'A', mode: 'minor' };
    const scaleMode = opts.scaleMode || 'chord';

    const scaleData = getActiveScaleForMode(chord, songKey, scaleMode);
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
      parts.push(`<text x="${midX.toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="11" font-weight="${isMarked ? '700' : '400'}" fill="${isMarked ? '#D6B88D' : '#7D838F'}">${f}</text>`);
    }

    // Open nut label
    parts.push(`<text x="${padLeft - 14}" y="${height - 10}" text-anchor="middle" font-size="11" fill="#7D838F">0</text>`);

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

        const opacity = !role && !inScale ? '0' : '1';
        parts.push(`<g opacity="${opacity}">`);
        parts.push(`<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>`);
        parts.push(`<text x="${cx.toFixed(1)}" y="${(cy + 3.5).toFixed(1)}" text-anchor="middle" font-size="${noteLabel.length > 1 ? '9' : '10'}" font-weight="700" fill="${textColor}">${noteLabel}</text>`);
        parts.push(`</g>`);
      }
    }

    parts.push(`</svg>`);
    container.innerHTML = parts.join('');
    return scaleData;
  }

  const FretboardAPI = {
    getActiveScaleForMode,
    renderFretboardSVG
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Fretboard = FretboardAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = FretboardAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
