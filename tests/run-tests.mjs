import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Chords = require('../js/chords.js');
const Patterns = require('../js/patterns.js');

test('Chord parser handles standard, altered, slash, and special chord tokens', () => {
  const cases = [
    ['C', 'C', [0, 4, 7]],
    ['Cm', 'Cm', [0, 3, 7]],
    ['C7', 'C7', [0, 4, 7, 10]],
    ['Cm7', 'Cm7', [0, 3, 7, 10]],
    ['Cmaj7', 'Cmaj7', [0, 4, 7, 11]],
    ['Caug7', 'Caug7', [0, 4, 8, 10]],
    ['Csus2', 'Csus2', [0, 2, 7]],
    ['Csus4', 'Csus4', [0, 5, 7]],
    ['F#m7b5', 'F#m7b5', [0, 3, 6, 10]],
    ['Bbmaj7', 'Bbmaj7', [0, 4, 7, 11]],
    ['E7#9', 'E7#9', [0, 4, 7, 10, 15]],
    ['C6/9', 'C6/9', [0, 4, 7, 9, 14]],
    ['CmMaj7', 'CmMaj7', [0, 3, 7, 11]]
  ];

  for (const [input, expectedSym, expectedIntervals] of cases) {
    const parsed = Chords.parseChord(input);
    assert.equal(parsed.valid, true, `Expected ${input} to be valid`);
    assert.equal(parsed.type, 'chord');
    assert.equal(parsed.symbol, expectedSym);
    assert.deepEqual(parsed.intervals, expectedIntervals);
  }

  // Slash chords (including 6/9 with slash bass)
  const slash1 = Chords.parseChord('D/F#');
  assert.equal(slash1.valid, true);
  assert.equal(slash1.symbol, 'D/F#');
  assert.equal(slash1.bassPc, 6);

  const slash2 = Chords.parseChord('Am7/G');
  assert.equal(slash2.valid, true);
  assert.equal(slash2.symbol, 'Am7/G');
  assert.equal(slash2.bassPc, 7);

  const slash69 = Chords.parseChord('C6/9/G');
  assert.equal(slash69.valid, true);
  assert.equal(slash69.symbol, 'C6/9/G');
  assert.equal(slash69.bassPc, 7);

  // Special tokens
  assert.equal(Chords.parseChord('NC').type, 'nc');
  assert.equal(Chords.parseChord('N.C.').type, 'nc');
  assert.equal(Chords.parseChord('.').type, 'hold');
  assert.equal(Chords.parseChord('%').type, 'repeat');

  // Invalid token
  const bad = Chords.parseChord('Hmaj7');
  assert.equal(bad.valid, false);
});

test('Roman numeral transpilation adapts to songKey major and minor', () => {
  const cMaj = { root: 'C', mode: 'major' };
  assert.equal(Chords.parseChord('ii7', cMaj).symbol, 'Dm7');
  assert.equal(Chords.parseChord('V7', cMaj).symbol, 'G7');
  assert.equal(Chords.parseChord('Imaj7', cMaj).symbol, 'Cmaj7');
  assert.equal(Chords.parseChord('bVII', cMaj).symbol, 'Bb');

  const aMin = { root: 'A', mode: 'minor' };
  assert.equal(Chords.parseChord('i', aMin).symbol, 'Am');
  assert.equal(Chords.parseChord('VI', aMin).symbol, 'F');
  assert.equal(Chords.parseChord('V7', aMin).symbol, 'E7');
});

test('DSL transpiler supports sequential pipes, beat counts, targeted bar/beat coordinates, and section overrides', () => {
  const dsl = `
    | Am | F | C G | Dm7:3 G7:1 |
    [Em | Am] x2
    | % |
    2.3: Fmaj7
    intro 1: Am
    outro: | Dm7 G7 | Cmaj7 |
  `;

  const res = Chords.transpileProgression(dsl, {
    beatsPerBar: 4,
    maxMainBars: 16,
    songKey: { root: 'A', mode: 'minor' }
  });

  assert.equal(res.ok, true, `Transpiler errors: ${res.errors.join('; ')}`);
  assert.equal(res.mainBars, 9);
  assert.deepEqual(res.sections.main[0].beats, ['Am', 'hold', 'hold', 'hold']);
  // Bar 2 had F, then targeted 2.3: Fmaj7 updated Beat 3
  assert.deepEqual(res.sections.main[1].beats, ['F', 'hold', 'Fmaj7', 'hold']);
  // Bar 3: C G
  assert.deepEqual(res.sections.main[2].beats, ['C', 'hold', 'G', 'hold']);
  // Bar 4: Dm7:3 G7:1
  assert.deepEqual(res.sections.main[3].beats, ['Dm7', 'hold', 'hold', 'G7']);
  // Bars 5..8: [Em | Am] x2, Bar 9: % (repeats Am)
  assert.deepEqual(res.sections.main[4].beats, ['Em', 'hold', 'hold', 'hold']);
  assert.deepEqual(res.sections.main[5].beats, ['Am', 'hold', 'hold', 'hold']);
  assert.deepEqual(res.sections.main[6].beats, ['Em', 'hold', 'hold', 'hold']);
  assert.deepEqual(res.sections.main[7].beats, ['Am', 'hold', 'hold', 'hold']);
  assert.deepEqual(res.sections.main[8].beats, ['Am', 'hold', 'hold', 'hold']);

  // Intro & Outro sections
  assert.equal(res.introTouched, true);
  assert.deepEqual(res.sections.intro[0].beats, ['Am', 'hold', 'hold', 'hold']);
  assert.equal(res.outroTouched, true);
  assert.equal(res.sections.outro.length, 2);
  assert.deepEqual(res.sections.outro[0].beats, ['Dm7', 'hold', 'G7', 'hold']);
});

test('DSL transpiler enforces <=16 bars cap and rejects invalid bar/beat targets', () => {
  const twentyBars = Array(20).fill('C').join(' | ');
  const res = Chords.transpileProgression(`| ${twentyBars} |`, { maxMainBars: 16 });
  assert.equal(res.ok, true);
  assert.equal(res.mainBars, 16);
  assert.ok(res.warnings.length >= 1);

  const badTarget = Chords.transpileProgression('| C | G |\n18.2: Am', { maxMainBars: 16 });
  assert.equal(badTarget.ok, false);
  assert.ok(badTarget.errors.length >= 1);
});

test('Pattern generator enforces Drums-Only Intro/Outro when empty, and plays chords when Intro/Outro have chords', () => {
  const stateDrumsOnly = {
    bpm: 100,
    beatsPerBar: 4,
    genre: 'rock',
    complexity: 3,
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: true,
    outroEnabled: true,
    sections: {
      intro: [Chords.createEmptyBar(4, 'nc'), Chords.createEmptyBar(4, 'nc')],
      main: [{ beats: ['Am', 'hold', 'hold', 'hold'] }, { beats: ['F', 'hold', 'G', 'hold'] }],
      outro: [Chords.createEmptyBar(4, 'nc'), Chords.createEmptyBar(4, 'nc')]
    }
  };

  const tl1 = Patterns.generateTimelineEvents(stateDrumsOnly);
  for (const bar of tl1.sections.intro) {
    assert.equal(bar.hasChordsInBar, false);
    assert.equal(bar.piano.length, 0);
    assert.equal(bar.guitar.length, 0);
    assert.equal(bar.bass.length, 0);
    assert.ok(bar.drums.length > 0, 'Drums-only Intro must still play drums');
  }
  for (const bar of tl1.sections.outro) {
    assert.equal(bar.hasChordsInBar, false);
    assert.equal(bar.piano.length, 0);
    assert.equal(bar.guitar.length, 0);
    assert.equal(bar.bass.length, 0);
    assert.ok(bar.drums.length > 0, 'Drums-only Outro must still play drums');
  }

  // Now put chords into Intro and Outro
  const stateChordedEdges = {
    ...stateDrumsOnly,
    sections: {
      intro: [{ beats: ['Am', 'hold', 'E7', 'hold'] }],
      main: stateDrumsOnly.sections.main,
      outro: [{ beats: ['Dm7', 'hold', 'Am', 'hold'] }]
    }
  };

  const tl2 = Patterns.generateTimelineEvents(stateChordedEdges);
  assert.equal(tl2.sections.intro[0].hasChordsInBar, true);
  assert.ok(tl2.sections.intro[0].piano.length > 0);
  assert.ok(tl2.sections.intro[0].guitar.length > 0);
  assert.ok(tl2.sections.intro[0].bass.length > 0);
  assert.ok(tl2.sections.intro[0].drums.length > 0);

  assert.equal(tl2.sections.outro[0].hasChordsInBar, true);
  assert.ok(tl2.sections.outro[0].piano.length > 0);
  assert.ok(tl2.sections.outro[0].guitar.length > 0);
  assert.ok(tl2.sections.outro[0].bass.length > 0);
});

test('Pattern generator covers all 7 genres x 5 complexity levels and triggers mid-bar chord changes even at Lv.1', () => {
  const genres = Object.keys(Patterns.GENRES);
  assert.deepEqual(genres.sort(), ['ballad', 'blues', 'funk', 'jazz', 'metal', 'neosoul', 'rock']);

  for (const genre of genres) {
    let lv1Count = 0;
    let lv5Count = 0;

    for (let level = 1; level <= 5; level++) {
      const barOut = Patterns.generateBarEvents(
        { beats: ['Dm7', 'hold', 'G7', 'Cmaj7'] },
        {
          beatsPerBar: 4,
          songKey: { root: 'C', mode: 'major' },
          genre,
          complexity: level,
          section: 'main',
          barIndexInSection: 0,
          totalBarsInSection: 4
        }
      );

      assert.ok(barOut.piano.length > 0, `${genre} Lv.${level} piano empty`);
      assert.ok(barOut.guitar.length > 0, `${genre} Lv.${level} guitar empty`);
      assert.ok(barOut.bass.length > 0, `${genre} Lv.${level} bass empty`);
      assert.ok(barOut.drums.length > 0, `${genre} Lv.${level} drums empty`);

      // At Lv.1, beat 1 (Dm7), beat 3 (G7), beat 4 (Cmaj7) must ALL trigger attacks
      if (level === 1) {
        assert.ok(barOut.piano.length >= 3, `${genre} Lv.1 missed mid-bar chord changes`);
        assert.ok(barOut.guitar.length >= 3, `${genre} Lv.1 missed mid-bar guitar changes`);
        assert.ok(barOut.bass.length >= 3, `${genre} Lv.1 missed mid-bar bass changes`);
        lv1Count = barOut.piano.length + barOut.guitar.length + barOut.bass.length + barOut.drums.length;
      }
      if (level === 5) {
        lv5Count = barOut.piano.length + barOut.guitar.length + barOut.bass.length + barOut.drums.length;
      }
    }

    assert.ok(lv5Count > lv1Count, `${genre} Lv.5 (${lv5Count}) should be denser than Lv.1 (${lv1Count})`);
  }
});

test('Guitar voicing builder always returns playable low-to-high MIDI voicings', () => {
  const chordsToTest = ['C', 'Cm', 'C7', 'Cm7', 'Cmaj7', 'Caug7', 'Csus2', 'Csus4', 'F#m7b5', 'D/F#'];
  for (const sym of chordsToTest) {
    const parsed = Chords.parseChord(sym);
    const notes = Chords.buildGuitarVoicing(parsed);
    assert.ok(notes.length >= 4 && notes.length <= 6, `${sym} guitar voicing length ${notes.length}`);
    for (let i = 1; i < notes.length; i++) {
      assert.ok(notes[i] > notes[i - 1], `${sym} guitar notes not strictly ascending: ${notes}`);
    }
  }
});

test('Chord transposition preserves scale degrees across same-mode keys, slash chords, and mode switches', () => {
  // 1. Same mode: A minor -> D minor (must spell Bb cleanly, not A#)
  const aMin = { root: 'A', mode: 'minor' };
  const dMin = { root: 'D', mode: 'minor' };
  const minSeq = ['Am', 'F', 'C', 'G', 'E7'];
  assert.deepEqual(
    minSeq.map((c) => Chords.transposeChordToken(c, aMin, dMin)),
    ['Dm', 'Bb', 'F', 'C', 'A7']
  );

  // 2. Major-to-Major with slash bass: C Major -> G Major
  const cMaj = { root: 'C', mode: 'major' };
  const gMaj = { root: 'G', mode: 'major' };
  assert.deepEqual(
    ['C/E', 'Dm7', 'G7', 'Cmaj7'].map((c) => Chords.transposeChordToken(c, cMaj, gMaj)),
    ['G/B', 'Am7', 'D7', 'Gmaj7']
  );

  // 3. Mode switch C Major -> C Minor
  const cMin = { root: 'C', mode: 'minor' };
  assert.deepEqual(
    ['C', 'Am', 'F', 'G'].map((c) => Chords.transposeChordToken(c, cMaj, cMin)),
    ['Cm', 'Ab', 'Fm', 'Gm']
  );

  // 4. Mode switch A Minor -> A Major (preserves V7 dominant, flips i->I, VI->vi, III->iii, VII->vii°)
  const aMaj = { root: 'A', mode: 'major' };
  assert.deepEqual(
    ['Am', 'F', 'C', 'G', 'E7'].map((c) => Chords.transposeChordToken(c, aMin, aMaj)),
    ['A', 'F#m', 'C#m', 'G#dim', 'E7']
  );

  // 5. Section transposition keeps NC, hold, and drums-only intro/outro untouched
  const sections = {
    intro: [{ beats: ['NC', 'NC', 'NC', 'NC'] }],
    main: [{ beats: ['Am', 'hold', 'F', 'G'] }, { beats: ['E7', 'hold', 'NC', 'hold'] }],
    outro: [{ beats: ['NC', 'NC', 'NC', 'NC'] }]
  };
  const res = Chords.transposeSections(sections, aMin, dMin);
  assert.deepEqual(res.sections.intro[0].beats, ['NC', 'NC', 'NC', 'NC']);
  assert.deepEqual(res.sections.main[0].beats, ['Dm', 'hold', 'Bb', 'C']);
  assert.deepEqual(res.sections.main[1].beats, ['A7', 'hold', 'NC', 'hold']);
  assert.deepEqual(res.sections.outro[0].beats, ['NC', 'NC', 'NC', 'NC']);
  assert.deepEqual(res.changedPairs, [
    { from: 'Am', to: 'Dm' },
    { from: 'F', to: 'Bb' },
    { from: 'G', to: 'C' },
    { from: 'E7', to: 'A7' }
  ]);
});

