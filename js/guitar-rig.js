(function (root) {
  'use strict';

  const Chords = root.BackingTrack ? root.BackingTrack.Chords : require('./chords.js');

  const AMP_MODELS = [
    { id: 'deluxe',  name: 'Fender Deluxe Reverb (Clean)',      category: 'Clean',     url: 'models/amps/deluxe-a2.nam', defaultCabId: 'celestion', defaultDriveDb: 0 },
    { id: 'dumble',  name: 'Dumble Overdrive Special (Blues)',  category: 'Blues OD',  url: 'models/amps/dumble.nam',    defaultCabId: 'eminence',  defaultDriveDb: 2 },
    { id: 'jcm800',  name: 'Marshall JCM800 (Rock Crunch)',     category: 'Crunch',    url: 'models/amps/jcm.nam',       defaultCabId: 'celestion', defaultDriveDb: 3 },
    { id: 'evh5153', name: 'Boosted EVH 5153 (High-Gain Lead)', category: 'High-Gain',     url: 'models/amps/5153.nam',      defaultCabId: 'mesa',      defaultDriveDb: 2 },
    { id: 'ac10',    name: 'Vox AC10 (British Chime)',          category: 'Chime / Indie', url: 'models/amps/ac10.nam',      defaultCabId: 'celestion', defaultDriveDb: 1 },
    { id: 'jc120',   name: 'Roland JC-120 (Clean / Jazz)',      category: 'Clean',         url: 'models/amps/jc.nam',        defaultCabId: 'celestion', defaultDriveDb: 0 },
    { id: 'ampeg',   name: 'Ampeg V-2 (Bass / Vintage Tube)',   category: 'Bass Tube',     url: 'models/amps/ampeg.nam',     defaultCabId: 'bass810',   defaultDriveDb: 1 },
    { id: 'bypass',  name: '直通干声 (Amp Bypass)',              category: 'DI',            url: null,                        defaultCabId: 'none',      defaultDriveDb: 0 }
  ];

  const CAB_IRS = [
    { id: 'celestion', name: 'Celestion G12 Vintage', url: 'models/irs/celestion.wav' },
    { id: 'eminence',  name: 'Eminence Governor',     url: 'models/irs/eminence.wav' },
    { id: 'mesa',      name: 'Mesa 4x12 Oversized',   url: 'models/irs/mesa.wav' },
    { id: 'bass810',   name: 'Ampeg Bass Cab IR',     url: 'models/irs/ampeg.wav' },
    { id: 'none',      name: '无箱体 (Cab Bypass)',    url: null }
  ];

  function dbToLinear(db) {
    return Math.pow(10, Number(db || 0) / 20);
  }

  function validateNamJson(jsonText) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) {
      return { valid: false, error: 'NAM 模型文件内容为空' };
    }
    let obj;
    try {
      obj = JSON.parse(jsonText);
    } catch (_) {
      return { valid: false, error: '无效的 JSON 格式（.nam 文件应为合法 JSON）' };
    }
    if (!obj || typeof obj !== 'object') {
      return { valid: false, error: 'NAM 模型对象结构无效' };
    }
    if (typeof obj.version !== 'string' || typeof obj.architecture !== 'string') {
      return { valid: false, error: '缺少 NAM 必填字段（version / architecture）' };
    }
    const isA1 = Array.isArray(obj.weights) && obj.weights.length > 0;
    const isA2 = Boolean(obj.config && Array.isArray(obj.config.submodels) && obj.config.submodels.length > 0);
    if (!isA1 && !isA2) {
      return { valid: false, error: '缺少模型权重或 A2 submodels 数据' };
    }
    return {
      valid: true,
      version: obj.version,
      architecture: obj.architecture,
      sampleRate: Number(obj.sample_rate) || 48000,
      name: (obj.metadata && typeof obj.metadata.name === 'string' && obj.metadata.name.trim()) ? obj.metadata.name.trim() : null,
      isA2
    };
  }

  // TONE3000 64-point log-spaced 100 Hz - 5 kHz DFT band-normalization
  function irInBandGainDb(audioBufferOrChannel, sampleRateOverride) {
    if (!audioBufferOrChannel) return 0;
    let taps;
    let sampleRate;
    if (typeof audioBufferOrChannel.getChannelData === 'function') {
      taps = audioBufferOrChannel.getChannelData(0);
      sampleRate = audioBufferOrChannel.sampleRate;
    } else {
      taps = audioBufferOrChannel.channelData || audioBufferOrChannel;
      sampleRate = sampleRateOverride || audioBufferOrChannel.sampleRate || 48000;
    }
    if (!taps || !taps.length || !(sampleRate > 0)) return 0;

    const n = taps.length;
    const BAND_LO_HZ = 100;
    const BAND_HI_HZ = 5000;
    const BAND_POINTS = 64;
    const MAX_BOOST_DB = 24;
    const MAX_CUT_DB = 48;

    let acc = 0;
    for (let k = 0; k < BAND_POINTS; k++) {
      const f = BAND_LO_HZ * Math.pow(BAND_HI_HZ / BAND_LO_HZ, k / (BAND_POINTS - 1));
      const w = (2 * Math.PI * f) / sampleRate;
      const cw = Math.cos(w);
      const sw = Math.sin(w);
      let c = 1;
      let s = 0;
      let re = 0;
      let im = 0;
      for (let i = 0; i < n; i++) {
        const x = taps[i];
        re += x * c;
        im += x * s;
        const c2 = c * cw - s * sw;
        s = s * cw + c * sw;
        c = c2;
      }
      acc += re * re + im * im;
    }
    const meanH2 = acc / BAND_POINTS;
    if (!(meanH2 > 0) || !Number.isFinite(meanH2)) return 0;
    const db = -10 * Math.log10(meanH2);
    return Math.max(-MAX_CUT_DB, Math.min(MAX_BOOST_DB, db));
  }

  function computeGateGain(rmsDb, thresholdDb) {
    const thresh = Number(thresholdDb);
    if (!Number.isFinite(thresh) || thresh <= -74) return 1;
    return rmsDb >= thresh ? 1 : 0;
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Generate a realistic mono Dry DI electric guitar solo phrase in the song key
  function synthesizeDemoDiSamples(sampleRate, opts) {
    const sr = Math.max(8000, Math.round(Number(sampleRate) || 48000));
    const options = opts || {};
    const songKey = options.songKey || { root: 'A', mode: 'minor' };
    const bpm = Math.max(50, Math.min(220, Number(options.bpm) || 108));
    const secPerBeat = 60 / bpm;
    const durationSec = Math.max(3.2, Math.min(6.0, options.durationSec || Math.max(3.8, secPerBeat * 8)));
    const totalFrames = Math.floor(sr * durationSec);
    const out = new Float32Array(totalFrames);

    const keyPc = Math.max(0, Chords.parseNoteName(songKey.root || 'A'));
    const isMinor = songKey.mode !== 'major';
    const rootMidi = 52 + ((keyPc - 4 + 12) % 12); // E3..Eb4 comfortable solo register
    const intervals = isMinor ? [0, 3, 5, 7, 10, 12, 15, 12] : [0, 2, 4, 7, 9, 12, 14, 12];
    const rhythm = [
      { beat: 0.0, dur: 0.9, ivIdx: 0, vel: 0.9 },
      { beat: 0.85, dur: 0.6, ivIdx: 1, vel: 0.78 },
      { beat: 1.45, dur: 0.6, ivIdx: 2, vel: 0.84 },
      { beat: 2.0, dur: 1.35, ivIdx: 3, vel: 0.95 },
      { beat: 3.45, dur: 0.5, ivIdx: 4, vel: 0.76 },
      { beat: 4.0, dur: 1.0, ivIdx: 5, vel: 0.98 },
      { beat: 5.0, dur: 0.6, ivIdx: 6, vel: 0.86 },
      { beat: 5.65, dur: 0.55, ivIdx: 5, vel: 0.8 },
      { beat: 6.2, dur: 0.55, ivIdx: 3, vel: 0.82 },
      { beat: 6.8, dur: 1.6, ivIdx: 7, vel: 0.92 }
    ];

    let seed = 0x51a7b3cd;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    for (const note of rhythm) {
      const startFrame = Math.floor(note.beat * secPerBeat * sr);
      if (startFrame >= totalFrames) continue;
      const len = Math.min(totalFrames - startFrame, Math.floor((note.dur + 0.55) * secPerBeat * sr));
      const freq = midiToFreq(rootMidi + intervals[note.ivIdx]);
      const delayLen = Math.max(8, Math.round(sr / freq));
      const ring = new Float32Array(delayLen);

      // Warm single-coil / humbucker pick pluck excitation
      let lpNoise = 0;
      for (let i = 0; i < delayLen; i++) {
        lpNoise = lpNoise * 0.42 + rand() * 0.58;
        ring[i] = (lpNoise * 0.7 + Math.sin((2 * Math.PI * i) / delayLen) * 0.25) * note.vel;
      }
      const pickPos = Math.max(2, Math.floor(delayLen * 0.2));
      const orig = ring.slice();
      for (let i = 0; i < delayLen; i++) {
        ring[i] = orig[i] - 0.35 * orig[(i + pickPos) % delayLen];
      }

      let ptr = 0;
      let prev = 0;
      const damp = 0.9962;
      for (let i = 0; i < len; i++) {
        const nextPtr = (ptr + 1) % delayLen;
        const val = (ring[ptr] * 0.55 + prev * 0.45) * damp;
        prev = ring[ptr];
        ring[ptr] = val;
        ptr = nextPtr;

        // Soft fade out at end of note
        let env = 1;
        if (i > len - Math.floor(sr * 0.08)) {
          env = (len - i) / Math.max(1, Math.floor(sr * 0.08));
        }
        out[startFrame + i] += val * env;
      }
    }

    // Normalize to realistic electric guitar DI level (~ -6 dBFS peak)
    let peak = 0;
    for (let i = 0; i < totalFrames; i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.001) {
      const scale = 0.5 / peak;
      for (let i = 0; i < totalFrames; i++) out[i] *= scale;
    }
    return out;
  }

  // Generate a warm plucked finger-bass DI groove in the song key (supports bass4 & bass5)
  function synthesizeDemoBassDiSamples(sampleRate, opts) {
    const sr = Math.max(8000, Math.round(Number(sampleRate) || 48000));
    const options = opts || {};
    const songKey = options.songKey || { root: 'A', mode: 'minor' };
    const bpm = Math.max(50, Math.min(220, Number(options.bpm) || 100));
    const is5 = options.instrument === 'bass5';
    const minMidi = is5 ? 23 : 28; // B0 (23) or E1 (28)
    const secPerBeat = 60 / bpm;
    const durationSec = Math.max(3.6, Math.min(6.4, options.durationSec || Math.max(4.2, secPerBeat * 8)));
    const totalFrames = Math.floor(sr * durationSec);
    const out = new Float32Array(totalFrames);

    const keyPc = Math.max(0, Chords.parseNoteName(songKey.root || 'A'));
    // Root placed comfortably in bass octave (E1..D#2, or down to B0 on 5-string)
    let rootMidi = 28 + ((keyPc - 4 + 12) % 12);
    if (is5 && rootMidi >= 35) rootMidi -= 12; // pull B/C/D down to low B-string range if bass5
    const isMinor = songKey.mode !== 'major';
    const intervals = isMinor
      ? [0, 0, 7, 12, 10, 7, 3, 5]
      : [0, 0, 7, 12, 9, 7, 4, 5];
    const pattern = [
      { beat: 0.0, dur: 0.9, ivIdx: 0, vel: 0.95 },
      { beat: 1.0, dur: 0.45, ivIdx: 1, vel: 0.78 },
      { beat: 1.5, dur: 0.45, ivIdx: 2, vel: 0.85 },
      { beat: 2.0, dur: 0.9, ivIdx: 3, vel: 0.92 },
      { beat: 3.0, dur: 0.45, ivIdx: 4, vel: 0.84 },
      { beat: 3.5, dur: 0.45, ivIdx: 5, vel: 0.82 },
      { beat: 4.0, dur: 0.9, ivIdx: 0, vel: 0.95 },
      { beat: 5.0, dur: 0.45, ivIdx: 6, vel: 0.86 },
      { beat: 5.5, dur: 0.45, ivIdx: 7, vel: 0.86 },
      { beat: 6.0, dur: 1.2, ivIdx: 2, vel: 0.90 },
      { beat: 7.25, dur: 0.7, ivIdx: 0, vel: 0.88 }
    ];

    let seed = 0x72c91a3f;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    for (const note of pattern) {
      const startFrame = Math.floor(note.beat * secPerBeat * sr);
      if (startFrame >= totalFrames) continue;
      const len = Math.min(totalFrames - startFrame, Math.floor((note.dur + 0.35) * secPerBeat * sr));
      let m = rootMidi + intervals[note.ivIdx];
      while (m < minMidi) m += 12;
      const freq = midiToFreq(m);
      const delayLen = Math.max(12, Math.round(sr / freq));
      const ring = new Float32Array(delayLen);

      let lp = 0;
      for (let i = 0; i < delayLen; i++) {
        lp = lp * 0.72 + rand() * 0.28;
        ring[i] = (Math.sin((2 * Math.PI * i) / delayLen) * 0.65 + Math.sin((4 * Math.PI * i) / delayLen) * 0.22 + lp * 0.28) * note.vel;
      }

      let ptr = 0;
      let prev = 0;
      const damp = 0.9975;
      for (let i = 0; i < len; i++) {
        const nextPtr = (ptr + 1) % delayLen;
        const val = (ring[ptr] * 0.56 + prev * 0.44) * damp;
        prev = ring[ptr];
        ring[ptr] = val;
        ptr = nextPtr;
        let env = 1;
        const fade = Math.floor(sr * 0.06);
        if (i > len - fade) env = (len - i) / Math.max(1, fade);
        out[startFrame + i] += val * env;
      }
    }

    let peak = 0;
    for (let i = 0; i < totalFrames; i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.001) {
      const scale = 0.58 / peak;
      for (let i = 0; i < totalFrames; i++) out[i] *= scale;
    }
    return out;
  }

  function createTubeShaperCurve(amount) {
    const samples = 2048;
    const curve = new Float32Array(samples);
    const k = Math.max(1, amount);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Gentle asymmetric tube-like soft clipping
      curve[i] = x >= 0
        ? Math.tanh(x * k * 1.15)
        : Math.tanh(x * k * 0.92);
    }
    return curve;
  }

  function createSpringReverbBuffer(ctx, durationSec) {
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * durationSec);
    const buf = ctx.createBuffer(2, length, sr);
    let seed = 0x2f6e2b1;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 3.1);
        lp = lp * 0.62 + rand() * 0.38;
        data[i] = lp * env * 0.36;
      }
    }
    return buf;
  }

  function createFallbackCabIrBuffer(ctx, cabId) {
    const sr = Math.max(8000, Math.round(Number(ctx.sampleRate) || 48000));
    const length = Math.max(256, Math.floor(sr * 0.022));
    const buf = ctx.createBuffer(1, length, sr);
    const out = buf.getChannelData(0);

    const profiles = {
      celestion: { f1: 112, d1: 260, g1: 0.22, f2: 430, d2: 340, g2: 0.14, f3: 2450, d3: 980, g3: 0.26, lpHz: 5200 },
      eminence:  { f1: 105, d1: 240, g1: 0.24, f2: 390, d2: 310, g2: 0.16, f3: 2150, d3: 880, g3: 0.22, lpHz: 4800 },
      mesa:      { f1: 98,  d1: 220, g1: 0.28, f2: 460, d2: 360, g2: 0.11, f3: 2850, d3: 1050, g3: 0.24, lpHz: 5600 },
      bass810:   { f1: 62,  d1: 180, g1: 0.32, f2: 210, d2: 260, g2: 0.20, f3: 1450, d3: 750, g3: 0.14, lpHz: 3400 }
    };
    const p = profiles[cabId] || profiles.celestion;
    const rc = 1 / (2 * Math.PI * p.lpHz);
    const dt = 1 / sr;
    const alpha = dt / (rc + dt);
    let lp = 0;

    for (let i = 0; i < length; i++) {
      const t = i / sr;
      let sample = i === 0 ? 0.65 : 0;
      sample += Math.sin(2 * Math.PI * p.f1 * t) * Math.exp(-t * p.d1) * p.g1;
      sample += Math.sin(2 * Math.PI * p.f2 * t + 0.4) * Math.exp(-t * p.d2) * p.g2;
      sample += Math.sin(2 * Math.PI * p.f3 * t + 0.8) * Math.exp(-t * p.d3) * p.g3;
      const tailFade = i > length - 48 ? (length - i) / 48 : 1;
      lp += alpha * (sample - lp);
      out[i] = lp * tailFade;
    }

    let peak = 0;
    for (let i = 0; i < length; i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
    }
    if (peak > 1e-4) {
      const scale = 0.85 / peak;
      for (let i = 0; i < length; i++) out[i] *= scale;
    }
    return buf;
  }

  // Shared per-AudioContext NAM WASM worklet registration tracker
  const workletRegisteredCtx = new WeakSet();
  let nextNamReqId = 1;

  function createRig(getContextFn, opts) {
    const options = opts || {};
    const assetBaseUrl = options.assetBaseUrl || 'vendor/nam-wasm/';

    const ampList = AMP_MODELS.map((m) => Object.assign({}, m));
    const cabList = CAB_IRS.map((c) => Object.assign({}, c));
    const modelJsonCache = new Map();
    const irRawBytesCache = new Map();
    const irBufferCache = new Map();
    let preloadPromise = null;
    let workletCodeCache = null;
    let wasmBytesCache = null;

    let ctx = null;
    let initPromise = null;
    let initialized = false;
    let engineStatus = 'idle'; // 'idle' | 'loading' | 'nam-wasm-ready' | 'fallback-waveshaper'
    let engineStatusLabel = 'NAM 待命';

    // Nodes
    let liveInputStream = null;
    let liveInputSource = null;
    let liveInputSplitter = null;
    let liveInputGain = null;
    let liveChannelIndex = 0;

    let dryInputBus = null;
    let dryTapNode = null;
    let inputAnalyser = null;
    let liveMonitorGate = null;
    let reampInputNode = null;
    let chainInputNode = null;
    let inputDriveGain = null;
    let gateAnalyser = null;
    let noiseGateGain = null;
    let namWorkletNode = null;
    let namPending = new Map();
    let fallbackShaper = null;
    let fallbackBypass = false;
    let ampStageIn = null;
    let ampStageOut = null;

    let cabConvolver = null;
    let cabMakeup = null;
    let cabWet = null;
    let cabDry = null;
    let eqBass = null;
    let eqMid = null;
    let eqTreble = null;
    let delayNode = null;
    let delayFeedback = null;
    let delayFilter = null;
    let delayWet = null;
    let reverbNode = null;
    let reverbWet = null;
    let rigMasterGain = null;
    let outputAnalyser = null;
    let gateTimerId = null;

    let demoSource = null;
    let tunerMuted = false;
    let onStatusChange = typeof options.onStatusChange === 'function' ? options.onStatusChange : null;

    const params = {
      ampId: 'deluxe',
      cabId: 'celestion',
      driveDb: 0,
      gateThresholdDb: -60,
      bassDb: 0,
      midDb: 0,
      trebleDb: 0,
      delayMix: 0.18,
      reverbMix: 0.2,
      masterLevel: 0.85,
      monitorMode: 'wet', // 'wet' | 'diOnly'
      inputProfile: 'di', // 'di' | 'mic'
      instrumentMode: 'guitar', // 'guitar' | 'bass4' | 'bass5'
      inputGainDb: 0
    };

    const meterBuf = new Float32Array(512);
    const gateBuf = new Float32Array(256);

    function notifyStatus() {
      if (onStatusChange) {
        onStatusChange(getStatus());
      }
    }

    function sendNamRequest(message) {
      if (!namWorkletNode) {
        return Promise.reject(new Error('NAM Worklet 未就绪'));
      }
      const reqId = nextNamReqId++;
      message.requestId = reqId;
      return new Promise((resolve, reject) => {
        namPending.set(reqId, { resolve, reject });
        namWorkletNode.port.postMessage(message);
      });
    }

    function preloadAssets() {
      if (preloadPromise) return preloadPromise;
      if (typeof fetch !== 'function') {
        preloadPromise = Promise.resolve({
          workletLoaded: false,
          wasmLoaded: false,
          ampsLoaded: 0,
          irsLoaded: 0
        });
        return preloadPromise;
      }

      const baseHref = (globalThis.location && globalThis.location.href) ? globalThis.location.href : 'http://localhost/';
      const base = new URL(assetBaseUrl, baseHref);
      const workletUrl = new URL('nam-worklet.js', base).href;
      const wasmUrl = new URL('nam-engine.wasm', base).href;

      const tasks = [];

      tasks.push(
        fetch(workletUrl)
          .then((r) => (r.ok ? r.text() : null))
          .then((txt) => { if (txt) workletCodeCache = txt; })
          .catch(() => null)
      );

      tasks.push(
        fetch(wasmUrl)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then((ab) => { if (ab) wasmBytesCache = ab; })
          .catch(() => null)
      );

      for (const entry of ampList) {
        if (!entry.url) continue;
        tasks.push(
          fetch(entry.url)
            .then((r) => (r.ok ? r.text() : null))
            .then((txt) => { if (txt) modelJsonCache.set(entry.id, txt); })
            .catch(() => null)
        );
      }

      for (const entry of cabList) {
        if (!entry.url) continue;
        tasks.push(
          fetch(entry.url)
            .then((r) => (r.ok ? r.arrayBuffer() : null))
            .then((ab) => { if (ab) irRawBytesCache.set(entry.id, ab); })
            .catch(() => null)
        );
      }

      preloadPromise = Promise.all(tasks).then(() => ({
        workletLoaded: Boolean(workletCodeCache),
        wasmLoaded: Boolean(wasmBytesCache),
        ampsLoaded: modelJsonCache.size,
        irsLoaded: irRawBytesCache.size
      }));

      return preloadPromise;
    }

    async function setupNamWasm(targetCtx) {
      if (!globalThis.AudioWorkletNode || !targetCtx.audioWorklet) {
        throw new Error('AudioWorklet 不可用（需 HTTPS 或 localhost）');
      }
      if (preloadPromise) {
        await preloadPromise;
      }

      const baseHref = (globalThis.location && globalThis.location.href) ? globalThis.location.href : 'http://localhost/';
      const base = new URL(assetBaseUrl, baseHref);
      const workletUrl = new URL('nam-worklet.js', base).href;
      const wasmUrl = new URL('nam-engine.wasm', base).href;

      if (!wasmBytesCache) {
        const res = await fetch(wasmUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        wasmBytesCache = await res.arrayBuffer();
      }

      if (!workletRegisteredCtx.has(targetCtx)) {
        if (!workletCodeCache && typeof fetch === 'function') {
          try {
            const wRes = await fetch(workletUrl);
            if (wRes.ok) workletCodeCache = await wRes.text();
          } catch (_) {
            // Fall through to direct addModule(workletUrl)
          }
        }
        if (workletCodeCache && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
          const blob = new Blob([workletCodeCache], { type: 'application/javascript' });
          const blobUrl = URL.createObjectURL(blob);
          try {
            await targetCtx.audioWorklet.addModule(blobUrl);
          } finally {
            setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
          }
        } else {
          await targetCtx.audioWorklet.addModule(workletUrl);
        }
        workletRegisteredCtx.add(targetCtx);
      }

      const node = new globalThis.AudioWorkletNode(targetCtx, 'nam-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
        channelCountMode: 'explicit'
      });
      node.port.onmessage = (ev) => {
        const res = ev.data;
        if (!res) return;
        const pending = namPending.get(res.requestId);
        if (!pending) return;
        namPending.delete(res.requestId);
        if (res.ok) pending.resolve(res.modelInfo || null);
        else pending.reject(new Error(res.error || 'NAM 处理错误'));
      };
      namWorkletNode = node;
      await sendNamRequest({ type: 'init', wasmBytes: wasmBytesCache.slice(0) });
      return node;
    }

    function buildAudioGraph(targetCtx) {
      ctx = targetCtx;
      dryInputBus = ctx.createGain();
      dryTapNode = ctx.createGain();
      inputAnalyser = ctx.createAnalyser();
      inputAnalyser.fftSize = 512;

      liveMonitorGate = ctx.createGain();
      liveMonitorGate.gain.value = (tunerMuted || params.monitorMode === 'diOnly') ? 0 : 1;

      reampInputNode = ctx.createGain();
      chainInputNode = ctx.createGain();

      inputDriveGain = ctx.createGain();
      inputDriveGain.gain.value = dbToLinear(params.driveDb);

      gateAnalyser = ctx.createAnalyser();
      gateAnalyser.fftSize = 256;

      noiseGateGain = ctx.createGain();
      noiseGateGain.gain.value = 1;

      ampStageIn = ctx.createGain();
      ampStageOut = ctx.createGain();

      fallbackShaper = ctx.createWaveShaper();
      fallbackShaper.oversample = '4x';
      fallbackShaper.curve = createTubeShaperCurve(2.2);

      // Cabinet IR Convolver with dry/wet + in-band makeup gain
      cabConvolver = ctx.createConvolver();
      cabConvolver.normalize = false;
      cabMakeup = ctx.createGain();
      cabMakeup.gain.value = 1;
      cabWet = ctx.createGain();
      cabWet.gain.value = 0;
      cabDry = ctx.createGain();
      cabDry.gain.value = 1;

      // 3-Band Guitar Tone Stack EQ
      eqBass = ctx.createBiquadFilter();
      eqBass.type = 'lowshelf';
      eqBass.frequency.value = 120;
      eqBass.gain.value = params.bassDb;

      eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = 750;
      eqMid.Q.value = 1.1;
      eqMid.gain.value = params.midDb;

      eqTreble = ctx.createBiquadFilter();
      eqTreble.type = 'highshelf';
      eqTreble.frequency.value = 3200;
      eqTreble.gain.value = params.trebleDb;

      // Delay & Spring Reverb Sends
      delayNode = ctx.createDelay(1.2);
      delayNode.delayTime.value = 0.34;
      delayFeedback = ctx.createGain();
      delayFeedback.gain.value = 0.30;
      delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2600;
      delayWet = ctx.createGain();
      delayWet.gain.value = params.delayMix;

      reverbNode = ctx.createConvolver();
      reverbNode.buffer = createSpringReverbBuffer(ctx, 1.35);
      reverbWet = ctx.createGain();
      reverbWet.gain.value = params.reverbMix;

      rigMasterGain = ctx.createGain();
      rigMasterGain.gain.value = params.masterLevel;

      outputAnalyser = ctx.createAnalyser();
      outputAnalyser.fftSize = 256;

      // Wiring
      dryInputBus.connect(inputAnalyser);
      dryInputBus.connect(dryTapNode);
      dryInputBus.connect(liveMonitorGate);
      liveMonitorGate.connect(chainInputNode);
      reampInputNode.connect(chainInputNode);

      chainInputNode.connect(inputDriveGain);
      inputDriveGain.connect(gateAnalyser);
      inputDriveGain.connect(noiseGateGain);
      noiseGateGain.connect(ampStageIn);

      // Temporarily wire fallbackShaper until NAM WASM finishes attaching
      ampStageIn.connect(fallbackShaper);
      fallbackShaper.connect(ampStageOut);

      // Cab IR split
      ampStageOut.connect(cabConvolver);
      cabConvolver.connect(cabMakeup);
      cabMakeup.connect(cabWet);
      cabWet.connect(eqBass);
      ampStageOut.connect(cabDry);
      cabDry.connect(eqBass);

      // Tone Stack -> Dry + Delay + Reverb -> Master
      eqBass.connect(eqMid);
      eqMid.connect(eqTreble);
      eqTreble.connect(rigMasterGain);

      eqTreble.connect(delayNode);
      delayNode.connect(delayFilter);
      delayFilter.connect(delayFeedback);
      delayFeedback.connect(delayNode);
      delayFilter.connect(delayWet);
      delayWet.connect(rigMasterGain);

      eqTreble.connect(reverbNode);
      reverbNode.connect(reverbWet);
      reverbWet.connect(rigMasterGain);

      rigMasterGain.connect(outputAnalyser);
      outputAnalyser.connect(ctx.destination);

      // Simple smooth noise gate polling loop
      if (!gateTimerId && typeof setInterval === 'function') {
        gateTimerId = setInterval(() => {
          if (!gateAnalyser || !noiseGateGain || !ctx) return;
          if (params.gateThresholdDb <= -74) {
            noiseGateGain.gain.setTargetAtTime(1, ctx.currentTime, 0.015);
            return;
          }
          gateAnalyser.getFloatTimeDomainData(gateBuf);
          let sum = 0;
          for (let i = 0; i < gateBuf.length; i++) sum += gateBuf[i] * gateBuf[i];
          const rms = Math.sqrt(sum / gateBuf.length);
          const rmsDb = rms > 1e-5 ? 20 * Math.log10(rms) : -100;
          const target = computeGateGain(rmsDb, params.gateThresholdDb);
          noiseGateGain.gain.setTargetAtTime(target, ctx.currentTime, target > 0.5 ? 0.004 : 0.035);
        }, 20);
        if (gateTimerId && typeof gateTimerId.unref === 'function') {
          gateTimerId.unref();
        }
      }
    }

    function wireAmpStage(useNam) {
      if (!ampStageIn || !ampStageOut) return;
      try { ampStageIn.disconnect(); } catch (_) {}
      try { if (fallbackShaper) fallbackShaper.disconnect(); } catch (_) {}
      try { if (namWorkletNode) namWorkletNode.disconnect(); } catch (_) {}

      if (useNam && namWorkletNode) {
        ampStageIn.connect(namWorkletNode);
        namWorkletNode.connect(ampStageOut);
      } else if (fallbackBypass) {
        ampStageIn.connect(ampStageOut);
      } else if (fallbackShaper) {
        ampStageIn.connect(fallbackShaper);
        fallbackShaper.connect(ampStageOut);
      } else {
        ampStageIn.connect(ampStageOut);
      }
    }

    function applyFallbackVoicing(ampId) {
      if (ampId === 'bypass') {
        fallbackBypass = true;
      } else {
        fallbackBypass = false;
        const driveMap = { deluxe: 1.6, dumble: 3.4, jcm800: 5.5, evh5153: 9.0 };
        fallbackShaper.curve = createTubeShaperCurve(driveMap[ampId] || 2.8);
      }
      if (!namWorkletNode) wireAmpStage(false);
    }

    async function ensureInitialized() {
      if (initialized) return getStatus();
      if (initPromise) return initPromise;

      initPromise = (async () => {
        engineStatus = 'loading';
        engineStatusLabel = 'NAM 初始化中…';
        notifyStatus();

        const targetCtx = getContextFn();
        buildAudioGraph(targetCtx);

        try {
          await setupNamWasm(targetCtx);
          wireAmpStage(true);
          engineStatus = 'nam-wasm-ready';
          engineStatusLabel = 'NAM WASM 就绪';
        } catch (err) {
          namWorkletNode = null;
          wireAmpStage(false);
          engineStatus = 'fallback-waveshaper';
          engineStatusLabel = '模拟箱头回退模式';
        }

        initialized = true;
        try {
          await Promise.all([
            selectAmpModel(params.ampId, { silent: true }),
            selectCabIr(params.cabId, { silent: true })
          ]);
        } catch (_) {
          // Individual stage fallbacks already applied
        }
        notifyStatus();
        return getStatus();
      })();

      return initPromise;
    }

    async function selectAmpModel(ampId, opts) {
      const entry = ampList.find((m) => m.id === ampId) || ampList[0];
      params.ampId = entry.id;
      if (!initialized) {
        return entry;
      }
      if (preloadPromise) {
        await preloadPromise;
      }

      if (entry.id === 'bypass' || (!entry.url && !entry.jsonText)) {
        if (namWorkletNode) {
          try { await sendNamRequest({ type: 'unload-model' }); } catch (_) {}
          wireAmpStage(true);
        } else {
          applyFallbackVoicing('bypass');
        }
        if (!(opts && opts.silent)) notifyStatus();
        return entry;
      }

      if (namWorkletNode) {
        let jsonText = entry.jsonText || modelJsonCache.get(entry.id);
        if (!jsonText && entry.url && typeof fetch === 'function') {
          try {
            const res = await fetch(entry.url);
            if (res.ok) {
              jsonText = await res.text();
              modelJsonCache.set(entry.id, jsonText);
            }
          } catch (_) {
            // Fall through to graceful fallback below
          }
        }
        if (jsonText) {
          engineStatusLabel = `加载 ${entry.category || 'NAM'}…`;
          notifyStatus();
          try {
            await sendNamRequest({ type: 'load-model', json: jsonText, slimSize: -1 });
            wireAmpStage(true);
            engineStatus = 'nam-wasm-ready';
            engineStatusLabel = 'NAM WASM 就绪';
          } catch (err) {
            if (entry.isCustom) throw err;
            applyFallbackVoicing(entry.id);
            wireAmpStage(false);
            engineStatus = 'fallback-waveshaper';
            engineStatusLabel = '模拟箱头回退模式';
          }
        } else {
          applyFallbackVoicing(entry.id);
          wireAmpStage(false);
          engineStatus = 'fallback-waveshaper';
          engineStatusLabel = '模拟箱头回退模式';
        }
      } else {
        applyFallbackVoicing(entry.id);
      }

      if (!(opts && opts.silent)) notifyStatus();
      return entry;
    }

    async function loadCustomNam(filename, jsonText) {
      const check = validateNamJson(jsonText);
      if (!check.valid) {
        return { ok: false, error: check.error };
      }
      await ensureInitialized();
      const baseName = String(filename || check.name || 'Custom NAM').replace(/\.nam$/i, '').slice(0, 32);
      const id = `custom-nam-${Date.now().toString(36)}`;
      const entry = {
        id,
        name: `★ ${baseName}`,
        category: check.isA2 ? 'NAM A2' : 'NAM A1',
        url: null,
        isCustom: true,
        jsonText
      };
      ampList.unshift(entry);
      await selectAmpModel(id);
      return { ok: true, entry, info: check };
    }

    async function selectCabIr(cabId, opts) {
      const entry = cabList.find((c) => c.id === cabId) || cabList[0];
      params.cabId = entry.id;
      if (!initialized || !cabConvolver) {
        return entry;
      }
      if (preloadPromise) {
        await preloadPromise;
      }

      const now = ctx.currentTime;
      if (entry.id === 'none' || (!entry.url && !entry.buffer)) {
        cabWet.gain.setTargetAtTime(0, now, 0.015);
        cabDry.gain.setTargetAtTime(1, now, 0.015);
        if (!(opts && opts.silent)) notifyStatus();
        return entry;
      }

      let audioBuf = entry.buffer || irBufferCache.get(entry.id);
      if (!audioBuf) {
        let rawBytes = irRawBytesCache.get(entry.id);
        if (!rawBytes && entry.url && typeof fetch === 'function') {
          try {
            const res = await fetch(entry.url);
            if (res.ok) {
              rawBytes = await res.arrayBuffer();
              irRawBytesCache.set(entry.id, rawBytes);
            }
          } catch (_) {
            // Fall through to synthesized fallback IR
          }
        }
        if (rawBytes) {
          try {
            audioBuf = await ctx.decodeAudioData(rawBytes.slice(0));
          } catch (_) {
            audioBuf = null;
          }
        }
        if (!audioBuf) {
          audioBuf = createFallbackCabIrBuffer(ctx, entry.id);
        }
        irBufferCache.set(entry.id, audioBuf);
      }
      if (audioBuf) {
        cabConvolver.buffer = audioBuf;
        const gainDb = irInBandGainDb(audioBuf);
        cabMakeup.gain.setTargetAtTime(dbToLinear(gainDb), now, 0.015);
        cabWet.gain.setTargetAtTime(1, now, 0.015);
        cabDry.gain.setTargetAtTime(0, now, 0.015);
      }

      if (!(opts && opts.silent)) notifyStatus();
      return entry;
    }

    async function loadCustomIr(filename, arrayBuffer) {
      await ensureInitialized();
      let decoded;
      try {
        decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      } catch (_) {
        return { ok: false, error: '无法解码 WAV IR 文件，请确认是标准音频格式' };
      }
      const baseName = String(filename || 'Custom IR').replace(/\.wav$/i, '').slice(0, 32);
      const id = `custom-ir-${Date.now().toString(36)}`;
      const entry = {
        id,
        name: `★ ${baseName}`,
        url: null,
        isCustom: true,
        buffer: decoded
      };
      cabList.unshift(entry);
      await selectCabIr(id);
      return { ok: true, entry };
    }

    function setParams(patch) {
      if (!patch || typeof patch !== 'object') return;
      Object.assign(params, patch);
      if (!ctx) return;
      const now = ctx.currentTime;
      if (patch.driveDb !== undefined && inputDriveGain) {
        inputDriveGain.gain.setTargetAtTime(dbToLinear(params.driveDb), now, 0.015);
      }
      if (patch.bassDb !== undefined && eqBass) {
        eqBass.gain.setTargetAtTime(Number(params.bassDb) || 0, now, 0.015);
      }
      if (patch.midDb !== undefined && eqMid) {
        eqMid.gain.setTargetAtTime(Number(params.midDb) || 0, now, 0.015);
      }
      if (patch.trebleDb !== undefined && eqTreble) {
        eqTreble.gain.setTargetAtTime(Number(params.trebleDb) || 0, now, 0.015);
      }
      if (patch.delayMix !== undefined && delayWet) {
        delayWet.gain.setTargetAtTime(Math.max(0, Math.min(0.8, Number(params.delayMix) || 0)), now, 0.02);
      }
      if (patch.reverbMix !== undefined && reverbWet) {
        reverbWet.gain.setTargetAtTime(Math.max(0, Math.min(0.8, Number(params.reverbMix) || 0)), now, 0.02);
      }
      if (patch.masterLevel !== undefined && rigMasterGain) {
        rigMasterGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, Number(params.masterLevel) || 0)), now, 0.015);
      }
      if (patch.monitorMode !== undefined && liveMonitorGate) {
        const targetGain = (tunerMuted || params.monitorMode === 'diOnly') ? 0 : 1;
        liveMonitorGate.gain.setTargetAtTime(targetGain, now, 0.015);
      }
      if (patch.inputGainDb !== undefined && liveInputGain) {
        liveInputGain.gain.setTargetAtTime(dbToLinear(params.inputGainDb), now, 0.015);
      }
    }

    function applyLiveMonitorGate() {
      if (!ctx || !liveMonitorGate) return;
      const targetGain = (tunerMuted || params.monitorMode === 'diOnly') ? 0 : 1;
      liveMonitorGate.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.015);
    }

    function setTunerMute(muted) {
      tunerMuted = Boolean(muted);
      applyLiveMonitorGate();
      notifyStatus();
      return tunerMuted;
    }

    function setInputProfile(profile) {
      const next = profile === 'mic' ? 'mic' : 'di';
      params.inputProfile = next;
      // Prevent acoustic speaker feedback howl when switching to microphone capture
      if (next === 'mic' && params.monitorMode === 'wet') {
        params.monitorMode = 'diOnly';
      }
      applyLiveMonitorGate();
      notifyStatus();
      return {
        inputProfile: params.inputProfile,
        monitorMode: params.monitorMode
      };
    }

    function setInstrumentMode(mode) {
      const next = (mode === 'bass4' || mode === 'bass5') ? mode : 'guitar';
      const isBass = next === 'bass4' || next === 'bass5';
      params.instrumentMode = next;
      if (ctx) {
        const now = ctx.currentTime;
        if (eqBass) eqBass.frequency.setTargetAtTime(isBass ? 60 : 120, now, 0.02);
        if (eqMid) eqMid.frequency.setTargetAtTime(isBass ? 400 : 750, now, 0.02);
        if (eqTreble) eqTreble.frequency.setTargetAtTime(isBass ? 2500 : 3200, now, 0.02);
      }
      if (isBass) {
        if (params.ampId === 'deluxe' || params.ampId === 'dumble' || params.ampId === 'jcm800' || params.ampId === 'evh5153' || params.ampId === 'ac10' || params.ampId === 'jc120' || params.ampId === 'bypass') {
          params.ampId = 'ampeg';
          if (initialized) selectAmpModel('ampeg', { silent: true }).catch(() => {});
        }
        if (params.cabId === 'celestion' || params.cabId === 'eminence' || params.cabId === 'mesa') {
          params.cabId = 'bass810';
          if (initialized) selectCabIr('bass810', { silent: true }).catch(() => {});
        }
      } else {
        if (params.ampId === 'ampeg' || params.ampId === 'bypass') {
          params.ampId = 'deluxe';
          if (initialized) selectAmpModel('deluxe', { silent: true }).catch(() => {});
        }
        if (params.cabId === 'bass810') {
          params.cabId = 'celestion';
          if (initialized) selectCabIr('celestion', { silent: true }).catch(() => {});
        }
      }
      notifyStatus();
      return {
        instrumentMode: params.instrumentMode,
        ampId: params.ampId,
        cabId: params.cabId,
        eqFreqs: isBass ? { bass: 60, mid: 400, treble: 2500 } : { bass: 120, mid: 750, treble: 3200 }
      };
    }

    async function enumerateInputDevices() {
      if (!navigator || !navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
        return [];
      }
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        return list.filter((d) => d.kind === 'audioinput');
      } catch (_) {
        return [];
      }
    }

    async function connectLiveInput(cfg) {
      if (!navigator || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        throw new Error('当前浏览器环境不支持声卡 / 麦克风输入（需 HTTPS 或 localhost）');
      }

      // Synchronously unlock AudioContext & set audioSession in the click gesture (NO await before getUserMedia!)
      try {
        if (typeof navigator !== 'undefined' && navigator.audioSession) {
          navigator.audioSession.type = 'play-and-record';
        }
      } catch (_) {}
      try { getContextFn(); } catch (_) {}
      disconnectLiveInput();

      const c = cfg || {};
      const ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
      const isAppleMobile = /iPad|iPhone|iPod/i.test(ua) || (/Macintosh/i.test(ua) && Number(navigator.maxTouchPoints || 0) > 1);
      const targetSr = (ctx && ctx.sampleRate) ? ctx.sampleRate : 48000;
      const baseConstraints = isAppleMobile
        ? {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          }
        : {
            channelCount: { ideal: 2 },
            sampleRate: { ideal: targetSr },
            latency: { ideal: 0.003 },
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            googEchoCancellation: false,
            googNoiseSuppression: false,
            googAutoGainControl: false,
            googHighpassFilter: false
          };

      let stream;
      try {
        // Call getUserMedia synchronously on the first tick of the click handler
        const audioReq = c.deviceId
          ? Object.assign({}, baseConstraints, { deviceId: isAppleMobile ? { ideal: c.deviceId } : { exact: c.deviceId } })
          : baseConstraints;
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioReq });
      } catch (err) {
        if (err && (err.name === 'OverconstrainedError' || err.name === 'TypeError')) {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
          });
        } else if (err && err.name === 'NotAllowedError') {
          throw new Error('浏览器未允许声卡/麦克风访问：请检查 iPad 设置→浏览器→麦克风权限，或改用原生 Safari 打开 HTTPS 页面');
        } else {
          throw err;
        }
      }

      // Now safe to await NAM WASM & Cab IR initialization after permission is granted
      await ensureInitialized();

      liveInputStream = stream;
      liveInputSource = ctx.createMediaStreamSource(stream);
      const chCount = Math.max(1, (stream.getAudioTracks()[0] && stream.getAudioTracks()[0].getSettings().channelCount) || 2);
      liveInputSplitter = ctx.createChannelSplitter(Math.max(2, chCount));
      liveInputGain = ctx.createGain();
      liveInputGain.gain.value = dbToLinear(params.inputGainDb);

      liveChannelIndex = Math.max(0, Math.min(chCount - 1, Number(c.channel) || 0));
      liveInputSource.connect(liveInputSplitter);
      liveInputSplitter.connect(liveInputGain, liveChannelIndex, 0);
      liveInputGain.connect(dryInputBus);

      if (ctx.state !== 'running') await ctx.resume();
      notifyStatus();
      return {
        channelCount: chCount,
        channel: liveChannelIndex,
        label: (stream.getAudioTracks()[0] && stream.getAudioTracks()[0].label) || '声卡输入'
      };
    }

    function selectInputChannel(ch) {
      const idx = Math.max(0, Math.min(1, Number(ch) || 0));
      liveChannelIndex = idx;
      if (liveInputSplitter && liveInputGain) {
        try { liveInputSplitter.disconnect(liveInputGain); } catch (_) {}
        try { liveInputSplitter.connect(liveInputGain, idx, 0); } catch (_) {
          liveInputSplitter.connect(liveInputGain, 0, 0);
        }
      }
    }

    function disconnectLiveInput() {
      if (liveInputStream) {
        liveInputStream.getTracks().forEach((t) => t.stop());
        liveInputStream = null;
      }
      if (liveInputSource) { try { liveInputSource.disconnect(); } catch (_) {} liveInputSource = null; }
      if (liveInputSplitter) { try { liveInputSplitter.disconnect(); } catch (_) {} liveInputSplitter = null; }
      if (liveInputGain) { try { liveInputGain.disconnect(); } catch (_) {} liveInputGain = null; }
      notifyStatus();
    }

    function getInputMeter() {
      if (!inputAnalyser) return { rmsDb: -100, peak: 0, clipping: false };
      inputAnalyser.getFloatTimeDomainData(meterBuf);
      let sum = 0;
      let peak = 0;
      for (let i = 0; i < meterBuf.length; i++) {
        const v = meterBuf[i];
        const a = Math.abs(v);
        if (a > peak) peak = a;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / meterBuf.length);
      const rmsDb = rms > 1e-5 ? 20 * Math.log10(rms) : -100;
      return { rmsDb, peak, clipping: peak >= 0.96 };
    }

    function createDemoDiAudioBuffer(songKey, bpm, durationSec) {
      const targetCtx = getContextFn();
      const samples = synthesizeDemoDiSamples(targetCtx.sampleRate, { songKey, bpm, durationSec });
      const buf = targetCtx.createBuffer(1, samples.length, targetCtx.sampleRate);
      buf.getChannelData(0).set(samples);
      return buf;
    }

    function stopDemoInjection() {
      if (demoSource) {
        try { demoSource.stop(); } catch (_) {}
        try { demoSource.disconnect(); } catch (_) {}
        demoSource = null;
      }
    }

    function injectDemoDiToDryBus(audioBuffer, loop) {
      if (!dryInputBus || !ctx || !audioBuffer) return null;
      stopDemoInjection();
      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.loop = Boolean(loop);
      src.connect(dryInputBus);
      src.onended = () => {
        if (demoSource === src) demoSource = null;
      };
      src.start(ctx.currentTime + 0.02);
      demoSource = src;
      return src;
    }

    function getLatencyInfo() {
      const sampleRate = (ctx && Number.isFinite(ctx.sampleRate)) ? Math.round(ctx.sampleRate) : null;
      const baseLatencyMs = (ctx && Number.isFinite(ctx.baseLatency)) ? Math.round(ctx.baseLatency * 1000 * 10) / 10 : null;
      const outputLatencyMs = (ctx && Number.isFinite(ctx.outputLatency)) ? Math.round(ctx.outputLatency * 1000 * 10) / 10 : null;
      let trackLatencyMs = null;
      if (liveInputStream) {
        try {
          const tr = liveInputStream.getAudioTracks()[0];
          const s = tr && typeof tr.getSettings === 'function' ? tr.getSettings() : null;
          if (s && Number.isFinite(s.latency)) {
            trackLatencyMs = Math.round(s.latency * 1000 * 10) / 10;
          }
        } catch (_) {}
      }
      let totalLatencyMs = null;
      if (baseLatencyMs !== null || outputLatencyMs !== null || trackLatencyMs !== null) {
        totalLatencyMs = Math.round(((baseLatencyMs || 0) + (outputLatencyMs || 0) + (trackLatencyMs || 0)) * 10) / 10;
      }
      return {
        sampleRate,
        baseLatencyMs,
        outputLatencyMs,
        trackLatencyMs,
        totalLatencyMs
      };
    }

    function getStatus() {
      return {
        initialized,
        engineStatus,
        engineStatusLabel,
        inputConnected: Boolean(liveInputStream),
        ampId: params.ampId,
        cabId: params.cabId,
        monitorMode: params.monitorMode,
        inputProfile: params.inputProfile,
        instrumentMode: params.instrumentMode,
        tunerMuted,
        latencyInfo: getLatencyInfo()
      };
    }

    function getActiveCabBuffer() {
      if (params.cabId === 'none') return null;
      const entry = cabList.find((c) => c.id === params.cabId);
      return (entry && entry.buffer) || irBufferCache.get(params.cabId) || null;
    }

    return {
      preloadAssets,
      ensureInitialized,
      getStatus,
      getLatencyInfo,
      getParams: () => Object.assign({}, params),
      setParams,
      setTunerMute,
      isTunerMuted: () => tunerMuted,
      setInputProfile,
      getInputProfile: () => params.inputProfile,
      setInstrumentMode,
      getInstrumentMode: () => params.instrumentMode,
      getAmpList: () => ampList.slice(),
      getCabList: () => cabList.slice(),
      selectAmpModel,
      loadCustomNam,
      selectCabIr,
      loadCustomIr,
      enumerateInputDevices,
      connectLiveInput,
      selectInputChannel,
      disconnectLiveInput,
      isInputConnected: () => Boolean(liveInputStream),
      getInputMeter,
      getDryTapNode: () => dryTapNode,
      getReampInputNode: () => reampInputNode,
      getWetOutputNode: () => rigMasterGain,
      getActiveCabBuffer,
      createDemoDiAudioBuffer,
      injectDemoDiToDryBus,
      stopDemoInjection,
      getNamNode: () => namWorkletNode,
      createTubeShaperCurve,
      createSpringReverbBuffer,
      createFallbackCabIrBuffer,
      setStatusCallback(fn) { onStatusChange = fn; }
    };
  }

  const GuitarRigAPI = {
    AMP_MODELS,
    CAB_IRS,
    dbToLinear,
    validateNamJson,
    irInBandGainDb,
    computeGateGain,
    synthesizeDemoDiSamples,
    synthesizeDemoBassDiSamples,
    createFallbackCabIrBuffer,
    createRig
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.GuitarRig = GuitarRigAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GuitarRigAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
