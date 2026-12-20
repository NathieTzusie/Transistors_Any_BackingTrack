(function (root) {
  'use strict';

  const AudioEngine = root.BackingTrack ? root.BackingTrack.AudioEngine : require('./audio-engine.js');
  const GuitarRig = root.BackingTrack ? root.BackingTrack.GuitarRig : require('./guitar-rig.js');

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
        this._stopped = false;
        this.port.onmessage = (ev) => {
          if (ev.data === 'stop') this._stopped = true;
        };
      }
      process(inputs) {
        if (this._stopped) return false;
        const diIn = inputs[0];
        const bkIn = inputs[1];
        const wtIn = inputs[2];
        const di = (diIn && diIn[0]) ? diIn[0].slice() : new Float32Array(128);
        const bkL = (bkIn && bkIn[0]) ? bkIn[0].slice() : new Float32Array(di.length);
        const bkR = (bkIn && bkIn[1]) ? bkIn[1].slice() : bkL.slice();
        const wtL = (wtIn && wtIn[0]) ? wtIn[0].slice() : new Float32Array(di.length);
        const wtR = (wtIn && wtIn[1]) ? wtIn[1].slice() : wtL.slice();
        this.port.postMessage({ di, bkL, bkR, wtL, wtR });
        return true;
      }
    }
    registerProcessor('tbs-take-tap-processor', TakeTapProcessor);
  `;

  function createRecorder(engine, rig) {
    let status = 'idle'; // 'idle' | 'recording' | 'reamping'
    let lastTake = null;

    // Active recording state
    let tapWorkletRegistered = new WeakSet();
    let tapNode = null;
    let tapZeroGain = null;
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

    function teardownTapNodes() {
      if (tapNode) {
        try {
          if (tapNode.port) {
            tapNode.port.onmessage = null;
            tapNode.port.postMessage('stop');
          }
        } catch (_) {}
        try { if (tapNode.onaudioprocess) tapNode.onaudioprocess = null; } catch (_) {}
        try { rig.getDryTapNode() && rig.getDryTapNode().disconnect(tapNode); } catch (_) {}
        try { engine.getMasterNode() && engine.getMasterNode().disconnect(tapNode); } catch (_) {}
        try { rig.getWetOutputNode() && rig.getWetOutputNode().disconnect(tapNode); } catch (_) {}
        try { tapNode.disconnect(); } catch (_) {}
        tapNode = null;
      }
      if (tapZeroGain) {
        try { tapZeroGain.disconnect(); } catch (_) {}
        tapZeroGain = null;
      }
    }

    async function startTake(state) {
      if (status === 'recording') return getInfo();
      stopReamp();
      teardownTapNodes();

      const ctx = engine.getContext();
      await rig.ensureInitialized();
      if (ctx.state === 'suspended') await ctx.resume();

      const dryTap = rig.getDryTapNode();
      const masterTap = engine.getMasterNode();
      const wetTap = rig.getWetOutputNode();

      // Always start a fresh take buffer (never append onto previous take)
      recChunks = { di: [], bkL: [], bkR: [], wtL: [], wtR: [] };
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
        const activeChunks = recChunks;
        tapNode.port.onmessage = (ev) => {
          if (status !== 'recording' || recChunks !== activeChunks || !ev.data) return;
          activeChunks.di.push(ev.data.di);
          activeChunks.bkL.push(ev.data.bkL);
          activeChunks.bkR.push(ev.data.bkR);
          activeChunks.wtL.push(ev.data.wtL);
          activeChunks.wtR.push(ev.data.wtR);
        };
        if (dryTap) dryTap.connect(tapNode, 0, 0);
        if (masterTap) masterTap.connect(tapNode, 0, 1);
        if (wetTap) wetTap.connect(tapNode, 0, 2);
        tapNode.connect(tapZeroGain);
      } else {
        // Fallback: mono ScriptProcessor capturing Dry DI via mixer
        const sp = ctx.createScriptProcessor(2048, 1, 1);
        const activeChunks = recChunks;
        sp.onaudioprocess = (ev) => {
          if (status !== 'recording' || recChunks !== activeChunks) return;
          activeChunks.di.push(ev.inputBuffer.getChannelData(0).slice());
        };
        if (dryTap) dryTap.connect(sp);
        sp.connect(tapZeroGain);
        tapNode = sp;
      }

      status = 'recording';
      recStartTime = ctx.currentTime;

      // Always restart backing track cleanly from the start for a new Take
      if (engine.isPlaying()) {
        engine.stop();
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
      rig.stopDemoInjection();
      teardownTapNodes();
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
        label: rig.isInputConnected() ? '声卡跟录 Take' : '示例 DI 跟录'
      };
      recChunks = null;
      return lastTake;
    }

    function clearTake() {
      const wasRecording = status === 'recording';
      stopReamp();
      if (wasRecording) {
        status = 'idle';
        rig.stopDemoInjection();
        teardownTapNodes();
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

      const diSamples = GuitarRig.synthesizeDemoDiSamples(ctx.sampleRate, {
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
        label: '内置示例 DI'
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
      if (mode === 'di') {
        const blob = AudioEngine.floatChannelsToWavBlob([lastTake.diChannel], sr);
        return { blob, filename: `guitar-di-take-${Math.round(lastTake.durationSec)}s.wav` };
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
      return { blob, filename: `solo-take-mix-${Math.round(lastTake.durationSec)}s.wav` };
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