test('All curated presets transpile cleanly and include Canon in D Major', () => {
  for (const preset of Chords.PRESETS) {
    const res = Chords.transpileProgression(preset.dsl, {
      beatsPerBar: preset.beatsPerBar,
      maxMainBars: 16,
      songKey: preset.songKey
    });
    assert.equal(res.ok, true, `Preset ${preset.id} failed: ${res.errors.join('; ')}`);
    assert.ok(res.mainBars >= 1 && res.mainBars <= 16);
  }

  const canon = Chords.PRESETS.find((p) => p.id === 'canon-d');
  assert.ok(canon, 'Expected canon-d preset to exist');
  assert.deepEqual(canon.songKey, { root: 'D', mode: 'major' });

  const canonRes = Chords.transpileProgression(canon.dsl, {
    beatsPerBar: canon.beatsPerBar,
    maxMainBars: 16,
    songKey: canon.songKey
  });
  assert.equal(canonRes.mainBars, 8);
  assert.deepEqual(
    canonRes.sections.main.map((b) => b.beats[0]),
    ['D', 'A', 'Bm', 'F#m', 'G', 'D', 'G', 'A']
  );
});

test('Bundled FluidR3_GM sample manifest references valid MP3 files and pitch interpolation is accurate', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const AudioEngine = require('../js/audio-engine.js');

  const manifestPath = path.resolve('samples/manifest.json');
  assert.ok(fs.existsSync(manifestPath), 'samples/manifest.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  let totalFiles = 0;
  for (const inst of ['piano', 'guitar', 'bass']) {
    const notes = manifest.instruments[inst].notes;
    assert.ok(Object.keys(notes).length >= 10, `${inst} should have >=10 multisamples`);
    for (const relPath of Object.values(notes)) {
      const full = path.resolve(relPath);
      assert.ok(fs.existsSync(full), `Missing sample file: ${relPath}`);
      assert.ok(fs.statSync(full).size > 2000, `Sample file too small: ${relPath}`);
      totalFiles++;
    }
  }

  const expectedDrumHits = [
    'kick', 'snare', 'ghostSnare', 'rim', 'closedHat', 'openHat',
    'ride', 'rideBell', 'crash', 'tomHigh', 'tomMid', 'tomLow'
  ];
  for (const hit of expectedDrumHits) {
    const relPath = manifest.instruments.drums.hits[hit];
    assert.ok(relPath, `Missing drum hit entry: ${hit}`);
    const full = path.resolve(relPath);
    assert.ok(fs.existsSync(full), `Missing drum sample file: ${relPath}`);
    totalFiles++;
  }
  assert.equal(totalFiles, 48);

  // Verify nearest sample & playbackRate calculation
  const mockList = [
    { midi: 60, buffer: { id: 'c4' } },
    { midi: 63, buffer: { id: 'eb4' } },
    { midi: 66, buffer: { id: 'gb4' } }
  ];
  const exact = AudioEngine.findNearestPitchedSample(mockList, 63);
  assert.equal(exact.midi, 63);
  assert.equal(exact.playbackRate, 1);

  const upOne = AudioEngine.findNearestPitchedSample(mockList, 64);
  assert.equal(upOne.midi, 63);
  assert.ok(Math.abs(upOne.playbackRate - Math.pow(2, 1 / 12)) < 1e-9);
});

test('Storage module saves, overwrites, deletes, suggests names, and exports/imports JSON backups', () => {
  const Storage = require('../js/storage.js');

  // In-memory localStorage mock
  const mem = new Map();
  const mockBackend = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v))
  };

  const store = Storage.createStorage(mockBackend);
  assert.deepEqual(store.list(), []);

  // Suggest name helper
  const suggested = Storage.suggestName({
    songKey: { root: 'D', mode: 'major' },
    sections: { main: [{ beats: ['D', 'hold', 'hold', 'hold'] }, { beats: ['A', 'hold', 'Bm', 'hold'] }] }
  });
  assert.equal(suggested, 'D大调 · 2小节 (D-A-Bm)');

  // Save new progression
  const saved1 = store.save({
    name: '我的 Funk 练习',
    bpm: 106,
    beatsPerBar: 4,
    genre: 'funk',
    complexity: 4,
    songKey: { root: 'E', mode: 'minor' },
    introEnabled: true,
    introBars: 1,
    outroEnabled: false,
    outroBars: 1,
    sections: {
      intro: [{ beats: ['NC', 'NC', 'NC', 'NC'] }],
      main: [{ beats: ['Em9', 'hold', 'hold', 'hold'] }, { beats: ['A13', 'hold', 'hold', 'hold'] }],
      outro: [{ beats: ['NC', 'NC', 'NC', 'NC'] }]
    },
    dsl: '| Em9 | A13 |'
  });
  assert.ok(saved1 && saved1.id.startsWith('user-'));
  assert.equal(store.list().length, 1);

  // Overwrite existing entry by id
  const updated = store.save({ ...saved1, bpm: 112, name: '我的 Funk 练习 v2' });
  assert.equal(updated.id, saved1.id);
  assert.equal(store.list().length, 1);
  assert.equal(store.get(saved1.id).bpm, 112);
  assert.equal(store.get(saved1.id).name, '我的 Funk 练习 v2');

  // Export & import into another store (and re-import into same store without clobbering)
  const exported = store.exportJson();
  const store2 = Storage.createStorage({
    _m: new Map(),
    getItem(k) { return this._m.get(k) || null; },
    setItem(k, v) { this._m.set(k, String(v)); }
  });
  const imp1 = store2.importJson(exported);
  assert.equal(imp1.ok, true);
  assert.equal(imp1.importedCount, 1);
  assert.equal(store2.list()[0].name, '我的 Funk 练习 v2');

  // Delete entry
  assert.equal(store.remove(saved1.id), true);
  assert.equal(store.list().length, 0);

  // Invalid JSON rejected gracefully
  const badImp = store.importJson('{not valid json');
  assert.equal(badImp.ok, false);
});

test('WorkspaceModes enforces 5-mode isolation, persists active mode, and builds chord stream models', () => {
  const WorkspaceModes = require('../js/workspace-modes.js');

  assert.deepEqual(
    WorkspaceModes.MODES.map((m) => m.id),
    ['create', 'solo', 'speed', 'ear', 'rhythm']
  );

  // Normalization & persistence with mock storage
  assert.equal(WorkspaceModes.normalizeMode('solo'), 'solo');
  assert.equal(WorkspaceModes.normalizeMode('rhythm'), 'rhythm');
  assert.equal(WorkspaceModes.normalizeMode('unknown-mode'), 'create');

  const mem = new Map();
  const mockStore = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v))
  };
  assert.equal(WorkspaceModes.loadSavedMode(mockStore), 'create');
  assert.equal(WorkspaceModes.saveMode('speed', mockStore), 'speed');
  assert.equal(WorkspaceModes.loadSavedMode(mockStore), 'speed');
  assert.equal(WorkspaceModes.saveMode('bad', mockStore), 'create');
  assert.equal(WorkspaceModes.loadSavedMode(mockStore), 'create');

  // Strict subtractive UI visibility isolation
  for (const mode of ['create', 'solo', 'speed', 'ear', 'rhythm']) {
    const vis = WorkspaceModes.getModeVisibility(mode);
    const activePanels = [vis.createPanel, vis.soloPanel, vis.speedPanel, vis.earPanel, vis.rhythmPanel].filter(Boolean);
    assert.equal(activePanels.length, 1, `Mode ${mode} must show exactly one panel`);
    assert.equal(vis.dawTimeline, mode === 'create');
    assert.equal(vis.workbench, mode === 'create');
    assert.equal(vis.arrangementParams, mode === 'create');
  }

  // Chord stream model: full bars, split bars, drums-only N.C., active bar/beat, and ear mask
  const dsl = '| Am | C G | Dm7:3 G7:1 | NC |';
  const transpiled = Chords.transpileProgression(dsl, {
    beatsPerBar: 4,
    maxMainBars: 16,
    songKey: { root: 'C', mode: 'major' }
  });
  assert.equal(transpiled.ok, true);
  const sampleState = {
    bpm: 100,
    beatsPerBar: 4,
    genre: 'rock',
    complexity: 2,
    songKey: { root: 'C', mode: 'major' },
    introEnabled: false,
    outroEnabled: false,
    sections: { intro: [], main: transpiled.sections.main, outro: [] }
  };
  const timeline = Patterns.generateTimelineEvents(sampleState);

  const stream = WorkspaceModes.buildChordStreamModel(sampleState, timeline, {
    activeSection: 'main',
    activeBarIndex: 1,
    activeBeatIndex: 2
  });
  assert.equal(stream.length, 4);
  assert.equal(stream[0].displayText, 'Am');
  assert.equal(stream[0].isSplitBar, false);
  assert.equal(stream[0].isActiveBar, false);

  assert.equal(stream[1].displayText, 'C · G');
  assert.equal(stream[1].isSplitBar, true);
  assert.equal(stream[1].isActiveBar, true);
  assert.equal(stream[1].activeBeatIndex, 2);
  assert.deepEqual(
    stream[1].segments.map((s) => ({ sym: s.symbol, startBeat: s.startBeat, span: s.span })),
    [
      { sym: 'C', startBeat: 0, span: 2 },
      { sym: 'G', startBeat: 2, span: 2 }
    ]
  );

  assert.equal(stream[2].displayText, 'Dm7 · G7');
  assert.deepEqual(
    stream[2].segments.map((s) => s.span),
    [3, 1]
  );

  assert.equal(stream[3].hasChords, false);
  assert.equal(stream[3].displayText, 'N.C.');

  const maskedStream = WorkspaceModes.buildChordStreamModel(sampleState, timeline, { masked: true });
  assert.ok(maskedStream.every((b) => b.displayText === '?'));
  assert.equal(maskedStream[1].unmaskedText, 'C · G');
});

test('A-B bar range loop normalization and chord stream loop markers work accurately', () => {
  const AudioEngine = require('../js/audio-engine.js');
  const WorkspaceModes = require('../js/workspace-modes.js');

  assert.equal(AudioEngine.normalizeLoopRange(null, 8), null);
  assert.equal(AudioEngine.normalizeLoopRange({ startBar: 0, endBar: 2 }, 0), null);
  assert.deepEqual(
    AudioEngine.normalizeLoopRange({ startBar: 5, endBar: 2 }, 8),
    { startBar: 2, endBar: 5 }
  );
  // Clamps gracefully when main bar count shrinks from 8 to 4
  assert.deepEqual(
    AudioEngine.normalizeLoopRange({ startBar: 2, endBar: 7 }, 4),
    { startBar: 2, endBar: 3 }
  );

  const sampleState = {
    bpm: 100,
    beatsPerBar: 4,
    genre: 'rock',
    complexity: 2,
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: false,
    outroEnabled: false,
    sections: {
      intro: [],
      main: [
        { beats: ['Am', 'hold', 'hold', 'hold'] },
        { beats: ['F', 'hold', 'hold', 'hold'] },
        { beats: ['C', 'hold', 'hold', 'hold'] },
        { beats: ['G', 'hold', 'hold', 'hold'] }
      ],
      outro: []
    }
  };
  const timeline = Patterns.generateTimelineEvents(sampleState);
  const stream = WorkspaceModes.buildChordStreamModel(sampleState, timeline, {
    loopRange: { startBar: 1, endBar: 2 }
  });
  assert.equal(stream[0].outsideLoopRange, true);
  assert.equal(stream[0].inLoopRange, false);
  assert.equal(stream[1].inLoopRange, true);
  assert.equal(stream[1].isLoopStart, true);
  assert.equal(stream[1].isLoopEnd, false);
  assert.equal(stream[2].inLoopRange, true);
  assert.equal(stream[2].isLoopStart, false);
  assert.equal(stream[2].isLoopEnd, true);
  assert.equal(stream[3].outsideLoopRange, true);
});

test('Fretboard position presets and CAGED 5-shape locks filter neck zones accurately', () => {
  const Fretboard = require('../js/fretboard.js');

  assert.equal(Fretboard.POSITION_PRESETS.length, 5);
  assert.deepEqual(Fretboard.CAGED_SHAPES, ['off', 'C', 'A', 'G', 'E', 'D']);

  assert.deepEqual(Fretboard.getCagedFretWindows('A', 'E'), [{ minFret: 5, maxFret: 8 }]);
  assert.deepEqual(Fretboard.getCagedFretWindows('C', 'C'), [
    { minFret: 0, maxFret: 3 },
    { minFret: 12, maxFret: 15 }
  ]);
  assert.deepEqual(Fretboard.getCagedFretWindows('C', 'G'), [{ minFret: 5, maxFret: 8 }]);
  assert.deepEqual(Fretboard.getCagedFretWindows('C', 'A'), [{ minFret: 3, maxFret: 6 }]);
  assert.deepEqual(Fretboard.getCagedFretWindows('C', 'D'), [{ minFret: 10, maxFret: 13 }]);

  const posFilter = Fretboard.resolveFretFilter({ positionId: 'pos5', songKey: { root: 'A', mode: 'minor' } });
  assert.equal(posFilter.active, true);
  assert.equal(posFilter.mode, 'position');
  assert.deepEqual(posFilter.windows, [{ minFret: 5, maxFret: 9 }]);

  const mockEl = { innerHTML: '' };
  const chordAm = Chords.parseChord('Am');
  const rendered = Fretboard.renderFretboardSVG(mockEl, {
    chord: chordAm,
    songKey: { root: 'A', mode: 'minor' },
    scaleMode: 'pentatonic',
    cagedShape: 'E'
  });
  assert.equal(rendered.filter.active, true);
  assert.equal(rendered.filter.label, 'A · E 指型');
  assert.ok(mockEl.innerHTML.includes('class="fret-zone-highlight"'));
  assert.ok(mockEl.innerHTML.includes('data-fret="5" data-in-zone="true"'));
  assert.ok(mockEl.innerHTML.includes('data-fret="1" data-in-zone="false"') || mockEl.innerHTML.includes('data-fret="0" data-in-zone="false"'));
});

