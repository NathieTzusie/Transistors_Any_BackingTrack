(function (root) {
  'use strict';

  const Chords = (root.BackingTrack && root.BackingTrack.Chords) ? root.BackingTrack.Chords : require('./chords.js');

  // Step tokens: '-' (ghost/rest), 'D' (down), 'D>' (accent down), 'U' (up), 'U>' (accent up), 'X' (muted chuck)
  const STEP_CYCLE = ['-', 'D', 'D>', 'U', 'U>', 'X'];

  const PATTERNS = [
    {
      id: 'folk-island',
      name: '流行万能型 (Island)',
      genre: 'Pop / Folk',
      beatsPerBar: 4,
      steps: ['D', '-', '-', '-', 'D', '-', 'U', '-', '-', '-', 'U', '-', 'D', '-', 'U', '-'],
      hint: '右手保持 16 分音符钟摆不断，空挥拍不要停手'
    },
    {
      id: 'folk-eighths',
      name: '八分稳定推进',
      genre: 'Pop / Folk',
      beatsPerBar: 4,
      steps: ['D', '-', 'D', '-', 'D', '-', 'U', '-', 'D', '-', 'U', '-', 'D', '-', 'U', '-'],
      hint: '适合初学者建立均匀的 8 分下上律动感'
    },
    {
      id: 'folk-chuck',
      name: '民谣切音律动 (Chuck)',
      genre: 'Pop / Folk',
      beatsPerBar: 4,
      steps: ['D', '-', '-', '-', 'X', '-', 'U', '-', '-', '-', 'U', '-', 'X', '-', 'U', '-'],
      hint: '2、4 拍用右手掌缘轻拍琴弦形成干脆切音'
    },
    {
      id: 'rock-backbeat',
      name: '摇滚 2/4 反拍重音',
      genre: 'Rock',
      beatsPerBar: 4,
      steps: ['D', '-', 'U', '-', 'D>', '-', 'U', '-', 'D', '-', 'U', '-', 'D>', '-', 'U', '-'],
      hint: '突出第 2、4 拍军鼓反拍重音，其余拍保持轻扫'
    },
    {
      id: 'rock-driving16',
      name: '摇滚 16 分推进',
      genre: 'Rock',
      beatsPerBar: 4,
      steps: ['D>', '-', 'D', 'U', 'D>', 'U', 'D', 'U', 'D>', '-', 'D', 'U', 'D>', 'U', 'D', 'U'],
      hint: '每拍首击稍重，手腕放松避免僵硬'
    },
    {
      id: 'funk-classic',
      name: 'Funk 经典 16 分闷音槽',
      genre: 'Funk',
      beatsPerBar: 4,
      steps: ['D>', 'X', 'U', 'X', 'D', 'X', 'U>', 'X', '-', 'U', 'D>', 'X', 'U', 'X', 'D', 'X'],
      hint: '左手适时放松做 Ghost Note，卡住 16 分网格'
    },
    {
      id: 'funk-synco',
      name: 'Funk 切分反拍',
      genre: 'Funk',
      beatsPerBar: 4,
      steps: ['D>', '-', 'X', 'U', '-', 'U', 'X', '-', 'D>', 'X', '-', 'U', 'X', 'U', 'D', '-'],
      hint: '注意反拍重音上扫的弹性与切音干脆度'
    },
    {
      id: 'blues-shuffle',
      name: '布鲁斯摇摆扫弦 (Shuffle)',
      genre: 'Blues',
      beatsPerBar: 4,
      steps: ['D>', '-', '-', 'U', 'D', '-', '-', 'U', 'D>', '-', '-', 'U', 'D', '-', '-', 'U'],
      hint: '每拍后半个上扫带一点拖拍摇摆感（三连音心态）'
    },
    {
      id: 'reggae-skank',
      name: '雷鬼反拍 Skank',
      genre: 'Reggae',
      beatsPerBar: 4,
      steps: ['-', '-', '-', '-', 'D>', '-', '-', '-', '-', '-', '-', '-', 'D>', '-', '-', '-'],
      hint: '仅在第 2、4 拍短促重扫后立即左手制音'
    },
    {
      id: 'bossa-strum',
      name: 'Bossa Nova 轻切分',
      genre: 'Bossa',
      beatsPerBar: 4,
      steps: ['D', '-', '-', 'U', '-', '-', 'D', '-', '-', 'U', '-', '-', 'D', '-', 'U', '-'],
      hint: '扫弦动作小而柔，重在切分点的平稳呼吸'
    },
    {
      id: 'waltz-34',
      name: '3/4 华尔兹民谣',
      genre: 'Folk / Waltz',
      beatsPerBar: 3,
      steps: ['D>', '-', '-', '-', 'D', '-', 'U', '-', 'D', '-', 'U', '-'],
      hint: '强-弱-弱三拍感，第 1 拍偏低音弦，2/3 拍扫高音弦'
    },
    {
      id: 'slowblues-68',
      name: '6/8 慢布鲁斯',
      genre: 'Blues',
      beatsPerBar: 6,
      steps: ['D>', '-', 'U', '-', 'D', '-', 'D>', '-', 'U', '-', 'D', '-'],
      hint: '以两大拍（1、4）为主律动重心'
    }
  ];

  function getStepCount(beatsPerBar) {
    const b = Number(beatsPerBar) || 4;
    if (b === 3) return 12;
    if (b === 6) return 12;
    return 16;
  }

  function getStepLabels(beatsPerBar) {
    const b = Number(beatsPerBar) || 4;
    if (b === 3) {
      return ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a'];
    }
    if (b === 6) {
      return ['1', '&', '2', '&', '3', '&', '4', '&', '5', '&', '6', '&'];
    }
    return ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'];
  }

  function getPendulumDirection(stepIndex) {
    return (Number(stepIndex) % 2 === 0) ? 'down' : 'up';
  }

  function getStepDisplaySymbol(token) {
    if (token === 'D' || token === 'D>') return '↓';
    if (token === 'U' || token === 'U>') return '↑';
    if (token === 'X') return '✕';
    return '·';
  }

  function normalizeStepToken(token) {
    return STEP_CYCLE.includes(token) ? token : '-';
  }

  function cycleStepToken(token) {
    const idx = STEP_CYCLE.indexOf(token);
    if (idx < 0) return 'D';
    return STEP_CYCLE[(idx + 1) % STEP_CYCLE.length];
  }

  function getPresetById(id) {
    return PATTERNS.find((p) => p.id === id) || PATTERNS[0];
  }

  function getPresetsForTimeSig(beatsPerBar) {
    const b = Number(beatsPerBar) || 4;
    const exact = PATTERNS.filter((p) => p.beatsPerBar === b);
    return exact.length ? exact : PATTERNS;
  }

  function adaptStepsLength(steps, beatsPerBar) {
    const targetLen = getStepCount(beatsPerBar);
    const src = Array.isArray(steps) ? steps.map(normalizeStepToken) : [];
    const out = new Array(targetLen).fill('-');
    if (!src.length) return out;
    for (let i = 0; i < targetLen; i++) {
      out[i] = src[i % src.length];
    }
    return out;
  }

  function resolveBarSteps(config, barIndex, beatsPerBar) {
    const cfg = config || {};
    const b = Number(beatsPerBar) || 4;
    const combo = Boolean(cfg.comboEnabled);
    const rawA = Array.isArray(cfg.stepsA) ? cfg.stepsA : getPresetById(cfg.presetAId).steps;
    if (!combo) {
      return adaptStepsLength(rawA, b);
    }
    const useB = (Math.max(0, Number(barIndex) || 0) % 2) === 1;
    const rawB = Array.isArray(cfg.stepsB) ? cfg.stepsB : getPresetById(cfg.presetBId || 'folk-chuck').steps;
    return adaptStepsLength(useB ? rawB : rawA, b);
  }

  // Compute expected acoustic chord pitch classes & forbidden low-string open pitches (e.g. low E on D chord)
  function getChordStringProfile(chord) {
    if (!chord || chord.type !== 'chord' || !Array.isArray(chord.pitchClasses)) {
      return { expectedPcs: [], forbiddenLowPcs: [], voicingFrets: null };
    }
    const expectedPcs = Array.from(new Set(chord.pitchClasses.map((pc) => ((pc % 12) + 12) % 12)));
    const expectedSet = new Set(expectedPcs);
    // Open bass strings: 6E (4), 5A (9), 4D (2)
    const openBassPcs = [4, 9, 2];
    const forbiddenLowPcs = [];
    if (Chords && typeof Chords.buildGuitarVoicing === 'function') {
      try {
        const midiNotes = Chords.buildGuitarVoicing(chord);
        const lowestMidi = midiNotes && midiNotes.length ? Math.min(...midiNotes) : 40;
        // Any open bass string strictly below the chord's lowest intended voicing note and not in chord tones
        if (lowestMidi > 42 && !expectedSet.has(4)) forbiddenLowPcs.push(4); // low E2
        if (lowestMidi > 47 && !expectedSet.has(9)) forbiddenLowPcs.push(9); // low A2
      } catch (_) {}
    } else {
      for (const pc of openBassPcs) {
        if (!expectedSet.has(pc)) forbiddenLowPcs.push(pc);
      }
    }
    return {
      expectedPcs,
      forbiddenLowPcs
    };
  }

  function getExpectedEventsForBar(steps, barStartSec, secPerBeat, beatsPerBar, chord) {
    const b = Number(beatsPerBar) || 4;
    const normSteps = adaptStepsLength(steps, b);
    const labels = getStepLabels(b);
    const stepDurSec = (Number(secPerBeat) * b) / normSteps.length;
    const profile = getChordStringProfile(chord);
    const events = [];

    for (let i = 0; i < normSteps.length; i++) {
      const tok = normSteps[i];
      if (!tok || tok === '-') continue;
      let direction = 'down';
      let isAccent = false;
      if (tok === 'D>') { direction = 'down'; isAccent = true; }
      else if (tok === 'D') { direction = 'down'; }
      else if (tok === 'U>') { direction = 'up'; isAccent = true; }
      else if (tok === 'U') { direction = 'up'; }
      else if (tok === 'X') { direction = 'mute'; }

      const beatIdx = Math.floor(i / (normSteps.length / b)) + 1;
      const subInBeat = i % (normSteps.length / b);
      const beatLabel = subInBeat === 0 ? `${beatIdx}` : `${beatIdx}${labels[i]}`;

      events.push({
        stepIndex: i,
        beatLabel,
        expectedTimeSec: Number(barStartSec) + i * stepDurSec,
        token: tok,
        direction,
        isAccent,
        chordSymbol: (chord && chord.type === 'chord') ? chord.symbol : '',
        expectedPcs: profile.expectedPcs,
        forbiddenLowPcs: profile.forbiddenLowPcs
      });
    }
    return events;
  }

  const RhythmPatternsAPI = {
    STEP_CYCLE,
    PATTERNS,
    getStepCount,
    getStepLabels,
    getPendulumDirection,
    getStepDisplaySymbol,
    normalizeStepToken,
    cycleStepToken,
    getPresetById,
    getPresetsForTimeSig,
    adaptStepsLength,
    resolveBarSteps,
    getChordStringProfile,
    getExpectedEventsForBar
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.RhythmPatterns = RhythmPatternsAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RhythmPatternsAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
