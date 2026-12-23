(function (root) {
  'use strict';

  const PitchAnalyzer = (root.BackingTrack && root.BackingTrack.PitchAnalyzer)
    ? root.BackingTrack.PitchAnalyzer
    : require('./pitch-analyzer.js');

  const ONSET_REFRACTORY_SEC = 0.105;
  const SNIPPET_DURATION_SEC = 0.115;
  const SNIPPET_DURATION_BASS_SEC = 0.165;

  // Lightweight AudioWorklet processor: sample-accurate onset detector posting 115ms (guitar) or 165ms (bass) snippets
  const RHYTHM_WORKLET_CODE = `
    class RhythmOnsetProcessor extends AudioWorkletProcessor {
      constructor() {
        super();
        this._running = false;
        this._rmsGateDb = -46;
        this._onsetDbJump = 7.0;
        this._hopSize = 256;
        this._hopBuf = new Float32Array(this._hopSize);
        this._hopIdx = 0;
        this._prevRmsDb = -100;
        this._refractorySamples = Math.floor(sampleRate * 0.105);
        this._cooldown = 0;
        this._captureLen = Math.floor(sampleRate * 0.115);
        this._captureBuf = new Float32Array(this._captureLen);
        this._capturePos = 0;
        this._capturing = false;
        this._onsetTimeSec = 0;
        this._preLen = Math.floor(sampleRate * 0.008);
        this._ring = new Float32Array(this._preLen);
        this._ringPos = 0;

        this.port.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.type === 'start') {
            this._running = true;
            if (typeof msg.rmsGateDb === 'number') this._rmsGateDb = msg.rmsGateDb;
            if (typeof msg.onsetDbJump === 'number') this._onsetDbJump = msg.onsetDbJump;
            if (typeof msg.snippetSamples === 'number') {
              const clamped = Math.max(Math.floor(sampleRate * 0.08), Math.min(Math.floor(sampleRate * 0.18), Math.floor(msg.snippetSamples)));
              if (clamped !== this._captureLen) {
                this._captureLen = clamped;
                this._captureBuf = new Float32Array(this._captureLen);
              }
            }
            this._prevRmsDb = -100;
            this._cooldown = 0;
            this._capturing = false;
          } else if (msg.type === 'stop') {
            this._running = false;
            this._capturing = false;
          } else if (msg.type === 'config') {
            if (typeof msg.rmsGateDb === 'number') this._rmsGateDb = msg.rmsGateDb;
            if (typeof msg.onsetDbJump === 'number') this._onsetDbJump = msg.onsetDbJump;
            if (typeof msg.snippetSamples === 'number') {
              const clamped = Math.max(Math.floor(sampleRate * 0.08), Math.min(Math.floor(sampleRate * 0.18), Math.floor(msg.snippetSamples)));
              if (clamped !== this._captureLen) {
                this._captureLen = clamped;
                this._captureBuf = new Float32Array(this._captureLen);
                this._capturing = false;
                this._capturePos = 0;
              }
            }
          }
        };
      }

      process(inputs) {
        if (!this._running) return true;
        const ch = inputs[0] && inputs[0][0];
        if (!ch) return true;
        const n = ch.length;
        for (let i = 0; i < n; i++) {
          const s = ch[i];
          if (this._cooldown > 0) this._cooldown--;

          if (this._capturing) {
            this._captureBuf[this._capturePos++] = s;
            if (this._capturePos >= this._captureLen) {
              const out = this._captureBuf.slice();
              this.port.postMessage(
                { type: 'onset', onsetTimeSec: this._onsetTimeSec, preSamples: this._preLen, snippet: out },
                [out.buffer]
              );
              this._capturing = false;
              this._capturePos = 0;
            }
          }

          this._ring[this._ringPos] = s;
          this._ringPos = (this._ringPos + 1) % this._preLen;

          this._hopBuf[this._hopIdx++] = s;
          if (this._hopIdx >= this._hopSize) {
            let sumSq = 0;
            for (let k = 0; k < this._hopSize; k++) sumSq += this._hopBuf[k] * this._hopBuf[k];
            const rms = Math.sqrt(sumSq / this._hopSize);
            const rmsDb = rms > 1e-7 ? 20 * Math.log10(rms) : -100;
            const jump = rmsDb - this._prevRmsDb;
            if (!this._capturing && this._cooldown <= 0 && rmsDb >= this._rmsGateDb && jump >= this._onsetDbJump) {
              this._onsetTimeSec = currentTime + (i - this._hopSize + 1) / sampleRate;
              // Copy short pre-roll so the very start of attack is preserved
              for (let p = 0; p < this._preLen; p++) {
                const ri = (this._ringPos + p) % this._preLen;
                this._captureBuf[p] = this._ring[ri];
              }
              this._capturePos = this._preLen;
              this._capturing = true;
              this._cooldown = this._refractorySamples;
            }
            this._prevRmsDb = this._prevRmsDb * 0.35 + rmsDb * 0.65;
            this._hopIdx = 0;
          }
        }
        return true;
      }
    }
    registerProcessor('rhythm-onset-processor', RhythmOnsetProcessor);
  `;

  function applyOnePoleLowPass(samples, sampleRate, cutoffHz) {
    const out = new Float32Array(samples.length);
    const dt = 1 / sampleRate;
    const rc = 1 / (2 * Math.PI * cutoffHz);
    const a = dt / (rc + dt);
    let y = 0;
    for (let i = 0; i < samples.length; i++) {
      y += a * (samples[i] - y);
      out[i] = y;
    }
    return out;
  }

  function applyOnePoleHighPass(samples, sampleRate, cutoffHz) {
    const out = new Float32Array(samples.length);
    const dt = 1 / sampleRate;
    const rc = 1 / (2 * Math.PI * cutoffHz);
    const a = rc / (rc + dt);
    let y = 0;
    let prevX = 0;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      y = a * (y + x - prevX);
      prevX = x;
      out[i] = y;
    }
    return out;
  }

  // Band-pass cascade for crisp low/high strum arrival separation
  function applyBandPass(samples, sampleRate, loHz, hiHz) {
    let s = applyOnePoleHighPass(samples, sampleRate, loHz);
    s = applyOnePoleLowPass(s, sampleRate, hiHz);
    // 2nd pass sharpens roll-off so low strings don't bleed into high band
    s = applyOnePoleHighPass(s, sampleRate, loHz);
    s = applyOnePoleLowPass(s, sampleRate, hiHz);
    return s;
  }

  function computeRms(samples, start, end) {
    const lo = Math.max(0, start | 0);
    const hi = Math.min(samples.length, end | 0);
    if (hi <= lo) return 0;
    let sum = 0;
    for (let i = lo; i < hi; i++) sum += samples[i] * samples[i];
    return Math.sqrt(sum / (hi - lo));
  }

  // Find time in ms when cumulative energy reaches `frac` (e.g. 0.25) inside [start, end)
  function cumulativeEnergyArrivalMs(signal, sampleRate, start, end, frac) {
    const lo = Math.max(0, start | 0);
    const hi = Math.min(signal.length, end | 0);
    if (hi <= lo) return 0;
    let total = 0;
    for (let i = lo; i < hi; i++) total += signal[i] * signal[i];
    if (total <= 1e-10) return -1;
    const target = total * frac;
    let acc = 0;
    for (let i = lo; i < hi; i++) {
      acc += signal[i] * signal[i];
      if (acc >= target) {
        return ((i - lo) / sampleRate) * 1000;
      }
    }
    return ((hi - lo) / sampleRate) * 1000;
  }

  // Classify Downstroke vs Upstroke using the early (0..16ms) vs mid (16..44ms)
  // treble (380-1200Hz) / bass (75-220Hz) energy ratio trajectory.
  // Downstroke (low E -> high e): bass leads early (ratioEarly < 1), ratio rises/holds.
  // Upstroke (high e -> low E): treble leads early (ratioEarly > 1.1), ratio drops as bass arrives.
  function classifyStrumDirection(snippet, sampleRate, onsetOffsetSamples) {
    if (!snippet || snippet.length < 512) {
      return { direction: 'unknown', confidence: 0, tLowMs: -1, tHighMs: -1, deltaMs: 0, ratioEarly: 0, logSlope: 0 };
    }
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const start = Math.max(0, Math.floor(onsetOffsetSamples || 0));
    const winLen = Math.min(snippet.length - start, Math.floor(sr * 0.052));
    if (winLen < Math.floor(sr * 0.030)) {
      return { direction: 'unknown', confidence: 0, tLowMs: -1, tHighMs: -1, deltaMs: 0, ratioEarly: 0, logSlope: 0 };
    }

    const seg = snippet.subarray(start, start + winLen);
    const lowBand = applyBandPass(seg, sr, 75, 220);
    const hiBand = applyBandPass(seg, sr, 380, 1200);

    const lowRmsAll = computeRms(lowBand, 0, lowBand.length);
    const hiRmsAll = computeRms(hiBand, 0, hiBand.length);
    if (lowRmsAll < 1e-4 && hiRmsAll < 1e-4) {
      return { direction: 'unknown', confidence: 0, tLowMs: -1, tHighMs: -1, deltaMs: 0, ratioEarly: 0, logSlope: 0 };
    }

    const tLowMs = cumulativeEnergyArrivalMs(lowBand, sr, 0, lowBand.length, 0.25);
    const tHighMs = cumulativeEnergyArrivalMs(hiBand, sr, 0, hiBand.length, 0.25);

    const e1 = Math.min(seg.length - 1, Math.floor(sr * 0.016));
    const e2 = Math.min(seg.length, Math.floor(sr * 0.044));
    const loE = computeRms(lowBand, 0, e1);
    const hiE = computeRms(hiBand, 0, e1);
    const loL = computeRms(lowBand, e1, e2);
    const hiL = computeRms(hiBand, e1, e2);

    const ratioEarly = hiE / Math.max(1e-6, loE);
    const ratioLate = hiL / Math.max(1e-6, loL);
    const logSlope = Math.log(Math.max(1e-4, ratioLate) / Math.max(1e-4, ratioEarly));
    const arrivalDeltaMs = (tLowMs >= 0 && tHighMs >= 0) ? (tHighMs - tLowMs) : 0;

    // Combined physical score: positive => down, negative => up
    const rawScore = (logSlope + 0.22) * 1.35 + (0.96 - ratioEarly) * 1.45;
    const absScore = Math.abs(rawScore);

    // Balance guard: if either band is nearly absent (single-string note or mute), lower confidence
    const minBand = Math.min(lowRmsAll, hiRmsAll);
    const maxBand = Math.max(lowRmsAll, hiRmsAll);
    const balanceFactor = Math.min(1, (minBand / Math.max(1e-6, maxBand)) / 0.20);

    // Require clear separation to assign direction (never guess on simultaneous plucks)
    if (absScore < 0.22 || balanceFactor < 0.35) {
      return {
        direction: 'unknown',
        confidence: Math.round(Math.min(0.45, absScore) * 100) / 100,
        tLowMs: Math.round(tLowMs * 10) / 10,
        tHighMs: Math.round(tHighMs * 10) / 10,
        deltaMs: Math.round(arrivalDeltaMs * 100) / 100,
        ratioEarly: Math.round(ratioEarly * 100) / 100,
        logSlope: Math.round(logSlope * 1000) / 1000
      };
    }

    const confidence = Math.round(
      Math.max(0.35, Math.min(0.98, (0.58 + (absScore - 0.22) * 0.42) * (0.55 + 0.45 * balanceFactor))) * 100
    ) / 100;

    return {
      direction: rawScore > 0 ? 'down' : 'up',
      confidence,
      tLowMs: Math.round(tLowMs * 10) / 10,
      tHighMs: Math.round(tHighMs * 10) / 10,
      deltaMs: Math.round(arrivalDeltaMs * 100) / 100,
      ratioEarly: Math.round(ratioEarly * 100) / 100,
      logSlope: Math.round(logSlope * 1000) / 1000
    };
  }

  // Classify percussive muted chuck (X) by fast attack-to-tail decay & high-frequency ratio
  function classifyPercussiveMute(snippet, sampleRate, onsetOffsetSamples) {
    if (!snippet || snippet.length < 512) {
      return { isMuted: false, decayDb: 0, hfRatio: 0, muteConfidence: 0 };
    }
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const start = Math.max(0, Math.floor(onsetOffsetSamples || 0));
    const earlyEnd = Math.min(snippet.length, start + Math.floor(sr * 0.028));
    const tailStart = Math.min(snippet.length, start + Math.floor(sr * 0.055));
    const tailEnd = Math.min(snippet.length, start + Math.floor(sr * 0.112));

    const earlyRms = computeRms(snippet, start, earlyEnd);
    const tailRms = computeRms(snippet, tailStart, tailEnd);
    const decayDb = (earlyRms > 1e-6)
      ? Math.round(20 * Math.log10(earlyRms / Math.max(1e-6, tailRms)) * 10) / 10
      : 0;

    const earlySeg = snippet.subarray(start, earlyEnd);
    const hfSeg = applyOnePoleHighPass(earlySeg, sr, 900);
    const hfRms = computeRms(hfSeg, 0, hfSeg.length);
    const hfRatio = earlyRms > 1e-6 ? Math.round((hfRms / earlyRms) * 100) / 100 : 0;

    const isMuted = decayDb >= 11.0 && hfRatio >= 0.42;
    const muteConfidence = isMuted
      ? Math.min(0.96, 0.55 + (decayDb - 11) * 0.04)
      : Math.max(0.05, Math.min(0.45, decayDb / 26));

    return {
      isMuted,
      decayDb,
      hfRatio,
      muteConfidence: Math.round(muteConfidence * 100) / 100
    };
  }

  // Evaluate chord coverage, low-string bleed (e.g. open low E on D chord), and band balance
  function evaluateChordCoverage(snippet, sampleRate, chord, forbiddenLowPcsOverride) {
    if (!snippet || snippet.length < 512 || !chord || chord.type !== 'chord' || !Array.isArray(chord.pitchClasses)) {
      return {
        chordMatchScore: 1,
        lowStringBleed: false,
        bleedNoteName: '',
        missingKeyTone: '',
        bandBalance: { lowRatio: 0.33, midRatio: 0.34, highRatio: 0.33 }
      };
    }

    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const sustainStart = Math.min(Math.floor(snippet.length * 0.25), Math.floor(sr * 0.036));
    const sustainLen = snippet.length - sustainStart;
    if (sustainLen < 512) {
      return {
        chordMatchScore: 1,
        lowStringBleed: false,
        bleedNoteName: '',
        missingKeyTone: '',
        bandBalance: { lowRatio: 0.33, midRatio: 0.34, highRatio: 0.33 }
      };
    }

    const chroma = PitchAnalyzer.computeChromagram(snippet, sr, {
      startIdx: sustainStart,
      length: sustainLen
    });
    const chordPcs = new Set(chord.pitchClasses.map((pc) => ((pc % 12) + 12) % 12));
    let chordEnergy = 0;
    let totalEnergy = 0;
    for (let pc = 0; pc < 12; pc++) {
      totalEnergy += chroma[pc];
      if (chordPcs.has(pc)) chordEnergy += chroma[pc];
    }
    const chordMatchScore = totalEnergy > 1e-6
      ? Math.round((chordEnergy / totalEnergy) * 100) / 100
      : 1;

    // Band balance
    const lowR = computeRms(applyBandPass(snippet, sr, 75, 250), sustainStart, snippet.length);
    const midR = computeRms(applyBandPass(snippet, sr, 250, 900), sustainStart, snippet.length);
    const hiR = computeRms(applyBandPass(snippet, sr, 900, 3800), sustainStart, snippet.length);
    const sumB = Math.max(1e-6, lowR + midR + hiR);
    const bandBalance = {
      lowRatio: Math.round((lowR / sumB) * 100) / 100,
      midRatio: Math.round((midR / sumB) * 100) / 100,
      highRatio: Math.round((hiR / sumB) * 100) / 100
    };

    // Check low-string bleed via Goertzel specifically on bass-register open pitches (E2=82.4Hz, A2=110Hz)
    let lowStringBleed = false;
    let bleedNoteName = '';
    const forbidden = Array.isArray(forbiddenLowPcsOverride) ? forbiddenLowPcsOverride : [];
    if (forbidden.length) {
      const bassCandidates = [
        { pc: 4, freq: 82.4069, name: '6弦 E' },
        { pc: 9, freq: 110.0, name: '5弦 A' }
      ];
      // Reference energy of chord root in bass/low-mid octave
      const rootPc = ((chord.rootPc % 12) + 12) % 12;
      const rootFreqLow = PitchAnalyzer.midiToFreq(48 + rootPc, 440);
      const rootFreqMid = PitchAnalyzer.midiToFreq(36 + rootPc, 440);
      const refPow = Math.max(
        PitchAnalyzer.goertzelPower(snippet, sr, rootFreqLow, sustainStart, sustainLen),
        PitchAnalyzer.goertzelPower(snippet, sr, rootFreqMid, sustainStart, sustainLen),
        1e-7
      );
      for (const bc of bassCandidates) {
        if (!forbidden.includes(bc.pc) || chordPcs.has(bc.pc)) continue;
        const bleedPow = PitchAnalyzer.goertzelPower(snippet, sr, bc.freq, sustainStart, sustainLen);
        if (bleedPow > refPow * 0.28 && Math.sqrt(bleedPow) > 0.015) {
          lowStringBleed = true;
          bleedNoteName = bc.name;
          break;
        }
      }
    }

    // Check if root pitch class is noticeably missing
    let missingKeyTone = '';
    const rootPc = ((chord.rootPc % 12) + 12) % 12;
    if (totalEnergy > 0.5 && chroma[rootPc] < 0.16) {
      missingKeyTone = PitchAnalyzer.NOTE_NAMES_SHARP[rootPc];
    }

    return {
      chordMatchScore,
      lowStringBleed,
      bleedNoteName,
      missingKeyTone,
      bandBalance
    };
  }

  function analyzeStrumSnippet(snippet, sampleRate, opts) {
    const options = opts || {};
    const onsetOffsetSamples = Math.max(0, Math.floor(options.preSamples || 0));
    const dir = classifyStrumDirection(snippet, sampleRate, onsetOffsetSamples);
    const mute = classifyPercussiveMute(snippet, sampleRate, onsetOffsetSamples);
    const chordCov = evaluateChordCoverage(snippet, sampleRate, options.chord, options.forbiddenLowPcs);
    return {
      direction: dir.direction,
      directionConfidence: dir.confidence,
      directionDeltaMs: dir.deltaMs,
      tLowMs: dir.tLowMs,
      tHighMs: dir.tHighMs,
      isMuted: mute.isMuted,
      decayDb: mute.decayDb,
      hfRatio: mute.hfRatio,
      muteConfidence: mute.muteConfidence,
      chordMatchScore: chordCov.chordMatchScore,
      lowStringBleed: chordCov.lowStringBleed,
      bleedNoteName: chordCov.bleedNoteName,
      missingKeyTone: chordCov.missingKeyTone,
      bandBalance: chordCov.bandBalance
    };
  }

  // Offline onset detection using the exact same RMS-jump envelope logic as the AudioWorklet
  function detectOnsetsOffline(samples, sampleRate, opts) {
    if (!samples || !samples.length) return [];
    const options = opts || {};
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const profile = PitchAnalyzer.getCaptureProfile(options.profile || 'di');
    const rmsGateDb = typeof options.rmsGateDb === 'number' ? options.rmsGateDb : profile.rmsGateDb;
    const onsetDbJump = typeof options.onsetDbJump === 'number' ? options.onsetDbJump : Math.max(7.0, profile.onsetDbJump + 2.5);
    const hopSize = 256;
    const rmsWin = 512;
    const refractorySamples = Math.floor(sr * ONSET_REFRACTORY_SEC);
    const snippetLen = Math.floor(sr * SNIPPET_DURATION_SEC);
    const preLen = Math.floor(sr * 0.008);

    const onsets = [];
    let prevRmsDb = -100;
    let cooldown = 0;

    for (let pos = 0; pos + rmsWin <= samples.length; pos += hopSize) {
      if (cooldown > 0) cooldown -= hopSize;
      let sumSq = 0;
      for (let i = 0; i < rmsWin; i++) {
        const v = samples[pos + i];
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / rmsWin);
      const rmsDb = rms > 1e-7 ? 20 * Math.log10(rms) : -100;
      const jump = rmsDb - prevRmsDb;
      if (cooldown <= 0 && rmsDb >= rmsGateDb && jump >= onsetDbJump) {
        const snipStart = Math.max(0, pos - preLen);
        const snipEnd = Math.min(samples.length, snipStart + snippetLen);
        const snippet = samples.slice(snipStart, snipEnd);
        onsets.push({
          onsetTimeSec: pos / sr,
          preSamples: pos - snipStart,
          snippet
        });
        cooldown = refractorySamples;
      }
      prevRmsDb = prevRmsDb * 0.45 + rmsDb * 0.55;
    }
    return onsets;
  }

  // Median latency offset (ms) from 4 calibration taps vs metronome clicks
  function calibrateLatencyFromTaps(tapTimesSec, clickTimesSec) {
    if (!Array.isArray(tapTimesSec) || !Array.isArray(clickTimesSec) || !tapTimesSec.length || !clickTimesSec.length) {
      return 0;
    }
    const diffsMs = [];
    for (const tap of tapTimesSec) {
      let bestDiff = Infinity;
      for (const click of clickTimesSec) {
        const d = (tap - click) * 1000;
        if (Math.abs(d) < Math.abs(bestDiff)) bestDiff = d;
      }
      if (Math.abs(bestDiff) <= 220) {
        diffsMs.push(bestDiff);
      }
    }
    if (!diffsMs.length) return 0;
    diffsMs.sort((a, b) => a - b);
    const mid = Math.floor(diffsMs.length / 2);
    const median = diffsMs.length % 2 === 0
      ? (diffsMs[mid - 1] + diffsMs[mid]) * 0.5
      : diffsMs[mid];
    return Math.round(Math.max(-150, Math.min(150, median)));
  }

  // Synthesize realistic staggered 6-string Karplus-Strong guitar strum for demo & testing
  function synthesizeSingleStrum(sampleRate, midiNotes, direction, opts) {
    const options = opts || {};
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const durSec = Number(options.durationSec) || 0.28;
    const isMute = Boolean(options.isMute);
    const isAccent = Boolean(options.isAccent);
    const staggerMs = typeof options.staggerMs === 'number' ? options.staggerMs : 6.2;
    const out = new Float32Array(Math.floor(sr * durSec));

    let seed = (options.seed || 0x3b7a11) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    if (isMute) {
      // Percussive damped chuck: sharp bright transient + very fast exponential decay
      const atkAmp = isAccent ? 0.85 : 0.72;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 95);
        out[i] = (rand() * 0.7 + Math.sin(2 * Math.PI * 1450 * t) * 0.2 + Math.sin(2 * Math.PI * 2200 * t) * 0.15) * env * atkAmp;
      }
      return out;
    }

    const sorted = (midiNotes && midiNotes.length ? midiNotes.slice() : [45, 52, 57, 60, 64]).sort((a, b) => a - b);
    if (options.injectLowEBleed && !sorted.some((m) => (m % 12) === 4 && m <= 44)) {
      sorted.unshift(40); // low E2 bleed
    }
    const order = direction === 'up' ? sorted.slice().reverse() : sorted;
    const perStrGain = (isAccent ? 0.34 : 0.27);

    order.forEach((midi, idx) => {
      const delaySamples = Math.floor((idx * staggerMs * sr) / 1000);
      if (delaySamples >= out.length) return;
      const freq = PitchAnalyzer.midiToFreq(midi, 440);
      const len = Math.max(8, Math.round(sr / freq));
      const ring = new Float32Array(len);
      for (let k = 0; k < len; k++) {
        ring[k] = (rand() * 0.65 + Math.sin((2 * Math.PI * k) / len) * 0.35) * perStrGain;
      }
      let p = 0;
      let prev = 0;
      const damp = 0.996;
      for (let i = delaySamples; i < out.length; i++) {
        const nextP = (p + 1) % len;
        const v = (ring[p] * 0.52 + prev * 0.48) * damp;
        prev = ring[p];
        ring[p] = v;
        p = nextP;
        out[i] += v;
      }
    });

    // Normalize gently to prevent clipping
    let peak = 0;
    for (let i = 0; i < out.length; i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.72) {
      const scale = 0.72 / peak;
      for (let i = 0; i < out.length; i++) out[i] *= scale;
    }
    return out;
  }

  function synthesizeTestStrumTrack(steps, chordMidiNotes, opts) {
    const options = opts || {};
    const sr = Math.max(8000, Number(options.sampleRate) || 48000);
    const bpm = Math.max(40, Math.min(240, Number(options.bpm) || 100));
    const beatsPerBar = Number(options.beatsPerBar) || 4;
    const secPerBeat = 60 / bpm;
    const barDurSec = secPerBeat * beatsPerBar;
    const stepDurSec = barDurSec / Math.max(1, steps.length);
    const totalSamples = Math.ceil((barDurSec + 0.35) * sr);
    const track = new Float32Array(totalSamples);
    const timingErrorsMs = options.timingErrorsMs || {};
    const reversedSteps = new Set(options.reversedSteps || []);
    const bleedSteps = new Set(options.bleedSteps || []);
    const globalLowBleed = Boolean(options.injectLowEBleed);

    steps.forEach((tok, idx) => {
      if (!tok || tok === '-') return;
      const errMs = Number(timingErrorsMs[idx] || 0);
      const startSample = Math.max(0, Math.floor((idx * stepDurSec + errMs / 1000) * sr));
      const isMute = tok === 'X';
      const isAccent = tok === 'D>' || tok === 'U>';
      let dir = (tok === 'U' || tok === 'U>') ? 'up' : 'down';
      if (!isMute && reversedSteps.has(idx)) {
        dir = dir === 'down' ? 'up' : 'down';
      }
      const strum = synthesizeSingleStrum(sr, chordMidiNotes, dir, {
        durationSec: isMute ? 0.16 : Math.max(0.24, Math.min(0.45, stepDurSec * 1.4)),
        isMute,
        isAccent,
        injectLowEBleed: globalLowBleed || bleedSteps.has(idx),
        seed: 0x1047 * (idx + 1)
      });
      for (let i = 0; i < strum.length && (startSample + i) < totalSamples; i++) {
        track[startSample + i] += strum[i];
      }
    });

    return track;
  }

  function synthesizeSingleBassNote(sampleRate, midi, opts) {
    const options = opts || {};
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const isMute = Boolean(options.isMute);
    const durationSec = Number(options.durationSec) || (isMute ? 0.165 : 0.22);
    const len = Math.max(512, Math.floor(sr * durationSec));
    const out = new Float32Array(len);
    let seed = (options.seed || (Math.round(midi || 28) * 193 + 17)) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    if (isMute) {
      // Fast-decaying damped bass ghost thump (~95-140Hz transient + finger click)
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 48);
        const body = Math.sin(2 * Math.PI * 105 * t) * 0.72 + Math.sin(2 * Math.PI * 210 * t) * 0.28;
        const click = (rand() * 2 - 1) * Math.exp(-t * 140) * 0.45;
        out[i] = (body * env + click) * 0.65;
      }
      return out;
    }

    const safeMidi = Number.isFinite(midi) ? midi : 28;
    const freq = PitchAnalyzer.midiToFreq(safeMidi, 440);
    const period = Math.max(12, Math.round(sr / Math.max(25, freq)));
    const ring = new Float32Array(period);
    for (let k = 0; k < period; k++) {
      const phase = (2 * Math.PI * k) / period;
      ring[k] = 0.68 * Math.sin(phase) + 0.24 * Math.sin(2 * phase) + 0.08 * (rand() * 2 - 1);
    }

    let p = 0;
    let prev = 0;
    const damp = 0.9991;
    const raw = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const nextP = (p + 1) % period;
      const v = (ring[p] * 0.56 + prev * 0.44) * damp;
      prev = ring[p];
      ring[p] = v;
      p = nextP;
      const t = i / sr;
      // Blend pure fundamental + 2nd harmonic sustain for steady pitch tracking even on low B0
      const sustain = (0.72 * Math.sin(2 * Math.PI * freq * t) + 0.26 * Math.sin(4 * Math.PI * freq * t)) * Math.exp(-t * 2.2);
      const env = Math.min(1, t / 0.004) * Math.exp(-t * 1.4);
      raw[i] = (v * 0.42 + sustain * 0.58) * env;
    }

    let peak = 0;
    for (let i = 0; i < len; i++) {
      const a = Math.abs(raw[i]);
      if (a > peak) peak = a;
    }
    const scale = peak > 1e-6 ? 0.68 / peak : 1;
    for (let i = 0; i < len; i++) out[i] = raw[i] * scale;
    return out;
  }

  function analyzeBassGrooveSnippet(snippet, sampleRate, opts) {
    const options = opts || {};
    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const start = Math.max(0, Math.floor(options.preSamples || 0));
    const inst = (options.instrument === 'bass5') ? 'bass5' : 'bass4';
    const profile = options.profile || 'di';
    const a4Hz = Number(options.a4Hz) > 200 ? Number(options.a4Hz) : 440;

    if (!snippet || snippet.length < 512) {
      return {
        isMuted: false,
        decayDb: 0,
        muteConfidence: 0,
        pitchDetected: false,
        detectedMidi: -1,
        detectedPc: -1,
        detectedNoteName: '',
        detectedFreq: 0,
        pitchOk: false,
        inChord: false,
        pitchScore: 0
      };
    }

    // Bass mute/ghost note decay check
    const earlyEnd = Math.min(snippet.length, start + Math.floor(sr * 0.030));
    const tailStart = Math.min(snippet.length, start + Math.floor(sr * 0.060));
    const tailEnd = Math.min(snippet.length, start + Math.floor(sr * 0.130));
    const earlyRms = computeRms(snippet, start, earlyEnd);
    const tailRms = computeRms(snippet, tailStart, Math.max(tailStart + 1, tailEnd));
    const decayDb = earlyRms > 1e-6
      ? Math.round(20 * Math.log10(earlyRms / Math.max(1e-6, tailRms)) * 10) / 10
      : 0;
    const isMuted = decayDb >= 10.5;
    const muteConfidence = isMuted
      ? Math.min(0.96, 0.58 + (decayDb - 10.5) * 0.04)
      : Math.max(0.05, Math.min(0.45, decayDb / 24));

    // Pitch detection on post-attack bass snippet using decimated low-B0 YIN
    const attackSkip = Math.min(Math.floor(sr * 0.012), Math.max(0, snippet.length - 4096));
    const pitchStart = Math.min(Math.max(0, start + attackSkip), Math.max(0, snippet.length - 2048));
    const pitchSlice = snippet.subarray(pitchStart);
    const pitch = PitchAnalyzer.detectPitchYinRealtime(pitchSlice, sr, {
      instrument: inst,
      profile,
      a4Hz,
      minClarity: 0.65
    });

    const targetPc = typeof options.targetPc === 'number' && options.targetPc >= 0
      ? ((options.targetPc % 12) + 12) % 12
      : -1;
    const chordPcSet = new Set(
      Array.isArray(options.chordPcs)
        ? options.chordPcs.map((pc) => ((pc % 12) + 12) % 12)
        : []
    );

    let pitchDetected = false;
    let detectedMidi = -1;
    let detectedPc = -1;
    let detectedNoteName = '';
    let detectedFreq = 0;
    let pitchOk = false;
    let inChord = false;
    let pitchScore = 0;

    if (pitch && pitch.detected && pitch.midi >= 0) {
      pitchDetected = true;
      detectedMidi = pitch.midi;
      detectedPc = ((pitch.midi % 12) + 12) % 12;
      detectedFreq = pitch.freq;
      const noteInfo = PitchAnalyzer.midiToNoteInfo(pitch.midi, { a4Hz });
      detectedNoteName = noteInfo ? noteInfo.fullName : '';
      if (targetPc >= 0) {
        pitchOk = detectedPc === targetPc;
        inChord = pitchOk || chordPcSet.has(detectedPc);
        pitchScore = pitchOk ? 1 : (inChord ? 0.65 : 0);
      } else {
        pitchOk = true;
        inChord = true;
        pitchScore = 1;
      }
    }

    return {
      isMuted,
      decayDb,
      muteConfidence: Math.round(muteConfidence * 100) / 100,
      pitchDetected,
      detectedMidi,
      detectedPc,
      detectedNoteName,
      detectedFreq,
      pitchOk,
      inChord,
      pitchScore
    };
  }

  // Real-time Web Audio listener attaching AudioWorklet (with AnalyserNode fallback)
  async function attachRealtimeDetector(audioCtx, sourceNode, opts) {
    const options = opts || {};
    const onOnset = typeof options.onOnset === 'function' ? options.onOnset : () => {};
    const profile = PitchAnalyzer.getCaptureProfile(options.profile || 'di');
    const isBass = options.instrument === 'bass4' || options.instrument === 'bass5';
    const targetSnippetSec = isBass ? SNIPPET_DURATION_BASS_SEC : SNIPPET_DURATION_SEC;
    let workletNode = null;
    let fallbackTimer = null;
    let analyser = null;
    let mode = 'idle';

    if (audioCtx && audioCtx.audioWorklet && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      try {
        const blob = new Blob([RHYTHM_WORKLET_CODE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        try {
          await audioCtx.audioWorklet.addModule(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        workletNode = new AudioWorkletNode(audioCtx, 'rhythm-onset-processor');
        workletNode.port.onmessage = (ev) => {
          const d = ev.data;
          if (d && d.type === 'onset' && d.snippet) {
            onOnset({
              onsetTimeSec: d.onsetTimeSec,
              preSamples: d.preSamples || 0,
              snippet: d.snippet
            });
          }
        };
        sourceNode.connect(workletNode);
        // Connect silently to destination via zero-gain sink so WebKit keeps pulling process()
        const sink = audioCtx.createGain();
        sink.gain.value = 0;
        workletNode.connect(sink);
        sink.connect(audioCtx.destination);
        workletNode.port.postMessage({
          type: 'start',
          rmsGateDb: profile.rmsGateDb + 2,
          onsetDbJump: profile.onsetDbJump,
          snippetSamples: Math.floor(audioCtx.sampleRate * targetSnippetSec)
        });
        mode = 'worklet';

        return {
          mode,
          setProfile(nextProfileId) {
            const np = PitchAnalyzer.getCaptureProfile(nextProfileId);
            workletNode.port.postMessage({
              type: 'config',
              rmsGateDb: np.rmsGateDb + 2,
              onsetDbJump: np.onsetDbJump
            });
          },
          stop() {
            try { workletNode.port.postMessage({ type: 'stop' }); } catch (_) {}
            try { sourceNode.disconnect(workletNode); } catch (_) {}
            try { workletNode.disconnect(); } catch (_) {}
            try { sink.disconnect(); } catch (_) {}
          }
        };
      } catch (_) {
        // Gracefully fall through to AnalyserNode polling
      }
    }

    // Fallback: AnalyserNode polling (~12ms)
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = isBass ? 8192 : 2048;
    analyser.smoothingTimeConstant = 0;
    sourceNode.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let prevRmsDb = -100;
    let lastOnsetSec = -1;
    let activeProfile = profile;
    mode = 'analyser-fallback';

    fallbackTimer = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      const rms = computeRms(buf, 0, 512);
      const rmsDb = rms > 1e-7 ? 20 * Math.log10(rms) : -100;
      const nowSec = audioCtx.currentTime;
      if (nowSec - lastOnsetSec >= ONSET_REFRACTORY_SEC && rmsDb >= activeProfile.rmsGateDb + 2 && (rmsDb - prevRmsDb) >= activeProfile.onsetDbJump) {
        lastOnsetSec = nowSec;
        onOnset({
          onsetTimeSec: nowSec,
          preSamples: 0,
          snippet: buf.slice(0)
        });
      }
      prevRmsDb = prevRmsDb * 0.35 + rmsDb * 0.65;
    }, 12);

    return {
      mode,
      setProfile(nextProfileId) {
        activeProfile = PitchAnalyzer.getCaptureProfile(nextProfileId);
      },
      stop() {
        if (fallbackTimer) clearInterval(fallbackTimer);
        try { sourceNode.disconnect(analyser); } catch (_) {}
        try { analyser.disconnect(); } catch (_) {}
      }
    };
  }

  const RhythmDetectorAPI = {
    ONSET_REFRACTORY_SEC,
    SNIPPET_DURATION_SEC,
    SNIPPET_DURATION_BASS_SEC,
    RHYTHM_WORKLET_CODE,
    detectOnsetsOffline,
    classifyStrumDirection,
    classifyPercussiveMute,
    evaluateChordCoverage,
    analyzeStrumSnippet,
    analyzeBassGrooveSnippet,
    calibrateLatencyFromTaps,
    synthesizeSingleStrum,
    synthesizeSingleBassNote,
    synthesizeTestStrumTrack,
    attachRealtimeDetector
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.RhythmDetector = RhythmDetectorAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RhythmDetectorAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
