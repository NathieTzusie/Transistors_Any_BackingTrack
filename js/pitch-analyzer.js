(function (root) {
  'use strict';

  const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  const CAPTURE_PROFILES = {
    di: {
      id: 'di',
      label: '电吉他 DI (声卡直连)',
      shortLabel: '电吉他 DI',
      rmsGateDb: -54,
      yinThreshold: 0.16,
      minClarity: 0.72,
      onsetDbJump: 4.5,
      hpHz: 62,
      lpHz: 1650
    },
    mic: {
      id: 'mic',
      label: '木吉他 / 麦克风 (含声卡接麦)',
      shortLabel: '木吉他 Mic',
      rmsGateDb: -44,
      yinThreshold: 0.19,
      minClarity: 0.68,
      onsetDbJump: 5.5,
      hpHz: 68,
      lpHz: 2200
    }
  };

  const INSTRUMENT_PROFILES = {
    guitar: { id: 'guitar', label: '电吉他 (6弦)', minHz: 60, maxHz: 1400, hpHz: 62, lpHz: 1650, decimate: 1 },
    bass4:  { id: 'bass4',  label: '4弦贝斯 (EADG)', minHz: 34, maxHz: 480, hpHz: 28, lpHz: 750, decimate: 4 },
    bass5:  { id: 'bass5',  label: '5弦贝斯 (BEADG)', minHz: 26, maxHz: 480, hpHz: 22, lpHz: 750, decimate: 4 }
  };

  const DEFAULT_PROFILE_ID = 'di';
  const MIN_DETECT_HZ = 60;   // Covers Drop B / Drop C / Drop D easily
  const MAX_DETECT_HZ = 1400; // Covers E6 (~1318.5 Hz)

  function isBassInstrument(instrumentId) {
    return instrumentId === 'bass4' || instrumentId === 'bass5';
  }

  function getInstrumentProfile(instrumentId) {
    return INSTRUMENT_PROFILES[instrumentId] || INSTRUMENT_PROFILES.guitar;
  }

  function getCaptureProfile(profileId) {
    return CAPTURE_PROFILES[profileId] || CAPTURE_PROFILES[DEFAULT_PROFILE_ID];
  }

  function freqToMidiFloat(freq, a4Hz) {
    const ref = Number(a4Hz) > 200 ? Number(a4Hz) : 440;
    if (!Number.isFinite(freq) || freq <= 0) return -1;
    return 69 + 12 * Math.log2(freq / ref);
  }

  function midiToFreq(midi, a4Hz) {
    const ref = Number(a4Hz) > 200 ? Number(a4Hz) : 440;
    return ref * Math.pow(2, (Number(midi) - 69) / 12);
  }

  function midiToNoteInfo(midiFloat, opts) {
    const options = opts || {};
    const a4Hz = Number(options.a4Hz) > 200 ? Number(options.a4Hz) : 440;
    const preferFlat = Boolean(options.preferFlat);
    if (!Number.isFinite(midiFloat) || midiFloat < 0) {
      return null;
    }
    const midi = Math.round(midiFloat);
    const cents = Math.round((midiFloat - midi) * 1000) / 10;
    const pc = ((midi % 12) + 12) % 12;
    const noteName = (preferFlat ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP)[pc];
    const octave = Math.floor(midi / 12) - 1;
    return {
      midi,
      pitchClass: pc,
      noteName,
      octave,
      fullName: `${noteName}${octave}`,
      cents,
      freq: midiToFreq(midiFloat, a4Hz),
      targetFreq: midiToFreq(midi, a4Hz)
    };
  }

  // Lightweight 1st-order band-pass filter tuned for guitar fundamentals
  function preprocessFrame(frame, sampleRate, profileOrId) {
    const n = frame ? frame.length : 0;
    if (!n) return new Float32Array(0);
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const profile = (profileOrId && typeof profileOrId === 'object')
      ? profileOrId
      : getCaptureProfile(profileOrId);
    const hpHz = profile.hpHz || 62;
    const lpHz = profile.lpHz || 1650;
    const dt = 1 / sr;

    const hpRc = 1 / (2 * Math.PI * hpHz);
    const hpAlpha = hpRc / (hpRc + dt);
    const lpRc = 1 / (2 * Math.PI * lpHz);
    const lpAlpha = dt / (lpRc + dt);

    const out = new Float32Array(n);
    let prevIn = 0;
    let prevHp = 0;
    let prevLp = 0;
    for (let i = 0; i < n; i++) {
      const x = frame[i];
      const hp = hpAlpha * (prevHp + x - prevIn);
      prevIn = x;
      prevHp = hp;
      const lp = prevLp + lpAlpha * (hp - prevLp);
      prevLp = lp;
      out[i] = lp;
    }
    return out;
  }

  // Anti-aliased 2-pass low-pass + high-pass filter followed by boxcar stride decimation
  // Enables accurate low-B0 (30.87Hz) and low-E1 (41.2Hz) bass detection at low CPU cost
  function decimateLowPassFrame(frame, sampleRate, factor, lpHz, hpHz) {
    const f = Math.max(1, Math.floor(Number(factor) || 1));
    const n = frame ? frame.length : 0;
    if (!n) return new Float32Array(0);
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const dt = 1 / sr;
    const lpRc = 1 / (2 * Math.PI * (lpHz || 750));
    const lpA = dt / (lpRc + dt);
    const hpRc = 1 / (2 * Math.PI * (hpHz || 24));
    const hpA = hpRc / (hpRc + dt);

    const filtered = new Float32Array(n);
    let lp1 = 0;
    let lp2 = 0;
    let prevIn = 0;
    let hp = 0;
    for (let i = 0; i < n; i++) {
      const x = frame[i];
      hp = hpA * (hp + x - prevIn);
      prevIn = x;
      lp1 += lpA * (hp - lp1);
      lp2 += lpA * (lp1 - lp2);
      filtered[i] = lp2;
    }

    if (f <= 1) return filtered;
    const outLen = Math.floor(n / f);
    const out = new Float32Array(outLen);
    const inv = 1 / f;
    for (let i = 0; i < outLen; i++) {
      let sum = 0;
      const base = i * f;
      for (let k = 0; k < f; k++) sum += filtered[base + k];
      out[i] = sum * inv;
    }
    return out;
  }

  // Real-time YIN pitch detector supporting 4096-pt guitar and 8192-pt decimated bass frames
  function detectPitchYinRealtime(frame, sampleRate, opts) {
    const options = opts || {};
    const profile = options.profile
      ? getCaptureProfile(options.profile)
      : CAPTURE_PROFILES[DEFAULT_PROFILE_ID];
    const instId = options.instrument || 'guitar';
    const isBass = isBassInstrument(instId);
    const instProf = getInstrumentProfile(instId);
    const srRaw = Math.max(8000, Number(sampleRate) || 48000);
    const a4Hz = Number(options.a4Hz) > 200 ? Number(options.a4Hz) : 440;
    const rmsGateDb = typeof options.rmsGateDb === 'number' ? options.rmsGateDb : profile.rmsGateDb;
    const yinThreshold = typeof options.yinThreshold === 'number' ? options.yinThreshold : profile.yinThreshold;
    const minClarity = typeof options.minClarity === 'number' ? options.minClarity : profile.minClarity;
    const minHz = typeof options.minHz === 'number' ? options.minHz : instProf.minHz;
    const maxHz = typeof options.maxHz === 'number' ? options.maxHz : instProf.maxHz;

    const rawLen = frame ? frame.length : 0;
    if (rawLen < 512) {
      return { detected: false, freq: 0, midiFloat: -1, midi: -1, cents: 0, clarity: 0, rms: 0, rmsDb: -120 };
    }

    // Measure raw RMS before filtering for faithful gating
    let rawSumSq = 0;
    for (let i = 0; i < rawLen; i++) {
      const v = frame[i];
      rawSumSq += v * v;
    }
    const rms = Math.sqrt(rawSumSq / rawLen);
    const rmsDb = rms > 1e-7 ? 20 * Math.log10(rms) : -120;
    if (rmsDb < rmsGateDb) {
      return { detected: false, freq: 0, midiFloat: -1, midi: -1, cents: 0, clarity: 0, rms, rmsDb };
    }

    let proc;
    let sr = srRaw;
    let N = rawLen;
    let startOff = 0;

    if (isBass && !options.skipPreprocess) {
      // Decimate 4x (e.g. 48kHz -> 12kHz) for sharp, cheap B0 (30.87Hz) / E1 (41.2Hz) YIN resolution
      const decFactor = srRaw >= 24000 ? instProf.decimate : 1;
      sr = srRaw / decFactor;
      if (rawLen / decFactor >= 1500) {
        proc = decimateLowPassFrame(frame, srRaw, decFactor, instProf.lpHz, instProf.hpHz);
        N = proc.length;
        startOff = Math.min(Math.floor(N * 0.22), Math.ceil(sr * 0.032));
      } else {
        // Short buffer fallback: boxcar decimate + DC mean subtraction (preserves full lag window)
        const outLen = Math.floor(rawLen / decFactor);
        proc = new Float32Array(outLen);
        const inv = 1 / decFactor;
        let mean = 0;
        for (let i = 0; i < outLen; i++) {
          let sum = 0;
          const base = i * decFactor;
          for (let k = 0; k < decFactor; k++) sum += frame[base + k];
          proc[i] = sum * inv;
          mean += proc[i];
        }
        mean /= Math.max(1, outLen);
        for (let i = 0; i < outLen; i++) proc[i] -= mean;
        N = outLen;
        startOff = 0;
      }
    } else if (options.skipPreprocess) {
      proc = frame;
    } else if (rawLen >= 3072) {
      proc = preprocessFrame(frame, srRaw, profile);
      startOff = Math.min(Math.floor(rawLen * 0.24), Math.ceil(srRaw * 0.020));
    } else {
      let mean = 0;
      for (let i = 0; i < rawLen; i++) mean += frame[i];
      mean /= rawLen;
      proc = new Float32Array(rawLen);
      for (let i = 0; i < rawLen; i++) proc[i] = frame[i] - mean;
    }

    const avail = N - startOff;
    const maxLagCap = Math.min(Math.floor(avail / 2) - 1, Math.ceil(sr / minHz));
    const minLag = Math.max(2, Math.floor(sr / maxHz));
    const maxLag = maxLagCap;
    const minWinSec = isBass ? 0.068 : 0.032;
    const winLen = Math.min(avail - maxLag - 1, Math.max(Math.floor(avail / 2), Math.ceil(sr * minWinSec)));

    if (maxLag <= minLag || winLen < 128) {
      return { detected: false, freq: 0, midiFloat: -1, midi: -1, cents: 0, clarity: 0, rms, rmsDb };
    }

    // Compute difference function d(tau)
    const diff = new Float32Array(maxLag + 1);
    for (let tau = 1; tau <= maxLag; tau++) {
      let s = 0;
      for (let j = 0; j < winLen; j++) {
        const idx = startOff + j;
        const d = proc[idx] - proc[idx + tau];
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
      cmnd[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
    }

    // First local minimum below threshold
    let bestTau = -1;
    for (let tau = minLag + 1; tau < maxLag; tau++) {
      if (cmnd[tau] < yinThreshold) {
        while (tau + 1 < maxLag && cmnd[tau + 1] <= cmnd[tau]) {
          tau++;
        }
        bestTau = tau;
        break;
      }
    }

    // Fallback global minimum if reasonably periodic
    if (bestTau < 0) {
      let minVal = 1;
      let minIdx = -1;
      for (let tau = minLag; tau <= maxLag; tau++) {
        if (cmnd[tau] < minVal) {
          minVal = cmnd[tau];
          minIdx = tau;
        }
      }
      if (minIdx > 0 && minVal < Math.min(0.32, yinThreshold + 0.1)) {
        bestTau = minIdx;
      }
    }

    if (bestTau < 0) {
      return { detected: false, freq: 0, midiFloat: -1, midi: -1, cents: 0, clarity: 0, rms, rmsDb };
    }

    // Snap bestTau to the true local minimum of diff[] before parabolic fit
    while (bestTau > minLag + 1 && diff[bestTau - 1] < diff[bestTau]) bestTau--;
    while (bestTau < maxLag - 1 && diff[bestTau + 1] < diff[bestTau]) bestTau++;

    // Parabolic interpolation on raw difference function (de Cheveigné & Kawahara Eq. 8)
    let refinedTau = bestTau;
    if (bestTau > minLag && bestTau < maxLag) {
      const s0 = diff[bestTau - 1];
      const s1 = diff[bestTau];
      const s2 = diff[bestTau + 1];
      const denom = 2 * s1 - s2 - s0;
      if (Math.abs(denom) > 1e-12) {
        const delta = (s2 - s0) / (2 * denom);
        if (Number.isFinite(delta) && Math.abs(delta) <= 1) {
          refinedTau = bestTau + delta;
        }
      }
    }

    const clarity = Math.max(0, Math.min(1, 1 - cmnd[bestTau]));
    if (clarity < minClarity) {
      return { detected: false, freq: 0, midiFloat: -1, midi: -1, cents: 0, clarity, rms, rmsDb };
    }

    const freq = sr / refinedTau;
    if (!Number.isFinite(freq) || freq < minHz || freq > maxHz) {
      return { detected: false, freq: 0, midiFloat: -1, midi: -1, cents: 0, clarity: 0, rms, rmsDb };
    }

    const midiFloat = freqToMidiFloat(freq, a4Hz);
    const midi = Math.round(midiFloat);
    const cents = Math.round((midiFloat - midi) * 1000) / 10;

    return {
      detected: true,
      freq,
      midiFloat,
      midi,
      cents,
      clarity,
      rms,
      rmsDb
    };
  }

  function median3(a, b, c) {
    if ((a >= b && a <= c) || (a <= b && a >= c)) return a;
    if ((b >= a && b <= c) || (b <= a && b >= c)) return b;
    return c;
  }

  // Stateful pitch tracker: 3-frame median filter (rejects octave jumps) + EMA + hold decay
  function createPitchTracker(opts) {
    const options = opts || {};
    const emaAlpha = typeof options.emaAlpha === 'number' ? options.emaAlpha : 0.28;
    const holdMs = typeof options.holdMs === 'number' ? options.holdMs : 220;
    const jumpResetSemi = typeof options.jumpResetSemi === 'number' ? options.jumpResetSemi : 0.6;
    const history = []; // recent midiFloat readings (up to 3)
    let smoothedMidi = null;
    let lastValidMs = -Infinity;
    let lastOutput = null;

    function reset() {
      history.length = 0;
      smoothedMidi = null;
      lastValidMs = -Infinity;
      lastOutput = null;
    }

    function push(rawResult, nowMs, a4Hz) {
      const t = typeof nowMs === 'number' ? nowMs : Date.now();
      const ref = Number(a4Hz) > 200 ? Number(a4Hz) : 440;

      if (!rawResult || !rawResult.detected || !Number.isFinite(rawResult.midiFloat) || rawResult.midiFloat <= 0) {
        if (lastOutput && (t - lastValidMs) <= holdMs) {
          return Object.assign({}, lastOutput, { held: true });
        }
        history.length = 0;
        smoothedMidi = null;
        lastOutput = null;
        return {
          detected: false,
          held: false,
          freq: 0,
          midiFloat: -1,
          midi: -1,
          cents: 0,
          clarity: rawResult ? rawResult.clarity : 0,
          rms: rawResult ? rawResult.rms : 0,
          rmsDb: rawResult ? rawResult.rmsDb : -120
        };
      }

      history.push(rawResult.midiFloat);
      if (history.length > 3) history.shift();

      let medMidi = rawResult.midiFloat;
      if (history.length === 3) {
        medMidi = median3(history[0], history[1], history[2]);
      } else if (history.length === 2) {
        // Reject sudden 1-frame octave spike during startup
        if (Math.abs(history[1] - history[0]) > 5) {
          medMidi = history[0];
        } else {
          medMidi = (history[0] + history[1]) * 0.5;
        }
      }

      if (smoothedMidi === null || Math.abs(medMidi - smoothedMidi) > jumpResetSemi) {
        smoothedMidi = medMidi;
      } else {
        smoothedMidi = smoothedMidi + emaAlpha * (medMidi - smoothedMidi);
      }

      lastValidMs = t;
      const midi = Math.round(smoothedMidi);
      const cents = Math.round((smoothedMidi - midi) * 1000) / 10;
      const freq = midiToFreq(smoothedMidi, ref);
      lastOutput = {
        detected: true,
        held: false,
        freq,
        midiFloat: smoothedMidi,
        midi,
        cents,
        clarity: rawResult.clarity,
        rms: rawResult.rms,
        rmsDb: rawResult.rmsDb
      };
      return lastOutput;
    }

    return { push, reset };
  }

  // Goertzel power measurement at a specific frequency (for chromagram)
  function goertzelPower(frame, sampleRate, targetFreq, startIdx, length) {
    const N = Math.max(16, Math.min(frame.length - startIdx, length));
    if (N < 16 || targetFreq <= 0 || targetFreq >= sampleRate * 0.48) return 0;
    const w = (2 * Math.PI * targetFreq) / sampleRate;
    const coeff = 2 * Math.cos(w);
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    // Hann window applied inline to suppress spectral leakage between adjacent semitones
    const invDenom = 1 / Math.max(1, N - 1);
    for (let i = 0; i < N; i++) {
      const win = 0.5 * (1 - Math.cos(2 * Math.PI * i * invDenom));
      s0 = frame[startIdx + i] * win + coeff * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
    return Math.max(0, power) / (N * N);
  }

  // 12-dim normalized chromagram over guitar pitch range (E2..E5) with slight 2nd-harmonic weighting
  function computeChromagram(frame, sampleRate, opts) {
    const chroma = new Float32Array(12);
    if (!frame || frame.length < 256) return chroma;
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const options = opts || {};
    const a4Hz = Number(options.a4Hz) > 200 ? Number(options.a4Hz) : 440;
    const startIdx = Math.max(0, Math.floor(options.startIdx || 0));
    const len = Math.min(frame.length - startIdx, Math.floor(options.length || frame.length - startIdx));
    if (len < 256) return chroma;

    // Cover MIDI 40 (E2) .. 76 (E5)
    for (let midi = 40; midi <= 76; midi++) {
      const pc = ((midi % 12) + 12) % 12;
      const f1 = midiToFreq(midi, a4Hz);
      const p1 = goertzelPower(frame, sr, f1, startIdx, len);
      // Slight 2nd harmonic assist helps low strings on laptop/phone mics
      const p2 = midi <= 55 ? goertzelPower(frame, sr, f1 * 2, startIdx, len) * 0.25 : 0;
      chroma[pc] += Math.sqrt(p1) + Math.sqrt(p2) * 0.5;
    }

    let maxVal = 0;
    for (let pc = 0; pc < 12; pc++) {
      if (chroma[pc] > maxVal) maxVal = chroma[pc];
    }
    if (maxVal > 1e-8) {
      for (let pc = 0; pc < 12; pc++) {
        chroma[pc] /= maxVal;
      }
    }
    return chroma;
  }

  // Web Audio live wrapper attaching an 8192-pt AnalyserNode (4096 subarray for guitar, full 8192 for bass)
  function createLiveAnalyzer(audioCtx, sourceNode, opts) {
    if (!audioCtx || !sourceNode) return null;
    const options = opts || {};
    const fftSize = options.fftSize || 8192;
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = fftSize;
    analyser.smoothingTimeConstant = 0;
    try {
      sourceNode.connect(analyser);
    } catch (_) {
      return null;
    }

    const buf = new Float32Array(fftSize);
    const tracker = createPitchTracker(options);

    function getTimeDomainBuffer() {
      analyser.getFloatTimeDomainData(buf);
      return buf;
    }

    function readPitchFrame(profileId, a4Hz, instrument) {
      analyser.getFloatTimeDomainData(buf);
      const inst = instrument || 'guitar';
      const slice = (!isBassInstrument(inst) && buf.length > 4096)
        ? buf.subarray(buf.length - 4096)
        : buf;
      const raw = detectPitchYinRealtime(slice, audioCtx.sampleRate, {
        profile: profileId || DEFAULT_PROFILE_ID,
        a4Hz: a4Hz || 440,
        instrument: inst
      });
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      return tracker.push(raw, nowMs, a4Hz || 440);
    }

    function readChromagram(a4Hz) {
      analyser.getFloatTimeDomainData(buf);
      return computeChromagram(buf, audioCtx.sampleRate, { a4Hz: a4Hz || 440 });
    }

    function resetTracker() {
      tracker.reset();
    }

    function disconnect() {
      try { sourceNode.disconnect(analyser); } catch (_) {}
      try { analyser.disconnect(); } catch (_) {}
    }

    return {
      analyser,
      getTimeDomainBuffer,
      readPitchFrame,
      readChromagram,
      resetTracker,
      disconnect
    };
  }

  const PitchAnalyzerAPI = {
    NOTE_NAMES_SHARP,
    NOTE_NAMES_FLAT,
    CAPTURE_PROFILES,
    INSTRUMENT_PROFILES,
    DEFAULT_PROFILE_ID,
    MIN_DETECT_HZ,
    MAX_DETECT_HZ,
    isBassInstrument,
    getInstrumentProfile,
    getCaptureProfile,
    freqToMidiFloat,
    midiToFreq,
    midiToNoteInfo,
    preprocessFrame,
    decimateLowPassFrame,
    detectPitchYinRealtime,
    createPitchTracker,
    goertzelPower,
    computeChromagram,
    createLiveAnalyzer
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.PitchAnalyzer = PitchAnalyzerAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PitchAnalyzerAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
