(function (root) {
  'use strict';

  const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const MAJOR_FLAT_KEY_PCS = new Set([5, 10, 3, 8, 1, 6]); // F, Bb, Eb, Ab, Db, Gb
  const MINOR_FLAT_KEY_PCS = new Set([2, 7, 0, 5, 10, 3]); // Dm, Gm, Cm, Fm, Bbm, Ebm

  const NOTE_TO_PC = {
    'C': 0, 'B#': 0,
    'C#': 1, 'DB': 1,
    'D': 2,
    'D#': 3, 'EB': 3,
    'E': 4, 'FB': 4,
    'F': 5, 'E#': 5,
    'F#': 6, 'GB': 6,
    'G': 7,
    'G#': 8, 'AB': 8,
    'A': 9,
    'A#': 10, 'BB': 10,
    'B': 11, 'CB': 11
  };

  function normalizeAccidentals(str) {
    return String(str || '')
      .replace(/♯/g, '#')
      .replace(/♭/g, 'b')
      .replace(/△/g, 'Δ');
  }

  function parseNoteName(str) {
    if (!str) return -1;
    const clean = normalizeAccidentals(str).trim();
    const match = clean.match(/^([A-Ga-g])([#b]?)$/);
    if (!match) return -1;
    const key = (match[1].toUpperCase() + (match[2] || '').toUpperCase());
    return Object.prototype.hasOwnProperty.call(NOTE_TO_PC, key) ? NOTE_TO_PC[key] : -1;
  }

  function pcToName(pc, preferFlat) {
    const idx = ((pc % 12) + 12) % 12;
    return preferFlat ? NOTE_NAMES_FLAT[idx] : NOTE_NAMES_SHARP[idx];
  }

  function keyPrefersFlat(songKey) {
    if (!songKey) return false;
    if (songKey.root && songKey.root.includes('b')) return true;
    if (songKey.root && songKey.root.includes('#')) return false;
    const keyPc = typeof songKey.rootPc === 'number'
      ? songKey.rootPc
      : parseNoteName(songKey.root || 'C');
    const normPc = ((keyPc % 12) + 12) % 12;
    return songKey.mode === 'minor'
      ? MINOR_FLAT_KEY_PCS.has(normPc)
      : MAJOR_FLAT_KEY_PCS.has(normPc);
  }

  function shouldPreferFlat(rootName, songKey) {
    if (rootName && rootName.includes('b')) return true;
    if (rootName && rootName.includes('#')) return false;
    return keyPrefersFlat(songKey);
  }

  // Canonical chord quality definitions
  const CHORD_QUALITIES = {
    maj:     { label: '',        intervals: [0, 4, 7],             category: 'triad',    family: 'major' },
    m:       { label: 'm',       intervals: [0, 3, 7],             category: 'triad',    family: 'minor' },
    '7':     { label: '7',       intervals: [0, 4, 7, 10],         category: 'seventh',  family: 'dominant' },
    m7:      { label: 'm7',      intervals: [0, 3, 7, 10],         category: 'seventh',  family: 'minor' },
    maj7:    { label: 'maj7',    intervals: [0, 4, 7, 11],         category: 'seventh',  family: 'major' },
    mMaj7:   { label: 'mMaj7',   intervals: [0, 3, 7, 11],         category: 'seventh',  family: 'minorMajor' },
    aug:     { label: 'aug',     intervals: [0, 4, 8],             category: 'triad',    family: 'augmented' },
    aug7:    { label: 'aug7',    intervals: [0, 4, 8, 10],         category: 'altered',  family: 'dominantAlt' },
    augMaj7: { label: 'augMaj7', intervals: [0, 4, 8, 11],         category: 'seventh',  family: 'augmented' },
    dim:     { label: 'dim',     intervals: [0, 3, 6],             category: 'triad',    family: 'diminished' },
    dim7:    { label: 'dim7',    intervals: [0, 3, 6, 9],          category: 'seventh',  family: 'diminished' },
    m7b5:    { label: 'm7b5',    intervals: [0, 3, 6, 10],         category: 'seventh',  family: 'halfDim' },
    sus2:    { label: 'sus2',    intervals: [0, 2, 7],             category: 'sus',      family: 'sus' },
    sus4:    { label: 'sus4',    intervals: [0, 5, 7],             category: 'sus',      family: 'sus' },
    '7sus4': { label: '7sus4',   intervals: [0, 5, 7, 10],         category: 'sus',      family: 'dominantSus' },
    '5':     { label: '5',       intervals: [0, 7],                category: 'power',    family: 'power' },
    '6':     { label: '6',       intervals: [0, 4, 7, 9],          category: 'sixth',    family: 'major' },
    m6:      { label: 'm6',      intervals: [0, 3, 7, 9],          category: 'sixth',    family: 'minor' },
    '6/9':   { label: '6/9',     intervals: [0, 4, 7, 9, 14],      category: 'extended', family: 'major' },
    add9:    { label: 'add9',    intervals: [0, 4, 7, 14],         category: 'added',    family: 'major' },
    madd9:   { label: 'madd9',   intervals: [0, 3, 7, 14],         category: 'added',    family: 'minor' },
    add11:   { label: 'add11',   intervals: [0, 4, 7, 17],         category: 'added',    family: 'major' },
    '9':     { label: '9',       intervals: [0, 4, 7, 10, 14],     category: 'extended', family: 'dominant' },
    maj9:    { label: 'maj9',    intervals: [0, 4, 7, 11, 14],     category: 'extended', family: 'major' },
    m9:      { label: 'm9',      intervals: [0, 3, 7, 10, 14],     category: 'extended', family: 'minor' },
    '7b9':   { label: '7b9',     intervals: [0, 4, 7, 10, 13],     category: 'altered',  family: 'dominantAlt' },
    '7#9':   { label: '7#9',     intervals: [0, 4, 7, 10, 15],     category: 'altered',  family: 'dominantAlt' },
    '7b5':   { label: '7b5',     intervals: [0, 4, 6, 10],         category: 'altered',  family: 'dominantAlt' },
    '11':    { label: '11',      intervals: [0, 4, 7, 10, 14, 17], category: 'extended', family: 'dominantSus' },
    m11:     { label: 'm11',     intervals: [0, 3, 7, 10, 14, 17], category: 'extended', family: 'minor' },
    '13':    { label: '13',      intervals: [0, 4, 7, 10, 14, 21], category: 'extended', family: 'dominant' },
    maj13:   { label: 'maj13',   intervals: [0, 4, 7, 11, 14, 21], category: 'extended', family: 'major' },
    m13:     { label: 'm13',     intervals: [0, 3, 7, 10, 14, 21], category: 'extended', family: 'minor' }
  };

  // Explicit alias map: exact match first, case-aware for M vs m
  const QUALITY_ALIASES = new Map([
    ['', 'maj'],
    ['maj', 'maj'],
    ['M', 'maj'],
    ['Δ', 'maj'],
    ['m', 'm'],
    ['min', 'm'],
    ['-', 'm'],
    ['7', '7'],
    ['dom7', '7'],
    ['m7', 'm7'],
    ['min7', 'm7'],
    ['-7', 'm7'],
    ['maj7', 'maj7'],
    ['M7', 'maj7'],
    ['Δ7', 'maj7'],
    ['Ma7', 'maj7'],
    ['mMaj7', 'mMaj7'],
    ['mmaj7', 'mMaj7'],
    ['m(maj7)', 'mMaj7'],
    ['minMaj7', 'mMaj7'],
    ['min(maj7)', 'mMaj7'],
    ['-maj7', 'mMaj7'],
    ['mΔ7', 'mMaj7'],
    ['aug', 'aug'],
    ['+', 'aug'],
    ['aug7', 'aug7'],
    ['+7', 'aug7'],
    ['7#5', 'aug7'],
    ['7+5', 'aug7'],
    ['7(#5)', 'aug7'],
    ['augMaj7', 'augMaj7'],
    ['augmaj7', 'augMaj7'],
    ['maj7#5', 'augMaj7'],
    ['M7#5', 'augMaj7'],
    ['+maj7', 'augMaj7'],
    ['dim', 'dim'],
    ['°', 'dim'],
    ['o', 'dim'],
    ['dim7', 'dim7'],
    ['°7', 'dim7'],
    ['o7', 'dim7'],
    ['m7b5', 'm7b5'],
    ['m7(b5)', 'm7b5'],
    ['min7b5', 'm7b5'],
    ['-7b5', 'm7b5'],
    ['ø', 'm7b5'],
    ['ø7', 'm7b5'],
    ['sus2', 'sus2'],
    ['sus4', 'sus4'],
    ['sus', 'sus4'],
    ['7sus4', '7sus4'],
    ['7sus', '7sus4'],
    ['5', '5'],
    ['6', '6'],
    ['m6', 'm6'],
    ['min6', 'm6'],
    ['-6', 'm6'],
    ['6/9', '6/9'],
    ['69', '6/9'],
    ['add9', 'add9'],
    ['(add9)', 'add9'],
    ['add2', 'add9'],
    ['madd9', 'madd9'],
    ['minadd9', 'madd9'],
    ['-add9', 'madd9'],
    ['m(add9)', 'madd9'],
    ['add11', 'add11'],
    ['add4', 'add11'],
    ['9', '9'],
    ['maj9', 'maj9'],
    ['M9', 'maj9'],
    ['Δ9', 'maj9'],
    ['m9', 'm9'],
    ['min9', 'm9'],
    ['-9', 'm9'],
    ['7b9', '7b9'],
    ['7(b9)', '7b9'],
    ['7#9', '7#9'],
    ['7(#9)', '7#9'],
    ['7b5', '7b5'],
    ['7(b5)', '7b5'],
    ['11', '11'],
    ['m11', 'm11'],
    ['min11', 'm11'],
    ['-11', 'm11'],
    ['13', '13'],
    ['maj13', 'maj13'],
    ['M13', 'maj13'],
    ['Δ13', 'maj13'],
    ['m13', 'm13'],
    ['min13', 'm13'],
    ['-13', 'm13']
  ]);

  // Lowercase fallback aliases (skipping ambiguous 'm' vs 'M' and 'm7' vs 'M7')
  const CASE_INSENSITIVE_ALIASES = new Map();
  for (const [alias, key] of QUALITY_ALIASES.entries()) {
    if (alias === 'M' || alias === 'M7' || alias === 'M9' || alias === 'M13' || alias === 'M7#5') continue;
    const lc = alias.toLowerCase();
    if (!CASE_INSENSITIVE_ALIASES.has(lc)) {
      CASE_INSENSITIVE_ALIASES.set(lc, key);
    }
  }

  function resolveQuality(rawSuffix) {
    const cleaned = normalizeAccidentals(rawSuffix).trim();
    if (QUALITY_ALIASES.has(cleaned)) return QUALITY_ALIASES.get(cleaned);
    // Strip harmless outer parens if someone wrote C(maj7) or C(m7)
    const unparen = cleaned.replace(/^\((.+)\)$/, '$1');
    if (QUALITY_ALIASES.has(unparen)) return QUALITY_ALIASES.get(unparen);
    const lc = unparen.toLowerCase();
    if (CASE_INSENSITIVE_ALIASES.has(lc)) return CASE_INSENSITIVE_ALIASES.get(lc);
    return null;
  }

  // Scale intervals for electric guitar solo coaching
  const SCALES = {
    major:           { name: '大调音阶 (Ionian)',              intervals: [0, 2, 4, 5, 7, 9, 11] },
    minor:           { name: '自然小调 (Aeolian)',             intervals: [0, 2, 3, 5, 7, 8, 10] },
    dorian:          { name: 'Dorian 小调',                    intervals: [0, 2, 3, 5, 7, 9, 10] },
    phrygianDom:     { name: 'Phrygian Dominant (西班牙风)',    intervals: [0, 1, 4, 5, 7, 8, 10] },
    lydian:          { name: 'Lydian (梦幻色彩)',              intervals: [0, 2, 4, 6, 7, 9, 11] },
    mixolydian:      { name: 'Mixolydian (属七/布鲁斯摇滚)',    intervals: [0, 2, 4, 5, 7, 9, 10] },
    melodicMinor:    { name: '旋律小调 (Jazz Minor)',          intervals: [0, 2, 3, 5, 7, 9, 11] },
    harmonicMinor:   { name: '和声小调 (Harmonic Minor)',      intervals: [0, 2, 3, 5, 7, 8, 11] },
    altered:         { name: 'Altered 音阶 (Super Locrian)',   intervals: [0, 1, 3, 4, 6, 8, 10] },
    locrianNat2:     { name: 'Locrian #2 (半减七常用)',        intervals: [0, 2, 3, 5, 6, 8, 10] },
    wholeHalfDim:    { name: '全半减音阶 (Dim Scale)',          intervals: [0, 2, 3, 5, 6, 8, 9, 11] },
    wholeTone:       { name: '全音阶 (Whole Tone)',            intervals: [0, 2, 4, 6, 8, 10] },
    majPentatonic:   { name: '大调五声音阶 (Maj Pentatonic)',   intervals: [0, 2, 4, 7, 9] },
    minPentatonic:   { name: '小调五声音阶 (Min Pentatonic)',   intervals: [0, 3, 5, 7, 10] },
    blues:           { name: '布鲁斯音阶 (Blues Scale)',        intervals: [0, 3, 5, 6, 7, 10] }
  };

  function getScaleInfoForChord(chord, songKey) {
    if (!chord || chord.type !== 'chord') {
      const keyPc = songKey && typeof songKey.rootPc === 'number'
        ? songKey.rootPc
        : parseNoteName((songKey && songKey.root) || 'A');
      const mode = (songKey && songKey.mode) || 'minor';
      const preferFlat = shouldPreferFlat(songKey && songKey.root, songKey);
      const scaleObj = mode === 'major' ? SCALES.majPentatonic : SCALES.minPentatonic;
      const rootLabel = pcToName(keyPc >= 0 ? keyPc : 9, preferFlat);
      return {
        primaryName: `${rootLabel} ${scaleObj.name}`,
        primaryRootPc: keyPc >= 0 ? keyPc : 9,
        primaryIntervals: scaleObj.intervals,
        secondaryName: `${rootLabel} ${SCALES.blues.name}`,
        secondaryRootPc: keyPc >= 0 ? keyPc : 9,
        secondaryIntervals: SCALES.blues.intervals,
        chordTones: []
      };
    }

    const preferFlat = shouldPreferFlat(chord.rootName, songKey);
    const rootLabel = chord.rootName;
    const fam = CHORD_QUALITIES[chord.qualityKey]?.family || 'major';
    const q = chord.qualityKey;

    let primary = SCALES.major;
    let secondary = SCALES.majPentatonic;

    if (q === '7b9') {
      primary = SCALES.phrygianDom;
      secondary = SCALES.altered;
    } else if (q === '7#9' || q === 'aug7' || q === '7b5') {
      primary = SCALES.altered;
      secondary = SCALES.blues;
    } else if (q === 'mMaj7') {
      primary = SCALES.melodicMinor;
      secondary = SCALES.harmonicMinor;
    } else if (q === 'm7b5') {
      primary = SCALES.locrianNat2;
      secondary = SCALES.minPentatonic;
    } else if (q === 'dim' || q === 'dim7') {
      primary = SCALES.wholeHalfDim;
      secondary = SCALES.harmonicMinor;
    } else if (q === 'aug' || q === 'augMaj7') {
      primary = SCALES.wholeTone;
      secondary = SCALES.lydian;
    } else if (fam === 'minor') {
      // Check if songKey suggests Aeolian vs Dorian
      const keyPc = songKey ? parseNoteName(songKey.root || 'C') : -1;
      if (songKey && songKey.mode === 'minor' && keyPc === chord.rootPc) {
        primary = SCALES.minor;
      } else {
        primary = SCALES.dorian;
      }
      secondary = SCALES.minPentatonic;
    } else if (fam === 'dominant' || fam === 'dominantSus') {
      primary = SCALES.mixolydian;
      secondary = SCALES.blues;
    } else if (fam === 'sus' || fam === 'power') {
      primary = SCALES.mixolydian;
      secondary = SCALES.minPentatonic;
    } else {
      primary = SCALES.major;
      secondary = SCALES.majPentatonic;
    }

    const chordTones = chord.intervals.slice(0, 4).map((iv) => {
      const pc = (chord.rootPc + iv) % 12;
      let role = 'Ext';
      if (iv === 0) role = 'R';
      else if (iv === 3 || iv === 4) role = iv === 3 ? 'b3' : '3';
      else if (iv === 6 || iv === 7 || iv === 8) role = iv === 6 ? 'b5' : (iv === 8 ? '#5' : '5');
      else if (iv === 9) role = '6';
      else if (iv === 10 || iv === 11) role = iv === 10 ? 'b7' : '7';
      else if (iv === 2 || iv === 5) role = iv === 2 ? '2' : '4';
      else if (iv === 13 || iv === 14 || iv === 15) role = iv === 13 ? 'b9' : (iv === 15 ? '#9' : '9');
      return {
        pc,
        note: pcToName(pc, preferFlat),
        role,
        interval: iv
      };
    });

    return {
      primaryName: `${rootLabel} ${primary.name}`,
      primaryRootPc: chord.rootPc,
      primaryIntervals: primary.intervals,
      secondaryName: `${rootLabel} ${secondary.name}`,
      secondaryRootPc: chord.rootPc,
      secondaryIntervals: secondary.intervals,
      chordTones
    };
  }

  // Roman numeral resolution against songKey
  const ROMAN_REGEX = /^([#b]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(.*)$/;
  const ROMAN_MAJOR_OFFSETS = { I: 0, II: 2, III: 4, IV: 5, V: 7, VI: 9, VII: 11 };
  const ROMAN_MINOR_OFFSETS = { I: 0, II: 2, III: 3, IV: 5, V: 7, VI: 8, VII: 10 };

  function tryParseRomanToken(token, songKey) {
    const m = token.match(ROMAN_REGEX);
    if (!m) return null;

    const accidental = m[1] || '';
    const numeral = m[2];
    let rest = m[3] || '';

    const keyRootName = (songKey && songKey.root) || 'C';
    const keyRootPc = parseNoteName(keyRootName);
    const mode = (songKey && songKey.mode) === 'minor' ? 'minor' : 'major';
    const upperNumeral = numeral.toUpperCase();
    const isLower = numeral === numeral.toLowerCase();

    // Base degree offset:
    // If accidental is present (e.g. bVII, bIII, #IV), compute relative to parallel Major offsets
    // Otherwise adapt to key mode (minor has b3, b6, b7 naturally)
    let degreeOffset;
    if (accidental) {
      degreeOffset = ROMAN_MAJOR_OFFSETS[upperNumeral] + (accidental === '#' ? 1 : -1);
    } else {
      degreeOffset = mode === 'minor' ? ROMAN_MINOR_OFFSETS[upperNumeral] : ROMAN_MAJOR_OFFSETS[upperNumeral];
    }

    const rootPc = (((keyRootPc >= 0 ? keyRootPc : 0) + degreeOffset) % 12 + 12) % 12;
    const preferFlat = accidental === 'b' || shouldPreferFlat(keyRootName, songKey);
    const rootName = pcToName(rootPc, preferFlat);

    // Handle optional slash bass on Roman numeral (e.g. I/E or I/iii)
    let bassPart = '';
    const slashMatch = rest.match(/^(.*)\/([A-Ga-g][#b]?)$/);
    if (slashMatch) {
      rest = slashMatch[1];
      bassPart = '/' + slashMatch[2];
    }

    // Determine quality from numeral case + rest
    let qualitySuffix = rest;
    if (rest === '') {
      qualitySuffix = isLower ? 'm' : '';
    } else if (rest === '7') {
      qualitySuffix = isLower ? 'm7' : '7';
    } else if (rest === '9') {
      qualitySuffix = isLower ? 'm9' : '9';
    } else if (rest === '11') {
      qualitySuffix = isLower ? 'm11' : '11';
    } else if (rest === '13') {
      qualitySuffix = isLower ? 'm13' : '13';
    } else if (rest === '6') {
      qualitySuffix = isLower ? 'm6' : '6';
    } else if (rest === 'maj7' || rest === 'M7' || rest === 'Δ7') {
      qualitySuffix = isLower ? 'mMaj7' : 'maj7';
    } else if (rest === 'b5' || rest === '°' || rest === 'o') {
      qualitySuffix = 'dim';
    } else if (rest === '7b5') {
      qualitySuffix = isLower ? 'm7b5' : '7b5';
    }

    return rootName + qualitySuffix + bassPart;
  }

  function parseChord(rawToken, songKey) {
    if (rawToken == null) {
      return { valid: false, type: 'invalid', error: '空和弦标记', raw: '' };
    }
    const raw = String(rawToken).trim();
    if (!raw) {
      return { valid: false, type: 'invalid', error: '空和弦标记', raw };
    }

    const norm = normalizeAccidentals(raw);
    const upper = norm.toUpperCase();

    if (upper === 'NC' || upper === 'N.C.' || upper === 'X' || upper === 'REST' || norm === '0') {
      return { valid: true, type: 'nc', symbol: 'N.C.', raw };
    }
    if (norm === '.' || norm === '~' || norm === '-') {
      return { valid: true, type: 'hold', symbol: '.', raw };
    }
    if (norm === '%') {
      return { valid: true, type: 'repeat', symbol: '%', raw };
    }

    // Extract optional articulation markers: ! (Stop-Time break), ^ (8th-note anticipation), > (Accent), ~ (Soft/Partial)
    let anticipate = false;
    let stopTime = false;
    let dynamic = 'normal'; // 'normal' | 'accent' | 'soft'
    let coreNorm = norm;
    while (coreNorm.startsWith('^') || coreNorm.startsWith('!') || coreNorm.startsWith('>') || coreNorm.startsWith('~')) {
      const ch = coreNorm[0];
      if (ch === '^') anticipate = true;
      else if (ch === '!') stopTime = true;
      else if (ch === '>') dynamic = 'accent';
      else if (ch === '~') dynamic = 'soft';
      coreNorm = coreNorm.slice(1);
    }
    while (coreNorm.endsWith('!') || coreNorm.endsWith('^') || coreNorm.endsWith('>') || coreNorm.endsWith('~')) {
      const ch = coreNorm[coreNorm.length - 1];
      if (ch === '!') stopTime = true;
      else if (ch === '^') anticipate = true;
      else if (ch === '>') dynamic = 'accent';
      else if (ch === '~') dynamic = 'soft';
      coreNorm = coreNorm.slice(0, -1);
    }
    if (!coreNorm) {
      return { valid: false, type: 'invalid', error: `无法识别的和弦 "${raw}"`, raw };
    }

    // Attempt Roman numeral resolution if it doesn't start with A-G chord letter
    let effectiveToken = coreNorm;
    const romanResolved = tryParseRomanToken(coreNorm, songKey);
    if (romanResolved) {
      effectiveToken = romanResolved;
    }

    // Extract slash bass ONLY when suffix ends with /NoteName (preserves 6/9!)
    let bassName = null;
    let bassPc = null;
    const bassMatch = effectiveToken.match(/^(.+?)\/([A-Ga-g][#b]?)$/);
    let body = effectiveToken;
    if (bassMatch) {
      body = bassMatch[1];
      const bPc = parseNoteName(bassMatch[2]);
      if (bPc < 0) {
        return { valid: false, type: 'invalid', error: `无法识别的低音记号 "${bassMatch[2]}"`, raw };
      }
      bassPc = bPc;
      bassName = bassMatch[2][0].toUpperCase() + (bassMatch[2][1] || '');
    }

    // Parse root note + quality suffix
    const rootMatch = body.match(/^([A-Ga-g])([#b]?)(.*)$/);
    if (!rootMatch) {
      return { valid: false, type: 'invalid', error: `无法识别的和弦 "${raw}"`, raw };
    }

    const rootLetter = rootMatch[1].toUpperCase();
    const rootAcc = rootMatch[2] || '';
    const rootName = rootLetter + rootAcc;
    const rootPc = parseNoteName(rootName);
    if (rootPc < 0) {
      return { valid: false, type: 'invalid', error: `无效根音 "${rootName}"`, raw };
    }

    const suffix = rootMatch[3] || '';
    const qualityKey = resolveQuality(suffix);
    if (!qualityKey) {
      return {
        valid: false,
        type: 'invalid',
        error: `未知和弦性质 "${suffix}"（位于 "${raw}"）`,
        raw
      };
    }

    const qDef = CHORD_QUALITIES[qualityKey];
    const intervals = qDef.intervals.slice();
    const preferFlat = shouldPreferFlat(rootName, songKey);
    const pitchClasses = Array.from(new Set(intervals.map((iv) => (rootPc + iv) % 12)));
    const noteNames = intervals.map((iv) => pcToName(rootPc + iv, preferFlat));

    const canonicalSymbol = rootName + qDef.label + (bassName ? '/' + bassName : '');
    const dynPrefix = dynamic === 'accent' ? '>' : (dynamic === 'soft' ? '~' : '');
    const tokenSymbol = dynPrefix + (anticipate ? '^' : '') + canonicalSymbol + (stopTime ? '!' : '');

    const result = {
      valid: true,
      type: 'chord',
      raw,
      symbol: canonicalSymbol,
      tokenSymbol,
      stopTime,
      anticipate,
      dynamic,
      isAccent: dynamic === 'accent',
      isSoft: dynamic === 'soft',
      rootName,
      rootPc,
      bassName: bassName || rootName,
      bassPc: bassPc !== null ? bassPc : rootPc,
      hasSlashBass: bassPc !== null && bassPc !== rootPc,
      qualityKey,
      intervals,
      pitchClasses,
      noteNames
    };

    result.scaleInfo = getScaleInfoForChord(result, songKey);
    return result;
  }

  // Smooth voice-led piano voicing in C3 (48) .. F5 (77)
  function buildPianoVoicing(chord, prevVoicing, complexity) {
    if (!chord || chord.type !== 'chord') return [];
    const bassRootPc = chord.hasSlashBass ? chord.bassPc : chord.rootPc;

    // Left hand bass/root (C2..B2 = 36..47, keep around 40..52)
    let lhBass = 48 + bassRootPc;
    while (lhBass > 53) lhBass -= 12;
    while (lhBass < 38) lhBass += 12;
    const lhNotes = [lhBass];
    if (complexity >= 3 && !chord.hasSlashBass) {
      // Optional 5th or 7th in left hand when rich
      lhNotes.push(lhBass + 7 <= 57 ? lhBass + 7 : lhBass + 12);
    }

    // Right hand upper structure (target center near MIDI 63-67)
    const upperIntervals = chord.intervals.filter((iv) => iv > 0);
    const upperPcs = upperIntervals.length > 0
      ? upperIntervals.map((iv) => (chord.rootPc + iv) % 12)
      : [chord.rootPc];

    // Add root on top if triad or 2-note chord so right hand has >=3 voices
    if (upperPcs.length < 3 && !upperPcs.includes(chord.rootPc)) {
      upperPcs.unshift(chord.rootPc);
    }

    const prevCenter = prevVoicing && prevVoicing.length
      ? prevVoicing.reduce((a, b) => a + b, 0) / prevVoicing.length
      : 64;

    // Evaluate all octave placements / inversions around C4 (60) - E5 (76)
    const rhNotes = [];
    for (const pc of upperPcs) {
      let bestNote = 60 + pc;
      let bestDist = Infinity;
      for (const oct of [48, 60, 72]) {
        const candidate = oct + pc;
        if (candidate < 54 || candidate > 78) continue;
        // Prefer close distance to prevCenter (or 64 initially)
        let dist = Math.abs(candidate - prevCenter);
        if (prevVoicing && prevVoicing.some((n) => n === candidate)) dist -= 2.5;
        if (dist < bestDist) {
          bestDist = dist;
          bestNote = candidate;
        }
      }
      if (!rhNotes.includes(bestNote)) rhNotes.push(bestNote);
    }

    rhNotes.sort((a, b) => a - b);
    // Keep spread compact (within 13 semitones)
    while (rhNotes.length > 1 && rhNotes[rhNotes.length - 1] - rhNotes[0] > 14) {
      if (rhNotes[0] + 12 <= 78) {
        rhNotes[0] += 12;
        rhNotes.sort((a, b) => a - b);
      } else {
        break;
      }
    }

    return {
      leftHand: lhNotes,
      rightHand: rhNotes,
      all: Array.from(new Set([...lhNotes, ...rhNotes])).sort((a, b) => a - b)
    };
  }

  // Standard 6-string acoustic guitar tuning in MIDI
  const GUITAR_OPEN_STRINGS = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4

  // Iconic open & common guitar chord shapes (frets low-to-high; -1 = muted)
  const OPEN_GUITAR_SHAPES = {
    'C:maj':   [-1, 3, 2, 0, 1, 0],
    'C:maj7':  [-1, 3, 2, 0, 0, 0],
    'C:7':     [-1, 3, 2, 3, 1, 0],
    'C:add9':  [-1, 3, 2, 0, 3, 0],
    'C:sus2':  [-1, 3, 0, 0, 1, 0],
    'C:sus4':  [-1, 3, 3, 0, 1, 1],
    'D:maj':   [-1, -1, 0, 2, 3, 2],
    'D:m':     [-1, -1, 0, 2, 3, 1],
    'D:7':     [-1, -1, 0, 2, 1, 2],
    'D:m7':    [-1, -1, 0, 2, 1, 1],
    'D:maj7':  [-1, -1, 0, 2, 2, 2],
    'D:sus2':  [-1, -1, 0, 2, 3, 0],
    'D:sus4':  [-1, -1, 0, 2, 3, 3],
    'E:maj':   [0, 2, 2, 1, 0, 0],
    'E:m':     [0, 2, 2, 0, 0, 0],
    'E:7':     [0, 2, 0, 1, 0, 0],
    'E:m7':    [0, 2, 0, 0, 0, 0],
    'E:maj7':  [0, 2, 1, 1, 0, 0],
    'E:sus4':  [0, 2, 2, 2, 0, 0],
    'F:maj':   [1, 3, 3, 2, 1, 1],
    'F:maj7':  [-1, -1, 3, 2, 1, 0],
    'G:maj':   [3, 2, 0, 0, 0, 3],
    'G:7':     [3, 2, 0, 0, 0, 1],
    'G:6':     [3, 2, 0, 0, 0, 0],
    'G:sus4':  [3, 3, 0, 0, 1, 3],
    'A:maj':   [-1, 0, 2, 2, 2, 0],
    'A:m':     [-1, 0, 2, 2, 1, 0],
    'A:7':     [-1, 0, 2, 0, 2, 0],
    'A:m7':    [-1, 0, 2, 0, 1, 0],
    'A:maj7':  [-1, 0, 2, 1, 2, 0],
    'A:sus2':  [-1, 0, 2, 2, 0, 0],
    'A:sus4':  [-1, 0, 2, 2, 3, 0],
    'A:7sus4': [-1, 0, 2, 0, 3, 0]
  };

  function fretsToMidi(frets) {
    const notes = [];
    for (let s = 0; s < 6; s++) {
      if (frets[s] >= 0) notes.push(GUITAR_OPEN_STRINGS[s] + frets[s]);
    }
    return notes;
  }

  function buildGuitarVoicing(chord) {
    if (!chord || chord.type !== 'chord') return [];

    // 1. Use authentic open voicing if no conflicting slash bass
    const lookupKey = `${chord.rootName}:${chord.qualityKey}`;
    if (!chord.hasSlashBass && OPEN_GUITAR_SHAPES[lookupKey]) {
      return fretsToMidi(OPEN_GUITAR_SHAPES[lookupKey]);
    }

    // 2. Construct playable 4-to-6-string guitar voicing ordered strictly low-to-high
    const bassPc = chord.hasSlashBass ? chord.bassPc : chord.rootPc;
    // Choose bass string: 6th string (E2=40) if fret 0..7, else 5th string (A2=45)
    let bassMidi = 40 + ((bassPc - 4 + 12) % 12); // E2 = 40 (pc=4)
    if (bassMidi > 47) {
      // Too high on 6th string (> B2), move to 5th string (A2 = 45, pc=9)
      bassMidi = 45 + ((bassPc - 9 + 12) % 12);
    }

    const notes = [bassMidi];
    const pcs = chord.pitchClasses;
    const minUpper = bassMidi + 5; // Keep low end uncluttered

    // Fill upper strings using chord pitch classes around E3 (52) .. G4 (67)
    const targetAnchors = [52, 57, 61, 66];
    const usedPcs = new Set([bassPc]);

    for (const anchor of targetAnchors) {
      let bestNote = null;
      let bestScore = -Infinity;
      for (const pc of pcs) {
        for (const baseOct of [48, 60]) {
          const n = baseOct + pc;
          if (n < minUpper || n > 69) continue;
          if (notes.length > 0 && n <= notes[notes.length - 1]) continue;
          const distPenalty = Math.abs(n - anchor);
          const noveltyBonus = usedPcs.has(pc) ? 0 : 12;
          const score = noveltyBonus - distPenalty;
          if (score > bestScore) {
            bestScore = score;
            bestNote = n;
          }
        }
      }
      if (bestNote !== null) {
        notes.push(bestNote);
        usedPcs.add(bestNote % 12);
      }
    }

    // Ensure essential chord tones (3rd / 7th / 5th) aren't missed
    if (notes.length < 4) {
      for (const pc of pcs) {
        if (usedPcs.has(pc)) continue;
        for (const oct of [48, 60]) {
          const n = oct + pc;
          if (n >= minUpper && n <= 69 && !notes.includes(n)) {
            notes.push(n);
            usedPcs.add(pc);
            break;
          }
        }
      }
      notes.sort((a, b) => a - b);
    }

    return notes.slice(0, 6);
  }

  // Diatonic chords generator for a key
  function getDiatonicChords(rootName, mode) {
    const rootPc = parseNoteName(rootName || 'C');
    const safeRoot = rootPc >= 0 ? rootPc : 0;
    const preferFlat = shouldPreferFlat(rootName, { root: rootName, mode });

    if (mode === 'minor') {
      const specs = [
        { degree: 'i',    offset: 0,  triad: 'm',    seventh: 'm7' },
        { degree: 'ii°',  offset: 2,  triad: 'dim',  seventh: 'm7b5' },
        { degree: 'III',  offset: 3,  triad: '',     seventh: 'maj7' },
        { degree: 'iv',   offset: 5,  triad: 'm',    seventh: 'm7' },
        { degree: 'v',    offset: 7,  triad: 'm',    seventh: 'm7' },
        { degree: 'V7',   offset: 7,  triad: '',     seventh: '7' },
        { degree: 'VI',   offset: 8,  triad: '',     seventh: 'maj7' },
        { degree: 'VII',  offset: 10, triad: '',     seventh: '7' }
      ];
      return specs.map((s) => {
        const name = pcToName(safeRoot + s.offset, preferFlat);
        return {
          degree: s.degree,
          triad: name + s.triad,
          seventh: name + s.seventh
        };
      });
    }

    const specs = [
      { degree: 'I',    offset: 0,  triad: '',     seventh: 'maj7' },
      { degree: 'ii',   offset: 2,  triad: 'm',    seventh: 'm7' },
      { degree: 'iii',  offset: 4,  triad: 'm',    seventh: 'm7' },
      { degree: 'IV',   offset: 5,  triad: '',     seventh: 'maj7' },
      { degree: 'V',    offset: 7,  triad: '',     seventh: '7' },
      { degree: 'vi',   offset: 9,  triad: 'm',    seventh: 'm7' },
      { degree: 'vii°', offset: 11, triad: 'dim',  seventh: 'm7b5' }
    ];
    return specs.map((s) => {
      const name = pcToName(safeRoot + s.offset, preferFlat);
      return {
        degree: s.degree,
        triad: name + s.triad,
        seventh: name + s.seventh
      };
    });
  }

  // Timeline bar helpers
  function createEmptyBar(beatsPerBar, fillType) {
    const beats = [];
    for (let i = 0; i < beatsPerBar; i++) {
      beats.push(fillType === 'nc' ? 'NC' : 'hold');
    }
    return { beats };
  }

  function cloneSectionBars(bars) {
    return (bars || []).map((bar) => ({
      beats: (bar.beats || []).slice()
    }));
  }

  function distributeBarTokens(rawTokens, beatsPerBar, songKey, prevBarBeats) {
    const errors = [];
    if (!rawTokens.length) {
      return { beats: createEmptyBar(beatsPerBar, 'nc').beats, errors };
    }

    // Single '%' repeats entire previous bar
    if (rawTokens.length === 1 && rawTokens[0].trim() === '%') {
      if (prevBarBeats && prevBarBeats.length === beatsPerBar) {
        return { beats: prevBarBeats.slice(), errors };
      }
      return { beats: createEmptyBar(beatsPerBar, 'nc').beats, errors };
    }

    // Parse optional explicit beat durations like C:3 G:1
    const items = [];
    let hasExplicitDur = false;
    for (const rawTok of rawTokens) {
      const durMatch = rawTok.match(/^(.+):(\d+)$/);
      let tok = rawTok;
      let dur = null;
      if (durMatch) {
        tok = durMatch[1];
        dur = parseInt(durMatch[2], 10);
        hasExplicitDur = true;
      }

      const parsed = parseChord(tok, songKey);
      if (!parsed.valid) {
        errors.push(parsed.error);
        items.push({ value: 'NC', dur });
      } else if (parsed.type === 'hold') {
        items.push({ value: 'hold', dur });
      } else if (parsed.type === 'nc') {
        items.push({ value: 'NC', dur });
      } else if (parsed.type === 'repeat') {
        // Repeat previous beat or bar first chord
        const fallback = prevBarBeats && prevBarBeats[0] && prevBarBeats[0] !== 'hold' ? prevBarBeats[0] : 'NC';
        items.push({ value: fallback, dur });
      } else {
        items.push({ value: parsed.tokenSymbol || parsed.symbol, dur });
      }
    }

    const beats = new Array(beatsPerBar).fill('hold');

    if (hasExplicitDur) {
      let cursor = 0;
      for (const item of items) {
        if (cursor >= beatsPerBar) break;
        const count = Math.max(1, item.dur || 1);
        beats[cursor] = item.value;
        for (let k = 1; k < count && cursor + k < beatsPerBar; k++) {
          beats[cursor + k] = item.value === 'NC' ? 'NC' : 'hold';
        }
        cursor += count;
      }
      while (cursor < beatsPerBar) {
        beats[cursor] = 'hold';
        cursor++;
      }
      return { beats, errors };
    }

    // Implicit beat distribution
    if (items.length === 1) {
      beats[0] = items[0].value;
      for (let i = 1; i < beatsPerBar; i++) {
        beats[i] = items[0].value === 'NC' ? 'NC' : 'hold';
      }
    } else if (items.length === 2 && beatsPerBar === 4) {
      beats[0] = items[0].value;
      beats[1] = items[0].value === 'NC' ? 'NC' : 'hold';
      beats[2] = items[1].value;
      beats[3] = items[1].value === 'NC' ? 'NC' : 'hold';
    } else if (items.length === 2 && beatsPerBar === 3) {
      beats[0] = items[0].value;
      beats[1] = items[0].value === 'NC' ? 'NC' : 'hold';
      beats[2] = items[1].value;
    } else if (items.length === 3 && beatsPerBar === 4) {
      beats[0] = items[0].value;
      beats[1] = items[0].value === 'NC' ? 'NC' : 'hold';
      beats[2] = items[1].value;
      beats[3] = items[2].value;
    } else if (items.length === 2 && beatsPerBar === 6) {
      beats[0] = items[0].value;
      beats[1] = items[0].value === 'NC' ? 'NC' : 'hold';
      beats[2] = items[0].value === 'NC' ? 'NC' : 'hold';
      beats[3] = items[1].value;
      beats[4] = items[1].value === 'NC' ? 'NC' : 'hold';
      beats[5] = items[1].value === 'NC' ? 'NC' : 'hold';
    } else if (items.length === 3 && beatsPerBar === 6) {
      beats[0] = items[0].value;
      beats[1] = items[0].value === 'NC' ? 'NC' : 'hold';
      beats[2] = items[1].value;
      beats[3] = items[1].value === 'NC' ? 'NC' : 'hold';
      beats[4] = items[2].value;
      beats[5] = items[2].value === 'NC' ? 'NC' : 'hold';
    } else {
      for (let i = 0; i < beatsPerBar; i++) {
        if (i < items.length) {
          beats[i] = items[i].value;
        } else {
          beats[i] = 'hold';
        }
      }
    }

    return { beats, errors };
  }

  // Expand bracket repeats like [Am | F | C | G] x2
  function expandBracketRepeats(text) {
    return text.replace(/\[([^\]]+)\]\s*[x×*]\s*(\d+)/gi, (_, inner, countStr) => {
      const count = Math.min(16, Math.max(1, parseInt(countStr, 10) || 1));
      const trimmed = inner.trim();
      return Array(count).fill(trimmed).join(' | ');
    });
  }

  // Progression DSL Transpiler
  function transpileProgression(text, options) {
    const opts = options || {};
    const beatsPerBar = opts.beatsPerBar || 4;
    const maxMainBars = opts.maxMainBars || 16;
    const maxEdgeBars = opts.maxEdgeBars || 4;
    const songKey = opts.songKey || { root: 'C', mode: 'major' };

    const existingSections = opts.existingSections || {
      intro: [createEmptyBar(beatsPerBar, 'nc'), createEmptyBar(beatsPerBar, 'nc')],
      main: [createEmptyBar(beatsPerBar, 'nc'), createEmptyBar(beatsPerBar, 'nc'), createEmptyBar(beatsPerBar, 'nc'), createEmptyBar(beatsPerBar, 'nc')],
      outro: [createEmptyBar(beatsPerBar, 'nc'), createEmptyBar(beatsPerBar, 'nc')]
    };

    const resultSections = {
      intro: cloneSectionBars(existingSections.intro),
      main: cloneSectionBars(existingSections.main),
      outro: cloneSectionBars(existingSections.outro)
    };

    const errors = [];
    const warnings = [];
    let currentSection = 'main';
    let hasMainPipeSequence = false;
    let hasIntroPipeSequence = false;
    let hasOutroPipeSequence = false;
    const mainPipeBars = [];
    const introPipeBars = [];
    const outroPipeBars = [];

    let introTouched = false;
    let outroTouched = false;

    const cleanInput = expandBracketRepeats(normalizeAccidentals(text || ''));
    const rawLines = cleanInput.split(/\r?\n/);

    // Helper to ensure target section has enough bars
    function ensureBarIndex(sectionName, barIdx) {
      const limit = sectionName === 'main' ? maxMainBars : maxEdgeBars;
      if (barIdx < 0 || barIdx >= limit) return false;
      const arr = resultSections[sectionName];
      while (arr.length <= barIdx) {
        arr.push(createEmptyBar(beatsPerBar, 'nc'));
      }
      return true;
    }

    function applyTargetedBarOrBeat(sectionName, bar1, bar2, beat1, beat2, tokensText, lineNum) {
      if (sectionName === 'intro') introTouched = true;
      if (sectionName === 'outro') outroTouched = true;

      const limit = sectionName === 'main' ? maxMainBars : maxEdgeBars;
      const startBar = bar1 - 1;
      const endBar = (bar2 != null ? bar2 : bar1) - 1;

      if (startBar < 0 || endBar < startBar || endBar >= limit) {
        errors.push(`第 ${lineNum} 行：小节编号超出范围（${sectionName} 允许 1..${limit} 小节）`);
        return;
      }

      const toks = tokensText.trim().split(/[\s,]+/).filter(Boolean);
      if (!toks.length) {
        errors.push(`第 ${lineNum} 行：缺少和弦符号`);
        return;
      }

      // Beat-level assignment e.g. 2.3: G7 or 2.3-2.4: G7
      if (beat1 != null) {
        const bStart = beat1 - 1;
        const bEnd = (beat2 != null ? beat2 : beat1) - 1;
        if (bStart < 0 || bEnd < bStart || bEnd >= beatsPerBar) {
          errors.push(`第 ${lineNum} 行：节拍编号超出当前拍号范围（1..${beatsPerBar}）`);
          return;
        }
        const parsed = parseChord(toks[0], songKey);
        if (!parsed.valid) {
          errors.push(`第 ${lineNum} 行：${parsed.error}`);
          return;
        }
        const val = parsed.type === 'nc' ? 'NC' : (parsed.type === 'hold' ? 'hold' : parsed.symbol);

        for (let b = startBar; b <= endBar; b++) {
          ensureBarIndex(sectionName, b);
          const barBeats = resultSections[sectionName][b].beats;
          barBeats[bStart] = val;
          for (let bt = bStart + 1; bt <= bEnd; bt++) {
            barBeats[bt] = val === 'NC' ? 'NC' : 'hold';
          }
          // If beat after bStart was previously 'hold' and now we placed a new chord at bStart, keep trailing holds as holds (which naturally sustain the new chord)
          // No extra change needed because 'hold' means sustain previous beat!
        }
        return;
      }

      // Bar-level assignment e.g. 1: Am7 or 1-4: Am7 or 5: Dm7 G7
      for (let b = startBar; b <= endBar; b++) {
        ensureBarIndex(sectionName, b);
        const prevBeats = b > 0 ? resultSections[sectionName][b - 1].beats : null;
        const dist = distributeBarTokens(toks, beatsPerBar, songKey, prevBeats);
        dist.errors.forEach((e) => errors.push(`第 ${lineNum} 行：${e}`));
        resultSections[sectionName][b].beats = dist.beats;
      }
    }

    for (let idx = 0; idx < rawLines.length; idx++) {
      const lineNum = idx + 1;
      // Strip // or # comments (note: don't strip F#!) -> only '//' or leading '#' or ' #'
      let line = rawLines[idx]
        .replace(/\/\/.*$/, '')
        .replace(/(?:^|\s)#\s.*$/, '')
        .trim();

      if (!line) continue;

      // Section header standalone e.g. "intro:" or "main:" or "outro:"
      const secOnly = line.match(/^(intro|main|outro)\s*:\s*$/i);
      if (secOnly) {
        currentSection = secOnly[1].toLowerCase();
        if (currentSection === 'intro') introTouched = true;
        if (currentSection === 'outro') outroTouched = true;
        continue;
      }

      // Inline section prefix before pipe bars e.g. "intro: | % | % |" or "outro: | Dm7 G7 | Cmaj7 |"
      const secPipe = line.match(/^(intro|main|outro)\s*:\s*(\|.*)$/i);
      if (secPipe) {
        currentSection = secPipe[1].toLowerCase();
        if (currentSection === 'intro') introTouched = true;
        if (currentSection === 'outro') outroTouched = true;
        line = secPipe[2].trim();
      }

      // Targeted assignment syntax:
      // [intro|main|outro]? [M|B]?bar[-bar2][.beat[-beat2]] : chords
      // Also supports 4.3-4.4: E7
      const targetBeatRange = line.match(/^(?:(intro|main|outro)\s+)?(?:[MB])?(\d+)\.(\d+)\s*-\s*(?:\2\.)?(\d+)\s*:\s*(.+)$/i);
      if (targetBeatRange) {
        const sec = (targetBeatRange[1] || currentSection).toLowerCase();
        applyTargetedBarOrBeat(
          sec,
          parseInt(targetBeatRange[2], 10),
          null,
          parseInt(targetBeatRange[3], 10),
          parseInt(targetBeatRange[4], 10),
          targetBeatRange[5],
          lineNum
        );
        continue;
      }

      const targetMatch = line.match(/^(?:(intro|main|outro)\s+)?(?:[MB])?(\d+)(?:\s*-\s*(\d+))?(?:\.(\d+)(?:\s*-\s*(\d+))?)?\s*:\s*(.+)$/i);
      if (targetMatch) {
        const sec = (targetMatch[1] || currentSection).toLowerCase();
        applyTargetedBarOrBeat(
          sec,
          parseInt(targetMatch[2], 10),
          targetMatch[3] ? parseInt(targetMatch[3], 10) : null,
          targetMatch[4] ? parseInt(targetMatch[4], 10) : null,
          targetMatch[5] ? parseInt(targetMatch[5], 10) : null,
          targetMatch[6],
          lineNum
        );
        continue;
      }

      // Pipe bar sequence or space-separated bar sequence (if contains '|' or bare chords)
      let barChunks;
      if (line.includes('|')) {
        barChunks = line.split('|').map((s) => s.trim()).filter((s, i, arr) => {
          // Drop leading/trailing empty segments around outer pipes
          if (s === '' && (i === 0 || i === arr.length - 1)) return false;
          return true;
        });
      } else {
        // Space/comma separated chords without pipes -> treat each token as 1 bar
        barChunks = line.split(/[\s,]+/).filter(Boolean);
      }

      const targetPipeList = currentSection === 'intro'
        ? introPipeBars
        : (currentSection === 'outro' ? outroPipeBars : mainPipeBars);

      if (currentSection === 'intro') { hasIntroPipeSequence = true; introTouched = true; }
      else if (currentSection === 'outro') { hasOutroPipeSequence = true; outroTouched = true; }
      else { hasMainPipeSequence = true; }

      for (const chunk of barChunks) {
        if (!chunk) {
          targetPipeList.push(createEmptyBar(beatsPerBar, 'nc'));
          continue;
        }
        const limit = currentSection === 'main' ? maxMainBars : maxEdgeBars;
        if (targetPipeList.length >= limit) {
          warnings.push(`${currentSection} 最多支持 ${limit} 小节，超出部分已截断。`);
          break;
        }
        const tokens = chunk.split(/[\s,]+/).filter(Boolean);
        const prevBeats = targetPipeList.length > 0 ? targetPipeList[targetPipeList.length - 1].beats : null;
        const dist = distributeBarTokens(tokens, beatsPerBar, songKey, prevBeats);
        dist.errors.forEach((e) => errors.push(`第 ${lineNum} 行：${e}`));
        targetPipeList.push({ beats: dist.beats });
      }
    }

    // Replace pipe-sequenced sections while keeping any targeted edits applied on top
    if (hasMainPipeSequence && mainPipeBars.length > 0) {
      // Wait: if targeted lines appeared AFTER pipe lines in main, preserve order by re-applying targeted lines?
      // Better: let's simply handle mixed pipe + targeted by keeping targeted lines applied AFTER pipe sequence.
      // Let's re-run targeted lines on top if both existed!
      resultSections.main = mainPipeBars.slice(0, maxMainBars);
    }
    if (hasIntroPipeSequence && introPipeBars.length > 0) {
      resultSections.intro = introPipeBars.slice(0, maxEdgeBars);
    }
    if (hasOutroPipeSequence && outroPipeBars.length > 0) {
      resultSections.outro = outroPipeBars.slice(0, maxEdgeBars);
    }

    // Re-apply targeted edits if mixed with pipe sequences in the same section
    if (hasMainPipeSequence || hasIntroPipeSequence || hasOutroPipeSequence) {
      let secCursor = 'main';
      for (let idx = 0; idx < rawLines.length; idx++) {
        const lineNum = idx + 1;
        const line = rawLines[idx].replace(/\/\/.*$/, '').replace(/(?:^|\s)#\s.*$/, '').trim();
        if (!line) continue;
        const secOnly = line.match(/^(intro|main|outro)\s*:\s*$/i);
        if (secOnly) { secCursor = secOnly[1].toLowerCase(); continue; }
        const secPipe = line.match(/^(intro|main|outro)\s*:\s*(\|.*)$/i);
        if (secPipe) { secCursor = secPipe[1].toLowerCase(); continue; }

        const targetBeatRange = line.match(/^(?:(intro|main|outro)\s+)?(?:[MB])?(\d+)\.(\d+)\s*-\s*(?:\2\.)?(\d+)\s*:\s*(.+)$/i);
        if (targetBeatRange) {
          const sec = (targetBeatRange[1] || secCursor).toLowerCase();
          applyTargetedBarOrBeat(sec, parseInt(targetBeatRange[2], 10), null, parseInt(targetBeatRange[3], 10), parseInt(targetBeatRange[4], 10), targetBeatRange[5], lineNum);
          continue;
        }
        const targetMatch = line.match(/^(?:(intro|main|outro)\s+)?(?:[MB])?(\d+)(?:\s*-\s*(\d+))?(?:\.(\d+)(?:\s*-\s*(\d+))?)?\s*:\s*(.+)$/i);
        if (targetMatch) {
          const sec = (targetMatch[1] || secCursor).toLowerCase();
          applyTargetedBarOrBeat(sec, parseInt(targetMatch[2], 10), targetMatch[3] ? parseInt(targetMatch[3], 10) : null, targetMatch[4] ? parseInt(targetMatch[4], 10) : null, targetMatch[5] ? parseInt(targetMatch[5], 10) : null, targetMatch[6], lineNum);
        }
      }
    }

    // Build compiled IR preview summary
    const compileBarSummary = (bars) => bars.map((bar, barIdx) => {
      const resolvedBeats = [];
      let current = 'NC';
      for (let b = 0; b < beatsPerBar; b++) {
        const tok = bar.beats[b] || 'hold';
        if (tok === 'NC') {
          current = 'NC';
          resolvedBeats.push({ beat: b + 1, token: 'NC', effective: null, isAttack: false });
        } else if (tok === 'hold') {
          resolvedBeats.push({
            beat: b + 1,
            token: 'hold',
            effective: current === 'NC' ? null : current,
            isAttack: false
          });
        } else {
          current = tok;
          const parsed = parseChord(tok, songKey);
          resolvedBeats.push({
            beat: b + 1,
            token: tok,
            effective: tok,
            notes: parsed.valid && parsed.type === 'chord' ? parsed.noteNames.join('-') : '',
            isAttack: true
          });
        }
      }
      return { bar: barIdx + 1, beats: resolvedBeats };
    });

    return {
      ok: errors.length === 0,
      errors,
      warnings,
      sections: resultSections,
      mainBars: resultSections.main.length,
      introBars: resultSections.intro.length,
      outroBars: resultSections.outro.length,
      introTouched,
      outroTouched,
      ir: {
        intro: compileBarSummary(resultSections.intro),
        main: compileBarSummary(resultSections.main),
        outro: compileBarSummary(resultSections.outro)
      }
    };
  }

  function serializeBarList(bars, beatsPerBar) {
    return bars.map((bar) => {
      const b = bar.beats || [];
      const allNC = b.every((x) => !x || x === 'NC' || x === 'hold');
      if (allNC && (!b[0] || b[0] === 'NC' || b[0] === 'hold')) return 'NC';

      const first = b[0] || 'NC';
      const restHold = b.slice(1).every((x) => x === 'hold' || (first === 'NC' && x === 'NC'));
      if (restHold) return first;

      if (beatsPerBar === 4 && b[0] && b[1] === 'hold' && b[2] && b[2] !== 'hold' && b[3] === 'hold') {
        return `${b[0]} ${b[2]}`;
      }
      if (beatsPerBar === 4 && b[0] && b[1] === 'hold' && b[2] && b[2] !== 'hold' && b[3] && b[3] !== 'hold') {
        return `${b[0]} ${b[2]} ${b[3]}`;
      }
      if (beatsPerBar === 6 && b[0] && b[1] === 'hold' && b[2] === 'hold' && b[3] && b[3] !== 'hold' && b[4] === 'hold' && b[5] === 'hold') {
        return `${b[0]} ${b[3]}`;
      }

      return b.map((x) => (x === 'hold' ? '.' : (x || 'NC'))).join(' ');
    });
  }

  function serializeTrackToDSL(state) {
    const beatsPerBar = state.beatsPerBar || 4;
    const lines = [];

    const mainTokens = serializeBarList(state.sections.main || [], beatsPerBar);
    lines.push('| ' + mainTokens.join(' | ') + ' |');

    const introBars = state.sections.intro || [];
    const introHasChords = introBars.some((bar) => (bar.beats || []).some((t) => t && t !== 'NC' && t !== 'hold'));
    if (state.introEnabled && introHasChords) {
      lines.push('');
      lines.push('intro: | ' + serializeBarList(introBars, beatsPerBar).join(' | ') + ' |');
    }

    const outroBars = state.sections.outro || [];
    const outroHasChords = outroBars.some((bar) => (bar.beats || []).some((t) => t && t !== 'NC' && t !== 'hold'));
    if (state.outroEnabled && outroHasChords) {
      lines.push('outro: | ' + serializeBarList(outroBars, beatsPerBar).join(' | ') + ' |');
    }

    return lines.join('\n');
  }

  // Preset Chord Palette definitions
  const PALETTE_SUFFIXES = [
    { label: '',      name: '大三' },
    { label: 'm',     name: '小三' },
    { label: '7',     name: '属七' },
    { label: 'm7',    name: '小七' },
    { label: 'maj7',  name: '大七' },
    { label: 'aug7',  name: '增七' },
    { label: 'sus2',  name: '挂二' },
    { label: 'sus4',  name: '挂四' },
    { label: '7sus4', name: '七挂四' },
    { label: 'm7b5',  name: '半减七' },
    { label: 'dim',   name: '减三' },
    { label: 'dim7',  name: '减七' },
    { label: '6',     name: '大六' },
    { label: 'm6',    name: '小六' },
    { label: 'add9',  name: '加九' },
    { label: '9',     name: '属九' },
    { label: 'm9',    name: '小九' },
    { label: 'maj9',  name: '大九' },
    { label: '7#9',   name: 'Hendrix' },
    { label: 'aug',   name: '增三' },
    { label: '5',     name: '强力五' }
  ];

  // Curated Practice Presets for Electric Guitar Soloing
  const PRESETS = [
    {
      id: 'rock-am',
      name: 'Pop/Rock 小调独奏 (Am - F - C - G)',
      bpm: 108,
      beatsPerBar: 4,
      genre: 'rock',
      complexity: 3,
      songKey: { root: 'A', mode: 'minor' },
      introEnabled: true,
      introBars: 2,
      outroEnabled: true,
      outroBars: 2,
      dsl: '| Am | F | C | G |\n| Am | F | C | E7 |'
    },
    {
      id: 'canon-d',
      name: '经典卡农进行 · Canon Rock (D - A - Bm - F#m)',
      bpm: 112,
      beatsPerBar: 4,
      genre: 'rock',
      complexity: 3,
      songKey: { root: 'D', mode: 'major' },
      introEnabled: true,
      introBars: 2,
      outroEnabled: true,
      outroBars: 2,
      dsl: '| D | A | Bm | F#m |\n| G | D | G | A |'
    },
    {
      id: 'blues-a',
      name: '12小节经典布鲁斯 (A Blues Shuffle)',
      bpm: 96,
      beatsPerBar: 4,
      genre: 'blues',
      complexity: 3,
      songKey: { root: 'A', mode: 'minor' },
      introEnabled: true,
      introBars: 1,
      outroEnabled: true,
      outroBars: 1,
      dsl: '| A7 | D7 | A7 | A7 |\n| D7 | D7 | A7 | A7 |\n| E7 | D7 | A7 | E7 |'
    },
    {
      id: 'slow-blues-68',
      name: '6/8 慢速布鲁斯 (A Minor Slow Blues)',
      bpm: 112,
      beatsPerBar: 6,
      genre: 'blues',
      complexity: 3,
      songKey: { root: 'A', mode: 'minor' },
      introEnabled: true,
      introBars: 2,
      outroEnabled: true,
      outroBars: 2,
      dsl: '| Am7 | Dm7 | Am7 | Am7 |\n| Dm7 | Dm7 | Am7 | Am7 |\n| Fmaj7 | E7#9 | Am7 Dm7 | Am7 E7#9 |'
    },
    {
      id: 'jazz-251',
      name: 'Jazz ii-V-I 练习 (C Major Swing)',
      bpm: 124,
      beatsPerBar: 4,
      genre: 'jazz',
      complexity: 4,
      songKey: { root: 'C', mode: 'major' },
      introEnabled: true,
      introBars: 2,
      outroEnabled: true,
      outroBars: 2,
      dsl: '| Dm9 | G13 | Cmaj9 | A7b9 |\n| Dm7 | G7 | Em7 A7 | Dm7 G7 |'
    },
    {
      id: 'funk-em',
      name: 'Funk 律动即兴 (Em9 - A13)',
      bpm: 104,
      beatsPerBar: 4,
      genre: 'funk',
      complexity: 4,
      songKey: { root: 'E', mode: 'minor' },
      introEnabled: true,
      introBars: 1,
      outroEnabled: false,
      outroBars: 1,
      dsl: '| Em9 | A13 | Em9 | C7 B7 |'
    },
    {
      id: 'ballad-santana',
      name: '深情摇滚/拉丁叙事 (Dm7 - Gm7 - A7)',
      bpm: 84,
      beatsPerBar: 4,
      genre: 'ballad',
      complexity: 3,
      songKey: { root: 'D', mode: 'minor' },
      introEnabled: true,
      introBars: 2,
      outroEnabled: true,
      outroBars: 2,
      dsl: '| Dm7 | Gm7 | C7 | Fmaj7 |\n| Bbmaj7 | Gm7 | A7sus4 | A7 |\n\nintro: | Dm7 | A7 |\noutro: | Dm9 | Dm9 |'
    },
    {
      id: 'metal-em',
      name: '硬摇滚 / 金属 Riff (E Minor Gallop & Break)',
      bpm: 132,
      beatsPerBar: 4,
      genre: 'metal',
      keysVoice: 'organ',
      swingAmount: 'auto',
      complexity: 4,
      songKey: { root: 'E', mode: 'minor' },
      introEnabled: true,
      introBars: 2,
      outroEnabled: true,
      outroBars: 2,
      dsl: '| E5 | E5 | C5 | D5 B7! |\n| E5 | G5 | C5 ^D5 | E5! |'
    },
    {
      id: 'neosoul-fm',
      name: 'Neo-Soul 灵动律动 (F Minor Rhodes R&B)',
      bpm: 86,
      beatsPerBar: 4,
      genre: 'neosoul',
      keysVoice: 'ep',
      swingAmount: 'auto',
      complexity: 4,
      songKey: { root: 'F', mode: 'minor' },
      introEnabled: true,
      introBars: 2,
      outroEnabled: true,
      outroBars: 2,
      dsl: '| Fm9 | Dbmaj9 | Bbm9 | C7#9 |\n| Fm9 | Ab13 | Dbmaj9 ^C7b9 | Fm9 |'
    },
    {
      id: 'blank-4',
      name: '空白 4 小节模板 (自由拖拽输入)',
      bpm: 100,
      beatsPerBar: 4,
      genre: 'rock',
      complexity: 2,
      songKey: { root: 'C', mode: 'major' },
      introEnabled: false,
      introBars: 2,
      outroEnabled: false,
      outroBars: 2,
      dsl: '| C | Am | F | G |'
    }
  ];

  const MAJOR_SCALE_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
  const MINOR_SCALE_OFFSETS = [0, 2, 3, 5, 7, 8, 10];
  const DOMINANT_QUALITIES = new Set(['7', '9', '11', '13', '7b9', '7#9', '7b5', '7sus4', 'aug7']);

  function flipMajorMinorQuality(qKey, toMinor) {
    if (toMinor) {
      const map = { maj: 'm', maj7: 'm7', maj9: 'm9', maj13: 'm13', '6': 'm6', add9: 'madd9' };
      return map[qKey] || qKey;
    }
    const map = { m: 'maj', m7: 'maj7', m9: 'maj9', m13: 'maj13', m6: '6', madd9: 'add9' };
    return map[qKey] || qKey;
  }

  function mapQualityForModeSwitch(qKey, degIdx, toMode) {
    const toMinor = toMode === 'minor';
    if (toMinor) {
      if (degIdx === 0 || degIdx === 3) return flipMajorMinorQuality(qKey, true);
      if (degIdx === 1) {
        if (qKey === 'm' || qKey === 'm6' || qKey === 'madd9') return 'dim';
        if (qKey === 'm7' || qKey === 'm9') return 'm7b5';
        return qKey;
      }
      if (degIdx === 2 || degIdx === 5) return flipMajorMinorQuality(qKey, false);
      if (degIdx === 4) {
        if (DOMINANT_QUALITIES.has(qKey)) return qKey;
        if (qKey === 'maj') return 'm';
        if (qKey === 'maj7') return '7';
        return qKey;
      }
      if (degIdx === 6) {
        if (qKey === 'dim' || qKey === 'dim7') return 'maj';
        if (qKey === 'm7b5') return '7';
        return qKey;
      }
      return qKey;
    }

    // minor -> major
    if (degIdx === 0 || degIdx === 3) return flipMajorMinorQuality(qKey, false);
    if (degIdx === 1) {
      if (qKey === 'dim') return 'm';
      if (qKey === 'dim7' || qKey === 'm7b5') return 'm7';
      return qKey;
    }
    if (degIdx === 2 || degIdx === 5) return flipMajorMinorQuality(qKey, true);
    if (degIdx === 4) {
      if (DOMINANT_QUALITIES.has(qKey)) return qKey;
      if (qKey === 'm') return 'maj';
      if (qKey === 'm7') return '7';
      if (qKey === 'm9') return '9';
      return qKey;
    }
    if (degIdx === 6) {
      if (qKey === 'maj') return 'dim';
      if (qKey === '7' || qKey === 'maj7') return 'm7b5';
      return qKey;
    }
    return qKey;
  }

  function transposeChordToken(rawToken, fromKey, toKey) {
    if (!rawToken || rawToken === 'NC' || rawToken === 'hold' || rawToken === '.' || rawToken === '%') {
      return rawToken;
    }
    const parsed = parseChord(rawToken, fromKey);
    if (!parsed.valid || parsed.type !== 'chord') {
      return rawToken;
    }

    const fromRootPc = Math.max(0, parseNoteName((fromKey && fromKey.root) || 'C'));
    const toRootPc = Math.max(0, parseNoteName((toKey && toKey.root) || 'C'));
    const fromMode = (fromKey && fromKey.mode) === 'minor' ? 'minor' : 'major';
    const toMode = (toKey && toKey.mode) === 'minor' ? 'minor' : 'major';
    const delta = ((toRootPc - fromRootPc) % 12 + 12) % 12;
    const preferFlat = keyPrefersFlat(toKey);

    let newRootPc;
    let newQualityKey = parsed.qualityKey;
    let newBassPc = null;

    if (fromMode === toMode) {
      newRootPc = (parsed.rootPc + delta) % 12;
      if (parsed.hasSlashBass) {
        newBassPc = (parsed.bassPc + delta) % 12;
      }
    } else {
      const oldOffsets = fromMode === 'minor' ? MINOR_SCALE_OFFSETS : MAJOR_SCALE_OFFSETS;
      const targetOffsets = toMode === 'minor' ? MINOR_SCALE_OFFSETS : MAJOR_SCALE_OFFSETS;
      const rel = ((parsed.rootPc - fromRootPc) % 12 + 12) % 12;
      const degIdx = oldOffsets.indexOf(rel);

      if (degIdx >= 0) {
        newRootPc = (toRootPc + targetOffsets[degIdx]) % 12;
        newQualityKey = mapQualityForModeSwitch(parsed.qualityKey, degIdx, toMode);
      } else {
        newRootPc = (parsed.rootPc + delta) % 12;
      }

      if (parsed.hasSlashBass) {
        const relBass = ((parsed.bassPc - fromRootPc) % 12 + 12) % 12;
        const bassDegIdx = oldOffsets.indexOf(relBass);
        newBassPc = bassDegIdx >= 0
          ? (toRootPc + targetOffsets[bassDegIdx]) % 12
          : (parsed.bassPc + delta) % 12;
      }
    }

    const qDef = CHORD_QUALITIES[newQualityKey] || CHORD_QUALITIES.maj;
    const rootName = pcToName(newRootPc, preferFlat);
    const bassSuffix = parsed.hasSlashBass && newBassPc !== null
      ? '/' + pcToName(newBassPc, preferFlat)
      : '';
    const dynPrefix = parsed.isAccent ? '>' : (parsed.isSoft ? '~' : '');
    return dynPrefix + (parsed.anticipate ? '^' : '') + rootName + qDef.label + bassSuffix + (parsed.stopTime ? '!' : '');
  }

  function setTokenDynamic(rawToken, targetDynamic, songKey) {
    if (!rawToken || rawToken === 'NC' || rawToken === 'hold' || rawToken === '.' || rawToken === '%') {
      return rawToken;
    }
    const parsed = parseChord(rawToken, songKey);
    if (!parsed.valid || parsed.type !== 'chord') return rawToken;
    const dyn = targetDynamic === 'accent' ? '>' : (targetDynamic === 'soft' ? '~' : '');
    return dyn + (parsed.anticipate ? '^' : '') + parsed.symbol + (parsed.stopTime ? '!' : '');
  }

  function transposeSections(sections, fromKey, toKey) {
    const out = { intro: [], main: [], outro: [] };
    const seenPairs = new Set();
    const changedPairs = [];

    for (const secName of ['intro', 'main', 'outro']) {
      const bars = (sections && sections[secName]) || [];
      out[secName] = bars.map((bar) => {
        const newBeats = (bar.beats || []).map((tok) => {
          const nextTok = transposeChordToken(tok, fromKey, toKey);
          if (tok && tok !== 'NC' && tok !== 'hold' && tok !== nextTok) {
            const pairKey = `${tok}->${nextTok}`;
            if (!seenPairs.has(pairKey)) {
              seenPairs.add(pairKey);
              changedPairs.push({ from: tok, to: nextTok });
            }
          }
          return nextTok;
        });
        return { beats: newBeats };
      });
    }

    return { sections: out, changedPairs };
  }

  const ChordsAPI = {
    NOTE_NAMES_SHARP,
    NOTE_NAMES_FLAT,
    CHORD_QUALITIES,
    SCALES,
    PALETTE_SUFFIXES,
    PRESETS,
    parseNoteName,
    pcToName,
    keyPrefersFlat,
    parseChord,
    setTokenDynamic,
    transposeChordToken,
    transposeSections,
    buildPianoVoicing,
    buildGuitarVoicing,
    getScaleInfoForChord,
    getDiatonicChords,
    createEmptyBar,
    transpileProgression,
    serializeTrackToDSL
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Chords = ChordsAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChordsAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
