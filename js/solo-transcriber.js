(function (root) {
  'use strict';

  const PitchAnalyzerRef = (root.BackingTrack && root.BackingTrack.PitchAnalyzer)
    ? root.BackingTrack.PitchAnalyzer
    : (typeof require === 'function' ? (() => { try { return require('./pitch-analyzer.js'); } catch (_) { return null; } })() : null);

  // Standard string tunings high -> low
  const INSTRUMENT_TUNINGS = {
    guitar: [64, 59, 55, 50, 45, 40],
    bass4:  [43, 38, 33, 28],
    bass5:  [43, 38, 33, 28, 23]
  };
  const INSTRUMENT_LABELS = {
    guitar: ['e', 'B', 'G', 'D', 'A', 'E'],
    bass4:  ['G', 'D', 'A', 'E'],
    bass5:  ['G', 'D', 'A', 'E', 'B']
  };
  const STRING_TUNING = INSTRUMENT_TUNINGS.guitar;
  const STRING_LABELS = INSTRUMENT_LABELS.guitar;
  const MIN_GUITAR_MIDI = 40; // E2 (~82.4 Hz)
  const MAX_GUITAR_MIDI = 88; // E6 (~1318.5 Hz)
  const MAX_FRET = 22;

  function isBassInst(inst) {
    return inst === 'bass4' || inst === 'bass5';
  }

  function getTuningForInstrument(inst) {
    return INSTRUMENT_TUNINGS[inst] || INSTRUMENT_TUNINGS.guitar;
  }

  function getLabelsForInstrument(inst) {
    return INSTRUMENT_LABELS[inst] || INSTRUMENT_LABELS.guitar;
  }

  const SENSITIVITY_PRESETS = {
    low:    { id: 'low',    name: '低 (抗杂音)', rmsGateDb: -34, yinThreshold: 0.14, minNoteSec: 0.075, onsetDbJump: 5.5 },
    medium: { id: 'medium', name: '标准',        rmsGateDb: -42, yinThreshold: 0.18, minNoteSec: 0.055, onsetDbJump: 4.5 },
    high:   { id: 'high',   name: '高 (轻弹)',   rmsGateDb: -50, yinThreshold: 0.22, minNoteSec: 0.045, onsetDbJump: 3.5 }
  };

  const QUANTIZE_MODES = {
    off:     { id: 'off',     name: '原速 (不量化)', stepBeats: 0 },
    '8th':   { id: '8th',     name: '1/8 音符',      stepBeats: 0.5 },
    '16th':  { id: '16th',    name: '1/16 音符',     stepBeats: 0.25 },
    triplet: { id: 'triplet', name: '三连音 (1/8T)', stepBeats: 1 / 3 }
  };

  function freqToMidiFloat(freq) {
    if (!Number.isFinite(freq) || freq <= 0) return -1;
    return 69 + 12 * Math.log2(freq / 440);
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Lightweight 1st-order high-pass (~72Hz) + low-pass (~1550Hz) to isolate guitar fundamentals
  function preprocessGuitarDi(samples, sampleRate) {
    const n = samples ? samples.length : 0;
    if (!n) return new Float32Array(0);
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const out = new Float32Array(n);

    // High-pass ~72 Hz
    const hpRc = 1 / (2 * Math.PI * 72);
    const dt = 1 / sr;
    const hpAlpha = hpRc / (hpRc + dt);

    // Low-pass ~1550 Hz
    const lpRc = 1 / (2 * Math.PI * 1550);
    const lpAlpha = dt / (lpRc + dt);

    let prevIn = 0;
    let prevHp = 0;
    let prevLp = 0;
    for (let i = 0; i < n; i++) {
      const x = samples[i];
      const hp = hpAlpha * (prevHp + x - prevIn);
      prevIn = x;
      prevHp = hp;
      const lp = prevLp + lpAlpha * (hp - prevLp);
      prevLp = lp;
      out[i] = lp;
    }
    return out;
  }

  // YIN pitch detector on a single mono frame (restricted to guitar range E2..E6)
  function detectPitchYin(frame, sampleRate, yinThreshold) {
    const N = frame.length;
    const half = Math.floor(N / 2);
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const thresh = typeof yinThreshold === 'number' ? yinThreshold : 0.18;

    let sumSq = 0;
    for (let i = 0; i < N; i++) sumSq += frame[i] * frame[i];
    const rms = Math.sqrt(sumSq / Math.max(1, N));
    const rmsDb = rms > 1e-7 ? 20 * Math.log10(rms) : -120;

    // Lag bounds corresponding to E6 (~1350Hz) .. E2 (~78Hz)
    const minLag = Math.max(2, Math.floor(sr / 1380));
    const maxLag = Math.min(half - 1, Math.ceil(sr / 76));
    if (maxLag <= minLag) {
      return { freq: 0, midiFloat: -1, midi: -1, clarity: 0, rms, rmsDb };
    }

    const diff = new Float32Array(maxLag + 1);
    for (let tau = minLag; tau <= maxLag; tau++) {
      let s = 0;
      for (let j = 0; j < half; j++) {
        const d = frame[j] - frame[j + tau];
        s += d * d;
      }
      diff[tau] = s;
    }

    // Cumulative mean normalized difference (CMND)
    const cmnd = new Float32Array(maxLag + 1);
    cmnd[0] = 1;
    let runningSum = 0;
    for (let tau = 1; tau <= maxLag; tau++) {
      runningSum += diff[tau];
      if (tau < minLag) {
        cmnd[tau] = 1;
      } else {
        cmnd[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
      }
    }

    // Find first local minimum below threshold
    let bestTau = -1;
    for (let tau = minLag + 1; tau < maxLag; tau++) {
      if (cmnd[tau] < thresh) {
        while (tau + 1 < maxLag && cmnd[tau + 1] <= cmnd[tau]) {
          tau++;
        }
        bestTau = tau;
        break;
      }
    }

    // Fallback: global minimum if still reasonably periodic
    if (bestTau < 0) {
      let minVal = 1;
      let minIdx = -1;
      for (let tau = minLag; tau <= maxLag; tau++) {
        if (cmnd[tau] < minVal) {
          minVal = cmnd[tau];
          minIdx = tau;
        }
      }
      if (minIdx > 0 && minVal < Math.min(0.32, thresh + 0.08)) {
        bestTau = minIdx;
      }
    }

    if (bestTau < 0) {
      return { freq: 0, midiFloat: -1, midi: -1, clarity: 0, rms, rmsDb };
    }

    // Parabolic interpolation around bestTau
    let refinedTau = bestTau;
    if (bestTau > minLag && bestTau < maxLag) {
      const s0 = cmnd[bestTau - 1];
      const s1 = cmnd[bestTau];
      const s2 = cmnd[bestTau + 1];
      const denom = 2 * s1 - s2 - s0;
      if (Math.abs(denom) > 1e-9) {
        refinedTau = bestTau + (s2 - s0) / (2 * denom);
      }
    }

    const freq = sr / refinedTau;
    const midiFloat = freqToMidiFloat(freq);
    const midi = Math.round(midiFloat);
    const clarity = Math.max(0, Math.min(1, 1 - cmnd[bestTau]));
    if (midi < MIN_GUITAR_MIDI || midi > MAX_GUITAR_MIDI) {
      return { freq: 0, midiFloat: -1, midi: -1, clarity: 0, rms, rmsDb };
    }
    return { freq, midiFloat, midi, clarity, rms, rmsDb };
  }

  function median3(a, b, c) {
    if ((a >= b && a <= c) || (a <= b && a >= c)) return a;
    if ((b >= a && b <= c) || (b <= a && b >= c)) return b;
    return c;
  }

  // Transcribe mono Dry DI Float32Array into raw monophonic note events
  function transcribeDiToNotes(diChannel, sampleRate, options) {
    const opts = options || {};
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const sens = SENSITIVITY_PRESETS[opts.sensitivity] || SENSITIVITY_PRESETS.medium;
    const instrument = opts.instrument || 'guitar';
    const isBass = isBassInst(instrument);
    const frameSize = isBass ? 4096 : 2048;
    const hopSize = isBass ? 1024 : 512;

    if (!diChannel || diChannel.length < frameSize) return [];

    const filtered = isBass ? diChannel : preprocessGuitarDi(diChannel, sr);
    const frames = [];
    const sliceBuf = new Float32Array(frameSize);

    for (let pos = 0; pos + frameSize <= filtered.length; pos += hopSize) {
      // Compute raw RMS from unfiltered DI for accurate attack/velocity dynamics
      let rawSq = 0;
      for (let i = 0; i < frameSize; i++) {
        const s = diChannel[pos + i];
        rawSq += s * s;
        sliceBuf[i] = filtered[pos + i];
      }
      const rawRms = Math.sqrt(rawSq / frameSize);
      const rawDb = rawRms > 1e-7 ? 20 * Math.log10(rawRms) : -120;

      if (rawDb < sens.rmsGateDb) {
        frames.push({ timeSec: pos / sr, midiFloat: -1, midi: -1, clarity: 0, rms: rawRms, rmsDb: rawDb });
        continue;
      }

      let res;
      if (isBass && PitchAnalyzerRef) {
        res = PitchAnalyzerRef.detectPitchYinRealtime(sliceBuf, sr, {
          instrument,
          rmsGateDb: sens.rmsGateDb,
          yinThreshold: sens.yinThreshold,
          minClarity: 0.65
        });
      } else {
        res = detectPitchYin(sliceBuf, sr, sens.yinThreshold);
      }
      frames.push({
        timeSec: pos / sr,
        midiFloat: res.midiFloat,
        midi: res.midi,
        clarity: res.clarity,
        rms: rawRms,
        rmsDb: rawDb
      });
    }

    if (!frames.length) return [];

    // 3-frame median smoothing to suppress single-frame octave glitches
    const smoothedMidi = frames.map((f, idx) => {
      if (f.midi < 0) return -1;
      const prev = idx > 0 ? frames[idx - 1].midi : f.midi;
      const next = idx + 1 < frames.length ? frames[idx + 1].midi : f.midi;
      if (prev < 0 && next < 0) return -1;
      if (prev < 0) return f.midi === next ? f.midi : -1;
      if (next < 0) return f.midi === prev ? f.midi : -1;
      return median3(prev, f.midi, next);
    });

    const notes = [];
    let active = null;
    const hopSec = hopSize / sr;

    const finalizeNote = (endSec) => {
      if (!active) return;
      const dur = Math.max(0, endSec - active.startSec);
      if (dur >= sens.minNoteSec) {
        const peakDb = active.peakDb;
        const velNorm = Math.max(0.28, Math.min(0.98, (peakDb + 46) / 36));
        const midiVel = Math.max(36, Math.min(124, Math.round(velNorm * 127)));
        const bendSemi = Math.max(0, active.maxMidiFloat - active.baseMidi);
        const isBend = bendSemi >= 0.75 && bendSemi <= 2.6;
        notes.push({
          midi: active.baseMidi,
          startSec: Math.round(active.startSec * 1000) / 1000,
          durationSec: Math.round(dur * 1000) / 1000,
          velocity: midiVel,
          velocityNorm: Math.round(velNorm * 100) / 100,
          isBend,
          bendSemitones: isBend ? Math.round(bendSemi * 10) / 10 : 0
        });
      }
      active = null;
    };

    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const m = smoothedMidi[i];
      const prevDb = i > 0 ? frames[i - 1].rmsDb : -120;
      const isReattack = (f.rmsDb - prevDb) >= sens.onsetDbJump && f.rmsDb > (sens.rmsGateDb + 6);

      if (m < 0) {
        if (active) finalizeNote(f.timeSec);
        continue;
      }

      if (!active) {
        active = {
          baseMidi: m,
          maxMidiFloat: f.midiFloat > 0 ? f.midiFloat : m,
          startSec: f.timeSec,
          peakDb: f.rmsDb,
          lastFrameIdx: i
        };
        continue;
      }

      const semitoneDiff = Math.abs(m - active.baseMidi);
      // Allow smooth upward bend without splitting into a separate note when no re-attack occurs
      const isSmoothBendUp = !isReattack && (m > active.baseMidi && m <= active.baseMidi + 2) && (f.rmsDb <= active.peakDb + 2.5);

      if (isReattack || (semitoneDiff >= 1 && !isSmoothBendUp)) {
        finalizeNote(f.timeSec);
        active = {
          baseMidi: m,
          maxMidiFloat: f.midiFloat > 0 ? f.midiFloat : m,
          startSec: f.timeSec,
          peakDb: f.rmsDb,
          lastFrameIdx: i
        };
      } else {
        if (f.rmsDb > active.peakDb) active.peakDb = f.rmsDb;
        if (f.midiFloat > active.maxMidiFloat) active.maxMidiFloat = f.midiFloat;
        active.lastFrameIdx = i;
      }
    }

    if (active) {
      finalizeNote(frames[frames.length - 1].timeSec + hopSec);
    }

    return notes;
  }

  // Convert note times to beats & apply optional grid quantization
  function quantizeNotes(notes, bpm, quantizeMode) {
    const safeBpm = Math.max(40, Math.min(240, Number(bpm) || 108));
    const secPerBeat = 60 / safeBpm;
    const qDef = QUANTIZE_MODES[quantizeMode] || QUANTIZE_MODES['16th'];
    const step = qDef.stepBeats;

    const out = (notes || []).map((n) => {
      let startBeats = n.startSec / secPerBeat;
      let durationBeats = Math.max(0.125, n.durationSec / secPerBeat);

      if (step > 0) {
        startBeats = Math.round(startBeats / step) * step;
        durationBeats = Math.max(step, Math.round(durationBeats / step) * step);
      }

      return Object.assign({}, n, {
        startBeats: Math.round(startBeats * 1000) / 1000,
        durationBeats: Math.round(durationBeats * 1000) / 1000
      });
    });

    // Prevent overlapping monophonic notes after quantization
    for (let i = 0; i + 1 < out.length; i++) {
      const cur = out[i];
      const next = out[i + 1];
      if (next.startBeats <= cur.startBeats) {
        next.startBeats = Math.round((cur.startBeats + (step > 0 ? step : 0.125)) * 1000) / 1000;
      }
      if (cur.startBeats + cur.durationBeats > next.startBeats) {
        cur.durationBeats = Math.max(step > 0 ? step : 0.125, Math.round((next.startBeats - cur.startBeats) * 1000) / 1000);
      }
    }
    return out;
  }

  // Return all playable { stringIdx, fret (0..22) } candidates for a MIDI pitch
  function getPlayablePositions(midi, instrument) {
    const tuning = getTuningForInstrument(instrument);
    const list = [];
    for (let s = 0; s < tuning.length; s++) {
      const fret = midi - tuning[s];
      if (fret >= 0 && fret <= MAX_FRET) {
        list.push({ stringIdx: s, fret });
      }
    }
    return list;
  }

  // Dynamic Programming (Viterbi) fingering optimizer honoring preferred fret zone & instrument
  function mapNotesToGuitarTab(notes, options) {
    if (!Array.isArray(notes) || !notes.length) return [];
    const opts = options || {};
    const instrument = opts.instrument || 'guitar';
    const isBass = isBassInst(instrument);
    const tuning = getTuningForInstrument(instrument);
    const minMidi = tuning[tuning.length - 1];
    const maxMidi = tuning[0] + MAX_FRET;
    const zone = opts.preferredZone && typeof opts.preferredZone.minFret === 'number' && typeof opts.preferredZone.maxFret === 'number'
      ? opts.preferredZone
      : (isBass ? { minFret: 0, maxFret: 7 } : { minFret: 5, maxFret: 12 });
    const zoneCenter = (zone.minFret + zone.maxFret) / 2;

    const candidatesPerNote = notes.map((n) => {
      const cands = getPlayablePositions(n.midi, instrument);
      if (cands.length) return cands;
      const clamped = Math.max(minMidi, Math.min(maxMidi, n.midi));
      return getPlayablePositions(clamped, instrument);
    });

    const nodeCost = (pos) => {
      let c = 0;
      if (pos.fret < zone.minFret) c += (zone.minFret - pos.fret) * 2.2;
      else if (pos.fret > zone.maxFret) c += (pos.fret - zone.maxFret) * 2.2;
      else c += Math.abs(pos.fret - zoneCenter) * 0.25;
      // Slight preference against extreme high frets (>17) or open strings when inside a closed box
      if (pos.fret === 0 && zone.minFret > 0) c += 1.6;
      if (pos.fret > 17) c += (pos.fret - 17) * 0.6;
      return c;
    };

    const transCost = (a, b) => {
      const fretJump = (a.fret === 0 || b.fret === 0) ? 1.0 : Math.abs(b.fret - a.fret);
      const strJump = Math.abs(b.stringIdx - a.stringIdx);
      let cost = fretJump * 1.15 + strJump * 0.7;
      if (fretJump > 4) cost += (fretJump - 4) * 1.8;
      return cost;
    };

    const N = notes.length;
    const dp = new Array(N);
    const parent = new Array(N);

    dp[0] = candidatesPerNote[0].map((p) => nodeCost(p));
    parent[0] = candidatesPerNote[0].map(() => -1);

    for (let i = 1; i < N; i++) {
      const curCands = candidatesPerNote[i];
      const prevCands = candidatesPerNote[i - 1];
      dp[i] = new Array(curCands.length).fill(Infinity);
      parent[i] = new Array(curCands.length).fill(0);

      for (let c = 0; c < curCands.length; c++) {
        const base = nodeCost(curCands[c]);
        for (let p = 0; p < prevCands.length; p++) {
          const total = dp[i - 1][p] + transCost(prevCands[p], curCands[c]) + base;
          if (total < dp[i][c]) {
            dp[i][c] = total;
            parent[i][c] = p;
          }
        }
      }
    }

    // Backtrack optimal path
    let bestLast = 0;
    for (let c = 1; c < dp[N - 1].length; c++) {
      if (dp[N - 1][c] < dp[N - 1][bestLast]) bestLast = c;
    }
    const chosen = new Array(N);
    let idx = bestLast;
    for (let i = N - 1; i >= 0; i--) {
      chosen[i] = candidatesPerNote[i][idx];
      idx = parent[i][idx];
    }

    return notes.map((n, i) => Object.assign({}, n, {
      stringIdx: chosen[i].stringIdx,
      stringNumber: chosen[i].stringIdx + 1,
      fret: chosen[i].fret
    }));
  }

  // Classify each transcribed note's harmonic color against the active chord/scale
  function annotateHarmonicRoles(tabNotes, options, Chords) {
    const opts = options || {};
    const beatsPerBar = opts.beatsPerBar || 4;
    const songKey = opts.songKey || { root: 'A', mode: 'minor' };
    const barChords = Array.isArray(opts.barChords) ? opts.barChords : [];

    return (tabNotes || []).map((n) => {
      const barIdx = Math.max(0, Math.floor((n.startBeats || 0) / beatsPerBar));
      const beatInBar = Math.max(0, Math.floor((n.startBeats || 0) - barIdx * beatsPerBar));
      const chordSym = barChords.length
        ? (barChords[barIdx % barChords.length] && barChords[barIdx % barChords.length][beatInBar]) || (barChords[barIdx % barChords.length] && barChords[barIdx % barChords.length][0]) || ''
        : '';

      let role = 'scale';
      let noteName = Chords ? Chords.pcToName(n.midi % 12, Chords.keyPrefersFlat(songKey)) : '';
      if (Chords && chordSym && chordSym !== 'NC') {
        const parsed = Chords.parseChord(chordSym, songKey);
        if (parsed.valid && parsed.type === 'chord') {
          const rel = ((n.midi % 12) - parsed.rootPc + 12) % 12;
          if (rel === 0) role = 'root';
          else if (rel === 3 || rel === 4) role = 'third';
          else if (rel === 7) role = 'fifth';
          else if (rel === 10 || rel === 11) role = 'seventh';
          else if (parsed.scaleInfo && Array.isArray(parsed.scaleInfo.scalePcs) && parsed.scaleInfo.scalePcs.includes(n.midi % 12)) {
            role = 'scale';
          } else {
            role = 'passing';
          }
        }
      }

      return Object.assign({}, n, {
        barIndex: barIdx,
        beatInBar,
        chordSymbol: chordSym,
        noteName,
        harmonicRole: role
      });
    });
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Build 4/5/6-line ASCII TAB & color-coded HTML TAB grouped by bars
  function buildTabRepresentation(annotatedNotes, options) {
    const opts = options || {};
    const instrument = opts.instrument || 'guitar';
    const labels = getLabelsForInstrument(instrument);
    const numStrings = labels.length;
    const beatsPerBar = opts.beatsPerBar || 4;
    const barChords = Array.isArray(opts.barChords) ? opts.barChords : [];
    const quantizeMode = opts.quantizeMode || '16th';
    const slotsPerBeat = quantizeMode === '8th' ? 2 : (quantizeMode === 'triplet' ? 3 : 4);
    const slotsPerBar = beatsPerBar * slotsPerBeat;
    const cellWidth = 3; // e.g., "-7-" or "12-" or "7b-"

    let maxBar = 0;
    (annotatedNotes || []).forEach((n) => {
      const b = Math.floor(((n.startBeats || 0) + 0.001) / beatsPerBar);
      if (b > maxBar) maxBar = b;
    });
    const totalBars = Math.max(1, maxBar + 1);

    // Group notes by bar & slot
    const bars = [];
    for (let b = 0; b < totalBars; b++) {
      const chordSym = barChords.length
        ? ((barChords[b % barChords.length] && barChords[b % barChords.length][0]) || '')
        : '';
      const grid = Array.from({ length: numStrings }, () => new Array(slotsPerBar).fill(null));
      bars.push({ barIndex: b, chordSymbol: chordSym, grid });
    }

    (annotatedNotes || []).forEach((n) => {
      const b = Math.floor(((n.startBeats || 0) + 0.001) / beatsPerBar);
      if (b < 0 || b >= totalBars) return;
      const beatOff = (n.startBeats || 0) - b * beatsPerBar;
      const slot = Math.max(0, Math.min(slotsPerBar - 1, Math.round(beatOff * slotsPerBeat)));
      if (n.stringIdx >= 0 && n.stringIdx < numStrings && !bars[b].grid[n.stringIdx][slot]) {
        bars[b].grid[n.stringIdx][slot] = n;
      }
    });

    const barsPerLine = beatsPerBar === 6 ? 2 : 4;
    const asciiSystems = [];
    const htmlSystems = [];

    for (let start = 0; start < totalBars; start += barsPerLine) {
      const slice = bars.slice(start, start + barsPerLine);
      const chordHeaderAscii = ['  '];
      const chordHeaderHtml = ['<span class="tab-str-lbl">  </span>'];
      const lineAscii = labels.map((lbl) => `${lbl}|`);
      const lineHtml = labels.map((lbl) => `<span class="tab-str-lbl">${lbl}|</span>`);

      slice.forEach((bar) => {
        const barCharLen = slotsPerBar * cellWidth;
        const headerTag = `M${bar.barIndex + 1}${bar.chordSymbol ? ' ' + bar.chordSymbol : ''}`;
        chordHeaderAscii.push(headerTag.padEnd(barCharLen + 1, ' '));
        chordHeaderHtml.push(
          `<span class="tab-bar-hdr" style="width:${barCharLen + 1}ch">${escapeHtml(headerTag)}</span>`
        );

        for (let s = 0; s < numStrings; s++) {
          let rowAscii = '';
          let rowHtml = '';
          for (let sl = 0; sl < slotsPerBar; sl++) {
            const note = bar.grid[s][sl];
            if (!note) {
              rowAscii += '---';
              rowHtml += '<span class="tab-dash">---</span>';
            } else {
              const rawTok = String(note.fret) + (note.isBend ? 'b' : '');
              const padded = rawTok.length === 1
                ? `-${rawTok}-`
                : (rawTok.length === 2 ? `${rawTok}-` : rawTok.slice(0, 3));
              rowAscii += padded;
              const roleCls = `tab-note role-${note.harmonicRole || 'scale'}`;
              const title = `${note.noteName || ''} (弦${note.stringNumber} 品${note.fret}${note.isBend ? ' 推弦' : ''})`;
              rowHtml += `<span class="${roleCls}" title="${escapeHtml(title)}">${escapeHtml(padded)}</span>`;
            }
          }
          lineAscii[s] += rowAscii + '|';
          lineHtml[s] += rowHtml + '<span class="tab-barline">|</span>';
        }
      });

      asciiSystems.push([chordHeaderAscii.join(''), ...lineAscii].join('\n'));
      htmlSystems.push(
        `<div class="tab-system">` +
          `<div class="tab-chord-row">${chordHeaderHtml.join('')}</div>` +
          lineHtml.map((row) => `<div class="tab-string-row">${row}</div>`).join('') +
        `</div>`
      );
    }

    return {
      totalBars,
      noteCount: (annotatedNotes || []).length,
      ascii: asciiSystems.join('\n\n'),
      html: htmlSystems.join('')
    };
  }

  // End-to-end helper: Take -> quantized notes -> DP TAB -> ASCII + HTML
  function transcribeTake(take, options, Chords) {
    if (!take || !take.diChannel || !take.diChannel.length) {
      return {
        notes: [],
        tabNotes: [],
        totalBars: 0,
        noteCount: 0,
        ascii: '',
        html: '<div class="tab-empty">未检测到有效干声音符，请确认已弹奏或调高灵敏度。</div>'
      };
    }
    const opts = options || {};
    const instrument = opts.instrument || take.instrumentMode || 'guitar';
    const bpm = Number(opts.bpm || take.bpm || 108);
    const beatsPerBar = Number(opts.beatsPerBar || take.beatsPerBar || 4);
    const songKey = opts.songKey || take.songKey || { root: 'A', mode: 'minor' };
    const quantizeMode = opts.quantizeMode || '16th';
    const sensitivity = opts.sensitivity || 'medium';

    const rawNotes = transcribeDiToNotes(take.diChannel, take.sampleRate || 48000, { sensitivity, instrument });
    const quantized = quantizeNotes(rawNotes, bpm, quantizeMode);
    const mapped = mapNotesToGuitarTab(quantized, { preferredZone: opts.preferredZone, instrument });
    const annotated = annotateHarmonicRoles(mapped, {
      beatsPerBar,
      songKey,
      barChords: opts.barChords || take.barChords || []
    }, Chords);
    const tab = buildTabRepresentation(annotated, {
      beatsPerBar,
      barChords: opts.barChords || take.barChords || [],
      quantizeMode,
      instrument
    });

    return {
      instrument,
      bpm,
      beatsPerBar,
      songKey,
      quantizeMode,
      sensitivity,
      notes: quantized,
      tabNotes: annotated,
      totalBars: tab.totalBars,
      noteCount: tab.noteCount,
      ascii: tab.ascii,
      html: tab.noteCount
        ? tab.html
        : '<div class="tab-empty">未检测到清晰单音，可尝试将「灵敏度」调至「高 (轻弹)」或提高声卡输入增益。</div>'
    };
  }

  const SoloTranscriberAPI = {
    INSTRUMENT_TUNINGS,
    INSTRUMENT_LABELS,
    STRING_TUNING,
    STRING_LABELS,
    SENSITIVITY_PRESETS,
    QUANTIZE_MODES,
    freqToMidiFloat,
    midiToFreq,
    preprocessGuitarDi,
    detectPitchYin,
    transcribeDiToNotes,
    quantizeNotes,
    getPlayablePositions,
    mapNotesToGuitarTab,
    annotateHarmonicRoles,
    buildTabRepresentation,
    transcribeTake
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.SoloTranscriber = SoloTranscriberAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SoloTranscriberAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
