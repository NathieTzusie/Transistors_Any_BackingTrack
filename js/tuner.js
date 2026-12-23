(function (root) {
  'use strict';

  const PitchAnalyzer = root.BackingTrack
    ? root.BackingTrack.PitchAnalyzer
    : require('./pitch-analyzer.js');

  // Strings listed low-to-high
  const TUNING_PRESETS = [
    {
      id: 'standard',
      instrument: 'guitar',
      label: 'Standard (EADGBE)',
      strings: [
        { num: 6, label: '6E', note: 'E2', midi: 40 },
        { num: 5, label: '5A', note: 'A2', midi: 45 },
        { num: 4, label: '4D', note: 'D3', midi: 50 },
        { num: 3, label: '3G', note: 'G3', midi: 55 },
        { num: 2, label: '2B', note: 'B3', midi: 59 },
        { num: 1, label: '1e', note: 'E4', midi: 64 }
      ]
    },
    {
      id: 'dropD',
      instrument: 'guitar',
      label: 'Drop D (DADGBE)',
      strings: [
        { num: 6, label: '6D', note: 'D2', midi: 38 },
        { num: 5, label: '5A', note: 'A2', midi: 45 },
        { num: 4, label: '4D', note: 'D3', midi: 50 },
        { num: 3, label: '3G', note: 'G3', midi: 55 },
        { num: 2, label: '2B', note: 'B3', midi: 59 },
        { num: 1, label: '1e', note: 'E4', midi: 64 }
      ]
    },
    {
      id: 'ebStandard',
      instrument: 'guitar',
      label: '降半音 (Eb Standard)',
      strings: [
        { num: 6, label: '6Eb', note: 'Eb2', midi: 39 },
        { num: 5, label: '5Ab', note: 'Ab2', midi: 44 },
        { num: 4, label: '4Db', note: 'Db3', midi: 49 },
        { num: 3, label: '3Gb', note: 'Gb3', midi: 54 },
        { num: 2, label: '2Bb', note: 'Bb3', midi: 58 },
        { num: 1, label: '1eb', note: 'Eb4', midi: 63 }
      ]
    },
    {
      id: 'openG',
      instrument: 'guitar',
      label: 'Open G (DGDGBD)',
      strings: [
        { num: 6, label: '6D', note: 'D2', midi: 38 },
        { num: 5, label: '5G', note: 'G2', midi: 43 },
        { num: 4, label: '4D', note: 'D3', midi: 50 },
        { num: 3, label: '3G', note: 'G3', midi: 55 },
        { num: 2, label: '2B', note: 'B3', midi: 59 },
        { num: 1, label: '1d', note: 'D4', midi: 62 }
      ]
    },
    {
      id: 'dadgad',
      instrument: 'guitar',
      label: 'DADGAD',
      strings: [
        { num: 6, label: '6D', note: 'D2', midi: 38 },
        { num: 5, label: '5A', note: 'A2', midi: 45 },
        { num: 4, label: '4D', note: 'D3', midi: 50 },
        { num: 3, label: '3G', note: 'G3', midi: 55 },
        { num: 2, label: '2A', note: 'A3', midi: 57 },
        { num: 1, label: '1d', note: 'D4', midi: 62 }
      ]
    },
    // 4-string Bass presets
    {
      id: 'bass4-standard',
      instrument: 'bass4',
      label: '4弦 Standard (EADG)',
      strings: [
        { num: 4, label: '4E', note: 'E1', midi: 28 },
        { num: 3, label: '3A', note: 'A1', midi: 33 },
        { num: 2, label: '2D', note: 'D2', midi: 38 },
        { num: 1, label: '1G', note: 'G2', midi: 43 }
      ]
    },
    {
      id: 'bass4-dropD',
      instrument: 'bass4',
      label: '4弦 Drop D (DADG)',
      strings: [
        { num: 4, label: '4D', note: 'D1', midi: 26 },
        { num: 3, label: '3A', note: 'A1', midi: 33 },
        { num: 2, label: '2D', note: 'D2', midi: 38 },
        { num: 1, label: '1G', note: 'G2', midi: 43 }
      ]
    },
    {
      id: 'bass4-eb',
      instrument: 'bass4',
      label: '4弦 降半音 (Eb Ab Db Gb)',
      strings: [
        { num: 4, label: '4Eb', note: 'Eb1', midi: 27 },
        { num: 3, label: '3Ab', note: 'Ab1', midi: 32 },
        { num: 2, label: '2Db', note: 'Db2', midi: 37 },
        { num: 1, label: '1Gb', note: 'Gb2', midi: 42 }
      ]
    },
    {
      id: 'bass4-d',
      instrument: 'bass4',
      label: '4弦 D Standard (DGCF)',
      strings: [
        { num: 4, label: '4D', note: 'D1', midi: 26 },
        { num: 3, label: '3G', note: 'G1', midi: 31 },
        { num: 2, label: '2C', note: 'C2', midi: 36 },
        { num: 1, label: '1F', note: 'F2', midi: 41 }
      ]
    },
    // 5-string Bass presets
    {
      id: 'bass5-standard',
      instrument: 'bass5',
      label: '5弦 Standard (BEADG)',
      strings: [
        { num: 5, label: '5B', note: 'B0', midi: 23 },
        { num: 4, label: '4E', note: 'E1', midi: 28 },
        { num: 3, label: '3A', note: 'A1', midi: 33 },
        { num: 2, label: '2D', note: 'D2', midi: 38 },
        { num: 1, label: '1G', note: 'G2', midi: 43 }
      ]
    },
    {
      id: 'bass5-dropA',
      instrument: 'bass5',
      label: '5弦 Drop A (AEADG)',
      strings: [
        { num: 5, label: '5A', note: 'A0', midi: 21 },
        { num: 4, label: '4E', note: 'E1', midi: 28 },
        { num: 3, label: '3A', note: 'A1', midi: 33 },
        { num: 2, label: '2D', note: 'D2', midi: 38 },
        { num: 1, label: '1G', note: 'G2', midi: 43 }
      ]
    }
  ];

  const A4_PRESETS = [432, 440, 442];
  const IN_TUNE_CENTS = 3.0;

  function getPresetsForInstrument(instrumentId) {
    const inst = (instrumentId === 'bass4' || instrumentId === 'bass5') ? instrumentId : 'guitar';
    return TUNING_PRESETS.filter((p) => (p.instrument || 'guitar') === inst);
  }

  function getTuningPreset(tuningId) {
    return TUNING_PRESETS.find((p) => p.id === tuningId) || TUNING_PRESETS[0];
  }

  function evaluateTuning(pitchResult, opts) {
    const options = opts || {};
    const mode = options.mode === 'chromatic' ? 'chromatic' : 'guitar';
    const preset = getTuningPreset(options.tuningId);
    const a4Hz = Number(options.a4Hz) > 200 ? Number(options.a4Hz) : 440;
    const lockedStringIdx = typeof options.lockedStringIdx === 'number' &&
      options.lockedStringIdx >= 0 && options.lockedStringIdx < preset.strings.length
      ? options.lockedStringIdx
      : null;

    if (!pitchResult || !pitchResult.detected || !Number.isFinite(pitchResult.freq) || pitchResult.freq <= 0) {
      const targetStr = lockedStringIdx !== null ? preset.strings[lockedStringIdx] : null;
      return {
        active: false,
        mode,
        tuningId: preset.id,
        a4Hz,
        noteName: '--',
        octave: null,
        fullName: '--',
        freq: 0,
        targetFreq: targetStr ? PitchAnalyzer.midiToFreq(targetStr.midi, a4Hz) : 0,
        cents: 0,
        displayCents: 0,
        status: 'idle',
        direction: 'idle',
        matchedStringIndex: targetStr ? lockedStringIdx : -1,
        matchedStringLabel: targetStr ? targetStr.label : '',
        guidanceText: targetStr ? `目标 ${targetStr.label} (${targetStr.note}) · 拨响该弦` : '请拨响琴弦…'
      };
    }

    const midiFloat = Number.isFinite(pitchResult.midiFloat) && pitchResult.midiFloat > 0
      ? pitchResult.midiFloat
      : PitchAnalyzer.freqToMidiFloat(pitchResult.freq, a4Hz);
    const preferFlat = preset.id === 'ebStandard' || preset.id === 'bass4-eb';

    if (mode === 'guitar') {
      let bestIdx = lockedStringIdx;
      if (bestIdx === null) {
        bestIdx = 0;
        let bestDist = Infinity;
        for (let i = 0; i < preset.strings.length; i++) {
          const dist = Math.abs(midiFloat - preset.strings[i].midi);
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        }
      }
      const target = preset.strings[bestIdx];
      const rawCents = (midiFloat - target.midi) * 100;
      const cents = Math.round(rawCents * 10) / 10;
      const displayCents = Math.max(-50, Math.min(50, cents));
      const absC = Math.abs(cents);
      const targetFreq = PitchAnalyzer.midiToFreq(target.midi, a4Hz);
      const noteInfo = PitchAnalyzer.midiToNoteInfo(target.midi, { preferFlat, a4Hz });

      let status = 'in-tune';
      let guidanceText = `${target.label} 音准已锁定 ✓`;
      if (absC > IN_TUNE_CENTS) {
        if (cents < 0) {
          status = 'flat';
          guidanceText = absC >= 50
            ? `${target.label} 明显偏低 (${cents.toFixed(0)}¢) · 向上拧紧`
            : `偏低 ${absC.toFixed(1)}¢ · 向上拧紧`;
        } else {
          status = 'sharp';
          guidanceText = absC >= 50
            ? `${target.label} 明显偏高 (+${cents.toFixed(0)}¢) · 向下放松`
            : `偏高 ${absC.toFixed(1)}¢ · 向下放松`;
        }
      }

      return {
        active: true,
        mode,
        tuningId: preset.id,
        a4Hz,
        noteName: noteInfo ? noteInfo.noteName : target.note,
        octave: noteInfo ? noteInfo.octave : null,
        fullName: target.note,
        freq: pitchResult.freq,
        targetFreq,
        cents,
        displayCents,
        status,
        direction: status,
        matchedStringIndex: bestIdx,
        matchedStringLabel: target.label,
        guidanceText
      };
    }

    // Chromatic mode
    const info = PitchAnalyzer.midiToNoteInfo(midiFloat, { preferFlat, a4Hz });
    const cents = info ? info.cents : 0;
    const displayCents = Math.max(-50, Math.min(50, cents));
    const absC = Math.abs(cents);
    let status = 'in-tune';
    let guidanceText = `${info.fullName} 音准已锁定 ✓`;
    if (absC > IN_TUNE_CENTS) {
      if (cents < 0) {
        status = 'flat';
        guidanceText = `偏低 ${absC.toFixed(1)}¢ · 向上拧紧`;
      } else {
        status = 'sharp';
        guidanceText = `偏高 ${absC.toFixed(1)}¢ · 向下放松`;
      }
    }

    return {
      active: true,
      mode,
      tuningId: preset.id,
      a4Hz,
      noteName: info.noteName,
      octave: info.octave,
      fullName: info.fullName,
      freq: pitchResult.freq,
      targetFreq: info.targetFreq,
      cents,
      displayCents,
      status,
      direction: status,
      matchedStringIndex: -1,
      matchedStringLabel: '',
      guidanceText
    };
  }

  // Play a warm, pure guitar reference tone for ear tuning or string verification
  function playReferenceTone(audioCtx, midi, a4Hz, durationSec) {
    if (!audioCtx) return null;
    try {
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        audioCtx.resume().catch(() => {});
      }
    } catch (_) {}

    const ref = Number(a4Hz) > 200 ? Number(a4Hz) : 440;
    const dur = Math.max(0.4, Math.min(4.0, Number(durationSec) || 1.6));
    const freq = PitchAnalyzer.midiToFreq(midi, ref);
    const now = audioCtx.currentTime;

    const osc1 = audioCtx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = audioCtx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq, now);

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2400, Math.max(600, freq * 4.5)), now);
    filter.frequency.exponentialRampToValueAtTime(Math.min(1200, Math.max(260, freq * 2.0)), now + dur * 0.7);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const g1 = audioCtx.createGain();
    g1.gain.value = 0.42;
    const g2 = audioCtx.createGain();
    g2.gain.value = 0.7;

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(filter);
    g2.connect(filter);

    let oscOct = null;
    if (midi <= 38) {
      // Gentle 2nd-harmonic helper makes B0/E1 clearly audible on laptop & iPad speakers
      oscOct = audioCtx.createOscillator();
      oscOct.type = 'sine';
      oscOct.frequency.setValueAtTime(freq * 2, now);
      const gOct = audioCtx.createGain();
      gOct.gain.value = 0.35;
      oscOct.connect(gOct);
      gOct.connect(filter);
    }

    filter.connect(gain);
    gain.connect(audioCtx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.04);
    osc2.stop(now + dur + 0.04);
    if (oscOct) {
      oscOct.start(now);
      oscOct.stop(now + dur + 0.04);
    }
    return { freq, durationSec: dur };
  }

  const TunerAPI = {
    TUNING_PRESETS,
    A4_PRESETS,
    IN_TUNE_CENTS,
    getPresetsForInstrument,
    getTuningPreset,
    evaluateTuning,
    playReferenceTone
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Tuner = TunerAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = TunerAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