test('SpeedTrainer state machine increments BPM on loop boundaries, pauses, resets, and clamps at target', () => {
  const SpeedTrainer = require('../js/speed-trainer.js');

  const trainer = SpeedTrainer.createTrainer({
    startBpm: 90,
    targetBpm: 98,
    stepBpm: 4,
    loopsPerStep: 2,
    subdivision: 2
  });

  assert.equal(trainer.getState().currentBpm, 90);
  assert.equal(trainer.getState().subdivision, 2);
  assert.equal(trainer.getState().enabled, false);

  // Disabled trainer ignores loop completions
  assert.equal(trainer.onLoopCompleted().changedBpm, false);

  trainer.start();
  assert.equal(trainer.getState().enabled, true);

  // Loop 1 at 90 BPM -> no bump yet
  const r1 = trainer.onLoopCompleted();
  assert.equal(r1.changedBpm, false);
  assert.equal(r1.bpm, 90);
  assert.equal(r1.state.loopsInCurrentStep, 1);

  // Loop 2 at 90 BPM -> bumps to 94 BPM (50% progress)
  const r2 = trainer.onLoopCompleted();
  assert.equal(r2.changedBpm, true);
  assert.equal(r2.bpm, 94);
  assert.equal(r2.state.progressPct, 50);

  // Pause freezes increments even when loops finish
  trainer.togglePause();
  assert.equal(trainer.getState().paused, true);
  assert.equal(trainer.onLoopCompleted().changedBpm, false);
  assert.equal(trainer.onLoopCompleted().changedBpm, false);
  assert.equal(trainer.getState().currentBpm, 94);

  // Resume and finish two more loops -> clamps at 98 BPM (100% progress)
  trainer.togglePause();
  trainer.onLoopCompleted();
  const rFinal = trainer.onLoopCompleted();
  assert.equal(rFinal.changedBpm, true);
  assert.equal(rFinal.bpm, 98);
  assert.equal(rFinal.justReachedTarget, true);
  assert.equal(rFinal.state.reachedTarget, true);
  assert.equal(rFinal.state.progressPct, 100);

  // Further loops do not exceed targetBpm
  assert.equal(trainer.onLoopCompleted().bpm, 98);

  // Reset returns cleanly to startBpm
  trainer.resetToStart();
  assert.equal(trainer.getState().currentBpm, 90);
  assert.equal(trainer.getState().loopsInCurrentStep, 0);
  assert.equal(trainer.getState().reachedTarget, false);

  // Subdivision configure clamps properly
  trainer.configure({ subdivision: 3 });
  assert.equal(trainer.getState().subdivision, 3);
  trainer.configure({ subdivision: 99 });
  assert.equal(trainer.getState().subdivision, 3);
});

test('TONE3000 nam-wasm assets, bundled .nam/.wav presets, and GuitarRig DSP helpers are valid', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const GuitarRig = require('../js/guitar-rig.js');

  // Vendored WASM runtime files
  const workletPath = path.resolve('vendor/nam-wasm/nam-worklet.js');
  const wasmPath = path.resolve('vendor/nam-wasm/nam-engine.wasm');
  assert.ok(fs.existsSync(workletPath) && fs.statSync(workletPath).size > 15000);
  assert.ok(fs.existsSync(wasmPath) && fs.statSync(wasmPath).size > 300000);

  // All 7 bundled NAM A2 amp captures validate cleanly (6 guitar + Ampeg V-2 bass/tube)
  const manifest = JSON.parse(fs.readFileSync(path.resolve('models/manifest.json'), 'utf8'));
  assert.equal(manifest.amps.length, 7);
  for (const amp of manifest.amps) {
    const raw = fs.readFileSync(path.resolve(amp.url), 'utf8');
    const res = GuitarRig.validateNamJson(raw);
    assert.equal(res.valid, true, `Expected ${amp.url} to validate: ${res.error}`);
    assert.equal(res.architecture, 'SlimmableContainer');
  }

  // Reject malformed or non-NAM JSON
  assert.equal(GuitarRig.validateNamJson('{bad json').valid, false);
  assert.equal(GuitarRig.validateNamJson('{"foo":"bar"}').valid, false);

  // All 4 bundled WAV Cab IRs have valid RIFF/WAVE headers (incl. Ampeg Bass Cab)
  assert.equal(manifest.irs.length, 4);
  for (const ir of manifest.irs) {
    const buf = fs.readFileSync(path.resolve(ir.url));
    assert.ok(buf.length > 20000, `${ir.url} unexpectedly small`);
    assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
    assert.equal(buf.toString('ascii', 8, 12), 'WAVE');
  }

  // DSP helpers
  assert.ok(Math.abs(GuitarRig.dbToLinear(0) - 1) < 1e-9);
  assert.ok(Math.abs(GuitarRig.dbToLinear(6) - Math.pow(10, 0.3)) < 1e-9);
  assert.equal(GuitarRig.computeGateGain(-80, -75), 1); // bypassed below -74
  assert.equal(GuitarRig.computeGateGain(-70, -50), 0);
  assert.equal(GuitarRig.computeGateGain(-40, -50), 1);

  const unitImpulse = new Float32Array(128);
  unitImpulse[0] = 1.0;
  assert.ok(Math.abs(GuitarRig.irInBandGainDb({ channelData: unitImpulse, sampleRate: 48000 })) < 1e-6);

  const demoDi = GuitarRig.synthesizeDemoDiSamples(48000, { songKey: { root: 'A', mode: 'minor' }, bpm: 108 });
  assert.ok(demoDi.length > 48000 * 3);
  let maxAbs = 0;
  for (let i = 0; i < demoDi.length; i++) {
    assert.ok(Number.isFinite(demoDi[i]));
    maxAbs = Math.max(maxAbs, Math.abs(demoDi[i]));
  }
  assert.ok(maxAbs > 0.3 && maxAbs <= 1.0, `Expected normalized DI peak, got ${maxAbs}`);

  // Fallback Cab IR generator & offline/failed-fetch initialization resilience
  assert.equal(typeof GuitarRig.createFallbackCabIrBuffer, 'function');
  const makeParam = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } });
  const makeNode = () => ({
    gain: makeParam(),
    frequency: makeParam(),
    Q: makeParam(),
    delayTime: makeParam(),
    connect() {},
    disconnect() {},
    getFloatTimeDomainData(buf) { buf.fill(0); }
  });
  const mockCtx = {
    sampleRate: 48000,
    currentTime: 0,
    destination: {},
    createGain: makeNode,
    createAnalyser: makeNode,
    createWaveShaper: makeNode,
    createConvolver: makeNode,
    createBiquadFilter: makeNode,
    createDelay: makeNode,
    createBuffer(channels, length, sampleRate) {
      const chs = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        getChannelData(idx) { return chs[idx]; }
      };
    },
    decodeAudioData: async () => { throw new Error('offline decode error'); }
  };

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('HTTP 403 simulated offline'); };
  try {
    const offlineRig = GuitarRig.createRig(() => mockCtx);
    const preloadRes = await offlineRig.preloadAssets();
    assert.equal(preloadRes.wasmLoaded, false);
    assert.equal(preloadRes.ampsLoaded, 0);
    assert.equal(preloadRes.irsLoaded, 0);

    const status = await offlineRig.ensureInitialized();
    assert.equal(status.initialized, true);
    assert.equal(status.engineStatus, 'fallback-waveshaper');
    assert.ok(status.latencyInfo && status.latencyInfo.sampleRate === 48000);
    const fallbackCab = offlineRig.getActiveCabBuffer();
    assert.ok(fallbackCab && fallbackCab.length > 256);
    let cabPeak = 0;
    const ch0 = fallbackCab.getChannelData(0);
    for (let i = 0; i < ch0.length; i++) cabPeak = Math.max(cabPeak, Math.abs(ch0[i]));
    assert.ok(cabPeak > 0.5 && cabPeak <= 1.0, `Expected normalized fallback Cab IR peak, got ${cabPeak}`);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Recorder chunk concatenation, stereo backing+guitar mixing, and 16-bit WAV encoding work accurately', () => {
  const AudioEngine = require('../js/audio-engine.js');
  const Recorder = require('../js/recorder.js');

  const merged = Recorder.concatFloat32Chunks([
    new Float32Array([0.1, 0.2]),
    new Float32Array([0.3, 0.4, 0.5])
  ]);
  assert.equal(merged.length, 5);
  assert.ok(Math.abs(merged[3] - 0.4) < 1e-6);

  const clipped = Recorder.concatFloat32Chunks([
    new Float32Array([1, 2, 3]),
    new Float32Array([4, 5])
  ], 4);
  assert.deepEqual(Array.from(clipped), [1, 2, 3, 4]);

  const sampleDate = new Date(2026, 11, 20, 9, 5, 7);
  assert.equal(Recorder.formatTakeTimestamp(sampleDate), '20261220-090507');

  // Soft-limiting prevents clipping beyond [-1, 1]
  const [mixL, mixR] = Recorder.mixBackingAndGuitarChannels(
    new Float32Array([0.9, -0.9]),
    new Float32Array([0.2, -0.2]),
    new Float32Array([0.9, -0.9]),
    new Float32Array([0.1, -0.1]),
    { backing: 1, guitar: 1 }
  );
  assert.ok(mixL[0] > 0.9 && mixL[0] < 1.0);
  assert.ok(mixL[1] < -0.9 && mixL[1] > -1.0);
  assert.ok(Math.abs(mixR[0] - 0.3) < 1e-6);

  // Encode stereo 16-bit PCM WAV and verify header bytes & payload size
  const wavOut = AudioEngine.floatChannelsToWavBlob([mixL, mixR], 48000);
  const bytes = wavOut instanceof Uint8Array ? wavOut : null;
  if (bytes) {
    assert.equal(bytes.length, 44 + 2 * 2 * 2);
    assert.equal(Buffer.from(bytes.subarray(0, 4)).toString('ascii'), 'RIFF');
    assert.equal(Buffer.from(bytes.subarray(8, 12)).toString('ascii'), 'WAVE');
  } else {
    assert.equal(wavOut.size, 44 + 2 * 2 * 2);
    assert.equal(wavOut.type, 'audio/wav');
  }
});

test('6/8 Slow Blues meter supports 3+3 and 2+2+2 DSL splits, curated preset, patterns Lv.1-5, and Storage persistence', () => {
  const Storage = require('../js/storage.js');

  const dslRes = Chords.transpileProgression('| Am7 Dm7 | Am7 Dm7 E7 | Fmaj7 |', {
    beatsPerBar: 6,
    maxMainBars: 16,
    songKey: { root: 'A', mode: 'minor' }
  });
  assert.equal(dslRes.ok, true);
  assert.deepEqual(dslRes.sections.main[0].beats, ['Am7', 'hold', 'hold', 'Dm7', 'hold', 'hold']);
  assert.deepEqual(dslRes.sections.main[1].beats, ['Am7', 'hold', 'Dm7', 'hold', 'E7', 'hold']);
  assert.deepEqual(dslRes.sections.main[2].beats, ['Fmaj7', 'hold', 'hold', 'hold', 'hold', 'hold']);

  // Serialization uses 3+3 shorthand for 6/8
  const serialized = Chords.serializeTrackToDSL({
    beatsPerBar: 6,
    introEnabled: false,
    outroEnabled: false,
    sections: { intro: [], main: [dslRes.sections.main[0], dslRes.sections.main[2]], outro: [] }
  });
  assert.equal(serialized, '| Am7 Dm7 | Fmaj7 |');

  // Curated 6/8 Slow Blues preset transpiles cleanly and generates authentic Lv.1-5 events
  const slowBlues = Chords.PRESETS.find((p) => p.id === 'slow-blues-68');
  assert.ok(slowBlues, 'Expected slow-blues-68 preset');
  assert.equal(slowBlues.beatsPerBar, 6);
  const presetTr = Chords.transpileProgression(slowBlues.dsl, {
    beatsPerBar: 6,
    maxMainBars: 16,
    songKey: slowBlues.songKey
  });
  assert.equal(presetTr.ok, true);
  assert.equal(presetTr.mainBars, 12);

  for (let lv = 1; lv <= 5; lv++) {
    const timeline = Patterns.generateTimelineEvents({
      bpm: slowBlues.bpm,
      beatsPerBar: 6,
      genre: 'blues',
      complexity: lv,
      songKey: slowBlues.songKey,
      introEnabled: true,
      outroEnabled: true,
      sections: {
        intro: [Chords.createEmptyBar(6, 'nc'), Chords.createEmptyBar(6, 'nc')],
        main: presetTr.sections.main,
        outro: [Chords.createEmptyBar(6, 'nc'), Chords.createEmptyBar(6, 'nc')]
      }
    });
    assert.equal(timeline.beatsPerBar, 6);
    for (const bar of timeline.sections.main) {
      for (const inst of ['piano', 'guitar', 'bass', 'drums']) {
        for (const ev of bar[inst]) {
          assert.ok(ev.timeBeats >= 0 && ev.timeBeats < 6, `Invalid 6/8 timeBeats ${ev.timeBeats} for ${inst} Lv.${lv}`);
        }
      }
    }
    // Bar 1 Lv.3+ has fat Slow Blues backbeat snare on beat 4 (timeBeats === 3)
    if (lv >= 2) {
      const hasBackbeat = timeline.sections.main[0].drums.some((d) => d.drumType === 'snare' && d.timeBeats === 3);
      assert.equal(hasBackbeat, true, `Expected 6/8 backbeat snare at beat 3 for Lv.${lv}`);
    }
    // Drums-only intro stays strictly silent on pitched instruments
    assert.equal(timeline.sections.intro[0].piano.length, 0);
    assert.equal(timeline.sections.intro[0].guitar.length, 0);
    assert.equal(timeline.sections.intro[0].bass.length, 0);
    assert.ok(timeline.sections.intro[0].drums.length > 0);
  }

  // Storage preserves beatsPerBar: 6
  const norm = Storage.normalizeEntry({
    name: 'Slow Blues Test',
    bpm: 112,
    beatsPerBar: 6,
    genre: 'blues',
    complexity: 3,
    songKey: { root: 'A', mode: 'minor' },
    sections: { intro: [], main: presetTr.sections.main, outro: [] }
  });
  assert.equal(norm.beatsPerBar, 6);
  assert.equal(norm.sections.main[0].beats.length, 6);
});

test('MidiExport generates valid multi-track SMF Type 1 .mid files for 4/4 and 6/8 with GM Channel 10 drums', () => {
  const MidiExport = require('../js/midi-export.js');

  const tr44 = Chords.transpileProgression('| Am | F | C | E7 |', {
    beatsPerBar: 4,
    maxMainBars: 16,
    songKey: { root: 'A', mode: 'minor' }
  });
  const state44 = {
    bpm: 120,
    beatsPerBar: 4,
    genre: 'rock',
    complexity: 3,
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: false,
    outroEnabled: false,
    sections: { intro: [], main: tr44.sections.main, outro: [] }
  };
  const tl44 = Patterns.generateTimelineEvents(state44);
  const bytes44 = MidiExport.exportTimelineToMidiBytes(state44, tl44);
  const sum44 = MidiExport.parseMidiSummary(bytes44);

  assert.equal(sum44.format, 1);
  assert.equal(sum44.numTracks, 5);
  assert.equal(sum44.ppq, 480);
  assert.equal(sum44.timeSignature, '4/4');
  assert.equal(sum44.usPerQuarter, 500000);
  assert.deepEqual(sum44.trackNames, ['Transistor Backing Studio', 'Piano', 'Acoustic Guitar', 'Electric Bass', 'Drums']);
  assert.ok(sum44.noteOnCount > 20);
  assert.equal(sum44.noteOnCount, sum44.noteOffCount);
  assert.ok(sum44.drumNoteCount > 10);
  assert.deepEqual(sum44.chordMarkers, ['Am', 'F', 'C', 'E7']);
  assert.equal(MidiExport.buildMidiFilename(state44), 'transistor-backing-Am-rock-120bpm-4-4.mid');

  // Verify 6/8 time signature and double-speed quarter-note tempo scaling
  const tr68 = Chords.transpileProgression('| Am7 | Dm7 |', {
    beatsPerBar: 6,
    maxMainBars: 16,
    songKey: { root: 'A', mode: 'minor' }
  });
  const state68 = {
    bpm: 120,
    beatsPerBar: 6,
    genre: 'blues',
    complexity: 3,
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: false,
    outroEnabled: false,
    sections: { intro: [], main: tr68.sections.main, outro: [] }
  };
  const tl68 = Patterns.generateTimelineEvents(state68);
  const bytes68 = MidiExport.exportTimelineToMidiBytes(state68, tl68);
  const sum68 = MidiExport.parseMidiSummary(bytes68);

  assert.equal(sum68.timeSignature, '6/8');
  assert.equal(sum68.usPerQuarter, 1000000);
  assert.equal(sum68.noteOnCount, sum68.noteOffCount);
  assert.ok(sum68.drumNoteCount > 6);
  assert.equal(MidiExport.buildMidiFilename(state68), 'transistor-backing-Am-blues-120bpm-6-8.mid');
});

