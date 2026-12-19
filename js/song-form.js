(function (root) {
  'use strict';

  const SECTION_IDS = ['A', 'B', 'C'];
  const SECTION_META = {
    A: { id: 'A', name: 'A 主歌', shortName: 'A', role: 'Verse' },
    B: { id: 'B', name: 'B 副歌', shortName: 'B', role: 'Chorus' },
    C: { id: 'C', name: 'C 桥段', shortName: 'C', role: 'Bridge' }
  };

  const FORM_PRESETS = [
    { id: 'single', name: '单段 Main (A)', chain: ['A'] },
    { id: 'ab', name: '主副歌 (A→B)', chain: ['A', 'B'] },
    { id: 'aaba', name: '经典 AABA', chain: ['A', 'A', 'B', 'A'] },
    { id: 'ababcb', name: '完整曲式 (ABABCB)', chain: ['A', 'B', 'A', 'B', 'C', 'B'] }
  ];

  const MAX_SECTION_BARS = 16;
  const MAX_CHAIN_LENGTH = 8;

  function resolveChords(chordsApi) {
    if (chordsApi) return chordsApi;
    if (root.BackingTrack && root.BackingTrack.Chords) return root.BackingTrack.Chords;
    if (typeof require === 'function') return require('./chords.js');
    return null;
  }

  function clampComplexity(v, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return Math.max(1, Math.min(5, Math.round(Number(fallback) || 3)));
    return Math.max(1, Math.min(5, Math.round(n)));
  }

  function sanitizeBeatsPerBar(raw) {
    const n = Number(raw);
    return (n === 3 || n === 6) ? n : 4;
  }

  function sanitizeBars(rawBars, beatsPerBar, fallbackBars) {
    const bpb = sanitizeBeatsPerBar(beatsPerBar);
    const source = (Array.isArray(rawBars) && rawBars.length)
      ? rawBars
      : (Array.isArray(fallbackBars) && fallbackBars.length ? fallbackBars : null);

    if (!source) {
      const out = [];
      for (let i = 0; i < 4; i++) {
        const beats = new Array(bpb).fill('NC');
        out.push({ beats });
      }
      return out;
    }

    return source.slice(0, MAX_SECTION_BARS).map((bar) => {
      const rawBeats = (bar && Array.isArray(bar.beats)) ? bar.beats.slice(0, bpb) : [];
      const lastTok = rawBeats.length ? rawBeats[rawBeats.length - 1] : '';
      const hasTrailingChord = lastTok && lastTok !== 'NC';
      while (rawBeats.length < bpb) {
        rawBeats.push(hasTrailingChord ? 'hold' : 'NC');
      }
      return {
        beats: rawBeats.map((t) => (typeof t === 'string' && t.trim() ? t.trim() : 'NC'))
      };
    });
  }

  function cloneBars(bars) {
    return (bars || []).map((bar) => ({ beats: (bar.beats || []).slice() }));
  }

  function cloneSongForm(songForm) {
    if (!songForm) return null;
    const sections = {};
    for (const id of SECTION_IDS) {
      const s = songForm.sections && songForm.sections[id];
      sections[id] = {
        id,
        enabled: id === 'A' ? true : Boolean(s && s.enabled),
        complexity: clampComplexity(s && s.complexity, 3),
        bars: cloneBars(s && s.bars)
      };
    }
    return {
      sections,
      chain: Array.isArray(songForm.chain) ? songForm.chain.slice() : ['A'],
      activeSectionId: SECTION_IDS.includes(songForm.activeSectionId) ? songForm.activeSectionId : 'A'
    };
  }

  function buildStarterSectionBars(sectionId, songKey, beatsPerBar, chordsApi) {
    const Chords = resolveChords(chordsApi);
    const bpb = sanitizeBeatsPerBar(beatsPerBar);
    const safeKey = {
      root: (songKey && songKey.root) || 'C',
      mode: (songKey && songKey.mode === 'minor') ? 'minor' : 'major'
    };

    let dsl;
    if (sectionId === 'B') {
      dsl = safeKey.mode === 'minor' ? '| VI | VII | i | i |' : '| IV | V | I | vi |';
    } else if (sectionId === 'C') {
      dsl = safeKey.mode === 'minor' ? '| iv7 | VII7 | IIImaj7 | V7 |' : '| iii7 | vi7 | ii7 | V7 |';
    } else {
      dsl = safeKey.mode === 'minor' ? '| i | VI | III | VII |' : '| I | V | vi | IV |';
    }

    if (Chords && typeof Chords.transpileProgression === 'function') {
      const res = Chords.transpileProgression(dsl, {
        beatsPerBar: bpb,
        defaultMainBars: 4,
        maxMainBars: MAX_SECTION_BARS,
        songKey: safeKey
      });
      if (res && res.ok && res.sections && Array.isArray(res.sections.main) && res.sections.main.length) {
        return cloneBars(res.sections.main);
      }
    }

    return sanitizeBars(null, bpb);
  }

  function createDefaultSongForm(opts) {
    const options = opts || {};
    const bpb = sanitizeBeatsPerBar(options.beatsPerBar);
    const baseComp = clampComplexity(options.complexity, 3);
    const aBars = sanitizeBars(options.mainBars, bpb);
    return {
      sections: {
        A: { id: 'A', enabled: true, complexity: baseComp, bars: aBars },
        B: { id: 'B', enabled: false, complexity: Math.min(5, baseComp + 1), bars: [] },
        C: { id: 'C', enabled: false, complexity: baseComp, bars: [] }
      },
      chain: ['A'],
      activeSectionId: 'A'
    };
  }

  function normalizeSongForm(rawForm, fallbackState) {
    const fb = fallbackState || {};
    const bpb = sanitizeBeatsPerBar(fb.beatsPerBar);
    const fbComp = clampComplexity(fb.complexity, 3);
    const fbMain = (fb.sections && Array.isArray(fb.sections.main)) ? fb.sections.main : null;

    if (!rawForm || typeof rawForm !== 'object') {
      return createDefaultSongForm({ beatsPerBar: bpb, complexity: fbComp, mainBars: fbMain });
    }

    const rawSecs = (rawForm.sections && typeof rawForm.sections === 'object') ? rawForm.sections : {};
    const sections = {};
    for (const id of SECTION_IDS) {
      const rs = rawSecs[id] && typeof rawSecs[id] === 'object' ? rawSecs[id] : {};
      const enabled = id === 'A' ? true : Boolean(rs.enabled);
      const defaultComp = id === 'B' ? Math.min(5, fbComp + 1) : fbComp;
      const complexity = clampComplexity(rs.complexity, defaultComp);
      let bars = [];
      if (id === 'A') {
        bars = sanitizeBars(rs.bars, bpb, fbMain);
      } else if (Array.isArray(rs.bars) && rs.bars.length) {
        bars = sanitizeBars(rs.bars, bpb);
      } else if (enabled) {
        bars = buildStarterSectionBars(id, fb.songKey, bpb);
      }
      sections[id] = { id, enabled, complexity, bars };
    }

    const rawChain = Array.isArray(rawForm.chain) ? rawForm.chain : ['A'];
    const chain = [];
    for (const item of rawChain) {
      const id = String(item || '').toUpperCase();
      if (SECTION_IDS.includes(id) && sections[id].enabled && chain.length < MAX_CHAIN_LENGTH) {
        chain.push(id);
      }
    }
    if (!chain.length) chain.push('A');

    const rawActive = String(rawForm.activeSectionId || 'A').toUpperCase();
    const activeSectionId = (SECTION_IDS.includes(rawActive) && sections[rawActive].enabled) ? rawActive : 'A';

    return { sections, chain, activeSectionId };
  }

  function isMultiForm(songForm) {
    if (!songForm || typeof songForm !== 'object') return false;
    const secs = songForm.sections || {};
    const chain = Array.isArray(songForm.chain) ? songForm.chain : ['A'];
    return Boolean(
      (secs.B && secs.B.enabled)
      || (secs.C && secs.C.enabled)
      || chain.length > 1
      || chain[0] !== 'A'
    );
  }

  function getActiveSection(songForm) {
    if (!songForm || !songForm.sections) return null;
    const id = SECTION_IDS.includes(songForm.activeSectionId) ? songForm.activeSectionId : 'A';
    return songForm.sections[id] || songForm.sections.A || null;
  }

  function enableSection(songForm, sectionId, state, chordsApi) {
    const id = SECTION_IDS.includes(sectionId) ? sectionId : 'B';
    const next = normalizeSongForm(songForm, state);
    const bpb = sanitizeBeatsPerBar(state && state.beatsPerBar);
    const songKey = state && state.songKey;
    const sec = next.sections[id];
    const wasEnabled = sec.enabled;
    sec.enabled = true;
    if (!sec.bars.length) {
      sec.bars = buildStarterSectionBars(id, songKey, bpb, chordsApi);
    }
    if (!wasEnabled) {
      sec.complexity = id === 'B'
        ? Math.min(5, next.sections.A.complexity + 1)
        : next.sections.A.complexity;
    }
    if (!next.chain.includes(id) && next.chain.length < MAX_CHAIN_LENGTH) {
      next.chain.push(id);
    }
    next.activeSectionId = id;
    return next;
  }

  function disableSection(songForm, sectionId) {
    if (sectionId === 'A' || !SECTION_IDS.includes(sectionId)) {
      return cloneSongForm(songForm);
    }
    const next = cloneSongForm(songForm);
    next.sections[sectionId].enabled = false;
    next.chain = next.chain.filter((id) => id !== sectionId);
    if (!next.chain.length) next.chain = ['A'];
    if (next.activeSectionId === sectionId) next.activeSectionId = 'A';
    return next;
  }

  function applyFormPreset(songForm, presetId, state, chordsApi) {
    const preset = FORM_PRESETS.find((p) => p.id === presetId) || FORM_PRESETS[0];
    let next = normalizeSongForm(songForm, state);
    if (preset.id === 'single') {
      next.sections.B.enabled = false;
      next.sections.C.enabled = false;
      next.chain = ['A'];
      next.activeSectionId = 'A';
      return next;
    }
    const needed = new Set(preset.chain);
    for (const id of ['B', 'C']) {
      if (needed.has(id) && !next.sections[id].enabled) {
        next = enableSection(next, id, state, chordsApi);
      }
    }
    next.chain = preset.chain.slice(0, MAX_CHAIN_LENGTH);
    if (!next.sections[next.activeSectionId] || !next.sections[next.activeSectionId].enabled) {
      next.activeSectionId = 'A';
    }
    return next;
  }

  function detectFormPresetId(songForm) {
    if (!songForm) return 'single';
    const chainStr = (songForm.chain || ['A']).join('');
    const matched = FORM_PRESETS.find((p) => p.chain.join('') === chainStr);
    return matched ? matched.id : 'custom';
  }

  function formatChainSummary(songForm) {
    if (!songForm || !Array.isArray(songForm.chain) || !songForm.chain.length) return 'Main';
    return songForm.chain.join(' → ');
  }

  function expandMainSpecs(state) {
    if (!state || !state.songForm) {
      const bars = (state && state.sections && Array.isArray(state.sections.main)) ? state.sections.main : [];
      const comp = clampComplexity(state && state.complexity, 3);
      return bars.map((bar, i) => ({
        bar: { beats: (bar && Array.isArray(bar.beats)) ? bar.beats.slice() : [] },
        sectionId: 'A',
        sectionLabel: 'MAIN',
        chainIndex: 0,
        barInSection: i,
        totalBarsInSection: bars.length,
        isFormSectionStart: i === 0,
        complexity: comp,
        isMultiForm: false
      }));
    }

    const sf = normalizeSongForm(state.songForm, state);
    const multi = isMultiForm(sf);
    const specs = [];

    sf.chain.forEach((secId, chainIndex) => {
      const sec = sf.sections[secId];
      if (!sec || !sec.enabled || !sec.bars.length) return;
      const meta = SECTION_META[secId] || SECTION_META.A;
      sec.bars.forEach((bar, barInSection) => {
        specs.push({
          bar: { beats: bar.beats.slice() },
          sectionId: secId,
          sectionLabel: multi ? meta.name : 'MAIN',
          chainIndex,
          barInSection,
          totalBarsInSection: sec.bars.length,
          isFormSectionStart: barInSection === 0,
          complexity: sec.complexity,
          isMultiForm: multi
        });
      });
    });

    return specs;
  }

  function transposeSongForm(songForm, fromKey, toKey, chordsApi) {
    const Chords = resolveChords(chordsApi);
    const next = cloneSongForm(songForm);
    const seenPairs = new Set();
    const changedPairs = [];
    if (!next || !Chords) return { songForm: next, changedPairs };

    for (const id of SECTION_IDS) {
      const sec = next.sections[id];
      if (!sec || !sec.bars.length) continue;
      sec.bars = sec.bars.map((bar) => ({
        beats: (bar.beats || []).map((tok) => {
          const nextTok = Chords.transposeChordToken(tok, fromKey, toKey);
          if (tok && tok !== 'NC' && tok !== 'hold' && tok !== nextTok) {
            const pairKey = `${tok}->${nextTok}`;
            if (!seenPairs.has(pairKey)) {
              seenPairs.add(pairKey);
              changedPairs.push({ from: tok, to: nextTok });
            }
          }
          return nextTok;
        })
      }));
    }

    return { songForm: next, changedPairs };
  }

  function serializeBarsLine(bars, beatsPerBar, Chords) {
    if (Chords && typeof Chords.serializeTrackToDSL === 'function') {
      const dsl = Chords.serializeTrackToDSL({
        beatsPerBar,
        introEnabled: false,
        outroEnabled: false,
        sections: { intro: [], main: bars || [], outro: [] }
      });
      return dsl.trim();
    }
    return '| ' + (bars || []).map((b) => (b.beats && b.beats[0]) || 'NC').join(' | ') + ' |';
  }

  function serializeSongFormDSL(state, chordsApi) {
    const Chords = resolveChords(chordsApi);
    if (!state || !state.songForm || !isMultiForm(state.songForm)) {
      return Chords ? Chords.serializeTrackToDSL(state) : '';
    }

    const sf = normalizeSongForm(state.songForm, state);
    const bpb = sanitizeBeatsPerBar(state.beatsPerBar);
    const lines = [`form: ${sf.chain.join(' -> ')}`];

    for (const id of SECTION_IDS) {
      const sec = sf.sections[id];
      if (!sec || !sec.enabled || !sec.bars.length) continue;
      lines.push(`${id} (Lv.${sec.complexity}): ${serializeBarsLine(sec.bars, bpb, Chords)}`);
    }

    const introBars = (state.sections && state.sections.intro) || [];
    const introHasChords = introBars.some((bar) => (bar.beats || []).some((t) => t && t !== 'NC' && t !== 'hold'));
    if (state.introEnabled && introHasChords) {
      lines.push('');
      lines.push(`intro: ${serializeBarsLine(introBars, bpb, Chords)}`);
    }

    const outroBars = (state.sections && state.sections.outro) || [];
    const outroHasChords = outroBars.some((bar) => (bar.beats || []).some((t) => t && t !== 'NC' && t !== 'hold'));
    if (state.outroEnabled && outroHasChords) {
      lines.push(`outro: ${serializeBarsLine(outroBars, bpb, Chords)}`);
    }

    return lines.join('\n');
  }

  function parseSongFormDSL(dslText, opts, chordsApi) {
    const Chords = resolveChords(chordsApi);
    const options = opts || {};
    const bpb = sanitizeBeatsPerBar(options.beatsPerBar);
    const songKey = options.songKey || { root: 'C', mode: 'major' };
    const text = String(dslText || '');
    const rawLines = text.split(/\r?\n/);

    const hasFormDirective = rawLines.some((raw) => {
      const line = raw.replace(/\/\/.*$/, '').replace(/(?:^|\s)#\s.*$/, '').trim();
      return /^form\s*:/i.test(line) || /^[ABC](?:\s*\(\s*Lv\.?\s*[1-5]\s*\))?\s*:/i.test(line);
    });

    if (!hasFormDirective) {
      const res = Chords.transpileProgression(text, {
        beatsPerBar: bpb,
        maxMainBars: MAX_SECTION_BARS,
        maxEdgeBars: options.maxEdgeBars || 4,
        songKey,
        existingSections: options.existingSections
      });
      return Object.assign({}, res, { isMultiForm: false, songForm: null });
    }

    const errors = [];
    const warnings = [];
    let parsedChain = null;
    const sectionBlocks = { A: [], B: [], C: [] };
    const sectionComplexity = {
      A: clampComplexity(options.complexity, 3),
      B: Math.min(5, clampComplexity(options.complexity, 3) + 1),
      C: clampComplexity(options.complexity, 3)
    };
    const introLines = [];
    const outroLines = [];
    let currentTarget = null;

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i].replace(/\/\/.*$/, '').replace(/(?:^|\s)#\s.*$/, '').trim();
      if (!line) continue;

      const formMatch = line.match(/^form\s*:\s*(.+)$/i);
      if (formMatch) {
        const tokens = formMatch[1].match(/[ABC]/gi);
        if (!tokens || !tokens.length) {
          errors.push(`第 ${i + 1} 行：form 段落链至少需要包含 A / B / C 之一`);
        } else {
          parsedChain = tokens.map((t) => t.toUpperCase()).slice(0, MAX_CHAIN_LENGTH);
          if (tokens.length > MAX_CHAIN_LENGTH) {
            warnings.push(`段落链超过上限 ${MAX_CHAIN_LENGTH} 段，已自动截取前 ${MAX_CHAIN_LENGTH} 段`);
          }
        }
        currentTarget = null;
        continue;
      }

      const secMatch = line.match(/^([ABC])(?:\s*\(\s*Lv\.?\s*([1-5])\s*\))?\s*:\s*(.*)$/i);
      if (secMatch) {
        const id = secMatch[1].toUpperCase();
        if (secMatch[2]) sectionComplexity[id] = Number(secMatch[2]);
        currentTarget = id;
        if (secMatch[3] && secMatch[3].trim()) {
          sectionBlocks[id].push(secMatch[3].trim());
        }
        continue;
      }

      const edgeMatch = line.match(/^(intro|outro)\s*:\s*(.*)$/i);
      if (edgeMatch) {
        currentTarget = edgeMatch[1].toLowerCase();
        if (edgeMatch[2] && edgeMatch[2].trim()) {
          (currentTarget === 'intro' ? introLines : outroLines).push(edgeMatch[2].trim());
        }
        continue;
      }

      if (currentTarget === 'intro') introLines.push(line);
      else if (currentTarget === 'outro') outroLines.push(line);
      else if (SECTION_IDS.includes(currentTarget)) sectionBlocks[currentTarget].push(line);
      else sectionBlocks.A.push(line);
    }

    const baseForm = normalizeSongForm(options.existingSongForm, {
      beatsPerBar: bpb,
      complexity: options.complexity,
      songKey,
      sections: options.existingSections
    });

    const nextSections = { A: null, B: null, C: null };
    const presentIds = [];
    for (const id of SECTION_IDS) {
      if (sectionBlocks[id].length) {
        const parsed = Chords.transpileProgression(sectionBlocks[id].join('\n'), {
          beatsPerBar: bpb,
          defaultMainBars: 4,
          maxMainBars: MAX_SECTION_BARS,
          songKey
        });
        if (!parsed.ok) {
          parsed.errors.forEach((e) => errors.push(`${id} 段：${e}`));
        }
        if (parsed.warnings && parsed.warnings.length) {
          parsed.warnings.forEach((w) => warnings.push(`${id} 段：${w}`));
        }
        nextSections[id] = {
          id,
          enabled: true,
          complexity: sectionComplexity[id],
          bars: cloneBars(parsed.sections.main)
        };
        presentIds.push(id);
      } else {
        const prev = baseForm.sections[id];
        const neededByChain = Boolean(parsedChain && parsedChain.includes(id));
        nextSections[id] = {
          id,
          enabled: id === 'A' ? true : (neededByChain || prev.enabled),
          complexity: sectionComplexity[id] || prev.complexity,
          bars: prev.bars.length ? cloneBars(prev.bars) : (id === 'A' || neededByChain ? buildStarterSectionBars(id, songKey, bpb, Chords) : [])
        };
      }
    }

    let finalChain = parsedChain && parsedChain.length ? parsedChain : (presentIds.length ? presentIds : ['A']);
    finalChain = finalChain.filter((id) => nextSections[id] && nextSections[id].enabled);
    if (!finalChain.length) finalChain = ['A'];

    const nextSongForm = normalizeSongForm({
      sections: nextSections,
      chain: finalChain,
      activeSectionId: baseForm.activeSectionId
    }, { beatsPerBar: bpb, songKey, complexity: sectionComplexity.A });

    let introBars = options.existingSections && options.existingSections.intro
      ? cloneBars(options.existingSections.intro)
      : [];
    let outroBars = options.existingSections && options.existingSections.outro
      ? cloneBars(options.existingSections.outro)
      : [];
    let introTouched = false;
    let outroTouched = false;

    if (introLines.length) {
      const ir = Chords.transpileProgression('intro: ' + introLines.join(' '), {
        beatsPerBar: bpb,
        maxEdgeBars: options.maxEdgeBars || 4,
        songKey
      });
      if (!ir.ok) ir.errors.forEach((e) => errors.push(`Intro：${e}`));
      else {
        introBars = cloneBars(ir.sections.intro);
        introTouched = true;
      }
    }
    if (outroLines.length) {
      const or = Chords.transpileProgression('outro: ' + outroLines.join(' '), {
        beatsPerBar: bpb,
        maxEdgeBars: options.maxEdgeBars || 4,
        songKey
      });
      if (!or.ok) or.errors.forEach((e) => errors.push(`Outro：${e}`));
      else {
        outroBars = cloneBars(or.sections.outro);
        outroTouched = true;
      }
    }

    const expanded = expandMainSpecs({ songForm: nextSongForm, beatsPerBar: bpb, complexity: nextSongForm.sections.A.complexity });
    const mainBars = expanded.map((s) => s.bar);

    return {
      ok: errors.length === 0,
      errors,
      warnings,
      isMultiForm: isMultiForm(nextSongForm),
      songForm: nextSongForm,
      sections: { intro: introBars, main: mainBars, outro: outroBars },
      mainBars: mainBars.length,
      introBars: introBars.length,
      outroBars: outroBars.length,
      introTouched,
      outroTouched,
      ir: { intro: [], main: [], outro: [] }
    };
  }

  function toCompactShareObject(songForm, beatsPerBar, chordsApi) {
    if (!songForm || !isMultiForm(songForm)) return null;
    const Chords = resolveChords(chordsApi);
    const sf = normalizeSongForm(songForm, { beatsPerBar });
    const bpb = sanitizeBeatsPerBar(beatsPerBar);
    const secs = {};
    for (const id of SECTION_IDS) {
      const sec = sf.sections[id];
      if (!sec || !sec.enabled || !sec.bars.length) continue;
      secs[id] = {
        c: sec.complexity,
        d: serializeBarsLine(sec.bars, bpb, Chords)
      };
    }
    return {
      ch: sf.chain.join(''),
      s: secs
    };
  }

  function fromCompactShareObject(rawSf, songKey, beatsPerBar, fallbackComplexity, chordsApi) {
    if (!rawSf || typeof rawSf !== 'object' || !rawSf.s || typeof rawSf.s !== 'object') return null;
    const Chords = resolveChords(chordsApi);
    const bpb = sanitizeBeatsPerBar(beatsPerBar);
    const sections = {};
    for (const id of SECTION_IDS) {
      const entry = rawSf.s[id];
      if (entry && typeof entry.d === 'string' && entry.d.trim()) {
        const res = Chords.transpileProgression(entry.d, {
          beatsPerBar: bpb,
          defaultMainBars: 4,
          maxMainBars: MAX_SECTION_BARS,
          songKey
        });
        sections[id] = {
          id,
          enabled: true,
          complexity: clampComplexity(entry.c, fallbackComplexity),
          bars: (res && res.ok && res.sections.main.length) ? cloneBars(res.sections.main) : buildStarterSectionBars(id, songKey, bpb, Chords)
        };
      } else {
        sections[id] = {
          id,
          enabled: id === 'A',
          complexity: clampComplexity(fallbackComplexity, 3),
          bars: id === 'A' ? buildStarterSectionBars('A', songKey, bpb, Chords) : []
        };
      }
    }
    const rawChain = String(rawSf.ch || 'A').toUpperCase().split('').filter((id) => SECTION_IDS.includes(id) && sections[id].enabled);
    return normalizeSongForm({
      sections,
      chain: rawChain.length ? rawChain.slice(0, MAX_CHAIN_LENGTH) : ['A'],
      activeSectionId: 'A'
    }, { beatsPerBar: bpb, songKey, complexity: fallbackComplexity });
  }

  const SongFormAPI = {
    SECTION_IDS,
    SECTION_META,
    FORM_PRESETS,
    MAX_SECTION_BARS,
    MAX_CHAIN_LENGTH,
    createDefaultSongForm,
    normalizeSongForm,
    cloneSongForm,
    isMultiForm,
    getActiveSection,
    buildStarterSectionBars,
    enableSection,
    disableSection,
    applyFormPreset,
    detectFormPresetId,
    formatChainSummary,
    expandMainSpecs,
    transposeSongForm,
    serializeSongFormDSL,
    parseSongFormDSL,
    toCompactShareObject,
    fromCompactShareObject
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.SongForm = SongFormAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SongFormAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
