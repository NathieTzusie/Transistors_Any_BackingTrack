(function (root) {
  'use strict';

  function resolveChords(chordsApi) {
    if (chordsApi) return chordsApi;
    if (root.BackingTrack && root.BackingTrack.Chords) return root.BackingTrack.Chords;
    if (typeof require === 'function') return require('./chords.js');
    return null;
  }

  const CATEGORIES = [
    { id: 'all', name: '全部' },
    { id: 'functional', name: '自然走向' },
    { id: 'secondary', name: '副属离调' },
    { id: 'tritone', name: '三全音替代' },
    { id: 'modal', name: '调式借用' }
  ];

  const RICH_GENRES = new Set(['jazz', 'neosoul', 'funk', 'ballad']);
  const POWER_GENRES = new Set(['metal']);

  function isDominantQuality(qKey) {
    return ['7', '9', '11', '13', '7b9', '7#9', '7b5', '7sus4', 'aug7'].includes(qKey);
  }

  function makeChordSymbol(Chords, songKey, pc, qualityKey, forceFlat) {
    const preferFlat = typeof forceFlat === 'boolean' ? forceFlat : Chords.keyPrefersFlat(songKey);
    const qDef = Chords.CHORD_QUALITIES[qualityKey] || Chords.CHORD_QUALITIES.maj;
    return Chords.pcToName((pc % 12 + 12) % 12, preferFlat) + qDef.label;
  }

  function adaptQualityForGenre(baseQ, genre) {
    if (POWER_GENRES.has(genre)) {
      if (baseQ === 'maj' || baseQ === 'm' || baseQ === 'maj7' || baseQ === 'm7') return '5';
      return baseQ;
    }
    if (RICH_GENRES.has(genre)) {
      if (baseQ === 'maj') return 'maj7';
      if (baseQ === 'm') return 'm7';
      if (baseQ === '7' && genre === 'neosoul') return '9';
      return baseQ;
    }
    return baseQ;
  }

  function getFunctionalNextSpecs(rel, mode) {
    if (mode === 'minor') {
      // Relative semitone offsets from minor tonic
      const map = {
        0:  [[5, 'm', 'iv'], [8, 'maj', 'VI'], [10, 'maj', 'VII'], [3, 'maj', 'III'], [7, '7', 'V7']],
        2:  [[7, '7', 'V7'], [5, 'm', 'iv'], [0, 'm', 'i']],
        3:  [[8, 'maj', 'VI'], [5, 'm', 'iv'], [10, 'maj', 'VII'], [7, '7', 'V7']],
        5:  [[7, '7', 'V7'], [10, 'maj', 'VII'], [0, 'm', 'i'], [8, 'maj', 'VI']],
        7:  [[0, 'm', 'i'], [8, 'maj', 'VI'], [5, 'm', 'iv']],
        8:  [[10, 'maj', 'VII'], [5, 'm', 'iv'], [7, '7', 'V7'], [2, 'm7b5', 'iiø7']],
        10: [[0, 'm', 'i'], [3, 'maj', 'III'], [8, 'maj', 'VI'], [7, '7', 'V7']]
      };
      return map[rel] || [[5, 'm', 'iv'], [8, 'maj', 'VI'], [10, 'maj', 'VII'], [7, '7', 'V7']];
    }

    const map = {
      0:  [[5, 'maj', 'IV'], [7, '7', 'V7'], [9, 'm', 'vi'], [2, 'm', 'ii'], [4, 'm', 'iii']],
      2:  [[7, '7', 'V7'], [5, 'maj', 'IV'], [9, 'm', 'vi'], [0, 'maj', 'I']],
      4:  [[9, 'm', 'vi'], [5, 'maj', 'IV'], [2, 'm', 'ii']],
      5:  [[7, '7', 'V7'], [0, 'maj', 'I'], [2, 'm', 'ii'], [9, 'm', 'vi']],
      7:  [[0, 'maj', 'I'], [9, 'm', 'vi'], [5, 'maj', 'IV']],
      9:  [[2, 'm', 'ii'], [5, 'maj', 'IV'], [7, '7', 'V7'], [4, 'm', 'iii']],
      11: [[0, 'maj', 'I'], [4, 'm', 'iii'], [9, 'm', 'vi']]
    };
    return map[rel] || [[5, 'maj', 'IV'], [7, '7', 'V7'], [9, 'm', 'vi'], [2, 'm', 'ii']];
  }

  function getRecommendations(opts, chordsApi) {
    const Chords = resolveChords(chordsApi);
    const options = opts || {};
    const songKey = {
      root: (options.songKey && options.songKey.root) || 'C',
      mode: (options.songKey && options.songKey.mode === 'minor') ? 'minor' : 'major'
    };
    const genre = options.genre || 'rock';
    const keyRootPc = Math.max(0, Chords.parseNoteName(songKey.root));

    const curParsed = options.currentChord && typeof options.currentChord === 'string'
      ? Chords.parseChord(options.currentChord, songKey)
      : (options.currentChord && options.currentChord.valid ? options.currentChord : null);
    const nextParsed = options.nextChord && typeof options.nextChord === 'string'
      ? Chords.parseChord(options.nextChord, songKey)
      : (options.nextChord && options.nextChord.valid ? options.nextChord : null);

    const curChord = curParsed && curParsed.type === 'chord' ? curParsed : null;
    const nextChord = nextParsed && nextParsed.type === 'chord' ? nextParsed : null;
    const curRel = curChord ? ((curChord.rootPc - keyRootPc) % 12 + 12) % 12 : 0;

    const items = [];
    const seen = new Set();
    const pushItem = (category, pc, qualityKey, roman, reason, forceFlat) => {
      const symbol = makeChordSymbol(Chords, songKey, pc, qualityKey, forceFlat);
      const key = `${category}:${symbol}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push({ category, symbol, roman, reason, qualityKey });
    };

    // 1. Functional diatonic next chords
    const funcSpecs = getFunctionalNextSpecs(curRel, songKey.mode);
    funcSpecs.forEach(([offset, baseQ, roman]) => {
      const adaptedQ = adaptQualityForGenre(baseQ, genre);
      const reason = curChord
        ? `顺承 ${curChord.symbol} 的常用进行`
        : `调内核心功能 (${roman})`;
      pushItem('functional', keyRootPc + offset, adaptedQ, roman, reason);
    });

    // 2. Secondary Dominants (V7/x)
    if (nextChord) {
      const secDomPc = (nextChord.rootPc + 7) % 12;
      const domQ = RICH_GENRES.has(genre) ? '7' : '7';
      pushItem('secondary', secDomPc, domQ, `V7/${nextChord.symbol}`, `强力引向下一和弦 ${nextChord.symbol}`);
    }
    const secSpecs = songKey.mode === 'minor'
      ? [
          [0, '7', 'V7/iv', '副属 → iv'],
          [2, '7', 'V7/V', '副属 → V'],
          [3, '7', 'V7/VI', '副属 → VI'],
          [7, '7b9', 'V7b9/i', '张力回到主和弦 i']
        ]
      : [
          [9, '7', 'V7/ii', '副属 → ii'],
          [0, '7', 'V7/IV', '副属 → IV'],
          [2, '7', 'V7/V', '副属 → V'],
          [4, '7', 'V7/vi', '副属 → vi']
        ];
    secSpecs.forEach(([offset, q, roman, reason]) => {
      pushItem('secondary', keyRootPc + offset, q, roman, reason);
    });

    // 3. Jazz Tritone Substitutions (bII7) - spell with flats conventionally
    if (curChord && isDominantQuality(curChord.qualityKey)) {
      const subPc = (curChord.rootPc + 6) % 12;
      pushItem('tritone', subPc, '7', 'SubV7', `替代 ${curChord.symbol}（共享 3/b7 导音）`, true);
    }
    if (nextChord) {
      const targetSubPc = (nextChord.rootPc + 1) % 12;
      pushItem('tritone', targetSubPc, '7', `bII7→${nextChord.symbol}`, `半音下行解决到 ${nextChord.symbol}`, true);
    }
    pushItem('tritone', keyRootPc + 1, '7', 'bII7', songKey.mode === 'minor' ? '半音解决至主和弦 i' : '替代 V7 半音解决至 I', true);
    pushItem('tritone', keyRootPc + 8, '7', 'bVI7', '替代 V7/V 制造低音半音下行', true);

    // 4. Parallel Modal Interchange (Borrowed chords)
    const modalSpecs = songKey.mode === 'minor'
      ? [
          [5, '7', 'IV7', 'Dorian 明亮四级属七', undefined],
          [1, 'maj7', 'bIImaj7', 'Phrygian 暗黑那不勒斯', true],
          [0, 'maj7', 'Imaj7', 'Picardy 同主音大调收束', undefined],
          [7, '7#9', 'V7#9', 'Hendrix 蓝调张力属和弦', undefined]
        ]
      : [
          [5, 'm', 'iv', '借用同主音小调 iv（抒情）', undefined],
          [5, 'm6', 'iv6', '小四六和弦（经典电影感）', undefined],
          [8, 'maj7', 'bVImaj7', '借用 bVI（史诗感上行）', true],
          [10, '7', 'bVII7', '借用 bVII（摇滚/布鲁斯回旋）', true],
          [3, 'maj7', 'bIIImaj7', '借用 bIII 扩宽和声色彩', true]
        ];
    modalSpecs.forEach(([offset, q, roman, reason, forceFlat]) => {
      pushItem('modal', keyRootPc + offset, q, roman, reason, forceFlat);
    });

    const contextParts = [`${songKey.root}${songKey.mode === 'minor' ? ' 小调' : ' 大调'}`];
    if (curChord) contextParts.push(`当前 ${curChord.symbol}`);
    if (nextChord) contextParts.push(`接续 ${nextChord.symbol}`);

    return {
      contextLabel: contextParts.join(' · '),
      categories: CATEGORIES,
      items
    };
  }

  const HarmonyAdvisorAPI = {
    CATEGORIES,
    getRecommendations
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.HarmonyAdvisor = HarmonyAdvisorAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = HarmonyAdvisorAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