test('Storage URL #share= hash codec round-trips progressions across 6/8, sharp/flat keys, and rejects corrupt hashes', () => {
  const Storage = require('../js/storage.js');

  const tr = Chords.transpileProgression('| Bbm7 Eb7 | Abmaj7 |\nintro: | Eb7 |\noutro: | Abmaj7 |', {
    beatsPerBar: 6,
    maxMainBars: 16,
    songKey: { root: 'Bb', mode: 'minor' }
  });
  assert.equal(tr.ok, true);

  const original = {
    customTitle: '深夜慢布鲁斯测试',
    bpm: 96,
    beatsPerBar: 6,
    genre: 'blues',
    complexity: 4,
    songKey: { root: 'F#', mode: 'minor' },
    introEnabled: true,
    introBars: 1,
    outroEnabled: true,
    outroBars: 1,
    sections: {
      intro: [{ beats: ['C#7', 'hold', 'hold', 'hold', 'hold', 'hold'] }],
      main: tr.sections.main,
      outro: [{ beats: ['F#m7', 'hold', 'hold', 'hold', 'hold', 'hold'] }]
    }
  };

  const hash = Storage.encodeShareHash(original, Chords);
  assert.ok(hash.startsWith('#share='));
  assert.ok(/^[A-Za-z0-9_-]+$/.test(hash.slice('#share='.length)));

  const decoded = Storage.decodeShareHash(`https://example.com/${hash}`, Chords);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.data.name, '深夜慢布鲁斯测试');
  assert.equal(decoded.data.bpm, 96);
  assert.equal(decoded.data.beatsPerBar, 6);
  assert.equal(decoded.data.genre, 'blues');
  assert.equal(decoded.data.complexity, 4);
  assert.deepEqual(decoded.data.songKey, { root: 'F#', mode: 'minor' });
  assert.equal(decoded.data.introEnabled, true);
  assert.equal(decoded.data.outroEnabled, true);
  assert.equal(decoded.data.transpiled.sections.main.length, 2);

  // Unrelated hash returns null
  assert.equal(Storage.decodeShareHash('#mode=solo', Chords), null);
  assert.equal(Storage.decodeShareHash('', Chords), null);

  // Corrupted payload returns ok: false
  const bad = Storage.decodeShareHash('#share=!!!invalid_not_json!!!', Chords);
  assert.equal(bad.ok, false);
  assert.ok(bad.error);
});

test('EarTrainer generates functional quizzes, recognizes secondary dominants, tracks streaks, and analyzes Roman numerals', () => {
  const EarTrainer = require('../js/ear-trainer.js');

  assert.equal(EarTrainer.DIFFICULTIES.length, 3);

  // Secondary dominant recognition in Major and Minor keys
  assert.equal(EarTrainer.analyzeChordInKey('D7', { root: 'C', mode: 'major' }).roman, 'V7/V');
  assert.equal(EarTrainer.analyzeChordInKey('E7', { root: 'C', mode: 'major' }).roman, 'V7/vi');
  assert.equal(EarTrainer.analyzeChordInKey('A7', { root: 'C', mode: 'major' }).roman, 'V7/ii');
  assert.equal(EarTrainer.analyzeChordInKey('A7', { root: 'A', mode: 'minor' }).roman, 'V7/iv');

  const majorSec = EarTrainer.buildCandidatePool({ root: 'C', mode: 'major' }, 'secondary');
  assert.ok(majorSec.some((c) => c.roman === 'V7/V' && c.symbol === 'D7'));
  assert.ok(majorSec.some((c) => c.roman === 'V7/vi' && c.symbol === 'E7'));

  // Deterministic quiz workflow: clean solve increments streak, mistake resets streak
  let calls = 0;
  const session = EarTrainer.createSession({ rng: () => (calls++ % 5) * 0.19 });

  const q4 = session.generateQuestion({ root: 'A', mode: 'minor' }, { difficulty: 'sevenths', barCount: 4 });
  assert.equal(q4.question.bars.length, 4);
  assert.equal(q4.revealed, false);

  for (let i = 0; i < 4; i++) {
    const target = q4.question.bars[i].symbol;
    const res = session.submitGuess(i, target);
    assert.equal(res.correct, true);
  }
  const afterClean = session.getState();
  assert.equal(afterClean.completed, true);
  assert.equal(afterClean.revealed, true);
  assert.equal(afterClean.stats.streak, 1);
  assert.equal(afterClean.stats.solvedCount, 1);
  assert.ok(afterClean.romanFormula.includes('→'));

  // 8-bar secondary dominant quiz with intentional wrong guess then completion
  const q8 = session.generateQuestion({ root: 'C', mode: 'major' }, { difficulty: 'secondary', barCount: 8 });
  assert.equal(q8.question.bars.length, 8);
  const wrongTarget = q8.question.candidates.find((c) => c.symbol !== q8.question.bars[0].symbol).symbol;
  const wrongRes = session.submitGuess(0, wrongTarget);
  assert.equal(wrongRes.correct, false);
  assert.equal(wrongRes.state.barResults[0], 'wrong');
  assert.equal(wrongRes.state.stats.streak, 0);

  // Single-bar loop toggle
  assert.equal(session.toggleSingleBarLoop(2), 2);
  assert.equal(session.getState().loopBarIndex, 2);
  assert.equal(session.toggleSingleBarLoop(2), null);

  for (let i = 0; i < 8; i++) {
    session.submitGuess(i, q8.question.bars[i].symbol);
  }
  assert.equal(session.getState().completed, true);
  assert.equal(session.getState().stats.solvedCount, 2);
  assert.equal(session.getState().stats.streak, 0); // hadMistake prevented clean streak bump
});

test('Stop-Time (!), Anticipation (^), transposition preservation, and Swing % override work accurately', () => {
  const stopParsed = Chords.parseChord('E7!');
  assert.equal(stopParsed.valid, true);
  assert.equal(stopParsed.symbol, 'E7');
  assert.equal(stopParsed.stopTime, true);
  assert.equal(stopParsed.anticipate, false);
  assert.equal(stopParsed.tokenSymbol, 'E7!');

  const antLead = Chords.parseChord('^Fmaj7');
  const antTrail = Chords.parseChord('Fmaj7^');
  assert.equal(antLead.symbol, 'Fmaj7');
  assert.equal(antLead.anticipate, true);
  assert.equal(antLead.tokenSymbol, '^Fmaj7');
  assert.equal(antTrail.anticipate, true);
  assert.equal(antTrail.tokenSymbol, '^Fmaj7');

  assert.equal(
    Chords.transposeChordToken('E7!', { root: 'A', mode: 'minor' }, { root: 'B', mode: 'minor' }),
    'F#7!'
  );
  assert.equal(
    Chords.transposeChordToken('^Fmaj7', { root: 'C', mode: 'major' }, { root: 'D', mode: 'major' }),
    '^Gmaj7'
  );

  // Stop-Time bar: synchronized staccato hit on beat 0 across all 4 instruments, silent rest of bar
  const stopTr = Chords.transpileProgression('| E7! |', {
    beatsPerBar: 4,
    maxMainBars: 16,
    songKey: { root: 'A', mode: 'minor' }
  });
  assert.equal(stopTr.ok, true);
  assert.equal(stopTr.sections.main[0].beats[0], 'E7!');
  const stopTl = Patterns.generateTimelineEvents({
    bpm: 112,
    beatsPerBar: 4,
    genre: 'rock',
    complexity: 4,
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: false,
    outroEnabled: false,
    sections: { intro: [], main: stopTr.sections.main, outro: [] }
  });
  for (const inst of ['piano', 'guitar', 'bass', 'drums']) {
    const evs = stopTl.sections.main[0][inst];
    assert.ok(evs.length >= 1, `Expected Stop-Time hit for ${inst}`);
    assert.ok(evs.every((e) => e.timeBeats < 1), `Expected silence after Stop-Time hit on ${inst}`);
    if (inst !== 'drums') {
      assert.ok(evs[0].durationBeats <= 0.4, `Expected staccato Stop-Time hit for ${inst}`);
    }
  }

  // Mid-bar and bar-line anticipation push 8th-note early
  const antTr = Chords.transpileProgression('| C ^G | ^F |', {
    beatsPerBar: 4,
    maxMainBars: 16,
    songKey: { root: 'C', mode: 'major' }
  });
  const antTl = Patterns.generateTimelineEvents({
    bpm: 100,
    beatsPerBar: 4,
    genre: 'rock',
    complexity: 3,
    songKey: { root: 'C', mode: 'major' },
    introEnabled: false,
    outroEnabled: false,
    sections: { intro: [], main: antTr.sections.main, outro: [] }
  });
  assert.ok(antTl.sections.main[0].piano.some((e) => Math.abs(e.timeBeats - 1.5) < 1e-6));
  assert.ok(antTl.sections.main[0].piano.some((e) => Math.abs(e.timeBeats - 3.5) < 1e-6));
  for (const bar of antTl.sections.main) {
    for (const inst of ['piano', 'guitar', 'bass', 'drums']) {
      for (const e of bar[inst]) {
        assert.ok(e.timeBeats >= 0 && e.timeBeats < 4, `Out-of-bounds timeBeats ${e.timeBeats}`);
      }
    }
  }

  // Swing % override math
  assert.ok(Patterns.resolveSwingOffset('rock', 67, 4) > 0.15);
  assert.equal(Patterns.resolveSwingOffset('blues', 0, 4), 0);
  assert.equal(Patterns.resolveSwingOffset('blues', 67, 6), 0);
});

test('Metal & Neo-Soul genres, Rhodes/Organ voices, MIDI GM programs, and Storage/Share round-trip work accurately', () => {
  const MidiExport = require('../js/midi-export.js');
  const Storage = require('../js/storage.js');

  assert.equal(Patterns.KEY_VOICES.length, 3);
  for (const presetId of ['metal-em', 'neosoul-fm']) {
    const preset = Chords.PRESETS.find((p) => p.id === presetId);
    assert.ok(preset, `Expected preset ${presetId}`);
    const tr = Chords.transpileProgression(preset.dsl, {
      beatsPerBar: preset.beatsPerBar,
      maxMainBars: 16,
      songKey: preset.songKey
    });
    assert.equal(tr.ok, true);
    for (let lv = 1; lv <= 5; lv++) {
      const tl = Patterns.generateTimelineEvents({
        bpm: preset.bpm,
        beatsPerBar: preset.beatsPerBar,
        genre: preset.genre,
        keysVoice: preset.keysVoice,
        swingAmount: preset.swingAmount,
        complexity: lv,
        songKey: preset.songKey,
        introEnabled: false,
        outroEnabled: false,
        sections: { intro: [], main: tr.sections.main, outro: [] }
      });
      assert.equal(tl.keysVoice, preset.keysVoice);
      if (preset.genre === 'metal' && lv >= 3) {
        assert.ok(tl.sections.main[0].guitar.some((e) => e.articulation === 'palmMute'));
      }
      if (tl.sections.main[0].piano.length) {
        assert.equal(tl.sections.main[0].piano[0].keysVoice, preset.keysVoice);
      }
    }
  }

  // Verify MIDI Track 1 name & GM Program for piano (0), ep (4), organ (16)
  const tr = Chords.transpileProgression('| Fm9 | Dbmaj9 ^C7b9 |', {
    beatsPerBar: 4,
    maxMainBars: 16,
    songKey: { root: 'F', mode: 'minor' }
  });
  const expectTrackNames = { piano: 'Piano', ep: 'Rhodes Electric Piano', organ: 'Hammond Organ' };
  for (const kv of ['piano', 'ep', 'organ']) {
    const st = {
      bpm: 86,
      beatsPerBar: 4,
      genre: 'neosoul',
      keysVoice: kv,
      swingAmount: 67,
      complexity: 4,
      songKey: { root: 'F', mode: 'minor' },
      introEnabled: false,
      outroEnabled: false,
      sections: { intro: [], main: tr.sections.main, outro: [] }
    };
    const tl = Patterns.generateTimelineEvents(st);
    const bytes = MidiExport.exportTimelineToMidiBytes(st, tl);
    const sum = MidiExport.parseMidiSummary(bytes);
    assert.equal(sum.trackNames[1], expectTrackNames[kv]);
    assert.equal(sum.noteOnCount, sum.noteOffCount);
  }

  // Storage & URL #share= preserve neosoul, keysVoice, swingAmount, and ^/! tokens
  const shareState = {
    customTitle: 'Neo-Soul Share',
    bpm: 86,
    beatsPerBar: 4,
    genre: 'neosoul',
    keysVoice: 'ep',
    swingAmount: 67,
    complexity: 4,
    songKey: { root: 'F', mode: 'minor' },
    introEnabled: false,
    introBars: 2,
    outroEnabled: false,
    outroBars: 2,
    sections: { intro: [], main: tr.sections.main, outro: [] }
  };
  const norm = Storage.normalizeEntry(shareState);
  assert.equal(norm.genre, 'neosoul');
  assert.equal(norm.keysVoice, 'ep');
  assert.equal(norm.swingAmount, 67);

  const hash = Storage.encodeShareHash(shareState, Chords);
  const decoded = Storage.decodeShareHash(hash, Chords);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.data.genre, 'neosoul');
  assert.equal(decoded.data.keysVoice, 'ep');
  assert.equal(decoded.data.swingAmount, 67);
  assert.equal(decoded.data.transpiled.sections.main[1].beats[2], '^C7b9');
});

