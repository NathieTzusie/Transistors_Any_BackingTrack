(function (root) {
  'use strict';

  function resolveSongForm() {
    if (root.BackingTrack && root.BackingTrack.SongForm) return root.BackingTrack.SongForm;
    if (typeof require === 'function') {
      try { return require('./song-form.js'); } catch (_) { return null; }
    }
    return null;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function formatBars(bars, beatsPerBar, prefix) {
    return (bars || []).map((bar, idx) => {
      const rawBeats = (bar && Array.isArray(bar.beats)) ? bar.beats : [];
      const tokens = [];
      let hasChord = false;
      for (let b = 0; b < beatsPerBar; b++) {
        const tok = rawBeats[b];
        if (tok && tok !== 'NC' && tok !== 'hold') {
          hasChord = true;
          tokens.push({ beat: b, token: tok, isAttack: true });
        } else if (b === 0) {
          tokens.push({ beat: 0, token: prefix === 'I' || prefix === 'O' ? 'Drums' : 'N.C.', isAttack: false });
        }
      }
      if (!hasChord) {
        return {
          barLabel: `${prefix}${idx + 1}`,
          cells: [{ text: (prefix === 'I' || prefix === 'O') ? 'Drums' : 'N.C.', isMuted: true, isAccent: false }]
        };
      }
      // Show attack chords cleanly; indicate bar-leading hold if beat 0 isn't an attack
      const cells = [];
      const firstBeat = rawBeats[0];
      if (!firstBeat || firstBeat === 'NC') {
        cells.push({ text: 'N.C.', isMuted: true, isAccent: false });
      } else if (firstBeat === 'hold') {
        cells.push({ text: '—', isMuted: true, isAccent: false });
      }
      tokens.forEach((t) => {
        if (!t.isAttack) return;
        cells.push({
          text: t.token,
          isMuted: false,
          isAccent: t.token.includes('!') || t.token.includes('^')
        });
      });
      return {
        barLabel: `${prefix}${idx + 1}`,
        cells
      };
    });
  }

  function buildLeadSheetModel(state) {
    const st = state || {};
    const SongForm = resolveSongForm();
    const beatsPerBar = (st.beatsPerBar === 3 || st.beatsPerBar === 6) ? st.beatsPerBar : 4;
    const keyRoot = (st.songKey && st.songKey.root) || 'C';
    const keyModeLabel = (st.songKey && st.songKey.mode === 'minor') ? 'Minor' : 'Major';
    const title = (st.customTitle && String(st.customTitle).trim())
      || (st.presetName && String(st.presetName).trim())
      || `${keyRoot} ${keyModeLabel} Backing Track`;
    const timeSig = beatsPerBar === 6 ? '6/8' : `${beatsPerBar}/4`;
    const bpm = Math.round(Number(st.bpm) || 108);
    const genre = st.genre || 'rock';
    const swingLabel = (st.swingAmount === 'auto' || st.swingAmount === undefined || st.swingAmount === null || st.swingAmount === '')
      ? 'Auto'
      : `${st.swingAmount}%`;
    const keysVoice = st.keysVoice === 'organ' ? 'Hammond Organ' : (st.keysVoice === 'ep' ? 'Rhodes EP' : 'Grand Piano');

    const sections = [];
    const formParts = [];

    if (st.introEnabled && st.sections && Array.isArray(st.sections.intro) && st.sections.intro.length) {
      formParts.push('Intro');
      sections.push({
        id: 'INTRO',
        title: `Intro (${st.sections.intro.length} bars)`,
        badge: st.sections.intro.some((b) => (b.beats || []).some((t) => t && t !== 'NC' && t !== 'hold')) ? 'Chords' : 'Drums Only',
        bars: formatBars(st.sections.intro, beatsPerBar, 'I')
      });
    }

    const isMulti = Boolean(SongForm && st.songForm && SongForm.isMultiForm(st.songForm));
    if (isMulti) {
      const sf = SongForm.normalizeSongForm(st.songForm, st);
      formParts.push(sf.chain.join(' → '));
      for (const id of SongForm.SECTION_IDS) {
        const sec = sf.sections[id];
        if (!sec || !sec.enabled || !sec.bars.length) continue;
        const count = sf.chain.filter((x) => x === id).length;
        const meta = SongForm.SECTION_META[id] || { name: id };
        sections.push({
          id,
          title: `${meta.name} (${meta.role})`,
          badge: `Lv.${sec.complexity}${count > 1 ? ` · ×${count}` : ''}`,
          bars: formatBars(sec.bars, beatsPerBar, id)
        });
      }
    } else {
      formParts.push('Main');
      const mainBars = (st.sections && st.sections.main) || [];
      sections.push({
        id: 'MAIN',
        title: `Main (${mainBars.length} bars)`,
        badge: `Lv.${st.complexity || 3}`,
        bars: formatBars(mainBars, beatsPerBar, 'M')
      });
    }

    if (st.outroEnabled && st.sections && Array.isArray(st.sections.outro) && st.sections.outro.length) {
      formParts.push('Outro');
      sections.push({
        id: 'OUTRO',
        title: `Outro (${st.sections.outro.length} bars)`,
        badge: st.sections.outro.some((b) => (b.beats || []).some((t) => t && t !== 'NC' && t !== 'hold')) ? 'Chords' : 'Drums Only',
        bars: formatBars(st.sections.outro, beatsPerBar, 'O')
      });
    }

    return {
      title,
      keyLabel: `${keyRoot} ${keyModeLabel}`,
      timeSig,
      bpm,
      genre: genre.toUpperCase(),
      swingLabel,
      keysVoice,
      formLabel: formParts.join('  |  '),
      sections,
      totalSections: sections.length
    };
  }

  function renderLeadSheetHTML(model, opts) {
    const m = model || { title: 'Lead Sheet', sections: [] };
    const options = opts || {};
    const themeClass = options.paperMode ? ' is-paper' : '';

    const sectionsHtml = (m.sections || []).map((sec) => {
      const barsHtml = (sec.bars || []).map((bar) => {
        const chordsHtml = (bar.cells || []).map((cell) => (
          `<span class="ls-chord${cell.isMuted ? ' is-muted' : ''}${cell.isAccent ? ' is-accent' : ''}">${escapeHtml(cell.text)}</span>`
        )).join('');
        return (
          `<div class="ls-bar">` +
            `<span class="ls-bar-num">${escapeHtml(bar.barLabel)}</span>` +
            `<div class="ls-bar-chords">${chordsHtml}</div>` +
          `</div>`
        );
      }).join('');

      return (
        `<section class="ls-section">` +
          `<div class="ls-section-head">` +
            `<span class="ls-section-title">${escapeHtml(sec.title)}</span>` +
            `<span class="ls-section-badge">${escapeHtml(sec.badge || '')}</span>` +
          `</div>` +
          `<div class="ls-grid">${barsHtml}</div>` +
        `</section>`
      );
    }).join('');

    return (
      `<article class="lead-sheet-doc${themeClass}">` +
        `<header class="ls-doc-header">` +
          `<div class="ls-doc-title-block">` +
            `<h3 class="ls-doc-title">${escapeHtml(m.title)}</h3>` +
            `<div class="ls-doc-form">Form: ${escapeHtml(m.formLabel || 'Main')}</div>` +
          `</div>` +
          `<div class="ls-doc-meta">` +
            `<span><strong>Key</strong> ${escapeHtml(m.keyLabel)}</span>` +
            `<span><strong>Meter</strong> ${escapeHtml(m.timeSig)}</span>` +
            `<span><strong>Tempo</strong> ${m.bpm} BPM</span>` +
            `<span><strong>Style</strong> ${escapeHtml(m.genre)} · Swing ${escapeHtml(m.swingLabel)}</span>` +
            `<span><strong>Keys</strong> ${escapeHtml(m.keysVoice)}</span>` +
          `</div>` +
        `</header>` +
        `<div class="ls-body">${sectionsHtml}</div>` +
        `<footer class="ls-doc-footer">` +
          `<span>Transistor Backing Studio</span>` +
          `<span>! = Stop-Time Break &nbsp;·&nbsp; ^ = 8th Anticipation</span>` +
        `</footer>` +
      `</article>`
    );
  }

  const LeadSheetAPI = {
    buildLeadSheetModel,
    renderLeadSheetHTML
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.LeadSheet = LeadSheetAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LeadSheetAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
