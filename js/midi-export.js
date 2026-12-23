(function (root) {
  'use strict';

  const PPQ = 480;

  // General MIDI Channel 10 (index 9) drum key map
  const DRUM_MIDI_MAP = {
    kick: 36,
    rim: 37,
    snare: 38,
    ghostSnare: 38,
    closedHat: 42,
    tomLow: 45,
    openHat: 46,
    tomMid: 47,
    crash: 49,
    tomHigh: 50,
    ride: 51,
    rideBell: 53
  };

  function encodeVarLen(value) {
    let v = Math.max(0, Math.round(Number(value) || 0));
    const bytes = [v & 0x7f];
    v >>>= 7;
    while (v > 0) {
      bytes.unshift((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    return bytes;
  }

  function stringToUtf8Bytes(str) {
    const s = String(str || '');
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(s));
    }
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Array.from(Buffer.from(s, 'utf8'));
    }
    const out = [];
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      out.push(code < 128 ? code : 0x3f);
    }
    return out;
  }

  function pushUint16BE(arr, v) {
    arr.push((v >>> 8) & 0xff, v & 0xff);
  }

  function pushUint32BE(arr, v) {
    arr.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  }

  function makeMetaEvent(metaType, payloadBytes) {
    return [0xff, metaType & 0xff, ...encodeVarLen(payloadBytes.length), ...payloadBytes];
  }

  function buildTrackChunk(events) {
    // Sort by tick, then order (meta/cc/pc=-1, noteOff=0, noteOn=1)
    const sorted = events.slice().sort((a, b) => {
      if (a.tick !== b.tick) return a.tick - b.tick;
      return (a.order || 0) - (b.order || 0);
    });

    const data = [];
    let lastTick = 0;
    for (const ev of sorted) {
      const tick = Math.max(lastTick, Math.round(ev.tick));
      const delta = tick - lastTick;
      data.push(...encodeVarLen(delta), ...ev.bytes);
      lastTick = tick;
    }

    // End of Track meta event
    data.push(0x00, 0xff, 0x2f, 0x00);

    const chunk = [0x4d, 0x54, 0x72, 0x6b]; // "MTrk"
    pushUint32BE(chunk, data.length);
    for (let i = 0; i < data.length; i++) chunk.push(data[i]);
    return chunk;
  }

  // Eliminate same-pitch overlaps so every NoteOn has a strictly paired NoteOff
  function notesToTrackEvents(rawNotes, channel) {
    const ch = channel & 0x0f;
    const byPitch = new Map();
    for (const n of rawNotes) {
      const pitch = Math.max(0, Math.min(127, Math.round(n.pitch)));
      const startTick = Math.max(0, Math.round(n.startTick));
      const endTick = Math.max(startTick + 10, Math.round(n.endTick));
      const vel = Math.max(1, Math.min(127, Math.round(n.velocity)));
      if (!byPitch.has(pitch)) byPitch.set(pitch, []);
      byPitch.get(pitch).push({ pitch, startTick, endTick, vel });
    }

    const events = [];
    for (const list of byPitch.values()) {
      list.sort((a, b) => a.startTick - b.startTick || a.endTick - b.endTick);
      for (let i = 0; i < list.length; i++) {
        const cur = list[i];
        if (i + 1 < list.length && cur.endTick > list[i + 1].startTick) {
          cur.endTick = Math.max(cur.startTick + 1, list[i + 1].startTick);
        }
        events.push({
          tick: cur.startTick,
          order: 1,
          bytes: [0x90 | ch, cur.pitch, cur.vel]
        });
        events.push({
          tick: cur.endTick,
          order: 0,
          bytes: [0x80 | ch, cur.pitch, 0]
        });
      }
    }
    return events;
  }

  function exportTimelineToMidiBytes(state, timeline) {
    const bpm = Math.max(40, Math.min(240, Number((state && state.bpm) || 108)));
    const beatsPerBar = (state && state.beatsPerBar) || (timeline && timeline.beatsPerBar) || 4;
    const is68 = beatsPerBar === 6;

    const ticksPerBeat = is68 ? PPQ / 2 : PPQ;
    const barTicks = beatsPerBar * ticksPerBeat;
    const usPerQuarter = Math.round((is68 ? 120000000 : 60000000) / bpm);

    const activeSections = (timeline && Array.isArray(timeline.activeSectionNames))
      ? timeline.activeSectionNames
      : ['main'];

    // Track 0: Conductor (name, time sig, tempo, section markers, chord text)
    const conductorEvents = [
      { tick: 0, order: -3, bytes: makeMetaEvent(0x03, stringToUtf8Bytes('Transistor Backing Studio')) },
      {
        tick: 0,
        order: -2,
        bytes: makeMetaEvent(0x58, [is68 ? 6 : beatsPerBar, is68 ? 3 : 2, 24, 8])
      },
      {
        tick: 0,
        order: -2,
        bytes: makeMetaEvent(0x51, [
          (usPerQuarter >>> 16) & 0xff,
          (usPerQuarter >>> 8) & 0xff,
          usPerQuarter & 0xff
        ])
      }
    ];

    const pianoNotes = [];
    const guitarNotes = [];
    const bassNotes = [];
    const drumNotes = [];

    let barOffsetTick = 0;
    const secLabels = { intro: 'Intro', main: 'Main', outro: 'Outro' };

    for (const secName of activeSections) {
      const bars = (timeline && timeline.sections && timeline.sections[secName]) || [];
      if (!bars.length) continue;

      if (secName === 'main' && bars[0] && bars[0].isMultiForm) {
        // Multi-section Song Form markers emitted per section transition below
      } else {
        conductorEvents.push({
          tick: barOffsetTick,
          order: -1,
          bytes: makeMetaEvent(0x06, stringToUtf8Bytes(secLabels[secName] || secName))
        });
      }

      for (let bIdx = 0; bIdx < bars.length; bIdx++) {
        const barOut = bars[bIdx];
        const barStartTick = barOffsetTick;

        if (secName === 'main' && barOut && barOut.isMultiForm && barOut.isFormSectionStart) {
          const formMarker = `Section ${barOut.formSectionId || 'A'} (Lv.${barOut.sectionComplexity || 3})`;
          conductorEvents.push({
            tick: barStartTick,
            order: -1,
            bytes: makeMetaEvent(0x06, stringToUtf8Bytes(formMarker))
          });
        }

        // Chord text meta markers on chord attacks
        const resolved = (barOut && barOut.resolvedBeats) || [];
        for (const rb of resolved) {
          if (rb && rb.isChordAttack && rb.chord && rb.chord.symbol) {
            conductorEvents.push({
              tick: barStartTick + rb.beat * ticksPerBeat,
              order: -1,
              bytes: makeMetaEvent(0x01, stringToUtf8Bytes(rb.chord.symbol))
            });
          }
        }

        // Piano (Ch 0)
        for (const ev of (barOut.piano || [])) {
          const st = barStartTick + ev.timeBeats * ticksPerBeat;
          const dur = Math.max(0.1, ev.durationBeats || 0.5) * ticksPerBeat;
          const vel = Math.max(16, Math.min(127, Math.round((ev.velocity || 0.6) * 112)));
          for (const midi of (ev.notes || [])) {
            pianoNotes.push({ pitch: midi, startTick: st, endTick: st + dur, velocity: vel });
          }
        }

        // Acoustic Guitar (Ch 1) with gentle strum stagger
        for (const ev of (barOut.guitar || [])) {
          const notes = ev.notes || [];
          if (!notes.length) continue;
          const st = barStartTick + ev.timeBeats * ticksPerBeat;
          const dur = Math.max(0.12, ev.durationBeats || 0.5) * ticksPerBeat;
          const vel = Math.max(16, Math.min(127, Math.round((ev.velocity || 0.6) * 110)));
          const stagger = (ev.articulation === 'strumDown' || ev.articulation === 'strumUp') ? 10 : 0;
          notes.forEach((midi, idx) => {
            const noteStart = st + idx * stagger;
            guitarNotes.push({ pitch: midi, startTick: noteStart, endTick: noteStart + dur, velocity: vel });
          });
        }

        // Electric Bass (Ch 2)
        for (const ev of (barOut.bass || [])) {
          const st = barStartTick + ev.timeBeats * ticksPerBeat;
          const dur = Math.max(0.12, ev.durationBeats || 0.5) * ticksPerBeat;
          const vel = Math.max(20, Math.min(127, Math.round((ev.velocity || 0.72) * 118)));
          for (const midi of (ev.notes || [])) {
            bassNotes.push({ pitch: midi, startTick: st, endTick: st + dur, velocity: vel });
          }
        }

        // Drums (Ch 9 / GM Channel 10)
        for (const ev of (barOut.drums || [])) {
          const pitch = DRUM_MIDI_MAP[ev.drumType];
          if (pitch === undefined) continue;
          const st = barStartTick + ev.timeBeats * ticksPerBeat;
          const vel = Math.max(18, Math.min(127, Math.round((ev.velocity || 0.7) * 120)));
          drumNotes.push({ pitch, startTick: st, endTick: st + 120, velocity: vel });
        }

        barOffsetTick += barTicks;
      }
    }

    const buildInstTrack = (name, channel, program, pan, notes) => {
      const ch = channel & 0x0f;
      const head = [
        { tick: 0, order: -3, bytes: makeMetaEvent(0x03, stringToUtf8Bytes(name)) },
        { tick: 0, order: -2, bytes: [0xb0 | ch, 7, 100] }, // Channel volume
        { tick: 0, order: -2, bytes: [0xb0 | ch, 10, pan] } // Pan
      ];
      if (program !== null && program !== undefined) {
        head.push({ tick: 0, order: -2, bytes: [0xc0 | ch, program & 0x7f] });
      }
      return buildTrackChunk(head.concat(notesToTrackEvents(notes, ch)));
    };

    const keysVoice = (state && state.keysVoice) || 'piano';
    const keysMeta = keysVoice === 'organ'
      ? { name: 'Hammond Organ', program: 16 }
      : (keysVoice === 'ep'
        ? { name: 'Rhodes Electric Piano', program: 4 }
        : { name: 'Piano', program: 0 });

    const tracks = [
      buildTrackChunk(conductorEvents),
      buildInstTrack(keysMeta.name, 0, keysMeta.program, 50, pianoNotes),
      buildInstTrack('Acoustic Guitar', 1, 25, 82, guitarNotes),
      buildInstTrack('Electric Bass', 2, 33, 64, bassNotes),
      buildInstTrack('Drums', 9, null, 64, drumNotes)
    ];

    const extraSoloNotes = (arguments[2] && Array.isArray(arguments[2].soloNotes)) ? arguments[2].soloNotes : null;
    if (extraSoloNotes && extraSoloNotes.length) {
      const soloInst = arguments[2] && arguments[2].soloInstrument;
      const isBass = soloInst === 'bass4' || soloInst === 'bass5';
      const soloMapped = extraSoloNotes.map((n) => {
        const st = Math.max(0, (n.startBeats || 0) * ticksPerBeat);
        const dur = Math.max(0.08, n.durationBeats || 0.25) * ticksPerBeat;
        const vel = Math.max(24, Math.min(127, Math.round(n.velocity || 96)));
        return { pitch: n.midi, startTick: st, endTick: st + dur, velocity: vel };
      });
      tracks.push(buildInstTrack(isBass ? 'Electric Bass Solo' : 'Electric Guitar Solo', 3, isBass ? 33 : 29, 64, soloMapped));
    }

    const bytes = [0x4d, 0x54, 0x68, 0x64]; // "MThd"
    pushUint32BE(bytes, 6);
    pushUint16BE(bytes, 1); // Format 1 (multi-track synchronous)
    pushUint16BE(bytes, tracks.length);
    pushUint16BE(bytes, PPQ);

    for (const trk of tracks) {
      for (let i = 0; i < trk.length; i++) bytes.push(trk[i]);
    }
    return new Uint8Array(bytes);
  }

  function exportSoloToMidiBytes(options) {
    const opts = options || {};
    const bpm = Math.max(40, Math.min(240, Number(opts.bpm) || 108));
    const beatsPerBar = Number(opts.beatsPerBar) || 4;
    const is68 = beatsPerBar === 6;
    const ticksPerBeat = is68 ? PPQ / 2 : PPQ;
    const usPerQuarter = Math.round((is68 ? 120000000 : 60000000) / bpm);
    const soloInst = opts.soloInstrument || opts.instrument || 'guitar';
    const isBass = soloInst === 'bass4' || soloInst === 'bass5';
    const defaultTrackName = isBass ? 'Electric Bass Solo' : 'Electric Guitar Solo';
    const gmProgram = isBass ? 33 : 29; // GM 33: Electric Bass (Finger), GM 29: Overdriven Guitar
    const title = String(opts.name || defaultTrackName);

    const conductorEvents = [
      { tick: 0, order: -3, bytes: makeMetaEvent(0x03, stringToUtf8Bytes(title)) },
      { tick: 0, order: -2, bytes: makeMetaEvent(0x58, [is68 ? 6 : beatsPerBar, is68 ? 3 : 2, 24, 8]) },
      {
        tick: 0,
        order: -2,
        bytes: makeMetaEvent(0x51, [
          (usPerQuarter >>> 16) & 0xff,
          (usPerQuarter >>> 8) & 0xff,
          usPerQuarter & 0xff
        ])
      }
    ];

    const soloMapped = (opts.soloNotes || []).map((n) => {
      const st = Math.max(0, (n.startBeats || 0) * ticksPerBeat);
      const dur = Math.max(0.08, n.durationBeats || 0.25) * ticksPerBeat;
      const vel = Math.max(24, Math.min(127, Math.round(n.velocity || 96)));
      return { pitch: n.midi, startTick: st, endTick: st + dur, velocity: vel };
    });

    const soloHead = [
      { tick: 0, order: -3, bytes: makeMetaEvent(0x03, stringToUtf8Bytes(defaultTrackName)) },
      { tick: 0, order: -2, bytes: [0xb0, 7, 108] },
      { tick: 0, order: -2, bytes: [0xb0, 10, 64] },
      { tick: 0, order: -2, bytes: [0xc0, gmProgram] }
    ];

    const tracks = [
      buildTrackChunk(conductorEvents),
      buildTrackChunk(soloHead.concat(notesToTrackEvents(soloMapped, 0)))
    ];

    const bytes = [0x4d, 0x54, 0x68, 0x64];
    pushUint32BE(bytes, 6);
    pushUint16BE(bytes, 1);
    pushUint16BE(bytes, tracks.length);
    pushUint16BE(bytes, PPQ);

    for (const trk of tracks) {
      for (let i = 0; i < trk.length; i++) bytes.push(trk[i]);
    }
    return new Uint8Array(bytes);
  }

  function buildMidiFilename(state) {
    const keyRoot = String((state && state.songKey && state.songKey.root) || 'C').replace('#', 's');
    const keyMode = (state && state.songKey && state.songKey.mode === 'minor') ? 'm' : '';
    const genre = (state && state.genre) || 'rock';
    const bpm = Math.round(Number((state && state.bpm) || 108));
    const meter = (state && state.beatsPerBar === 6) ? '6-8' : `${(state && state.beatsPerBar) || 4}-4`;
    return `transistor-backing-${keyRoot}${keyMode}-${genre}-${bpm}bpm-${meter}.mid`;
  }

  function readUint16BE(u8, pos) {
    return (u8[pos] << 8) | u8[pos + 1];
  }

  function readUint32BE(u8, pos) {
    return ((u8[pos] << 24) | (u8[pos + 1] << 16) | (u8[pos + 2] << 8) | u8[pos + 3]) >>> 0;
  }

  function decodeUtf8(slice) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder().decode(slice);
    }
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Buffer.from(slice).toString('utf8');
    }
    let out = '';
    for (let i = 0; i < slice.length; i++) out += String.fromCharCode(slice[i]);
    return out;
  }

  // Lightweight SMF parser used for verification and unit tests
  function parseMidiSummary(input) {
    const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
    const headerId = decodeUtf8(u8.subarray(0, 4));
    if (headerId !== 'MThd') throw new Error('Invalid MIDI header');
    const headerLen = readUint32BE(u8, 4);
    const format = readUint16BE(u8, 8);
    const numTracks = readUint16BE(u8, 10);
    const ppq = readUint16BE(u8, 12);

    const trackNames = [];
    const chordMarkers = [];
    const sectionMarkers = [];
    let timeSignature = null;
    let usPerQuarter = null;
    let noteOnCount = 0;
    let noteOffCount = 0;
    let drumNoteCount = 0;

    let pos = 8 + headerLen;
    for (let t = 0; t < numTracks && pos + 8 <= u8.length; t++) {
      const chunkId = decodeUtf8(u8.subarray(pos, pos + 4));
      if (chunkId !== 'MTrk') throw new Error(`Invalid MTrk chunk at offset ${pos}`);
      const trkLen = readUint32BE(u8, pos + 4);
      const end = pos + 8 + trkLen;
      let p = pos + 8;

      while (p < end) {
        // Variable length delta
        let delta = 0;
        let b;
        do {
          b = u8[p++];
          delta = (delta << 7) | (b & 0x7f);
        } while (b & 0x80 && p < end);
        void delta;

        const status = u8[p++];
        if (status === 0xff) {
          const metaType = u8[p++];
          let len = 0;
          let lb;
          do {
            lb = u8[p++];
            len = (len << 7) | (lb & 0x7f);
          } while (lb & 0x80 && p < end);
          const payload = u8.subarray(p, p + len);
          p += len;
          if (metaType === 0x03) trackNames.push(decodeUtf8(payload));
          else if (metaType === 0x01) chordMarkers.push(decodeUtf8(payload));
          else if (metaType === 0x06) sectionMarkers.push(decodeUtf8(payload));
          else if (metaType === 0x58 && payload.length >= 2) {
            timeSignature = `${payload[0]}/${Math.pow(2, payload[1])}`;
          } else if (metaType === 0x51 && payload.length >= 3) {
            usPerQuarter = (payload[0] << 16) | (payload[1] << 8) | payload[2];
          }
        } else {
          const type = status & 0xf0;
          const ch = status & 0x0f;
          if (type === 0x90) {
            p++; // pitch
            const vel = u8[p++];
            if (vel > 0) {
              noteOnCount++;
              if (ch === 9) drumNoteCount++;
            } else {
              noteOffCount++;
            }
          } else if (type === 0x80) {
            p += 2;
            noteOffCount++;
          } else if (type === 0xc0 || type === 0xd0) {
            p += 1;
          } else if (type === 0xa0 || type === 0xb0 || type === 0xe0) {
            p += 2;
          }
        }
      }
      pos = end;
    }

    return {
      format,
      numTracks,
      ppq,
      trackNames,
      timeSignature,
      usPerQuarter,
      noteOnCount,
      noteOffCount,
      drumNoteCount,
      chordMarkers,
      sectionMarkers
    };
  }

  const MidiExportAPI = {
    PPQ,
    DRUM_MIDI_MAP,
    encodeVarLen,
    exportTimelineToMidiBytes,
    exportSoloToMidiBytes,
    buildMidiFilename,
    parseMidiSummary
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.MidiExport = MidiExportAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MidiExportAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