test('SongForm manages A/B/C sections, AABA expansion, per-section dynamics, DSL round-trip, and transposition', () => {
  const SongForm = require('../js/song-form.js');

  const aTr = Chords.transpileProgression('| Am | F | C | G |', {
    beatsPerBar: 4,
    maxMainBars: 16,
    songKey: { root: 'A', mode: 'minor' }
  });
  let sf = SongForm.createDefaultSongForm({
    beatsPerBar: 4,
    complexity: 1,
    mainBars: aTr.sections.main
  });
  assert.equal(SongForm.isMultiForm(sf), false);

  const baseState = {
    bpm: 110,
    beatsPerBar: 4,
    genre: 'rock',
    complexity: 1,
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: false,
    outroEnabled: false,
    sections: { intro: [], main: aTr.sections.main, outro: [] },
    songForm: sf
  };

  // Enable B (Chorus) & apply AABA form preset with high complexity on B
  sf = SongForm.applyFormPreset(sf, 'aaba', baseState, Chords);
  assert.equal(SongForm.getActiveSection(sf), sf.sections.B);
  sf.activeSectionId = 'A';
  assert.equal(SongForm.getActiveSection(sf), sf.sections.A);
  SongForm.getActiveSection(sf).complexity = 1;
  assert.equal(sf.sections.A.complexity, 1);
  sf.sections.B.complexity = 5;
  assert.equal(SongForm.isMultiForm(sf), true);
  assert.deepEqual(sf.chain, ['A', 'A', 'B', 'A']);

  const expandedState = Object.assign({}, baseState, { songForm: sf });
  const specs = SongForm.expandMainSpecs(expandedState, Chords);
  assert.equal(specs.length, 16);
  assert.equal(specs[0].sectionId, 'A');
  assert.equal(specs[8].sectionId, 'B');
  assert.equal(specs[8].isFormSectionStart, true);
  assert.equal(specs[8].complexity, 5);
  assert.equal(specs[12].sectionId, 'A');

  // Verify Lv.1 A section vs Lv.5 B section dynamic density in compiled timeline
  const tl = Patterns.generateTimelineEvents(expandedState);
  assert.equal(tl.sections.main.length, 16);
  const aEvents = tl.sections.main[0].drums.length + tl.sections.main[0].guitar.length + tl.sections.main[0].bass.length;
  const bEvents = tl.sections.main[8].drums.length + tl.sections.main[8].guitar.length + tl.sections.main[8].bass.length;
  assert.ok(bEvents > aEvents, `Expected B (Lv.5) events (${bEvents}) > A (Lv.1) events (${aEvents})`);

  // Transposition updates A and B sections while preserving form chain
  const transRes = SongForm.transposeSongForm(sf, { root: 'A', mode: 'minor' }, { root: 'C', mode: 'minor' }, Chords);
  assert.equal(transRes.songForm.sections.A.bars[0].beats[0], 'Cm');
  assert.equal(transRes.songForm.sections.B.bars[0].beats[0], 'Ab');

  // Multi-section DSL serialize & parse round-trip
  const dsl = SongForm.serializeSongFormDSL(expandedState, Chords);
  assert.ok(dsl.includes('form: A -> A -> B -> A'));
  assert.ok(dsl.includes('A (Lv.1):'));
  assert.ok(dsl.includes('B (Lv.5):'));
  const reparsed = SongForm.parseSongFormDSL(dsl, {
    beatsPerBar: 4,
    songKey: { root: 'A', mode: 'minor' },
    complexity: 3
  }, Chords);
  assert.equal(reparsed.ok, true);
  assert.equal(reparsed.isMultiForm, true);
  assert.deepEqual(reparsed.songForm.chain, ['A', 'A', 'B', 'A']);
  assert.equal(reparsed.songForm.sections.A.complexity, 1);
  assert.equal(reparsed.songForm.sections.B.complexity, 5);
  assert.equal(reparsed.mainBars, 16);
});

test('SongForm integrates cleanly with WorkspaceModes stream badges, MIDI sectionMarkers, and Storage/Share', () => {
  const SongForm = require('../js/song-form.js');
  const WorkspaceModes = require('../js/workspace-modes.js');
  const MidiExport = require('../js/midi-export.js');
  const Storage = require('../js/storage.js');

  const aBars = Chords.transpileProgression('| C | G |', { beatsPerBar: 4, maxMainBars: 16, songKey: { root: 'C', mode: 'major' } }).sections.main;
  const bBars = Chords.transpileProgression('| F | G |', { beatsPerBar: 4, maxMainBars: 16, songKey: { root: 'C', mode: 'major' } }).sections.main;
  const sf = {
    sections: {
      A: { id: 'A', enabled: true, complexity: 2, bars: aBars },
      B: { id: 'B', enabled: true, complexity: 4, bars: bBars },
      C: { id: 'C', enabled: false, complexity: 3, bars: [] }
    },
    chain: ['A', 'B', 'A'],
    activeSectionId: 'A'
  };
  const st = {
    customTitle: 'Form Test',
    bpm: 100,
    beatsPerBar: 4,
    genre: 'rock',
    complexity: 2,
    songKey: { root: 'C', mode: 'major' },
    introEnabled: false,
    introBars: 2,
    outroEnabled: false,
    outroBars: 2,
    sections: { intro: [], main: SongForm.expandMainSpecs({ songForm: sf, beatsPerBar: 4 }, Chords).map((s) => s.bar), outro: [] },
    songForm: sf
  };

  const tl = Patterns.generateTimelineEvents(st);
  const stream = WorkspaceModes.buildChordStreamModel(st, tl);
  assert.equal(stream.length, 6);
  assert.equal(stream[0].label, 'A1');
  assert.equal(stream[0].sectionBadge, 'A·Lv.2');
  assert.equal(stream[2].label, 'B1');
  assert.equal(stream[2].sectionBadge, 'B·Lv.4');
  assert.equal(stream[4].label, 'A1');

  const midiBytes = MidiExport.exportTimelineToMidiBytes(st, tl);
  const summary = MidiExport.parseMidiSummary(midiBytes);
  assert.deepEqual(summary.sectionMarkers, ['Section A (Lv.2)', 'Section B (Lv.4)', 'Section A (Lv.2)']);
  assert.equal(summary.noteOnCount, summary.noteOffCount);

  // Storage & #share= round-trip preserve SongForm
  const saved = Storage.normalizeEntry(st);
  assert.ok(saved.songForm);
  assert.deepEqual(saved.songForm.chain, ['A', 'B', 'A']);

  const hash = Storage.encodeShareHash(st, Chords);
  const decoded = Storage.decodeShareHash(hash, Chords);
  assert.equal(decoded.ok, true);
  assert.ok(decoded.data.songForm);
  assert.deepEqual(decoded.data.songForm.chain, ['A', 'B', 'A']);
  assert.equal(decoded.data.songForm.sections.A.complexity, 2);
  assert.equal(decoded.data.songForm.sections.B.complexity, 4);
  assert.equal(decoded.data.transpiled.mainBars, 6);
});

test('HarmonyAdvisor recommends functional, secondary dominant, tritone sub, and modal interchange chords', () => {
  const HarmonyAdvisor = require('../js/harmony-advisor.js');

  const majorRec = HarmonyAdvisor.getRecommendations({
    currentChord: 'Dm7',
    nextChord: 'G7',
    songKey: { root: 'C', mode: 'major' },
    genre: 'jazz'
  }, Chords);
  assert.ok(majorRec.contextLabel.includes('C 大调'));
  assert.ok(majorRec.items.some((i) => i.category === 'functional' && i.symbol === 'G7'));
  assert.ok(majorRec.items.some((i) => i.category === 'secondary' && i.roman === 'V7/G7' && i.symbol === 'D7'));
  assert.ok(majorRec.items.some((i) => i.category === 'tritone' && i.symbol === 'Db7'));
  assert.ok(majorRec.items.some((i) => i.category === 'modal' && i.roman === 'iv'));

  const domRec = HarmonyAdvisor.getRecommendations({
    currentChord: 'G7',
    songKey: { root: 'C', mode: 'major' },
    genre: 'rock'
  }, Chords);
  assert.ok(domRec.items.some((i) => i.category === 'tritone' && i.roman === 'SubV7' && i.symbol === 'Db7'));

  const metalRec = HarmonyAdvisor.getRecommendations({
    currentChord: 'E5',
    songKey: { root: 'E', mode: 'minor' },
    genre: 'metal'
  }, Chords);
  assert.ok(metalRec.items.some((i) => i.category === 'functional' && i.symbol.endsWith('5')));
  assert.ok(metalRec.items.some((i) => i.category === 'modal' && i.roman === 'bIImaj7'));
});

test('LeadSheet builds multi-section models and renders dark/paper printable HTML safely', () => {
  const LeadSheet = require('../js/lead-sheet.js');
  const SongForm = require('../js/song-form.js');

  const aBars = Chords.transpileProgression('| Am | F |', { beatsPerBar: 4, maxMainBars: 16, songKey: { root: 'A', mode: 'minor' } }).sections.main;
  const bBars = Chords.transpileProgression('| C | E7! |', { beatsPerBar: 4, maxMainBars: 16, songKey: { root: 'A', mode: 'minor' } }).sections.main;
  const sf = {
    sections: {
      A: { id: 'A', enabled: true, complexity: 2, bars: aBars },
      B: { id: 'B', enabled: true, complexity: 4, bars: bBars },
      C: { id: 'C', enabled: false, complexity: 3, bars: [] }
    },
    chain: ['A', 'A', 'B', 'A'],
    activeSectionId: 'A'
  };
  const model = LeadSheet.buildLeadSheetModel({
    customTitle: 'Rock <Stage> Demo',
    bpm: 120,
    beatsPerBar: 4,
    genre: 'metal',
    keysVoice: 'organ',
    swingAmount: 'auto',
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: true,
    outroEnabled: false,
    sections: { intro: [Chords.createEmptyBar(4, 'nc')], main: SongForm.expandMainSpecs({ songForm: sf, beatsPerBar: 4 }, Chords).map((s) => s.bar), outro: [] },
    songForm: sf
  });

  assert.equal(model.keyLabel, 'A Minor');
  assert.equal(model.keysVoice, 'Hammond Organ');
  assert.ok(model.formLabel.includes('A → A → B → A'));
  assert.equal(model.sections.length, 3); // Intro, A, B

  const paperHtml = LeadSheet.renderLeadSheetHTML(model, { paperMode: true });
  assert.ok(paperHtml.includes('is-paper'));
  assert.ok(paperHtml.includes('Rock &lt;Stage&gt; Demo'));
  assert.ok(paperHtml.includes('E7!'));
  assert.ok(paperHtml.includes('is-accent'));
  assert.ok(paperHtml.includes('×3')); // A appears 3 times in AABA
});

test('EarTrainer supports chord-color and interval-scale (intervals & modes) sub-modes with accurate grading', () => {
  const EarTrainer = require('../js/ear-trainer.js');
  assert.equal(EarTrainer.QUIZ_MODES.length, 3);
  assert.equal(EarTrainer.CHORD_COLOR_POOL.length, 10);
  assert.equal(EarTrainer.INTERVAL_POOL.length, 12);
  assert.equal(EarTrainer.MODE_SCALE_POOL.length, 7);

  let seq = 0;
  const rng = () => {
    const vals = [0.55, 0.25, 0.4]; // Deterministic picks
    return vals[seq++ % vals.length];
  };
  const session = EarTrainer.createSession({ rng });

  // 1. Chord-color quiz
  const cState = session.generateQuestion({ root: 'A', mode: 'minor' }, { quizMode: 'chord-color', subType: 'tonic' });
  assert.equal(cState.question.quizMode, 'chord-color');
  assert.equal(cState.question.candidates.length, 10);
  const cTarget = cState.question.bars[0];
  assert.ok(cTarget.midiNotes.length >= 3);
  const wrongColor = cState.question.candidates.find((c) => c.qualityKey !== cTarget.qualityKey).qualityKey;
  assert.equal(session.submitGuess(0, wrongColor).correct, false);
  const rightColor = session.submitGuess(0, cTarget.qualityKey);
  assert.equal(rightColor.correct, true);
  assert.equal(rightColor.completed, true);

  // 2. Intervals quiz
  const ivState = session.generateQuestion({ root: 'C', mode: 'major' }, { quizMode: 'interval-scale', subType: 'intervals' });
  assert.equal(ivState.question.subType, 'intervals');
  assert.equal(ivState.question.candidates.length, 12);
  const ivTarget = ivState.question.bars[0];
  assert.equal(ivTarget.midiNotes.length, 2);
  assert.equal(session.submitGuess(0, ivTarget.id).correct, true);

  // 3. Modes quiz
  const modeState = session.generateQuestion({ root: 'E', mode: 'minor' }, { quizMode: 'interval-scale', subType: 'modes' });
  assert.equal(modeState.question.subType, 'modes');
  assert.equal(modeState.question.candidates.length, 7);
  const mTarget = modeState.question.bars[0];
  assert.ok(mTarget.midiNotes.length >= 7);
  assert.ok(Number.isFinite(mTarget.droneMidi));
  const mRes = session.submitGuess(0, mTarget.id);
  assert.equal(mRes.correct, true);
  assert.equal(mRes.state.stats.solvedCount, 3);
});

