(function (root) {
  'use strict';

  const STORAGE_KEY = 'transistor_backing_studio_saved_v1';

  function cloneJson(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function sanitizeBars(bars, beatsPerBar) {
    const bpb = beatsPerBar === 3 ? 3 : 4;
    if (!Array.isArray(bars)) return [];
    return bars.map((bar) => {
      const raw = bar && Array.isArray(bar.beats) ? bar.beats.slice(0, bpb) : [];
      while (raw.length < bpb) raw.push('NC');
      return { beats: raw.map((t) => (typeof t === 'string' && t.trim() ? t.trim() : 'NC')) };
    });
  }

  function normalizeEntry(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    const beatsPerBar = raw.beatsPerBar === 3 ? 3 : 4;
    const mainBars = sanitizeBars(raw.sections && raw.sections.main, beatsPerBar).slice(0, 16);
    if (!mainBars.length && !raw.dsl) return null;

    const introBarsList = sanitizeBars(raw.sections && raw.sections.intro, beatsPerBar).slice(0, 4);
    const outroBarsList = sanitizeBars(raw.sections && raw.sections.outro, beatsPerBar).slice(0, 4);

    const id = typeof raw.id === 'string' && raw.id.startsWith('user-')
      ? raw.id
      : (fallbackId || `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

    const name = String(raw.name || '').trim() || '未命名伴奏进行';
    const bpm = Math.max(40, Math.min(240, Math.round(Number(raw.bpm) || 100)));
    const genre = ['rock', 'blues', 'funk', 'jazz', 'ballad'].includes(raw.genre) ? raw.genre : 'rock';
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

  const StorageAPI = {
    STORAGE_KEY,
    createStorage,
    suggestName,
    normalizeEntry
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Storage = StorageAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = StorageAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
