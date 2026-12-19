(function (root) {
  'use strict';

  const Chords = root.BackingTrack ? root.BackingTrack.Chords : require('./chords.js');

  const DIFFICULTIES = [
    { id: 'triads',    name: '顺阶三和弦' },
    { id: 'sevenths',  name: '顺阶七和弦' },
    { id: 'secondary', name: '含副属离调和弦' }
  ];

  // Candidate chord definitions relative to tonic (semitone offset + qualityKey)
  const CANDIDATE_SPECS = {
    major: {
      triads: [
        { offset: 0,  q: 'maj', label: 'I',    role: '主和弦' },
        { offset: 2,  q: 'm',   label: 'ii',   role: '二级下属' },
        { offset: 4,  q: 'm',   label: 'iii',  role: '三级中音' },
        { offset: 5,  q: 'maj', label: 'IV',   role: '四级下属' },
        { offset: 7,  q: 'maj', label: 'V',    role: '五级属' },
        { offset: 9,  q: 'm',   label: 'vi',   role: '六级关系小' },
        { offset: 11, q: 'dim', label: 'vii°', role: '七级导音' }
      ],
      sevenths: [
        { offset: 0,  q: 'maj7', label: 'Imaj7',  role: '主七和弦' },
        { offset: 2,  q: 'm7',   label: 'ii7',    role: '二级小七' },
        { offset: 4,  q: 'm7',   label: 'iii7',   role: '三级小七' },
        { offset: 5,  q: 'maj7', label: 'IVmaj7', role: '四级大七' },
        { offset: 7,  q: '7',    label: 'V7',     role: '五级属七' },
        { offset: 9,  q: 'm7',   label: 'vi7',    role: '六级小七' },
        { offset: 11, q: 'm7b5', label: 'viiø7',  role: '半减七' }
      ],
      secondary: [
        { offset: 0, q: 'maj7', label: 'Imaj7',  role: '主七和弦' },
        { offset: 2, q: 'm7',   label: 'ii7',    role: '二级小七' },
        { offset: 4, q: 'm7',   label: 'iii7',   role: '三级小七' },
        { offset: 5, q: 'maj7', label: 'IVmaj7', role: '四级大七' },
        { offset: 7, q: '7',    label: 'V7',     role: '五级属七' },
        { offset: 9, q: 'm7',   label: 'vi7',    role: '六级小七' },
        { offset: 0, q: '7',    label: 'V7/IV',  role: '副属 → IV' },
        { offset: 2, q: '7',    label: 'V7/V',   role: '副属 → V' },
        { offset: 4, q: '7',    label: 'V7/vi',  role: '副属 → vi' },
        { offset: 9, q: '7',    label: 'V7/ii',  role: '副属 → ii' }
      ]
    },
    minor: {
      triads: [
        { offset: 0,  q: 'm',   label: 'i',   role: '小调主' },
        { offset: 2,  q: 'dim', label: 'ii°', role: '二级减' },
        { offset: 3,  q: 'maj', label: 'III', role: '关系大调' },
        { offset: 5,  q: 'm',   label: 'iv',  role: '四级下属' },
        { offset: 7,  q: 'm',   label: 'v',   role: '自然五级' },
        { offset: 7,  q: 'maj', label: 'V',   role: '和声属' },
        { offset: 8,  q: 'maj', label: 'VI',  role: '六级下属' },
        { offset: 10, q: 'maj', label: 'VII', role: '自然七级' }
      ],
      sevenths: [
        { offset: 0,  q: 'm7',   label: 'im7',    role: '主小七' },
        { offset: 2,  q: 'm7b5', label: 'iiø7',   role: '半减七' },
        { offset: 3,  q: 'maj7', label: 'IIImaj7', role: '关系大七' },
        { offset: 5,  q: 'm7',   label: 'iv7',    role: '四级小七' },
        { offset: 7,  q: 'm7',   label: 'v7',     role: '自然五级' },
        { offset: 7,  q: '7',    label: 'V7',     role: '和声属七' },
        { offset: 8,  q: 'maj7', label: 'VImaj7', role: '六级大七' },
        { offset: 10, q: '7',    label: 'VII7',   role: '自然七级' }
      ],
      secondary: [
        { offset: 0,  q: 'm7',   label: 'im7',    role: '主小七' },
        { offset: 2,  q: 'm7b5', label: 'iiø7',   role: '半减七' },
        { offset: 3,  q: 'maj7', label: 'IIImaj7', role: '关系大七' },
        { offset: 5,  q: 'm7',   label: 'iv7',    role: '四级小七' },
        { offset: 7,  q: '7',    label: 'V7',     role: '和声属七' },
        { offset: 8,  q: 'maj7', label: 'VImaj7', role: '六级大七' },
        { offset: 10, q: '7',    label: 'VII7',   role: '自然七级' },
        { offset: 0,  q: '7',    label: 'V7/iv',  role: '副属 → iv' },
        { offset: 2,  q: '7',    label: 'V7/V',   role: '副属 → V' },
        { offset: 3,  q: '7',    label: 'V7/VI',  role: '副属 → VI' }
      ]
    }
  };

  // Curated 4-bar functional progression templates (indices refer to CANDIDATE_SPECS[mode][difficulty])
  const TEMPLATES = {
    major: {
      triads: [
        ['I', 'V', 'vi', 'IV'],
        ['I', 'vi', 'ii', 'V'],
        ['I', 'vi', 'IV', 'V'],
        ['IV', 'V', 'iii', 'vi'],
        ['ii', 'V', 'I', 'vi'],
        ['I', 'IV', 'vi', 'V']
      ],
      sevenths: [
        ['ii7', 'V7', 'Imaj7', 'vi7'],
        ['Imaj7', 'vi7', 'ii7', 'V7'],
        ['Imaj7', 'IVmaj7', 'iii7', 'vi7'],
        ['IVmaj7', 'V7', 'iii7', 'vi7'],
        ['Imaj7', 'IVmaj7', 'viiø7', 'iii7'],
        ['ii7', 'V7', 'Imaj7', 'IVmaj7']
      ],
      secondary: [
        ['Imaj7', 'V7/ii', 'ii7', 'V7'],
        ['Imaj7', 'V7/vi', 'vi7', 'IVmaj7'],
        ['ii7', 'V7/V', 'V7', 'Imaj7'],
        ['Imaj7', 'V7/IV', 'IVmaj7', 'V7'],
        ['IVmaj7', 'V7/vi', 'vi7', 'ii7'],
        ['vi7', 'V7/V', 'V7', 'Imaj7']
      ]
    },
    minor: {
      triads: [
        ['i', 'VI', 'III', 'VII'],
        ['i', 'iv', 'V', 'i'],
        ['i', 'VI', 'iv', 'V'],
        ['i', 'iv', 'VII', 'III'],
        ['i', 'VII', 'VI', 'V'],
        ['i', 'ii°', 'V', 'i']
      ],
      sevenths: [
        ['im7', 'iv7', 'VII7', 'IIImaj7'],
        ['im7', 'iiø7', 'V7', 'im7'],
        ['im7', 'VImaj7', 'iiø7', 'V7'],
        ['im7', 'VImaj7', 'IIImaj7', 'VII7'],
        ['im7', 'v7', 'VImaj7', 'V7'],
        ['iv7', 'VII7', 'IIImaj7', 'V7']
      ],
      secondary: [
        ['im7', 'V7/iv', 'iv7', 'V7'],
        ['im7', 'VImaj7', 'V7/V', 'V7'],
        ['im7', 'V7/VI', 'VImaj7', 'V7'],
        ['im7', 'iiø7', 'V7/iv', 'iv7'],
        ['VImaj7', 'VII7', 'V7/V', 'V7'],
        ['im7', 'V7/iv', 'iv7', 'iiø7']
      ]
    }
  };

  function buildSymbol(songKey, offset, qualityKey) {
    const rootPc = Math.max(0, Chords.parseNoteName((songKey && songKey.root) || 'C'));
    const preferFlat = Chords.keyPrefersFlat(songKey);
    const qDef = Chords.CHORD_QUALITIES[qualityKey] || Chords.CHORD_QUALITIES.maj;
    return Chords.pcToName(rootPc + offset, preferFlat) + qDef.label;
  }

  function normalizeDifficulty(diff) {
    return (diff === 'triads' || diff === 'sevenths' || diff === 'secondary') ? diff : 'triads';
  }

  function normalizeBarCount(count) {
    return Number(count) === 8 ? 8 : 4;
  }

  function buildCandidatePool(songKey, difficulty) {
    const safeKey = {
      root: (songKey && songKey.root) || 'A',
      mode: (songKey && songKey.mode === 'minor') ? 'minor' : 'major'
    };
    const diff = normalizeDifficulty(difficulty);
    const specs = CANDIDATE_SPECS[safeKey.mode][diff];
    return specs.map((s) => ({
      symbol: buildSymbol(safeKey, s.offset, s.q),
      roman: s.label,
      role: s.role,
      offset: s.offset,
      qualityKey: s.q
    }));
  }

  function isDominantFamily(qKey) {
    return ['7', '9', '11', '13', '7b9', '7#9', '7b5', '7sus4', 'aug7'].includes(qKey);
  }

  function isMinorFamily(qKey) {
    return ['m', 'm7', 'm9', 'm11', 'm13', 'm6', 'madd9', 'mMaj7'].includes(qKey);
  }

  function isMajorFamily(qKey) {
    return ['maj', 'maj7', 'maj9', 'maj13', '6', '6/9', 'add9', 'add11'].includes(qKey);
  }

  function isDimFamily(qKey) {
    return ['dim', 'dim7', 'm7b5'].includes(qKey);
  }

  function analyzeChordInKey(chordSymbol, songKey) {
    if (!chordSymbol || chordSymbol === 'NC' || chordSymbol === 'N.C.' || chordSymbol === 'hold') {
      return { symbol: 'N.C.', roman: 'N.C.', role: '休止' };
    }
    const safeKey = {
      root: (songKey && songKey.root) || 'A',
      mode: (songKey && songKey.mode === 'minor') ? 'minor' : 'major'
    };
    const parsed = Chords.parseChord(chordSymbol, safeKey);
    if (!parsed.valid || parsed.type !== 'chord') {
      return { symbol: String(chordSymbol), roman: '?', role: '非和弦' };
    }

    const keyRootPc = Math.max(0, Chords.parseNoteName(safeKey.root));
    const rel = ((parsed.rootPc - keyRootPc) % 12 + 12) % 12;
    const q = parsed.qualityKey;

    // Secondary dominant recognition (check before generic diatonic labels)
    if (safeKey.mode === 'major') {
      if (rel === 0 && isDominantFamily(q)) return { symbol: parsed.symbol, roman: 'V7/IV', role: '副属 → IV' };
      if (rel === 2 && isDominantFamily(q)) return { symbol: parsed.symbol, roman: 'V7/V', role: '副属 → V' };
      if (rel === 4 && isDominantFamily(q)) return { symbol: parsed.symbol, roman: 'V7/vi', role: '副属 → vi' };
      if (rel === 9 && isDominantFamily(q)) return { symbol: parsed.symbol, roman: 'V7/ii', role: '副属 → ii' };

      const sevSuffix = q === 'maj7' || q === 'maj9' || q === 'maj13' ? 'maj7'
        : (q === 'm7' || q === 'm9' || q === 'm11' || q === 'm13' ? '7'
          : (q === 'm7b5' ? 'ø7' : (isDominantFamily(q) ? '7' : '')));

      if (rel === 0 && isMajorFamily(q)) return { symbol: parsed.symbol, roman: 'I' + sevSuffix, role: sevSuffix ? '主七和弦' : '主和弦' };
      if (rel === 2 && isMinorFamily(q)) return { symbol: parsed.symbol, roman: 'ii' + sevSuffix, role: '二级下属' };
      if (rel === 4 && isMinorFamily(q)) return { symbol: parsed.symbol, roman: 'iii' + sevSuffix, role: '三级中音' };
      if (rel === 5 && isMajorFamily(q)) return { symbol: parsed.symbol, roman: 'IV' + sevSuffix, role: '四级下属' };
      if (rel === 7 && (isMajorFamily(q) || isDominantFamily(q))) return { symbol: parsed.symbol, roman: 'V' + (isDominantFamily(q) ? '7' : sevSuffix), role: '五级属' };
      if (rel === 9 && isMinorFamily(q)) return { symbol: parsed.symbol, roman: 'vi' + sevSuffix, role: '六级关系小' };
      if (rel === 11 && isDimFamily(q)) return { symbol: parsed.symbol, roman: q === 'm7b5' ? 'viiø7' : 'vii°', role: '七级导音' };

      // Common modal mixture chords in major
      if (rel === 5 && isMinorFamily(q)) return { symbol: parsed.symbol, roman: 'iv' + sevSuffix, role: '借用小四级' };
      if (rel === 8 && isMajorFamily(q)) return { symbol: parsed.symbol, roman: 'bVI' + sevSuffix, role: '借用降六级' };
      if (rel === 10 && (isMajorFamily(q) || isDominantFamily(q))) return { symbol: parsed.symbol, roman: 'bVII' + (isDominantFamily(q) ? '7' : ''), role: '借用降七级' };
      if (rel === 3 && isMajorFamily(q)) return { symbol: parsed.symbol, roman: 'bIII' + sevSuffix, role: '借用降三级' };
    } else {
      if (rel === 0 && isDominantFamily(q)) return { symbol: parsed.symbol, roman: 'V7/iv', role: '副属 → iv' };
      if (rel === 2 && isDominantFamily(q)) return { symbol: parsed.symbol, roman: 'V7/V', role: '副属 → V' };
      if (rel === 3 && isDominantFamily(q)) return { symbol: parsed.symbol, roman: 'V7/VI', role: '副属 → VI' };

      const sevSuffix = q === 'maj7' || q === 'maj9' || q === 'maj13' ? 'maj7'
        : (q === 'm7' || q === 'm9' || q === 'm11' || q === 'm13' ? '7'
          : (q === 'm7b5' ? 'ø7' : (isDominantFamily(q) ? '7' : '')));

      if (rel === 0 && isMinorFamily(q)) return { symbol: parsed.symbol, roman: 'i' + sevSuffix, role: sevSuffix ? '主小七' : '小调主' };
      if (rel === 2 && isDimFamily(q)) return { symbol: parsed.symbol, roman: q === 'm7b5' ? 'iiø7' : 'ii°', role: '二级半减' };
      if (rel === 3 && isMajorFamily(q)) return { symbol: parsed.symbol, roman: 'III' + sevSuffix, role: '关系大调' };
      if (rel === 5 && isMinorFamily(q)) return { symbol: parsed.symbol, roman: 'iv' + sevSuffix, role: '四级下属' };
      if (rel === 7 && isMinorFamily(q)) return { symbol: parsed.symbol, roman: 'v' + sevSuffix, role: '自然五级' };
      if (rel === 7 && (isMajorFamily(q) || isDominantFamily(q))) return { symbol: parsed.symbol, roman: 'V' + (isDominantFamily(q) ? '7' : ''), role: '和声属' };
      if (rel === 8 && isMajorFamily(q)) return { symbol: parsed.symbol, roman: 'VI' + sevSuffix, role: '六级下属' };
      if (rel === 10 && (isMajorFamily(q) || isDominantFamily(q))) return { symbol: parsed.symbol, roman: 'VII' + (isDominantFamily(q) ? '7' : ''), role: '自然七级' };
    }

    const chromLabels = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
    const base = chromLabels[rel] || '?';
    return {
      symbol: parsed.symbol,
      roman: isMinorFamily(q) ? base.toLowerCase() + (q === 'm' ? '' : q.slice(1)) : base + (q === 'maj' ? '' : q),
      role: '离调 / 色彩'
    };
  }

  function chordsMatch(symA, symB, songKey) {
    if (!symA || !symB) return false;
    const a = Chords.parseChord(symA, songKey);
    const b = Chords.parseChord(symB, songKey);
    if (!a.valid || !b.valid) return String(symA).trim() === String(symB).trim();
    return a.type === b.type && a.rootPc === b.rootPc && a.qualityKey === b.qualityKey;
  }

  function createSession(opts) {
    const options = opts || {};
    const rng = typeof options.rng === 'function' ? options.rng : Math.random;

    const config = {
      difficulty: normalizeDifficulty(options.difficulty || 'triads'),
      barCount: normalizeBarCount(options.barCount || 4)
    };

    const stats = {
      streak: 0,
      bestStreak: 0,
      solvedCount: 0
    };

    let question = null;
    let selectedBarIndex = 0;
    let guesses = [];
    let barResults = []; // 'pending' | 'correct' | 'wrong'
    let revealed = false;
    let completed = false;
    let hadMistake = false;
    let loopBarIndex = null;
    let lastDsl = '';

    function pickTemplateIndex(len, excludeIdx) {
      if (len <= 1) return 0;
      let idx = Math.floor(rng() * len) % len;
      if (idx < 0) idx = 0;
      if (idx === excludeIdx) idx = (idx + 1) % len;
      return idx;
    }

    function configure(patch) {
      if (!patch || typeof patch !== 'object') return Object.assign({}, config);
      if (patch.difficulty !== undefined) config.difficulty = normalizeDifficulty(patch.difficulty);
      if (patch.barCount !== undefined) config.barCount = normalizeBarCount(patch.barCount);
      return Object.assign({}, config);
    }

    function resetAttemptState(barCount) {
      selectedBarIndex = 0;
      guesses = new Array(barCount).fill(null);
      barResults = new Array(barCount).fill('pending');
      revealed = false;
      completed = false;
      hadMistake = false;
      loopBarIndex = null;
    }

    function generateQuestion(songKey, overrideCfg) {
      if (overrideCfg) configure(overrideCfg);
      const safeKey = {
        root: (songKey && songKey.root) || 'A',
        mode: (songKey && songKey.mode === 'minor') ? 'minor' : 'major'
      };
      const candidates = buildCandidatePool(safeKey, config.difficulty);
      const byRoman = new Map(candidates.map((c) => [c.roman, c]));
      const list = TEMPLATES[safeKey.mode][config.difficulty];

      let labels = [];
      let dsl = '';
      for (let attempt = 0; attempt < 4; attempt++) {
        const firstIdx = pickTemplateIndex(list.length, -1);
        labels = list[firstIdx].slice();
        if (config.barCount === 8) {
          const secondIdx = pickTemplateIndex(list.length, firstIdx);
          labels = labels.concat(list[secondIdx]);
        }
        const barSymbols = labels.map((lbl) => (byRoman.get(lbl) ? byRoman.get(lbl).symbol : candidates[0].symbol));
        dsl = '| ' + barSymbols.join(' | ') + ' |';
        if (dsl !== lastDsl || list.length <= 1) break;
      }
      lastDsl = dsl;

      const bars = labels.map((lbl, barIndex) => {
        const c = byRoman.get(lbl) || candidates[0];
        return {
          barIndex,
          symbol: c.symbol,
          roman: c.roman,
          role: c.role
        };
      });

      question = {
        songKey: safeKey,
        difficulty: config.difficulty,
        barCount: bars.length,
        bars,
        candidates,
        dsl,
        isCustomSynced: false
      };
      resetAttemptState(bars.length);
      return getState();
    }

    function syncFromProgression(appState) {
      const safeKey = {
        root: (appState && appState.songKey && appState.songKey.root) || 'A',
        mode: (appState && appState.songKey && appState.songKey.mode === 'minor') ? 'minor' : 'major'
      };
      const mainBars = (appState && appState.sections && appState.sections.main) || [];
      const candidates = buildCandidatePool(safeKey, config.difficulty);

      const bars = mainBars.map((bar, barIndex) => {
        const rawBeats = (bar && bar.beats) || [];
        let firstChord = null;
        for (const tok of rawBeats) {
          if (tok && tok !== 'NC' && tok !== 'hold') {
            firstChord = tok;
            break;
          }
        }
        const info = analyzeChordInKey(firstChord || 'NC', safeKey);
        if (info.symbol !== 'N.C.' && !candidates.some((c) => chordsMatch(c.symbol, info.symbol, safeKey))) {
          candidates.push({
            symbol: info.symbol,
            roman: info.roman,
            role: info.role
          });
        }
        return {
          barIndex,
          symbol: info.symbol,
          roman: info.roman,
          role: info.role
        };
      });

      question = {
        songKey: safeKey,
        difficulty: config.difficulty,
        barCount: bars.length,
        bars,
        candidates,
        dsl: Chords.serializeTrackToDSL(appState),
        isCustomSynced: true
      };
      resetAttemptState(bars.length);
      return getState();
    }

    function selectBar(barIndex) {
      if (!question || !question.bars.length) return 0;
      selectedBarIndex = Math.max(0, Math.min(question.bars.length - 1, Math.round(Number(barIndex) || 0)));
      return selectedBarIndex;
    }

    function toggleSingleBarLoop(barIndex) {
      if (!question || !question.bars.length) {
        loopBarIndex = null;
        return null;
      }
      const target = barIndex !== undefined && barIndex !== null
        ? selectBar(barIndex)
        : selectedBarIndex;
      loopBarIndex = loopBarIndex === target ? null : target;
      return loopBarIndex;
    }

    function clearSingleBarLoop() {
      loopBarIndex = null;
      return null;
    }

    function submitGuess(barIndex, candidateSymbol) {
      if (!question || !question.bars.length) {
        return { correct: false, completed: false, revealed, state: getState() };
      }
      const idx = barIndex !== undefined && barIndex !== null
        ? Math.max(0, Math.min(question.bars.length - 1, Math.round(Number(barIndex) || 0)))
        : selectedBarIndex;
      const target = question.bars[idx];
      const correct = chordsMatch(candidateSymbol, target.symbol, question.songKey);

      if (correct) {
        barResults[idx] = 'correct';
        guesses[idx] = target.symbol;

        const allSolved = barResults.every((r) => r === 'correct');
        if (allSolved) {
          if (!completed) {
            completed = true;
            revealed = true;
            stats.solvedCount++;
            if (!hadMistake) {
              stats.streak++;
              if (stats.streak > stats.bestStreak) stats.bestStreak = stats.streak;
            } else {
              stats.streak = 0;
            }
          }
        } else {
          // Advance focus to the next unsolved bar
          for (let step = 1; step <= question.bars.length; step++) {
            const nextIdx = (idx + step) % question.bars.length;
            if (barResults[nextIdx] !== 'correct') {
              selectedBarIndex = nextIdx;
              break;
            }
          }
        }
      } else {
        barResults[idx] = 'wrong';
        guesses[idx] = candidateSymbol;
        hadMistake = true;
        stats.streak = 0;
        selectedBarIndex = idx;
      }

      return {
        correct,
        barIndex: idx,
        completed,
        revealed,
        target,
        state: getState()
      };
    }

    function toggleReveal() {
      if (!question) return revealed;
      if (!revealed) {
        revealed = true;
        if (!completed) {
          hadMistake = true;
          stats.streak = 0;
        }
      } else if (!completed) {
        revealed = false;
      }
      return revealed;
    }

    function getState() {
      const romanFormula = question
        ? question.bars.map((b) => b.roman).join(' → ')
        : '';
      return {
        config: Object.assign({}, config),
        question: question
          ? Object.assign({}, question, {
              bars: question.bars.map((b) => Object.assign({}, b)),
              candidates: question.candidates.map((c) => Object.assign({}, c))
            })
          : null,
        selectedBarIndex,
        guesses: guesses.slice(),
        barResults: barResults.slice(),
        revealed,
        completed,
        hadMistake,
        loopBarIndex,
        stats: Object.assign({}, stats),
        romanFormula
      };
    }

    return {
      configure,
      generateQuestion,
      syncFromProgression,
      selectBar,
      toggleSingleBarLoop,
      clearSingleBarLoop,
      submitGuess,
      toggleReveal,
      getState
    };
  }

  const EarTrainerAPI = {
    DIFFICULTIES,
    buildCandidatePool,
    analyzeChordInKey,
    chordsMatch,
    createSession
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.EarTrainer = EarTrainerAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = EarTrainerAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