test('Accent (>), Soft/Partial (~) markers, partial-chord note thinning, dynamics profiles, and Storage round-trip work accurately', () => {
  const Storage = require('../js/storage.js');
  const keyAm = { root: 'A', mode: 'minor' };
  const keyCm = { root: 'C', mode: 'minor' };

  // 1. Standalone ~ remains hold, while >Am / ~Fmaj7 / >^G7! parse dynamic markers
  assert.equal(Chords.parseChord('~', keyAm).type, 'hold');
  const acc = Chords.parseChord('>Am', keyAm);
  assert.equal(acc.valid, true);
  assert.equal(acc.isAccent, true);
  assert.equal(acc.isSoft, false);
  assert.equal(acc.tokenSymbol, '>Am');

  const soft = Chords.parseChord('~Fmaj7', keyAm);
  assert.equal(soft.valid, true);
  assert.equal(soft.isSoft, true);
  assert.equal(soft.isAccent, false);
  assert.equal(soft.tokenSymbol, '~Fmaj7');

  const combo = Chords.parseChord('>^G7!', keyAm);
  assert.equal(combo.valid, true);
  assert.equal(combo.isAccent, true);
  assert.equal(combo.anticipate, true);
  assert.equal(combo.stopTime, true);
  assert.equal(combo.tokenSymbol, '>^G7!');

  // 2. setTokenDynamic & transposition preserve dynamic markers
  assert.equal(Chords.setTokenDynamic('^Am!', 'accent', keyAm), '>^Am!');
  assert.equal(Chords.setTokenDynamic('>^Am!', 'soft', keyAm), '~^Am!');
  assert.equal(Chords.setTokenDynamic('~^Am!', 'normal', keyAm), '^Am!');
  assert.equal(Chords.transposeChordToken('>Am', keyAm, keyCm), '>Cm');
  assert.equal(Chords.transposeChordToken('~F', keyAm, keyCm), '~Ab');

  // 3. Partial-chord thinning & velocity separation in Patterns (>Am vs ~Am)
  const accBar = Patterns.generateBarEvents({ beats: ['>Am', 'hold', 'hold', 'hold'] }, {
    beatsPerBar: 4, songKey: keyAm, genre: 'rock', complexity: 3, dynamics: 'natural'
  });
  const softBar = Patterns.generateBarEvents({ beats: ['~Am', 'hold', 'hold', 'hold'] }, {
    beatsPerBar: 4, songKey: keyAm, genre: 'rock', complexity: 3, dynamics: 'natural'
  });

  const accGtr0 = accBar.guitar.find((e) => e.timeBeats === 0);
  const softGtr0 = softBar.guitar.find((e) => e.timeBeats === 0);
  assert.ok(accGtr0 && softGtr0);
  assert.equal(accGtr0.dynamicTier, 'accent');
  assert.equal(softGtr0.dynamicTier, 'soft');
  assert.ok(accGtr0.velocity > softGtr0.velocity + 0.15, `Expected accent vel (${accGtr0.velocity}) >> soft vel (${softGtr0.velocity})`);
  assert.ok(accGtr0.notes.length >= 5, `Expected full accented guitar chord (>=5 strings), got ${accGtr0.notes.length}`);
  assert.ok(softGtr0.notes.length <= 3, `Expected partial soft guitar brush (<=3 strings), got ${softGtr0.notes.length}`);

  const accPno0 = accBar.piano.find((e) => e.timeBeats === 0);
  const softPno0 = softBar.piano.find((e) => e.timeBeats === 0);
  assert.ok(accPno0 && softPno0);
  assert.ok(accPno0.velocity > softPno0.velocity + 0.15);
  assert.ok(softPno0.notes.length <= 2, `Expected partial soft piano guide tones (<=2 notes), got ${softPno0.notes.length}`);
  assert.ok(accPno0.notes.length > softPno0.notes.length);

  // 4. Backbeat (2/4) and Off-beat (&) accent profiles
  const backbeatBar = Patterns.generateBarEvents({ beats: ['Am', 'hold', 'hold', 'hold'] }, {
    beatsPerBar: 4, songKey: keyAm, genre: 'rock', complexity: 2, dynamics: 'backbeat'
  });
  const bbBeat0 = backbeatBar.guitar.find((e) => e.timeBeats === 0);
  const bbBeat1 = backbeatBar.guitar.find((e) => e.timeBeats === 1);
  assert.ok(bbBeat0 && bbBeat1);
  assert.equal(bbBeat0.dynamicTier, 'soft');
  assert.equal(bbBeat1.dynamicTier, 'accent');
  assert.ok(bbBeat1.velocity > bbBeat0.velocity + 0.15, `Expected backbeat beat 2 vel (${bbBeat1.velocity}) >> beat 1 vel (${bbBeat0.velocity})`);
  assert.ok(bbBeat1.notes.length > bbBeat0.notes.length, `Expected backbeat beat 2 full chord (${bbBeat1.notes.length}) > beat 1 partial (${bbBeat0.notes.length})`);

  const offbeatBar = Patterns.generateBarEvents({ beats: ['Am', 'hold', 'hold', 'hold'] }, {
    beatsPerBar: 4, songKey: keyAm, genre: 'rock', complexity: 2, dynamics: 'offbeat'
  });
  const obOn = offbeatBar.guitar.find((e) => e.timeBeats === 0);
  const obAnd = offbeatBar.guitar.find((e) => Math.abs(e.timeBeats - 1.5) < 0.05 || Math.abs(e.timeBeats - 2.5) < 0.05 || Math.abs(e.timeBeats - 3.5) < 0.05);
  assert.ok(obOn && obAnd);
  assert.equal(obOn.dynamicTier, 'soft');
  assert.equal(obAnd.dynamicTier, 'accent');
  assert.ok(obAnd.velocity > obOn.velocity + 0.15, `Expected off-beat & vel (${obAnd.velocity}) >> on-beat vel (${obOn.velocity})`);

  // 5. Storage #share= round-trip preserves dynamics profile (including backbeat)
  const tr = Chords.transpileProgression('| >Am | ~F | C | G |', { beatsPerBar: 4, maxMainBars: 16, songKey: keyAm });
  const hash = Storage.encodeShareHash({
    name: 'Dynamics Test',
    bpm: 108,
    beatsPerBar: 4,
    genre: 'rock',
    keysVoice: 'piano',
    swingAmount: 'auto',
    dynamics: 'backbeat',
    complexity: 3,
    songKey: keyAm,
    introEnabled: false,
    introBars: 2,
    outroEnabled: false,
    outroBars: 2,
    sections: tr.sections
  }, Chords);
  const decoded = Storage.decodeShareHash(hash, Chords);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.data.dynamics, 'backbeat');
  assert.equal(decoded.data.transpiled.sections.main[0].beats[0], '>Am');
  assert.equal(decoded.data.transpiled.sections.main[1].beats[0], '~F');
});

test('SoloTranscriber accurately transcribes Dry DI melody to MIDI notes, DP guitar TAB, harmonic roles, and SMF Solo/Full MIDI', () => {
  const SoloTranscriber = require('../js/solo-transcriber.js');
  const MidiExport = require('../js/midi-export.js');

  const sr = 48000;
  const bpm = 120; // 0.5s per beat
  const targetMidis = [57, 60, 62, 64, 67]; // A3, C4, D4, E4, G4 (5th-position A minor pentatonic)
  const noteSec = 0.44;
  const gapSec = 0.06;
  const stepSec = noteSec + gapSec; // 0.50s = 1 beat at 120 BPM
  const totalSamples = Math.ceil(targetMidis.length * stepSec * sr);
  const di = new Float32Array(totalSamples);

  targetMidis.forEach((midi, idx) => {
    const freq = SoloTranscriber.midiToFreq(midi);
    const startSample = Math.floor(idx * stepSec * sr);
    const len = Math.floor(noteSec * sr);
    for (let i = 0; i < len && startSample + i < totalSamples; i++) {
      const t = i / sr;
      const attack = Math.min(1, t / 0.008);
      const decay = Math.exp(-t * 2.8);
      const env = attack * decay * 0.45;
      // Fundamental + natural 2nd/3rd guitar harmonics
      const wave = Math.sin(2 * Math.PI * freq * t)
        + 0.35 * Math.sin(2 * Math.PI * freq * 2 * t)
        + 0.14 * Math.sin(2 * Math.PI * freq * 3 * t);
      di[startSample + i] = wave * env;
    }
  });

  const res = SoloTranscriber.transcribeTake({
    diChannel: di,
    sampleRate: sr,
    bpm,
    beatsPerBar: 4,
    songKey: { root: 'A', mode: 'minor' },
    barChords: [['Am', 'Am', 'Am', 'Am'], ['Am', 'Am', 'Am', 'Am']]
  }, {
    quantizeMode: '8th',
    sensitivity: 'medium',
    preferredZone: { minFret: 5, maxFret: 9 }
  }, Chords);

  assert.equal(res.noteCount, 5, `Expected 5 transcribed notes, got ${res.noteCount}`);
  assert.deepEqual(res.notes.map((n) => n.midi), targetMidis);

  // Check DP guitar TAB stays comfortably inside/near the 5..9 fret box
  res.tabNotes.forEach((tn) => {
    assert.ok(tn.stringIdx >= 0 && tn.stringIdx <= 5);
    assert.ok(tn.fret >= 5 && tn.fret <= 10, `Expected fret in/near 5..9 box, got fret ${tn.fret} for MIDI ${tn.midi}`);
  });

  // Check harmonic role annotation against Am
  assert.equal(res.tabNotes[0].harmonicRole, 'root');    // A
  assert.equal(res.tabNotes[1].harmonicRole, 'third');   // C
  assert.equal(res.tabNotes[3].harmonicRole, 'fifth');   // E
  assert.equal(res.tabNotes[4].harmonicRole, 'seventh'); // G

  // Check ASCII & HTML TAB rendering
  assert.ok(res.ascii.includes('e|') && res.ascii.includes('E|'));
  assert.ok(res.html.includes('tab-system') && res.html.includes('role-root'));

  // Check Solo-only MIDI export (2 tracks: Conductor + Electric Guitar Solo)
  const soloMidi = MidiExport.exportSoloToMidiBytes({
    bpm,
    beatsPerBar: 4,
    soloNotes: res.notes,
    name: 'Test Solo'
  });
  const soloSum = MidiExport.parseMidiSummary(soloMidi);
  assert.equal(soloSum.format, 1);
  assert.equal(soloSum.numTracks, 2);
  assert.ok(soloSum.trackNames.includes('Electric Guitar Solo'));
  assert.equal(soloSum.noteOnCount, 5);

  // Check Full Band + Solo MIDI export (6 tracks)
  const tr = Chords.transpileProgression('| Am | F |', { beatsPerBar: 4, maxMainBars: 16, songKey: { root: 'A', mode: 'minor' } });
  const mockState = {
    bpm,
    beatsPerBar: 4,
    genre: 'rock',
    keysVoice: 'piano',
    complexity: 2,
    songKey: { root: 'A', mode: 'minor' },
    introEnabled: false,
    outroEnabled: false,
    sections: tr.sections
  };
  const tl = Patterns.generateTimelineEvents(mockState);
  const fullMidi = MidiExport.exportTimelineToMidiBytes(mockState, tl, { soloNotes: res.notes });
  const fullSum = MidiExport.parseMidiSummary(fullMidi);
  assert.equal(fullSum.numTracks, 6);
  assert.ok(fullSum.trackNames.includes('Electric Guitar Solo'));
});

test('Phase 8: PitchAnalyzer detects guitar fundamentals (< 1.2 cent), smooths octave glitches, and computes chromagram', () => {
  const PitchAnalyzer = require('../js/pitch-analyzer.js');
  const sr = 48000;
  const N = 4096;

  const makeTone = (freq, amp = 0.5, harm = 0.25) => {
    const buf = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const t = i / sr;
      buf[i] = amp * (Math.sin(2 * Math.PI * freq * t) + harm * Math.sin(4 * Math.PI * freq * t));
    }
    return buf;
  };

  // Standard & Drop D fundamentals
  const targets = [
    { name: 'Drop D2', freq: 73.4162 },
    { name: 'E2', freq: 82.4069 },
    { name: 'A2', freq: 110.0 },
    { name: 'G3', freq: 195.9977 },
    { name: 'E4', freq: 329.6276 }
  ];
  for (const tgt of targets) {
    const res = PitchAnalyzer.detectPitchYinRealtime(makeTone(tgt.freq), sr, { profile: 'di', a4Hz: 440 });
    assert.ok(res.detected, `Expected pitch detected for ${tgt.name}`);
    const centErr = Math.abs(1200 * Math.log2(res.freq / tgt.freq));
    assert.ok(centErr < 1.2, `Expected <1.2 cent error for ${tgt.name}, got ${centErr.toFixed(3)} cents (freq=${res.freq.toFixed(3)})`);
  }

  // Detuned +15 cents check
  const sharpA2 = 110 * Math.pow(2, 15 / 1200);
  const sharpRes = PitchAnalyzer.detectPitchYinRealtime(makeTone(sharpA2), sr, { profile: 'di', a4Hz: 440 });
  assert.ok(sharpRes.detected);
  assert.ok(Math.abs(sharpRes.cents - 15) < 1.2, `Expected +15¢ offset, got ${sharpRes.cents}¢`);

  // Silence gating
  const silentRes = PitchAnalyzer.detectPitchYinRealtime(new Float32Array(N), sr, { profile: 'di' });
  assert.equal(silentRes.detected, false);

  // Tracker rejects 1-frame octave glitch
  const tracker = PitchAnalyzer.createPitchTracker({ emaAlpha: 0.35, holdMs: 200 });
  const base = { detected: true, freq: 110, midiFloat: 45, midi: 45, cents: 0, clarity: 0.95, rms: 0.2, rmsDb: -14 };
  const glitch = { detected: true, freq: 220, midiFloat: 57, midi: 57, cents: 0, clarity: 0.9, rms: 0.2, rmsDb: -14 };
  tracker.push(base, 0, 440);
  const afterGlitch = tracker.push(glitch, 20, 440);
  assert.equal(afterGlitch.midi, 45, 'Median/startup guard should reject 1-frame octave spike');
  const recovered = tracker.push(base, 40, 440);
  assert.equal(recovered.midi, 45);
  const held = tracker.push({ detected: false, rms: 0, rmsDb: -120, clarity: 0 }, 120, 440);
  assert.equal(held.detected, true);
  assert.equal(held.held, true);
  const expired = tracker.push({ detected: false, rms: 0, rmsDb: -120, clarity: 0 }, 400, 440);
  assert.equal(expired.detected, false);

  // Chromagram peaks strongly on A (pc=9) for A3 tone
  const chroma = PitchAnalyzer.computeChromagram(makeTone(220, 0.5, 0.1), sr);
  assert.equal(chroma.length, 12);
  assert.ok(chroma[9] > 0.95, `Expected A pitch class peak near 1.0, got ${chroma[9]}`);
  assert.ok(chroma[0] < 0.25, `Expected non-harmonic C pitch class low, got ${chroma[0]}`);
});

