(function (root) {
  'use strict';

  const AudioEngine = root.BackingTrack ? root.BackingTrack.AudioEngine : require('./audio-engine.js');
  const GuitarRig = root.BackingTrack ? root.BackingTrack.GuitarRig : require('./guitar-rig.js');

  function formatTakeTimestamp(date) {
    const d = date instanceof Date ? date : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }

  function concatFloat32Chunks(chunks, maxFrames) {
    if (!Array.isArray(chunks) || !chunks.length) return new Float32Array(0);
    let total = 0;
    for (const c of chunks) total += c ? c.length : 0;
    if (typeof maxFrames === 'number' && maxFrames >= 0) {
      total = Math.min(total, maxFrames);
    }
    const out = new Float32Array(total);
    let offset = 0;
    for (const c of chunks) {
      if (!c || offset >= total) break;
      const remain = total - offset;
      if (c.length <= remain) {
        out.set(c, offset);
        offset += c.length;
      } else {
        out.set(c.subarray(0, remain), offset);
        offset += remain;
      }
    }
    return out;
  }

  function mixBackingAndGuitarChannels(backingL, backingR, wetL, wetR, gains) {
    const g = gains || {};
    const bGain = g.backing !== undefined ? Number(g.backing) : 0.85;
    const wGain = g.guitar !== undefined ? Number(g.guitar) : 0.9;
    const len = Math.max(
      backingL ? backingL.length : 0,
      wetL ? wetL.length : 0
    );
    const outL = new Float32Array(len);
    const outR = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const bl = backingL && i < backingL.length ? backingL[i] : 0;
      const br = backingR && i < backingR.length ? backingR[i] : bl;
      const wl = wetL && i < wetL.length ? wetL[i] : 0;
      const wr = wetR && i < wetR.length ? wetR[i] : wl;
      const sumL = bl * bGain + wl * wGain;
      const sumR = br * bGain + wr * wGain;
      outL[i] = Math.abs(sumL) > 0.95 ? Math.tanh(sumL) : sumL;
      outR[i] = Math.abs(sumR) > 0.95 ? Math.tanh(sumR) : sumR;
    }
    return [outL, outR];
  }

  const TAP_WORKLET_CODE = `
    class TakeTapProcessor extends AudioWorkletProcessor {
      constructor() {
        super();
        this._recording = false;
        this._takeId = 0;
        this._batchSize = 2048;
        this._writeIdx = 0;
        this._allocBuffers();
        this.port.onmessage = (ev) => {
          const msg = ev.data || {};
          if (msg.type === 'start') {
            this._recording = true;
            this._takeId = msg.takeId || 0;
            this._writeIdx = 0;
            this._allocBuffers();
          } else if (msg.type === 'stop') {
            if (this._recording && this._writeIdx > 0) {
              this._flush(this._writeIdx);
            }
            this._recording = false;
            this._takeId = 0;
            this._writeIdx = 0;
          } else if (msg.type === 'clear') {
            this._recording = false;
            this._takeId = 0;
            this._writeIdx = 0;
          }
        };
      }
      _allocBuffers() {
        const n = this._batchSize;
        this._di = new Float32Array(n);
        this._bkL = new Float32Array(n);
        this._bkR = new Float32Array(n);
        this._wtL = new Float32Array(n);
        this._wtR = new Float32Array(n);
      }
      _flush(len) {
        const di = len === this._batchSize ? this._di : this._di.slice(0, len);
        const bkL = len === this._batchSize ? this._bkL : this._bkL.slice(0, len);
        const bkR = len === this._batchSize ? this._bkR : this._bkR.slice(0, len);
        const wtL = len === this._batchSize ? this._wtL : this._wtL.slice(0, len);
        const wtR = len === this._batchSize ? this._wtR : this._wtR.slice(0, len);
        this.port.postMessage(
          { takeId: this._takeId, di, bkL, bkR, wtL, wtR },
          [di.buffer, bkL.buffer, bkR.buffer, wtL.buffer, wtR.buffer]
        );
        this._writeIdx = 0;
        this._allocBuffers();
      }
      process(inputs) {
        if (!this._recording) return true;
        const diIn = inputs[0];
        const bkIn = inputs[1];
        const wtIn = inputs[2];
        const srcDi = (diIn && diIn[0]) ? diIn[0] : null;
        const srcBkL = (bkIn && bkIn[0]) ? bkIn[0] : null;
        const srcBkR = (bkIn && bkIn[1]) ? bkIn[1] : srcBkL;
        const srcWtL = (wtIn && wtIn[0]) ? wtIn[0] : null;
        const srcWtR = (wtIn && wtIn[1]) ? wtIn[1] : srcWtL;
        const frames = (srcDi && srcDi.length) || (srcBkL && srcBkL.length) || (srcWtL && srcWtL.length) || 128;

        let srcOff = 0;
        while (srcOff < frames) {
          const space = this._batchSize - this._writeIdx;
          const copyLen = Math.min(space, frames - srcOff);
          const dstOff = this._writeIdx;
          if (srcDi) this._di.set(srcDi.subarray(srcOff, srcOff + copyLen), dstOff);
          else this._di.fill(0, dstOff, dstOff + copyLen);
          if (srcBkL) this._bkL.set(srcBkL.subarray(srcOff, srcOff + copyLen), dstOff);
          else this._bkL.fill(0, dstOff, dstOff + copyLen);
          if (srcBkR) this._bkR.set(srcBkR.subarray(srcOff, srcOff + copyLen), dstOff);
          else this._bkR.fill(0, dstOff, dstOff + copyLen);
          if (srcWtL) this._wtL.set(srcWtL.subarray(srcOff, srcOff + copyLen), dstOff);
          else this._wtL.fill(0, dstOff, dstOff + copyLen);
          if (srcWtR) this._wtR.set(srcWtR.subarray(srcOff, srcOff + copyLen), dstOff);
          else this._wtR.fill(0, dstOff, dstOff + copyLen);

          this._writeIdx += copyLen;
          srcOff += copyLen;
          if (this._writeIdx >= this._batchSize) {
            this._flush(this._batchSize);
          }
        }
        return true;
      }
    }
    registerProcessor('tbs-take-tap-processor', TakeTapProcessor);
  `;

  function createRecorder(engine, rig) {
    let status = 'idle'; // 'idle' | 'recording' | 'reamping'
    let lastTake = null;

    // Persistent tap graph per AudioContext (avoid tearing down / recreating AudioWorkletNode on iOS WebKit)
    const tapWorkletRegistered = new WeakSet();
    let tapCtx = null;
    let tapNode = null;
    let tapZeroGain = null;
    let tapIsWorklet = false;

    let currentTakeId = 0;
    let activeTakeId = 0;
    let recChunks = null;
    let recStartTime = 0;

    // Active Re-amp playback nodes
    let reampBackingSrc = null;
    let reampDiSrc = null;

    async function ensureTapProcessor(ctx) {
      if (tapWorkletRegistered.has(ctx)) return true;
      if (!ctx.audioWorklet || typeof Blob === 'undefined' || typeof URL === 'undefined') {
        return false;
      }
      try {
        const blob = new Blob([TAP_WORKLET_CODE], { type: 'application/javascript' });
        const url = URL.createObjectURL(blob);
        try {
          await ctx.audioWorklet.addModule(url);
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 5000);
        }
        tapWorkletRegistered.add(ctx);
        return true;
      } catch (_) {
        return false;
      }
    }

    async function ensurePersistentTapNode(ctx) {
      if (tapNode && tapCtx === ctx) return;
      // Clean up any node from a previous AudioContext
      if (tapNode) {
        try { tapNode.disconnect(); } catch (_) {}
        tapNode = null;
      }
      if (tapZeroGain) {
        try { tapZeroGain.disconnect(); } catch (_) {}
        tapZeroGain = null;
      }
      tapCtx = ctx;

      const dryTap = rig.getDryTapNode();
      const masterTap = engine.getMasterNode();
      const wetTap = rig.getWetOutputNode();

      const hasWorklet = await ensureTapProcessor(ctx);
      tapZeroGain = ctx.createGain();
      tapZeroGain.gain.value = 0;
      tapZeroGain.connect(ctx.destination);

      if (hasWorklet && globalThis.AudioWorkletNode) {
        tapNode = new globalThis.AudioWorkletNode(ctx, 'tbs-take-tap-processor', {
          numberOfInputs: 3,
          numberOfOutputs: 1,
          outputChannelCount: [1]
        });
        tapIsWorklet = true;
        tapNode.port.onmessage = (ev) => {
          const d = ev.data;
          if (!d || status !== 'recording' || !recChunks || d.takeId !== activeTakeId) return;
          recChunks.di.push(d.di);
          recChunks.bkL.push(d.bkL);
          recChunks.bkR.push(d.bkR);
          recChunks.wtL.push(d.wtL);
          recChunks.wtR.push(d.wtR);
        };
        if (dryTap) dryTap.connect(tapNode, 0, 0);
        if (masterTap) masterTap.connect(tapNode, 0, 1);
        if (wetTap) wetTap.connect(tapNode, 0, 2);
        tapNode.connect(tapZeroGain);
      } else {
        // Fallback: mono ScriptProcessor capturing Dry DI via mixer
        const sp = ctx.createScriptProcessor(2048, 1, 1);
        tapIsWorklet = false;
        sp.onaudioprocess = (ev) => {
          if (status !== 'recording' || !recChunks || !activeTakeId) return;
          recChunks.di.push(ev.inputBuffer.getChannelData(0).slice());
        };
        if (dryTap) dryTap.connect(sp);
        sp.connect(tapZeroGain);
        tapNode = sp;
      }
    }

    function makeAudioBufferFromMono(ctx, data, sr) {
      const buf = ctx.createBuffer(1, Math.max(1, data.length), sr);
      buf.getChannelData(0).set(data);
      return buf;
    }

    function makeAudioBufferFromStereo(ctx, left, right, sr) {
      const len = Math.max(1, left.length, right.length);
      const buf = ctx.createBuffer(2, len, sr);
      buf.getChannelData(0).set(left);
      buf.getChannelData(1).set(right);
      return buf;
    }

    let recMeta = null;

    function extractBarChordsFromState(state) {
      if (!state || !state.sections) return [];
      const out = [];
      const appendBars = (arr) => {
        (arr || []).forEach((bar) => {
          const beats = (bar && Array.isArray(bar.beats)) ? bar.beats.slice() : [];
          let cur = '';
          const resolved = beats.map((tok) => {
            if (!tok || tok === 'hold') return cur;
            if (tok === 'NC') { cur = ''; return ''; }
            cur = tok;
            return tok;
          });
          out.push(resolved);
        });
      };
      if (state.introEnabled && state.sections.intro && state.sections.intro.length) {
        appendBars(state.sections.intro);
      }
      appendBars(state.sections.main);
      return out;
    }

    async function startTake(state) {
      if (status === 'recording') return getInfo();
      stopReamp();

      const ctx = engine.getContext();
      await rig.ensureInitialized();
      if (ctx.state === 'suspended') await ctx.resume();

      await ensurePersistentTapNode(ctx);

      // Always start a completely fresh take buffer & unique takeId
      currentTakeId += 1;
      activeTakeId = currentTakeId;
      recChunks = { di: [], bkL: [], bkR: [], wtL: [], wtR: [] };
      recMeta = {
        bpm: (state && state.bpm) || 108,
        beatsPerBar: (state && state.beatsPerBar) || 4,
        songKey: state && state.songKey ? Object.assign({}, state.songKey) : { root: 'A', mode: 'minor' },
        barChords: extractBarChordsFromState(state)
      };

      // Always restart backing track cleanly from the start for a new Take
      if (engine.isPlaying()) {
        engine.stop(true);
      }

      status = 'recording';
      recStartTime = ctx.currentTime;
      if (tapNode && tapIsWorklet && tapNode.port) {
        tapNode.port.postMessage({ type: 'start', takeId: activeTakeId });
      }

      engine.play();
      // If no live USB interface is attached, inject a key-matched Demo DI phrase into dry bus
      if (!rig.isInputConnected()) {
        const demoBuf = rig.createDemoDiAudioBuffer(state && state.songKey, state && state.bpm);
        rig.injectDemoDiToDryBus(demoBuf, true);
      }

      return getInfo();
    }

    function stopTake() {
      if (status !== 'recording') return lastTake;
      const ctx = engine.getContext();
      status = 'idle';
      activeTakeId = 0;
      rig.stopDemoInjection();
      if (tapNode && tapIsWorklet && tapNode.port) {
        try { tapNode.port.postMessage({ type: 'stop' }); } catch (_) {}
      }
      if (engine.isPlaying()) {
        engine.stop();
      }

      const sr = ctx.sampleRate;
      const chunks = recChunks || { di: [], bkL: [], bkR: [], wtL: [], wtR: [] };
      const diChannel = concatFloat32Chunks(chunks.di);
      const backingL = concatFloat32Chunks(chunks.bkL);
      const backingR = concatFloat32Chunks(chunks.bkR);
      const wetL = concatFloat32Chunks(chunks.wtL);
      const wetR = concatFloat32Chunks(chunks.wtR);
      const durationSec = diChannel.length > 0 ? (diChannel.length / sr) : Math.max(0.1, ctx.currentTime - recStartTime);
      const meta = recMeta || { bpm: 108, beatsPerBar: 4, songKey: { root: 'A', mode: 'minor' }, barChords: [] };

      lastTake = {
        diChannel,
        backingL,
        backingR,
        wetL,
        wetR,
        diBuffer: makeAudioBufferFromMono(ctx, diChannel, sr),
        backingBuffer: backingL.length ? makeAudioBufferFromStereo(ctx, backingL, backingR, sr) : null,
        sampleRate: sr,
        durationSec,
        bpm: meta.bpm,
        beatsPerBar: meta.beatsPerBar,
        songKey: meta.songKey,
        barChords: meta.barChords,
        recordedAt: new Date(),
        label: rig.isInputConnected() ? '声卡跟录 Take' : '示例 DI 跟录'
      };
      recChunks = null;
      return lastTake;
    }

    function clearTake() {
      const wasRecording = status === 'recording';
      stopReamp();
      activeTakeId = 0;
      if (tapNode && tapIsWorklet && tapNode.port) {
        try { tapNode.port.postMessage({ type: 'clear' }); } catch (_) {}
      }
      if (wasRecording) {
        status = 'idle';
        rig.stopDemoInjection();
        if (engine.isPlaying()) {
          engine.stop();
        }
      }
      recChunks = null;
      lastTake = null;
      return getInfo();
    }

    async function loadDemoTake(state, onEnded) {
      stopReamp();
      if (status === 'recording') stopTake();
      const ctx = engine.getContext();
      await rig.ensureInitialized();
      if (ctx.state === 'suspended') await ctx.resume();

      const instMode = (state && state.instrumentMode) || 'guitar';
      const isBass = instMode === 'bass4' || instMode === 'bass5';
      const diSamples = (isBass && typeof GuitarRig.synthesizeDemoBassDiSamples === 'function')
        ? GuitarRig.synthesizeDemoBassDiSamples(ctx.sampleRate, {
            songKey: state && state.songKey,
            bpm: state && state.bpm,
            instrument: instMode
          })
        : GuitarRig.synthesizeDemoDiSamples(ctx.sampleRate, {
            songKey: state && state.songKey,
            bpm: state && state.bpm
          });
      const diBuffer = makeAudioBufferFromMono(ctx, diSamples, ctx.sampleRate);
      lastTake = {
        diChannel: diSamples,
        backingL: new Float32Array(diSamples.length),
        backingR: new Float32Array(diSamples.length),
        wetL: new Float32Array(0),
        wetR: new Float32Array(0),
        diBuffer,
        backingBuffer: null,
        sampleRate: ctx.sampleRate,
        durationSec: diSamples.length / ctx.sampleRate,
        bpm: (state && state.bpm) || 108,
        beatsPerBar: (state && state.beatsPerBar) || 4,
        songKey: state && state.songKey ? Object.assign({}, state.songKey) : { root: 'A', mode: 'minor' },
        barChords: extractBarChordsFromState(state),
        instrumentMode: instMode,
        recordedAt: new Date(),
        label: isBass ? '内置示例 Bass DI' : '内置示例 DI'
      };

      playReamp(onEnded);
      return lastTake;
    }

    function playReamp(onEnded) {
      if (!lastTake || !lastTake.diBuffer) return false;
      stopReamp();
      if (engine.isPlaying()) engine.stop();

      const ctx = engine.getContext();
      if (ctx.state === 'suspended') ctx.resume();

      const t0 = ctx.currentTime + 0.025;
      if (lastTake.backingBuffer) {
        const bSrc = ctx.createBufferSource();
        bSrc.buffer = lastTake.backingBuffer;
        bSrc.connect(ctx.destination);
        bSrc.start(t0);
        reampBackingSrc = bSrc;
      }

      const dSrc = ctx.createBufferSource();
      dSrc.buffer = lastTake.diBuffer;
      const reampIn = rig.getReampInputNode();
      dSrc.connect(reampIn || ctx.destination);
      const dryTap = typeof rig.getDryTapNode === 'function' ? rig.getDryTapNode() : null;
      if (dryTap) {
        try { dSrc.connect(dryTap); } catch (_) {}
      }
      dSrc.onended = () => {
        if (reampDiSrc === dSrc) {
          status = 'idle';
          reampDiSrc = null;
          if (reampBackingSrc) {
            try { reampBackingSrc.stop(); } catch (_) {}
            reampBackingSrc = null;
          }
          if (typeof onEnded === 'function') onEnded();
        }
      };
      dSrc.start(t0);
      reampDiSrc = dSrc;
      status = 'reamping';
      return true;
    }

    function stopReamp() {
      if (reampDiSrc) {
        const s = reampDiSrc;
        reampDiSrc = null;
        s.onended = null;
        try { s.stop(); } catch (_) {}
        try { s.disconnect(); } catch (_) {}
      }
      if (reampBackingSrc) {
        try { reampBackingSrc.stop(); } catch (_) {}
        try { reampBackingSrc.disconnect(); } catch (_) {}
        reampBackingSrc = null;
      }
      if (status === 'reamping') status = 'idle';
    }

    async function exportTakeWav(mode) {
      if (!lastTake) throw new Error('暂无可导出的录音');
      const sr = lastTake.sampleRate || 48000;
      const stamp = formatTakeTimestamp(lastTake.recordedAt);
      const durSec = Math.round(lastTake.durationSec);
      if (mode === 'di') {
        const blob = AudioEngine.floatChannelsToWavBlob([lastTake.diChannel], sr);
        return { blob, filename: `guitar-di-take-${stamp}-${durSec}s.wav` };
      }

      // If we have captured wet guitar output (from real recording), mix directly;
      // otherwise render offline through tube shaper + active Cab IR + EQ + Delay/Reverb
      let wetL = lastTake.wetL;
      let wetR = lastTake.wetR;
      if ((!wetL || !wetL.length) && lastTake.diChannel.length > 0 && (root.OfflineAudioContext || root.webkitOfflineAudioContext)) {
        const OfflineCtx = root.OfflineAudioContext || root.webkitOfflineAudioContext;
        const tailFrames = Math.floor(sr * 1.1);
        const offCtx = new OfflineCtx(2, lastTake.diChannel.length + tailFrames, sr);
        const src = offCtx.createBufferSource();
        const diBuf = offCtx.createBuffer(1, lastTake.diChannel.length, sr);
        diBuf.getChannelData(0).set(lastTake.diChannel);
        src.buffer = diBuf;

        const p = rig.getParams();
        const drive = offCtx.createGain();
        drive.gain.value = GuitarRig.dbToLinear(p.driveDb);
        const shaper = offCtx.createWaveShaper();
        const driveMap = { deluxe: 1.6, dumble: 3.4, jcm800: 5.5, evh5153: 9.0 };
        shaper.curve = rig.createTubeShaperCurve(p.ampId === 'bypass' ? 1 : (driveMap[p.ampId] || 2.8));

        src.connect(drive);
        drive.connect(p.ampId === 'bypass' ? offCtx.destination : shaper);
        let tailNode = p.ampId === 'bypass' ? drive : shaper;

        const cabBuf = rig.getActiveCabBuffer();
        if (cabBuf) {
          const conv = offCtx.createConvolver();
          conv.normalize = false;
          conv.buffer = cabBuf;
          const makeup = offCtx.createGain();
          makeup.gain.value = GuitarRig.dbToLinear(GuitarRig.irInBandGainDb(cabBuf));
          tailNode.connect(conv);
          conv.connect(makeup);
          tailNode = makeup;
        }
        const master = offCtx.createGain();
        master.gain.value = p.masterLevel;
        tailNode.connect(master);
        master.connect(offCtx.destination);
        src.start(0);
        const rendered = await offCtx.startRendering();
        wetL = rendered.getChannelData(0);
        wetR = rendered.getChannelData(1);
      }

      const [mixL, mixR] = mixBackingAndGuitarChannels(lastTake.backingL, lastTake.backingR, wetL, wetR);
      const blob = AudioEngine.floatChannelsToWavBlob([mixL, mixR], sr);
      return { blob, filename: `solo-take-mix-${stamp}-${durSec}s.wav` };
    }

    function getInfo() {
      return {
        status,
        hasTake: Boolean(lastTake),
        durationSec: lastTake ? lastTake.durationSec : 0,
        label: lastTake ? lastTake.label : ''
      };
    }

    return {
      startTake,
      stopTake,
      clearTake,
      loadDemoTake,
      playReamp,
      stopReamp,
      exportTakeWav,
      getInfo,
      getLastTake: () => lastTake
    };
  }

  const RecorderAPI = {
    formatTakeTimestamp,
    concatFloat32Chunks,
    mixBackingAndGuitarChannels,
    createRecorder
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Recorder = RecorderAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RecorderAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
