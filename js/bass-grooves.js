(function (root) {
  'use strict';

  const Chords = (root.BackingTrack && root.BackingTrack.Chords)
    ? root.BackingTrack.Chords
    : require('./chords.js');

  const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const STEP_CYCLE = ['-', 'R', '5', '8', '3', '7', 'X'];

  const TOKEN_META = {
    '-': { symbol: '·', label: '休止', roleLabel: '休止' },
    R: { symbol: 'R', label: '根音', roleLabel: '根音 R' },
    '5': { symbol: '5', label: '五音', roleLabel: '五音 5' },
    '8': { symbol: '8', label: '八度', roleLabel: '八度 8' },
    '3': { symbol: '3', label: '三音', roleLabel: '三音 3/b3' },
    '7': { symbol: '7', label: '七音', roleLabel: '七音 7/b7' },
    X: { symbol: '✕', label: '闷音', roleLabel: '闷音 Ghost' }
  };

  const STEP_LABELS_4 = ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'];
  const STEP_LABELS_3 = ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a'];
  const STEP_LABELS_6 = ['1', '&', '2', '&', '3', '&', '4', '&', '5', '&', '6', '&'];

  const PRESETS = [
    {
      id: 'rock-8th',
      name: '经典摇滚八分推弦 (8th Root)',
      genre: 'Rock',
      beatsPerBar: 4,
      hint: '稳稳贴合底鼓与踩镲，用均匀的八分音符根音推动乐队，右手拨弦力度保持一致。',
      steps: ['R', '-', 'R', '-', 'R', '-', 'R', '-', 'R', '-', 'R', '-', 'R', '-', '5', '-']
    },
    {
      id: 'pop-root5',
      name: '流行根五交替 (Root-5th)',
      genre: 'Pop',
      beatsPerBar: 4,
      hint: '第 1、3 拍根音扎稳低频，第 2、4 拍用五音衔接制造律动起伏，注意音符之间留出呼吸。',
      steps: ['R', '-', '-', '-', '5', '-', '-', '-', 'R', '-', '-', 'R', '5', '-', '-', '-']
    },
    {
      id: 'funk-pocket',
      name: '放克切分口袋 (Funk Pocket)',
      genre: 'Funk',
      beatsPerBar: 4,
      hint: '第 1 拍重根音锁死底鼓，拍间穿插闷音 Ghost (✕) 与八度跳音，左手轻抬控制止音干脆度。',
      steps: ['R', '-', 'X', 'R', 'X', '-', '8', '-', '-', 'X', 'R', '-', '5', '-', 'X', '7']
    },
    {
      id: 'disco-octave',
      name: '迪斯科八度跳音 (Disco Octave)',
      genre: 'Disco',
      beatsPerBar: 4,
      hint: '经典 R–8 交替律动：低音贴底鼓、反拍八度呼应开镲，练习食指与小指/无名指的跨弦稳定性。',
      steps: ['R', '-', '8', '-', 'R', '-', '8', '-', 'R', '-', '8', '-', 'R', '-', '8', '-']
    },
    {
      id: 'blues-walking',
      name: '布鲁斯行走音型 (Walking R-3-5-7)',
      genre: 'Blues',
      beatsPerBar: 4,
      hint: '四拍稳步走过 R → 3/b3 → 5 → 7/b7，音头圆润饱满、时值拉满接近连奏。',
      steps: ['R', '-', '-', '-', '3', '-', '-', '-', '5', '-', '-', '-', '7', '-', '-', '-']
    },
    {
      id: 'neosoul-synco',
      name: 'Neo-Soul 切分律动 (Syncopated)',
      genre: 'Neo-Soul',
      beatsPerBar: 4,
      hint: '强调反拍与 16 分切分，留白比密度更重要；轻柔弹奏七音与三音让和声色彩浮出来。',
      steps: ['R', '-', '-', '5', '-', '-', '7', '-', 'X', '-', '3', '-', '-', 'R', '-', '-']
    },
    {
      id: 'reggae-onedrop',
      name: '雷鬼 One-Drop 留白',
      genre: 'Reggae',
      beatsPerBar: 4,
      hint: '第 1 拍大胆留空，重心落在第 2、3 拍的温暖低音与五音上，突出慵懒下沉感。',
      steps: ['-', '-', '-', '-', 'R', '-', '-', 'R', '5', '-', '3', '-', '-', '-', '-', '-']
    },
    {
      id: 'metal-gallop',
      name: '金属马蹄疾驰 (Gallop)',
      genre: 'Metal',
      beatsPerBar: 4,
      hint: '经典“长-短短”三连感马蹄节奏，右手轮指或拨片保持均匀紧实，低音弦不抢拍。',
      steps: ['R', '-', 'R', 'R', 'R', '-', 'R', 'R', 'R', '-', 'R', 'R', '5', '-', 'R', 'X']
    },
    {
      id: 'waltz-bass-34',
      name: '3/4 华尔兹根五伴奏',
      genre: 'Waltz',
      beatsPerBar: 3,
      hint: '强-弱-弱三拍感：第 1 拍根音沉稳托底，第 2、3 拍用五音与三音轻点推动。',
      steps: ['R', '-', '-', '-', '5', '-', '-', '-', '3', '-', '-', '-']
    },
    {
      id: 'slowblues-bass-68',
      name: '6/8 慢布鲁斯摇曳贝斯线',
      genre: 'Blues',
      beatsPerBar: 6,
      hint: '以 1、4 拍为两个大重拍，第 3、6 拍带出五音或七音过渡，把摇曳感坐进口袋。',
      steps: ['R', '-', '-', '-', '3', '-', '5', '-', '-', '-', '7', '-']
    }
  ];

  function getStepCount(beatsPerBar) {
    const b = Number(beatsPerBar) || 4;
    if (b === 3 || b === 6) return 12;
    return 16;
  }

  function getStepLabels(beatsPerBar) {
    const b = Number(beatsPerBar) || 4;
    if (b === 3) return STEP_LABELS_3.slice();
    if (b === 6) return STEP_LABELS_6.slice();
    return STEP_LABELS_4.slice();
  }

  function cycleStepToken(tok) {
    const idx = STEP_CYCLE.indexOf(tok || '-');
    return STEP_CYCLE[(idx + 1) % STEP_CYCLE.length];
  }

  function getStepDisplaySymbol(tok) {
    return (TOKEN_META[tok] && TOKEN_META[tok].symbol) || '·';
  }

  function getTokenMeta(tok) {
    return TOKEN_META[tok] || TOKEN_META['-'];
  }

  function getPresetById(id) {
    return PRESETS.find((p) => p.id === id) || PRESETS[0];
  }

  function getPresetsForTimeSig(beatsPerBar) {
    const b = Number(beatsPerBar) || 4;
    const matched = PRESETS.filter((p) => p.beatsPerBar === b);
    return matched.length ? matched : PRESETS.filter((p) => p.beatsPerBar === 4);
  }

  function adaptStepsLength(steps, beatsPerBar) {
    const targetLen = getStepCount(beatsPerBar);
    const src = Array.isArray(steps) ? steps : [];
    if (src.length === targetLen) return src.slice();
    const out = new Array(targetLen).fill('-');
    for (let i = 0; i < Math.min(src.length, targetLen); i++) {
      out[i] = STEP_CYCLE.includes(src[i]) ? src[i] : '-';
    }
    return out;
  }

  function resolveBarSteps(cfg, barIndex, beatsPerBar) {
    const options = cfg || {};
    const useB = Boolean(options.comboEnabled) && (Math.max(0, Number(barIndex) || 0) % 2 === 1);
    const id = useB ? options.presetBId : options.presetAId;
    const preset = getPresetById(id);
    const raw = useB
      ? (Array.isArray(options.stepsB) && options.stepsB.length ? options.stepsB : preset.steps)
      : (Array.isArray(options.stepsA) && options.stepsA.length ? options.stepsA : preset.steps);
    return adaptStepsLength(raw, beatsPerBar || preset.beatsPerBar);
  }

  function midiToNoteName(midi) {
    const m = Math.round(Number(midi) || 28);
    const pc = ((m % 12) + 12) % 12;
    const oct = Math.floor(m / 12) - 1;
    return `${NOTE_NAMES[pc]}${oct}`;
  }

  function resolveTargetNoteForToken(tok, chord, instrumentMode) {
    if (!tok || tok === '-') return null;
    if (tok === 'X') {
      return {
        isMute: true,
        token: 'X',
        midi: null,
        pc: null,
        noteName: '✕',
        roleLabel: '闷音'
      };
    }

    const is5Str = instrumentMode === 'bass5';
    const minMidi = is5Str ? 23 : 28; // B0 (5-str) or E1 (4-str)
    const maxMidi = 55; // G3 comfort ceiling on bass groove grid

    const activeChord = (chord && chord.type === 'chord')
      ? chord
      : (Chords ? Chords.parseChord('Am', { root: 'A', mode: 'minor' }) : { rootPc: 9, intervals: [0, 3, 7], pitchClasses: [9, 0, 4], symbol: 'Am' });

    const rootPc = ((Number(activeChord.rootPc) || 0) % 12 + 12) % 12;
    const intervals = Array.isArray(activeChord.intervals)
      ? activeChord.intervals
      : (Array.isArray(activeChord.pitchClasses)
        ? activeChord.pitchClasses.map((pc) => ((pc - rootPc) % 12 + 12) % 12)
        : [0, 4, 7]);

    let rootMidi;
    if (is5Str) {
      rootMidi = rootPc === 11 ? 23 : 24 + rootPc; // B0=23 .. Bb1=34
    } else {
      rootMidi = 24 + rootPc;
      while (rootMidi < 28) rootMidi += 12; // E1=28 .. Eb2=39
    }

    let offset = 0;
    let roleLabel = '根音 R';
    if (tok === 'R') {
      offset = 0;
      roleLabel = '根音 R';
    } else if (tok === '5') {
      offset = intervals.includes(6) ? 6 : (intervals.includes(8) ? 8 : 7);
      roleLabel = offset === 6 ? '降五 b5' : (offset === 8 ? '增五 #5' : '五音 5');
    } else if (tok === '8') {
      offset = 12;
      roleLabel = '八度 8';
    } else if (tok === '3') {
      offset = intervals.includes(3) ? 3 : 4;
      roleLabel = offset === 3 ? '小三 b3' : '大三 3';
    } else if (tok === '7') {
      offset = intervals.includes(11) ? 11 : (intervals.includes(9) ? 9 : 10);
      roleLabel = offset === 11 ? '大七 7' : (offset === 9 ? '减七 6/bb7' : '小七 b7');
    }

    let midi = rootMidi + offset;
    while (midi < minMidi) midi += 12;
    while (midi > maxMidi) midi -= 12;

    return {
      isMute: false,
      token: tok,
      midi,
      pc: ((midi % 12) + 12) % 12,
      noteName: midiToNoteName(midi),
      roleLabel
    };
  }

  function getExpectedBassEventsForBar(steps, barStartSec, secPerBeat, beatsPerBar, chord, instrumentMode) {
    const bpb = Number(beatsPerBar) || 4;
    const arr = adaptStepsLength(steps, bpb);
    const labels = getStepLabels(bpb);
    const barDurSec = bpb * secPerBeat;
    const stepDurSec = barDurSec / arr.length;
    const activeChord = (chord && chord.type === 'chord')
      ? chord
      : (Chords ? Chords.parseChord('Am', { root: 'A', mode: 'minor' }) : null);
    const chordSymbol = activeChord && activeChord.symbol ? activeChord.symbol : '';
    const chordPcs = activeChord && Array.isArray(activeChord.pitchClasses)
      ? activeChord.pitchClasses.map((pc) => ((pc % 12) + 12) % 12)
      : [];

    const events = [];
    for (let i = 0; i < arr.length; i++) {
      const tok = arr[i];
      if (!tok || tok === '-') continue;
      const target = resolveTargetNoteForToken(tok, activeChord, instrumentMode);
      if (!target) continue;
      events.push({
        stepIndex: i,
        beatLabel: labels[i] || String(i + 1),
        expectedTimeSec: barStartSec + i * stepDurSec,
        token: tok,
        direction: target.isMute ? 'mute' : 'note',
        isAccent: tok === 'R' || tok === '8',
        targetMidi: target.midi,
        targetPc: target.pc,
        targetNoteName: target.noteName,
        roleLabel: target.roleLabel,
        chordSymbol,
        chordPcs
      });
    }
    return events;
  }

  const BassGroovesAPI = {
    STEP_CYCLE,
    TOKEN_META,
    PRESETS,
    getStepCount,
    getStepLabels,
    cycleStepToken,
    getStepDisplaySymbol,
    getTokenMeta,
    getPresetById,
    getPresetsForTimeSig,
    adaptStepsLength,
    resolveBarSteps,
    midiToNoteName,
    resolveTargetNoteForToken,
    getExpectedBassEventsForBar
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.BassGrooves = BassGroovesAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BassGroovesAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