test('Phase 8: Tuner evaluates guitar presets, chromatic mode, A4=432Hz calibration, and GuitarRig mic auto-diOnly', () => {
  const Tuner = require('../js/tuner.js');
  const GuitarRig = require('../js/guitar-rig.js');

  assert.equal(Tuner.getPresetsForInstrument('guitar').length, 5);
  assert.equal(Tuner.getPresetsForInstrument('bass4').length, 4);
  assert.equal(Tuner.getPresetsForInstrument('bass5').length, 2);
  assert.equal(Tuner.getTuningPreset('bass5-standard').strings[0].midi, 23);

  // Standard E2 in tune
  const inTune = Tuner.evaluateTuning({ detected: true, freq: 82.4069, midiFloat: 40.01 }, { mode: 'guitar', tuningId: 'standard', a4Hz: 440 });
  assert.equal(inTune.status, 'in-tune');
  assert.equal(inTune.matchedStringLabel, '6E');

  // Flat A2 (-18 cents)
  const flatA = Tuner.evaluateTuning({ detected: true, freq: 110 * Math.pow(2, -18 / 1200) }, { mode: 'guitar', tuningId: 'standard', a4Hz: 440 });
  assert.equal(flatA.status, 'flat');
  assert.equal(flatA.matchedStringLabel, '5A');
  assert.ok(flatA.guidanceText.includes('拧紧'));

  // Drop D recognizes 6D at ~73.42Hz
  const dropD = Tuner.evaluateTuning({ detected: true, freq: 73.4162 }, { mode: 'guitar', tuningId: 'dropD', a4Hz: 440 });
  assert.equal(dropD.status, 'in-tune');
  assert.equal(dropD.matchedStringLabel, '6D');

  // Eb Standard recognizes 6Eb at ~77.78Hz
  const eb6 = Tuner.evaluateTuning({ detected: true, freq: 440 * Math.pow(2, (39 - 69) / 12) }, { mode: 'guitar', tuningId: 'ebStandard', a4Hz: 440 });
  assert.equal(eb6.status, 'in-tune');
  assert.equal(eb6.matchedStringLabel, '6Eb');

  // Chromatic A4=432Hz calibration
  const chrom432 = Tuner.evaluateTuning({ detected: true, freq: 432 }, { mode: 'chromatic', a4Hz: 432 });
  assert.equal(chrom432.status, 'in-tune');
  assert.equal(chrom432.fullName, 'A4');

  // GuitarRig mic profile auto-disables wet monitoring to prevent speaker feedback
  const rig = GuitarRig.createRig(() => null);
  assert.equal(rig.getInputProfile(), 'di');
  assert.equal(rig.getParams().monitorMode, 'wet');
  const micRes = rig.setInputProfile('mic');
  assert.equal(micRes.inputProfile, 'mic');
  assert.equal(micRes.monitorMode, 'diOnly');
  assert.equal(rig.getStatus().inputProfile, 'mic');
  assert.equal(rig.getStatus().monitorMode, 'diOnly');
  assert.equal(rig.setTunerMute(true), true);
  assert.equal(rig.getStatus().tunerMuted, true);
  assert.equal(rig.setTunerMute(false), false);
});

test('Phase 9: Fretboard resolves primary/equivalent live positions, harmonic roles, and updates only live overlay layer', () => {
  const Chords = require('../js/chords.js');
  const Fretboard = require('../js/fretboard.js');

  // A3 (MIDI 57): 6E fret 17 (out of 0..15), 5A fret 12, 4D fret 7, 3G fret 2
  const posA3 = Fretboard.resolveLiveNotePositions(57, { showAllEquivalents: true });
  assert.equal(posA3.all.length, 3, 'A3 on frets 0..15 should exist on 3 strings (5A:12, 4D:7, 3G:2)');
  assert.equal(posA3.primary.stringNumber, 4, 'Unlocked tie-breaker should prefer comfortable middle 4D fret 7');
  assert.equal(posA3.primary.fret, 7);
  assert.equal(posA3.equivalents.length, 2);

  // Respect locked open position (0..4) -> picks 3G fret 2
  const posOpen = Fretboard.resolveLiveNotePositions(57, {
    filterWindows: [{ minFret: 0, maxFret: 4 }],
    showAllEquivalents: true
  });
  assert.equal(posOpen.primary.stringNumber, 3);
  assert.equal(posOpen.primary.fret, 2);

  // Respect left-hand continuity (prevPosition at 5A fret 11 -> picks 5A fret 12)
  const posCont = Fretboard.resolveLiveNotePositions(57, {
    prevPosition: { stringIdx: 4, fret: 11 },
    showAllEquivalents: true
  });
  assert.equal(posCont.primary.stringNumber, 5);
  assert.equal(posCont.primary.fret, 12);

  // Harmonic role classification against Am7
  const am7 = Chords.parseChord('Am7', { root: 'A', mode: 'minor' });
  assert.equal(Fretboard.classifyLiveNoteHarmony(57, am7, { root: 'A', mode: 'minor' }).role, 'R');
  assert.equal(Fretboard.classifyLiveNoteHarmony(60, am7, { root: 'A', mode: 'minor' }).role, 'b3');
  assert.equal(Fretboard.classifyLiveNoteHarmony(64, am7, { root: 'A', mode: 'minor' }).role, '5');
  assert.equal(Fretboard.classifyLiveNoteHarmony(67, am7, { root: 'A', mode: 'minor' }).role, 'b7');
  assert.equal(Fretboard.classifyLiveNoteHarmony(62, am7, { root: 'A', mode: 'minor' }).role, 'scale');
  assert.equal(Fretboard.classifyLiveNoteHarmony(58, am7, { root: 'A', mode: 'minor' }).role, 'outside');

  // Verify renderFretboardSVG creates .fretboard-live-layer and updateLivePitchOverlay touches ONLY that layer
  const fakeLayer = { innerHTML: '' };
  const fakeContainer = {
    innerHTML: '',
    querySelector(sel) {
      return sel === '.fretboard-live-layer' ? fakeLayer : null;
    }
  };
  Fretboard.renderFretboardSVG(fakeContainer, { chord: am7, songKey: { root: 'A', mode: 'minor' } });
  const staticSvg = fakeContainer.innerHTML;
  assert.ok(staticSvg.includes('fretboard-live-layer'));

  const ok = Fretboard.updateLivePitchOverlay(fakeContainer, {
    positions: posA3,
    harmony: Fretboard.classifyLiveNoteHarmony(57, am7, { root: 'A', mode: 'minor' }),
    showAllEquivalents: true
  });
  assert.equal(ok, true);
  assert.equal(fakeContainer.innerHTML, staticSvg, 'Static SVG innerHTML must NOT be rebuilt');
  assert.ok(fakeLayer.innerHTML.includes('live-primary-marker'));
  assert.ok(fakeLayer.innerHTML.includes('live-eq-marker'));

  // Clear overlay
  Fretboard.updateLivePitchOverlay(fakeContainer, null);
  assert.equal(fakeLayer.innerHTML, '');
});

test('Phase 10: WorkspaceModes supports 5th mode rhythm and RhythmPatterns manages 12 presets & A+B combos', () => {
  const WorkspaceModes = require('../js/workspace-modes.js');
  const Chords = require('../js/chords.js');
  const RhythmPatterns = require('../js/rhythm-patterns.js');

  // 5-mode matrix
  assert.equal(WorkspaceModes.MODES.length, 5);
  assert.equal(WorkspaceModes.normalizeMode('rhythm'), 'rhythm');
  const vis = WorkspaceModes.getModeVisibility('rhythm');
  assert.equal(vis.rhythmPanel, true);
  assert.equal(vis.soloPanel, false);
  assert.equal(vis.createPanel, false);

  // 12 presets spanning 4/4, 3/4, 6/8
  assert.equal(RhythmPatterns.PATTERNS.length, 12);
  assert.ok(RhythmPatterns.getPresetsForTimeSig(4).length >= 8);
  assert.ok(RhythmPatterns.getPresetsForTimeSig(3).length >= 1);
  assert.ok(RhythmPatterns.getPresetsForTimeSig(6).length >= 1);

  // Step cycling
  let tok = '-';
  tok = RhythmPatterns.cycleStepToken(tok); assert.equal(tok, 'D');
  tok = RhythmPatterns.cycleStepToken(tok); assert.equal(tok, 'D>');
  tok = RhythmPatterns.cycleStepToken(tok); assert.equal(tok, 'U');
  tok = RhythmPatterns.cycleStepToken(tok); assert.equal(tok, 'U>');
  tok = RhythmPatterns.cycleStepToken(tok); assert.equal(tok, 'X');
  tok = RhythmPatterns.cycleStepToken(tok); assert.equal(tok, '-');

  // A+B combo bar alternation
  const cfg = { comboEnabled: true, presetAId: 'folk-island', presetBId: 'folk-chuck' };
  const bar0 = RhythmPatterns.resolveBarSteps(cfg, 0, 4);
  const bar1 = RhythmPatterns.resolveBarSteps(cfg, 1, 4);
  assert.equal(bar0.includes('X'), false);
  assert.equal(bar1.includes('X'), true);

  // Forbidden low bass pitch detection: D major must flag open low E (pc=4)
  const dChord = Chords.parseChord('D', { root: 'D', mode: 'major' });
  const dProfile = RhythmPatterns.getChordStringProfile(dChord);
  assert.ok(dProfile.forbiddenLowPcs.includes(4), 'D major should flag low E2 (pc=4) bleed');

  const events = RhythmPatterns.getExpectedEventsForBar(bar0, 2.0, 0.5, 4, dChord);
  assert.ok(events.length >= 5);
  assert.equal(events[0].expectedTimeSec, 2.0);
  assert.equal(events[0].direction, 'down');
});

test('Phase 10: RhythmDetector separates Down/Up strums across chords, detects mute & low-E bleed, and calibrates latency', () => {
  const Chords = require('../js/chords.js');
  const RhythmPatterns = require('../js/rhythm-patterns.js');
  const RhythmDetector = require('../js/rhythm-detector.js');
  const sr = 48000;

  // Down vs Up across 4 iconic chords
  for (const sym of ['Am', 'D', 'G', 'E']) {
    const ch = Chords.parseChord(sym, { root: 'C', mode: 'major' });
    const notes = Chords.buildGuitarVoicing(ch);
    const downSig = RhythmDetector.synthesizeSingleStrum(sr, notes, 'down', { durationSec: 0.24, seed: sym.charCodeAt(0) * 11 });
    const upSig = RhythmDetector.synthesizeSingleStrum(sr, notes, 'up', { durationSec: 0.24, seed: sym.charCodeAt(0) * 17 });
    const downRes = RhythmDetector.analyzeStrumSnippet(downSig, sr, { chord: ch });
    const upRes = RhythmDetector.analyzeStrumSnippet(upSig, sr, { chord: ch });
    assert.equal(downRes.direction, 'down', `Expected DOWN on ${sym}, got ${downRes.direction}`);
    assert.ok(downRes.directionConfidence >= 0.6, `Expected conf >= 0.6 on ${sym} down, got ${downRes.directionConfidence}`);
    assert.equal(upRes.direction, 'up', `Expected UP on ${sym}, got ${upRes.direction}`);
    assert.ok(upRes.directionConfidence >= 0.6, `Expected conf >= 0.6 on ${sym} up, got ${upRes.directionConfidence}`);
  }

  // Percussive mute chuck (X)
  const am = Chords.parseChord('Am', { root: 'A', mode: 'minor' });
  const amNotes = Chords.buildGuitarVoicing(am);
  const muteSig = RhythmDetector.synthesizeSingleStrum(sr, amNotes, 'down', { durationSec: 0.16, isMute: true, seed: 303 });
  const muteRes = RhythmDetector.analyzeStrumSnippet(muteSig, sr, { chord: am });
  assert.equal(muteRes.isMuted, true);
  assert.ok(muteRes.decayDb > 15);

  // Clean D vs Low-E bleed D
  const dChord = Chords.parseChord('D', { root: 'D', mode: 'major' });
  const dNotes = Chords.buildGuitarVoicing(dChord);
  const dProfile = RhythmPatterns.getChordStringProfile(dChord);
  const cleanD = RhythmDetector.analyzeStrumSnippet(
    RhythmDetector.synthesizeSingleStrum(sr, dNotes, 'down', { durationSec: 0.28, seed: 404 }),
    sr,
    { chord: dChord, forbiddenLowPcs: dProfile.forbiddenLowPcs }
  );
  const bleedD = RhythmDetector.analyzeStrumSnippet(
    RhythmDetector.synthesizeSingleStrum(sr, dNotes, 'down', { durationSec: 0.28, injectLowEBleed: true, seed: 505 }),
    sr,
    { chord: dChord, forbiddenLowPcs: dProfile.forbiddenLowPcs }
  );
  assert.equal(cleanD.lowStringBleed, false);
  assert.ok(cleanD.chordMatchScore >= 0.85);
  assert.equal(bleedD.lowStringBleed, true);
  assert.equal(bleedD.bleedNoteName, '6弦 E');

  // Offline onset detection on synthesized bar
  const steps = ['D', '-', '-', '-', 'X', '-', 'U', '-', '-', '-', 'U', '-', 'D', '-', 'U', '-'];
  const track = RhythmDetector.synthesizeTestStrumTrack(steps, amNotes, { sampleRate: sr, bpm: 100, beatsPerBar: 4 });
  const onsets = RhythmDetector.detectOnsetsOffline(track, sr, { profile: 'di' });
  assert.equal(onsets.length, 6, `Expected 6 detected onsets, got ${onsets.length}`);

  // Latency calibration recovers median offset within ±2ms
  const calMs = RhythmDetector.calibrateLatencyFromTaps([0.542, 1.039, 1.541, 2.040], [0.5, 1.0, 1.5, 2.0]);
  assert.ok(Math.abs(calMs - 40) <= 2, `Expected ~40ms calibration, got ${calMs}ms`);
});

