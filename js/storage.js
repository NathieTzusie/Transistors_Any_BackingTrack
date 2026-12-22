(function (root) {
  'use strict';

  const STORAGE_KEY = 'transistor_backing_studio_saved_v1';

  function cloneJson(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function sanitizeBars(bars, beatsPerBar) {
    const bpb = (beatsPerBar === 3 || beatsPerBar === 6) ? beatsPerBar : 4;
    if (!Array.isArray(bars)) return [];
    return bars.map((bar) => {
      const raw = bar && Array.isArray(bar.beats) ? bar.beats.slice(0, bpb) : [];
      while (raw.length < bpb) raw.push('NC');
      return { beats: raw.map((t) => (typeof t === 'string' && t.trim() ? t.trim() : 'NC')) };
    });
  }

  function normalizeEntry(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    const rawBpb = Number(raw.beatsPerBar);
    const beatsPerBar = (rawBpb === 3 || rawBpb === 6) ? rawBpb : 4;
    const mainBars = sanitizeBars(raw.sections && raw.sections.main, beatsPerBar).slice(0, 16);
    if (!mainBars.length && !raw.dsl) return null;

    const introBarsList = sanitizeBars(raw.sections && raw.sections.intro, beatsPerBar).slice(0, 4);
    const outroBarsList = sanitizeBars(raw.sections && raw.sections.outro, beatsPerBar).slice(0, 4);

    const id = typeof raw.id === 'string' && raw.id.startsWith('user-')
      ? raw.id
      : (fallbackId || `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

    const name = String(raw.name || '').trim() || '未命名伴奏进行';
    const bpm = Math.max(40, Math.min(240, Math.round(Number(raw.bpm) || 100)));
    const genre = ['rock', 'blues', 'funk', 'jazz', 'ballad', 'metal', 'neosoul'].includes(raw.genre) ? raw.genre : 'rock';
    const keysVoice = ['piano', 'ep', 'organ'].includes(raw.keysVoice) ? raw.keysVoice : 'piano';
    const swingAmount = (raw.swingAmount === 'auto' || raw.swingAmount === undefined || raw.swingAmount === null || raw.swingAmount === '')
      ? 'auto'
      : Math.max(0, Math.min(100, Math.round(Number(raw.swingAmount) || 0)));
    const dynamics = ['soft', 'natural', 'punchy', 'backbeat', 'offbeat'].includes(raw.dynamics) ? raw.dynamics : 'natural';
    const complexity = Math.max(1, Math.min(5, Math.round(Number(raw.complexity) || 3)));
    const songKey = {
      root: (raw.songKey && raw.songKey.root) || 'C',
      mode: (raw.songKey && raw.songKey.mode === 'minor') ? 'minor' : 'major'
    };

    return {
      id,
      name,
      isUserSaved: true,
      updatedAt: raw.updatedAt || new Date().toISOString(),
      bpm,
      beatsPerBar,
      genre,
      keysVoice,
      swingAmount,
      dynamics,
      complexity,
      songKey,
      introEnabled: Boolean(raw.introEnabled),
      introBars: [1, 2, 4].includes(Number(raw.introBars)) ? Number(raw.introBars) : (introBarsList.length || 2),
      outroEnabled: Boolean(raw.outroEnabled),
      outroBars: [1, 2, 4].includes(Number(raw.outroBars)) ? Number(raw.outroBars) : (outroBarsList.length || 2),
      sections: {
        intro: introBarsList,
        main: mainBars,
        outro: outroBarsList
      },
      dsl: typeof raw.dsl === 'string' ? raw.dsl : '',
      songForm: raw.songForm && typeof raw.songForm === 'object' ? cloneJson(raw.songForm) : null,
      mixer: raw.mixer && typeof raw.mixer === 'object' ? cloneJson(raw.mixer) : null
    };
  }

  function suggestName(state) {
    const rootName = (state && state.songKey && state.songKey.root) || 'C';
    const modeLabel = (state && state.songKey && state.songKey.mode === 'minor') ? '小调' : '大调';
    const main = (state && state.sections && state.sections.main) || [];
    const distinct = [];
    for (const bar of main) {
      for (const tok of (bar.beats || [])) {
        if (tok && tok !== 'NC' && tok !== 'hold' && !distinct.includes(tok)) {
          distinct.push(tok);
          if (distinct.length >= 4) break;
        }
      }
      if (distinct.length >= 4) break;
    }
    const chordSummary = distinct.length ? ` (${distinct.join('-')})` : '';
    return `${rootName}${modeLabel} · ${main.length || 4}小节${chordSummary}`;
  }

  function createStorage(backend) {
    const store = backend || (typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null);

    function readRawList() {
      if (!store) return [];
      try {
        const text = store.getItem(STORAGE_KEY);
        if (!text) return [];
        const parsed = JSON.parse(text);
        if (!Array.isArray(parsed)) return [];
        return parsed.map((item) => normalizeEntry(item, item && item.id)).filter(Boolean);
      } catch (_) {
        return [];
      }
    }

    function writeRawList(items) {
      if (!store) return false;
      try {
        store.setItem(STORAGE_KEY, JSON.stringify(items));
        return true;
      } catch (_) {
        return false;
      }
    }

    function list() {
      return readRawList().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    }

    function get(id) {
      return readRawList().find((item) => item.id === id) || null;
    }

    function save(entry) {
      const normalized = normalizeEntry(
        Object.assign({}, entry, { updatedAt: new Date().toISOString() }),
        entry && entry.id
      );
      if (!normalized) return null;

      const items = readRawList();
      const idx = items.findIndex((x) => x.id === normalized.id);
      if (idx >= 0) {
        items[idx] = normalized;
      } else {
        items.unshift(normalized);
      }
      writeRawList(items);
      return normalized;
    }

    function remove(id) {
      const items = readRawList();
      const next = items.filter((x) => x.id !== id);
      if (next.length === items.length) return false;
      writeRawList(next);
      return true;
    }

    function exportJson() {
      return JSON.stringify({
        app: 'Transistor Backing Studio',
        version: 1,
        exportedAt: new Date().toISOString(),
        items: list()
      }, null, 2);
    }

    function importJson(jsonText) {
      try {
        const parsed = JSON.parse(String(jsonText || ''));
        const candidates = Array.isArray(parsed)
          ? parsed
          : (parsed && Array.isArray(parsed.items) ? parsed.items : (parsed && typeof parsed === 'object' ? [parsed] : []));

        if (!candidates.length) {
          return { ok: false, importedCount: 0, error: '文件中未找到有效的和弦进行数据' };
        }

        const existing = readRawList();
        const existingIds = new Set(existing.map((x) => x.id));
        let importedCount = 0;

        for (const raw of candidates) {
          let candidateId = raw && typeof raw.id === 'string' && raw.id.startsWith('user-') ? raw.id : null;
          if (!candidateId || existingIds.has(candidateId)) {
            candidateId = `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          }
          const norm = normalizeEntry(Object.assign({}, raw, { id: candidateId }), candidateId);
          if (norm) {
            existing.unshift(norm);
            existingIds.add(norm.id);
            importedCount++;
          }
        }

        if (!importedCount) {
          return { ok: false, importedCount: 0, error: '没有可导入的有效和弦进行' };
        }

        writeRawList(existing);
        return { ok: true, importedCount, error: null };
      } catch (err) {
        return { ok: false, importedCount: 0, error: 'JSON 格式无效：' + (err && err.message ? err.message : '解析失败') };
      }
    }

    return {
      list,
      get,
      save,
      remove,
      exportJson,
      importJson
    };
  }

  function utf8ToBase64Url(str) {
    let b64;
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      b64 = Buffer.from(str, 'utf8').toString('base64');
    } else {
      const bytes = new TextEncoder().encode(str);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      b64 = btoa(bin);
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToUtf8(b64url) {
    let b64 = String(b64url || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Buffer.from(b64, 'base64').toString('utf8');
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function getChordsApi(chordsApi) {
    if (chordsApi) return chordsApi;
    if (root.BackingTrack && root.BackingTrack.Chords) return root.BackingTrack.Chords;
    if (typeof require === 'function') return require('./chords.js');
    return null;
  }

  function getSongFormApi() {
    if (root.BackingTrack && root.BackingTrack.SongForm) return root.BackingTrack.SongForm;
    if (typeof require === 'function') {
      try { return require('./song-form.js'); } catch (_) { return null; }
    }
    return null;
  }

  function encodeShareHash(state, chordsApi) {
    const Chords = getChordsApi(chordsApi);
    const SongForm = getSongFormApi();
    if (!state || !Chords) return '#share=';
    const rawBpb = Number(state.beatsPerBar);
    const dslText = (SongForm && state.songForm && SongForm.isMultiForm(state.songForm))
      ? SongForm.serializeSongFormDSL(state, Chords)
      : Chords.serializeTrackToDSL(state);
    const payload = {
      v: 1,
      n: String(state.customTitle || '').slice(0, 60),
      b: Math.max(40, Math.min(240, Math.round(Number(state.bpm) || 108))),
      t: (rawBpb === 3 || rawBpb === 6) ? rawBpb : 4,
      g: ['rock', 'blues', 'funk', 'jazz', 'ballad', 'metal', 'neosoul'].includes(state.genre) ? state.genre : 'rock',
      c: Math.max(1, Math.min(5, Math.round(Number(state.complexity) || 3))),
      kr: (state.songKey && state.songKey.root) || 'C',
      km: (state.songKey && state.songKey.mode === 'minor') ? 'm' : 'M',
      ie: state.introEnabled ? 1 : 0,
      ib: [1, 2, 4].includes(Number(state.introBars)) ? Number(state.introBars) : 2,
      oe: state.outroEnabled ? 1 : 0,
      ob: [1, 2, 4].includes(Number(state.outroBars)) ? Number(state.outroBars) : 2,
      d: dslText
    };
    if (state.keysVoice && state.keysVoice !== 'piano') {
      payload.kv = ['ep', 'organ'].includes(state.keysVoice) ? state.keysVoice : 'piano';
    }
    if (state.swingAmount !== undefined && state.swingAmount !== null && state.swingAmount !== 'auto' && state.swingAmount !== '') {
      payload.sw = Math.max(0, Math.min(100, Math.round(Number(state.swingAmount) || 0)));
    }
    if (state.dynamics && state.dynamics !== 'natural' && ['soft', 'punchy', 'backbeat', 'offbeat'].includes(state.dynamics)) {
      payload.dn = state.dynamics;
    }
    if (SongForm && state.songForm && SongForm.isMultiForm(state.songForm)) {
      const compactSf = SongForm.toCompactShareObject(state.songForm, payload.t, Chords);
      if (compactSf) payload.sf = compactSf;
    }
    return '#share=' + utf8ToBase64Url(JSON.stringify(payload));
  }

  function decodeShareHash(hashOrUrl, chordsApi) {
    if (!hashOrUrl || typeof hashOrUrl !== 'string') return null;
    const match = hashOrUrl.match(/(?:^|[#&?])share=([^&#]+)/);
    if (!match) return null;

    const Chords = getChordsApi(chordsApi);
    const SongForm = getSongFormApi();
    if (!Chords) return { ok: false, error: '和弦转译模块未就绪' };

    try {
      const jsonText = base64UrlToUtf8(match[1]);
      const obj = JSON.parse(jsonText);
      if (!obj || typeof obj !== 'object' || typeof obj.d !== 'string') {
        return { ok: false, error: '分享链接数据不完整或版本不受支持' };
      }

      const rawRoot = typeof obj.kr === 'string' && obj.kr.trim() ? obj.kr.trim() : 'C';
      const validRoot = Chords.parseNoteName(rawRoot) >= 0 ? rawRoot : 'C';
      const songKey = {
        root: validRoot,
        mode: obj.km === 'm' ? 'minor' : 'major'
      };
      const rawBpb = Number(obj.t);
      const beatsPerBar = (rawBpb === 3 || rawBpb === 6) ? rawBpb : 4;
      const complexity = Math.max(1, Math.min(5, Math.round(Number(obj.c) || 3)));

      let songForm = null;
      let transpiled = null;

      if (SongForm && obj.sf) {
        songForm = SongForm.fromCompactShareObject(obj.sf, songKey, beatsPerBar, complexity, Chords);
      }

      if (songForm) {
        const edgeParsed = SongForm.parseSongFormDSL(obj.d, {
          beatsPerBar,
          songKey,
          complexity,
          existingSongForm: songForm
        }, Chords);
        const expanded = SongForm.expandMainSpecs({ songForm, beatsPerBar, complexity });
        transpiled = {
          ok: true,
          errors: [],
          warnings: [],
          sections: {
            intro: (edgeParsed && edgeParsed.sections && edgeParsed.sections.intro) || [],
            main: expanded.map((s) => s.bar),
            outro: (edgeParsed && edgeParsed.sections && edgeParsed.sections.outro) || []
          },
          mainBars: expanded.length
        };
      } else if (SongForm && typeof SongForm.parseSongFormDSL === 'function') {
        const parsedForm = SongForm.parseSongFormDSL(obj.d, {
          beatsPerBar,
          songKey,
          complexity
        }, Chords);
        if (!parsedForm || !parsedForm.ok) {
          return {
            ok: false,
            error: (parsedForm && parsedForm.errors && parsedForm.errors[0]) || '分享链接中的和弦语法无效'
          };
        }
        transpiled = parsedForm;
        if (parsedForm.isMultiForm && parsedForm.songForm) {
          songForm = parsedForm.songForm;
        }
      } else {
        transpiled = Chords.transpileProgression(obj.d, {
          beatsPerBar,
          defaultMainBars: 4,
          maxMainBars: 16,
          songKey
        });
        if (!transpiled || !transpiled.ok) {
          return {
            ok: false,
            error: (transpiled && transpiled.errors && transpiled.errors[0]) || '分享链接中的和弦语法无效'
          };
        }
      }

      const introBars = [1, 2, 4].includes(Number(obj.ib)) ? Number(obj.ib) : 2;
      const outroBars = [1, 2, 4].includes(Number(obj.ob)) ? Number(obj.ob) : 2;
      const keysVoice = ['piano', 'ep', 'organ'].includes(obj.kv) ? obj.kv : 'piano';
      const swingAmount = (obj.sw === undefined || obj.sw === null || obj.sw === 'auto' || obj.sw === '')
        ? 'auto'
        : Math.max(0, Math.min(100, Math.round(Number(obj.sw) || 0)));
      const dynamics = ['soft', 'natural', 'punchy', 'backbeat', 'offbeat'].includes(obj.dn) ? obj.dn : 'natural';

      return {
        ok: true,
        data: {
          name: typeof obj.n === 'string' ? obj.n.trim().slice(0, 60) : '',
          bpm: Math.max(40, Math.min(240, Math.round(Number(obj.b) || 108))),
          beatsPerBar,
          genre: ['rock', 'blues', 'funk', 'jazz', 'ballad', 'metal', 'neosoul'].includes(obj.g) ? obj.g : 'rock',
          keysVoice,
          swingAmount,
          dynamics,
          complexity,
          songKey,
          introEnabled: Boolean(obj.ie),
          introBars,
          outroEnabled: Boolean(obj.oe),
          outroBars,
          dsl: obj.d,
          songForm,
          transpiled
        }
      };
    } catch (err) {
      return {
        ok: false,
        error: '无法解析分享链接：' + (err && err.message ? err.message : '编码损坏')
      };
    }
  }

  const StorageAPI = {
    STORAGE_KEY,
    createStorage,
    suggestName,
    normalizeEntry,
    encodeShareHash,
    decodeShareHash
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Storage = StorageAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = StorageAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