test('Phase 10: RhythmCoach generates actionable Chinese timing, direction, and chord-bleed advice & honors timing-only mode', () => {
  const RhythmCoach = require('../js/rhythm-coach.js');

  // Case 1: Tight accurate performance -> high score + praise
  const good = RhythmCoach.createSession({ detectionMode: 'full', latencyOffsetMs: 0 });
  good.registerExpectedEvents([
    { stepIndex: 0, beatLabel: '1', expectedTimeSec: 1.0, direction: 'down', chordSymbol: 'Am' },
    { stepIndex: 4, beatLabel: '2', expectedTimeSec: 1.5, direction: 'down', chordSymbol: 'Am' },
    { stepIndex: 6, beatLabel: '2&', expectedTimeSec: 1.75, direction: 'up', chordSymbol: 'Am' },
    { stepIndex: 10, beatLabel: '3&', expectedTimeSec: 2.25, direction: 'up', chordSymbol: 'Am' }
  ]);
  good.ingestHit({ onsetTimeSec: 1.004, direction: 'down', directionConfidence: 0.85, chordMatchScore: 0.94, lowStringBleed: false });
  good.ingestHit({ onsetTimeSec: 1.495, direction: 'down', directionConfidence: 0.82, chordMatchScore: 0.92, lowStringBleed: false });
  good.ingestHit({ onsetTimeSec: 1.756, direction: 'up', directionConfidence: 0.80, chordMatchScore: 0.91, lowStringBleed: false });
  good.ingestHit({ onsetTimeSec: 2.248, direction: 'up', directionConfidence: 0.86, chordMatchScore: 0.95, lowStringBleed: false });
  const goodRep = good.getReport();
  assert.ok(goodRep.overallScore >= 92, `Expected >=92 for tight strums, got ${goodRep.overallScore}`);
  assert.ok(goodRep.suggestions.some((s) => s.type === 'praise'));

  // Case 2: Late 2&, reversed 3&, low-E bleed on D
  const coach = RhythmCoach.createSession({ detectionMode: 'full', latencyOffsetMs: 0 });
  coach.registerExpectedEvents([
    { stepIndex: 6, beatLabel: '2&', expectedTimeSec: 1.75, direction: 'up', chordSymbol: 'D' },
    { stepIndex: 6, beatLabel: '2&', expectedTimeSec: 3.75, direction: 'up', chordSymbol: 'D' },
    { stepIndex: 10, beatLabel: '3&', expectedTimeSec: 2.25, direction: 'up', chordSymbol: 'D' },
    { stepIndex: 10, beatLabel: '3&', expectedTimeSec: 4.25, direction: 'up', chordSymbol: 'D' }
  ]);
  coach.ingestHit({ onsetTimeSec: 1.788, direction: 'up', directionConfidence: 0.8, chordMatchScore: 0.62, lowStringBleed: true, bleedNoteName: '6弦 E' });
  coach.ingestHit({ onsetTimeSec: 3.790, direction: 'up', directionConfidence: 0.8, chordMatchScore: 0.65, lowStringBleed: true, bleedNoteName: '6弦 E' });
  coach.ingestHit({ onsetTimeSec: 2.252, direction: 'down', directionConfidence: 0.85, chordMatchScore: 0.9, lowStringBleed: false });
  coach.ingestHit({ onsetTimeSec: 4.250, direction: 'down', directionConfidence: 0.82, chordMatchScore: 0.9, lowStringBleed: false });
  const rep = coach.getReport();
  assert.ok(rep.suggestions.some((s) => s.type === 'timing' && s.text.includes('2&') && s.text.includes('偏慢')));
  assert.ok(rep.suggestions.some((s) => s.type === 'direction' && s.text.includes('3&')));
  assert.ok(rep.suggestions.some((s) => s.type === 'chord' && s.text.includes('6弦 E')));

  // Case 3: Timing-only mode ignores direction & chord penalties
  const tOnly = RhythmCoach.createSession({ detectionMode: 'timing', latencyOffsetMs: 0 });
  tOnly.registerExpectedEvents([
    { stepIndex: 0, beatLabel: '1', expectedTimeSec: 1.0, direction: 'down', chordSymbol: 'D' }
  ]);
  tOnly.ingestHit({ onsetTimeSec: 1.002, direction: 'up', directionConfidence: 0.9, chordMatchScore: 0.2, lowStringBleed: true });
  const tRep = tOnly.getReport();
  assert.equal(tRep.directionScore, null);
  assert.equal(tRep.chordScore, null);
  assert.equal(tRep.overallScore, 100);
});

test('Phase 11A: Bass Mode supports decimated B0-G2 YIN (<0.5¢), 4/5-string Fretboard, Bass Rig/IR, 4/5-line TAB, and GM Program 33 MIDI', () => {
  const PitchAnalyzer = require('../js/pitch-analyzer.js');
  const Fretboard = require('../js/fretboard.js');
  const GuitarRig = require('../js/guitar-rig.js');
  const SoloTranscriber = require('../js/solo-transcriber.js');
  const MidiExport = require('../js/midi-export.js');
  const Chords = require('../js/chords.js');

  const sr = 48000;
  const N = 8192;
  const makeBassTone = (freq) => {
    const buf = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const t = i / sr;
      buf[i] = 0.55 * (Math.sin(2 * Math.PI * freq * t) + 0.35 * Math.sin(4 * Math.PI * freq * t));
    }
    return buf;
  };

  const bassTargets = [
    { name: 'B0', midi: 23, freq: 440 * Math.pow(2, (23 - 69) / 12), inst: 'bass5' },
    { name: 'E1', midi: 28, freq: 440 * Math.pow(2, (28 - 69) / 12), inst: 'bass4' },
    { name: 'A1', midi: 33, freq: 55.0, inst: 'bass4' },
    { name: 'D2', midi: 38, freq: 440 * Math.pow(2, (38 - 69) / 12), inst: 'bass4' },
    { name: 'G2', midi: 43, freq: 440 * Math.pow(2, (43 - 69) / 12), inst: 'bass4' }
  ];
  for (const t of bassTargets) {
    const res = PitchAnalyzer.detectPitchYinRealtime(makeBassTone(t.freq), sr, { instrument: t.inst, profile: 'di', a4Hz: 440 });
    assert.ok(res.detected, `Expected bass pitch detected for ${t.name}`);
    assert.equal(res.midi, t.midi, `Expected MIDI ${t.midi} for ${t.name}, got ${res.midi}`);
    assert.ok(Math.abs(res.cents) < 0.5, `Expected <0.5¢ error for ${t.name}, got ${res.cents}¢`);
  }

  // 4-string & 5-string fretboard geometry and open-string resolution
  assert.equal(Fretboard.getStringsForInstrument('bass4').length, 4);
  assert.equal(Fretboard.getStringsForInstrument('bass5').length, 5);
  const posE1 = Fretboard.resolveLiveNotePositions(28, { instrument: 'bass4' });
  assert.equal(posE1.primary.stringNumber, 4);
  assert.equal(posE1.primary.fret, 0);
  const posB0 = Fretboard.resolveLiveNotePositions(23, { instrument: 'bass5' });
  assert.equal(posB0.primary.stringNumber, 5);
  assert.equal(posB0.primary.fret, 0);

  // Bass Rig preset switching & demo Bass DI synthesis
  const rig = GuitarRig.createRig(() => null);
  const bRes = rig.setInstrumentMode('bass4');
  assert.equal(bRes.ampId, 'ampeg');
  assert.equal(bRes.cabId, 'bass810');
  assert.equal(bRes.eqFreqs.bass, 60);
  const gRes = rig.setInstrumentMode('guitar');
  assert.equal(gRes.ampId, 'deluxe');
  assert.equal(gRes.cabId, 'celestion');
  const demoBass = GuitarRig.synthesizeDemoBassDiSamples(sr, { instrumentMode: 'bass5', bpm: 100, beatsPerBar: 4, bars: 1 });
  assert.ok(demoBass instanceof Float32Array && demoBass.length > sr);
  let maxAmp = 0;
  for (let i = 0; i < demoBass.length; i++) maxAmp = Math.max(maxAmp, Math.abs(demoBass[i]));
  assert.ok(maxAmp > 0.1, `Expected non-silent demo bass DI, maxAmp=${maxAmp}`);

  // 4-line Bass TAB transcription from synthesized E1 -> A1 take
  const dur = Math.floor(sr * 1.4);
  const takeSamples = new Float32Array(dur);
  const fE1 = 440 * Math.pow(2, (28 - 69) / 12);
  const fA1 = 55.0;
  for (let i = 0; i < Math.floor(sr * 0.55); i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.01) * Math.exp(-t * 1.8);
    takeSamples[i] = 0.6 * env * (Math.sin(2 * Math.PI * fE1 * t) + 0.35 * Math.sin(4 * Math.PI * fE1 * t));
  }
  const offset = Math.floor(sr * 0.65);
  for (let i = 0; i < Math.floor(sr * 0.55); i++) {
    const t = i / sr;
    const env = Math.min(1, t / 0.01) * Math.exp(-t * 1.8);
    takeSamples[offset + i] = 0.6 * env * (Math.sin(2 * Math.PI * fA1 * t) + 0.35 * Math.sin(4 * Math.PI * fA1 * t));
  }
  const bassTake = {
    diChannel: takeSamples,
    sampleRate: sr,
    bpm: 120,
    beatsPerBar: 4,
    songKey: { root: 'A', mode: 'minor' },
    instrumentMode: 'bass4'
  };
  const tabRes = SoloTranscriber.transcribeTake(bassTake, { instrument: 'bass4', quantizeMode: 'off', sensitivity: 'medium' }, Chords);
  assert.ok(tabRes.noteCount >= 2, `Expected >=2 bass notes transcribed, got ${tabRes.noteCount}`);
  assert.ok(tabRes.ascii.includes('G|') && tabRes.ascii.includes('D|') && tabRes.ascii.includes('A|') && tabRes.ascii.includes('E|'));
  assert.equal(tabRes.ascii.includes('e|'), false, '4-string Bass TAB must not include guitar high e| line');

  // MIDI Export: GM Program 33 (Electric Bass Finger) & track name 'Electric Bass Solo'
  const midiBytes = MidiExport.exportSoloToMidiBytes({
    bpm: 120,
    beatsPerBar: 4,
    soloNotes: tabRes.notes,
    soloInstrument: 'bass4',
    name: 'Bass Test'
  });
  const midiSum = MidiExport.parseMidiSummary(midiBytes);
  assert.ok(midiSum.trackNames.includes('Electric Bass Solo'), `Expected 'Electric Bass Solo' track, got ${JSON.stringify(midiSum.trackNames)}`);
  let hasProg33 = false;
  for (let i = 0; i < midiBytes.length - 1; i++) {
    if (midiBytes[i] === 0xC0 && midiBytes[i + 1] === 33) {
      hasProg33 = true;
      break;
    }
  }
  assert.equal(hasProg33, true, 'Expected GM Program Change 0xC0 33 for Electric Bass (Finger)');
});

test('Phase 11B: BassGrooves presets/target resolution, Bass Groove DSP pitch/mute detection, and RhythmCoach bass grading', () => {
  const Chords = require('../js/chords.js');
  const BassGrooves = require('../js/bass-grooves.js');
  const RhythmDetector = require('../js/rhythm-detector.js');
  const RhythmCoach = require('../js/rhythm-coach.js');

  // Presets cover 4/4, 3/4, 6/8
  assert.ok(BassGrooves.PRESETS.length >= 10);
  assert.ok(BassGrooves.getPresetsForTimeSig(4).length >= 8);
  assert.ok(BassGrooves.getPresetsForTimeSig(3).length >= 1);
  assert.ok(BassGrooves.getPresetsForTimeSig(6).length >= 1);

  // Target note resolution for 4-string & 5-string bass
  const bMaj = Chords.parseChord('B', { root: 'B', mode: 'major' });
  const eMin = Chords.parseChord('Em', { root: 'E', mode: 'minor' });
  const am = Chords.parseChord('Am', { root: 'A', mode: 'minor' });
  const aMaj = Chords.parseChord('A', { root: 'A', mode: 'major' });

  assert.equal(BassGrooves.resolveTargetNoteForToken('R', bMaj, 'bass5').midi, 23); // B0
  assert.equal(BassGrooves.resolveTargetNoteForToken('R', eMin, 'bass4').midi, 28); // E1
  assert.equal(BassGrooves.resolveTargetNoteForToken('3', am, 'bass4').pc, 0);      // C (minor 3rd)
  assert.equal(BassGrooves.resolveTargetNoteForToken('3', aMaj, 'bass4').pc, 1);    // C# (major 3rd)
  assert.equal(BassGrooves.resolveTargetNoteForToken('X', am, 'bass4').isMute, true);

  // Expected bar events
  const rock8 = BassGrooves.getPresetById('rock-8th');
  const evs = BassGrooves.getExpectedBassEventsForBar(rock8.steps, 2.0, 0.5, 4, eMin, 'bass4');
  assert.equal(evs.length, 8);
  assert.equal(evs[0].targetMidi, 28);
  assert.equal(evs[0].direction, 'note');

  // Bass Groove DSP pitch & mute analysis within SNIPPET_DURATION_BASS_SEC (165ms)
  const sr = 48000;
  const len = Math.floor(sr * RhythmDetector.SNIPPET_DURATION_BASS_SEC);
  for (const [midi, inst, targetPc] of [[28, 'bass4', 4], [33, 'bass4', 9], [23, 'bass5', 11]]) {
    const sig = RhythmDetector.synthesizeSingleBassNote(sr, midi, { durationSec: 0.165 }).subarray(0, len);
    const res = RhythmDetector.analyzeBassGrooveSnippet(sig, sr, { instrument: inst, targetPc, chordPcs: [4, 7, 11] });
    assert.equal(res.isMuted, false);
    assert.equal(res.pitchDetected, true);
    assert.equal(res.pitchOk, true);
    assert.equal(res.pitchScore, 1);
  }
  const wrongSig = RhythmDetector.synthesizeSingleBassNote(sr, 29, { durationSec: 0.165 }).subarray(0, len); // F1 vs E1
  const wrongRes = RhythmDetector.analyzeBassGrooveSnippet(wrongSig, sr, { instrument: 'bass4', targetPc: 4, chordPcs: [4, 7, 11] });
  assert.equal(wrongRes.pitchOk, false);
  assert.equal(wrongRes.pitchScore, 0);
  assert.equal(wrongRes.detectedNoteName, 'F1');

  const muteSig = RhythmDetector.synthesizeSingleBassNote(sr, 28, { isMute: true, durationSec: 0.165 }).subarray(0, len);
  const muteRes = RhythmDetector.analyzeBassGrooveSnippet(muteSig, sr, { instrument: 'bass4' });
  assert.equal(muteRes.isMuted, true);

  // RhythmCoach bass mode grading & Chinese suggestions
  const coach = RhythmCoach.createSession({ coachKind: 'bass', detectionMode: 'full', latencyOffsetMs: 0 });
  coach.registerExpectedEvents([
    { stepIndex: 0, beatLabel: '1', expectedTimeSec: 1.0, direction: 'note', targetNoteName: 'E1', chordSymbol: 'Em' },
    { stepIndex: 2, beatLabel: '&', expectedTimeSec: 1.25, direction: 'note', targetNoteName: 'E1', chordSymbol: 'Em' },
    { stepIndex: 4, beatLabel: '2', expectedTimeSec: 1.5, direction: 'mute', targetNoteName: '✕', chordSymbol: 'Em' },
    { stepIndex: 6, beatLabel: '2&', expectedTimeSec: 1.75, direction: 'note', targetNoteName: 'B1', chordSymbol: 'Em' }
  ]);
  coach.ingestHit({ onsetTimeSec: 1.003, pitchDetected: true, pitchOk: true, pitchScore: 1, detectedNoteName: 'E1' });
  coach.ingestHit({ onsetTimeSec: 1.288, pitchDetected: true, pitchOk: true, pitchScore: 1, detectedNoteName: 'E1' }); // +38ms late
  coach.ingestHit({ onsetTimeSec: 1.502, isMuted: true });
  coach.ingestHit({ onsetTimeSec: 1.751, pitchDetected: true, pitchOk: false, pitchScore: 0, detectedNoteName: 'C2' }); // wrong note
  const rep = coach.getReport();
  assert.equal(rep.coachKind, 'bass');
  assert.equal(rep.muteScore, 100);
  assert.ok(rep.pitchScore < 80, `Expected penalized pitchScore with 1/3 wrong note, got ${rep.pitchScore}`);
  assert.ok(rep.timingScore < 100);
  assert.ok(rep.overallScore > 0 && rep.overallScore < 100);
  assert.ok(rep.suggestions.some((s) => s.type === 'timing' && s.text.includes('偏拖')));
  assert.ok(rep.suggestions.some((s) => s.type === 'pitch' && s.text.includes('C2') && s.text.includes('B1')));
});







