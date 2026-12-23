(function (root) {
  'use strict';

  const Patterns = root.BackingTrack ? root.BackingTrack.Patterns : require('./patterns.js');

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  // Deterministic pseudo-random helper so offline renders are consistent
  function createNoiseBuffer(ctx, durationSec) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x12345678;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  function createRoomImpulseBuffer(ctx, durationSec) {
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * durationSec);
    const buffer = ctx.createBuffer(2, length, sr);
    let seed = 0x9e3779b9;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 0xffffffff) * 2 - 1;
    };

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 4.2);
        // Gentle low-pass damping on room tail
        lp = lp * 0.55 + rand() * 0.45;
        data[i] = lp * env * 0.42;
      }
      // Subtle early room reflection taps
      const taps = [0.011, 0.019, 0.029, 0.043];
      taps.forEach((tapSec, idx) => {
        const pos = Math.floor((tapSec + ch * 0.002) * sr);
        if (pos < length) {
          data[pos] += (idx % 2 === 0 ? 1 : -1) * 0.16;
        }
      });
    }
    return buffer;
  }

  // Cached Fractional-Delay Karplus-Strong Plucked Steel-String Buffer
  const ksCacheBySampleRate = new Map();

  function getGuitarStringBuffer(ctx, midi) {
    const sr = ctx.sampleRate;
    let map = ksCacheBySampleRate.get(sr);
    if (!map) {
      map = new Map();
      ksCacheBySampleRate.set(sr, map);
    }
    if (map.has(midi)) return map.get(midi);

    const freq = midiToFreq(midi);
    const period = sr / freq;
    const intDelay = Math.max(4, Math.floor(period));
    const frac = period - intDelay;
    const durSec = Math.min(2.4, Math.max(1.2, 2.2 - (midi - 40) * 0.025));
    const length = Math.floor(sr * durSec);

    const buffer = ctx.createBuffer(1, length, sr);
    const out = buffer.getChannelData(0);
    const ring = new Float32Array(intDelay + 2);

    // Pick excitation burst (warm low-passed noise + subtle fundamental seed)
    let seed = (midi * 2654435761) >>> 0;
    let prevNoise = 0;
    for (let i = 0; i < intDelay; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      prevNoise = prevNoise * 0.45 + white * 0.55;
      const seedSine = Math.sin((2 * Math.PI * i) / intDelay) * 0.28;
      ring[i] = (prevNoise * 0.72 + seedSine) * 0.9;
    }
    // Pick-position comb filter for authentic acoustic timbre
    const pickDelay = Math.max(2, Math.floor(intDelay * 0.16));
    const temp = ring.slice(0, intDelay);
    for (let i = 0; i < intDelay; i++) {
      ring[i] = temp[i] - 0.46 * temp[(i + pickDelay) % intDelay];
    }

    const damping = Math.max(0.9905, Math.min(0.9968, 0.9964 - Math.max(0, midi - 45) * 0.00018));
    let readPtr = 0;
    let prevSample = 0;

    for (let i = 0; i < length; i++) {
      const nextPtr = (readPtr + 1) % intDelay;
      const delayed = ring[readPtr] * (1 - frac) + ring[nextPtr] * frac;
      const filtered = (delayed * 0.56 + prevSample * 0.44) * damping;
      prevSample = delayed;
      ring[readPtr] = filtered;

      // Soft tail fade out at end of buffer
      let env = 1;
      if (i > length - 2200) {
        env = (length - i) / 2200;
      }
      out[i] = filtered * env;
      readPtr = nextPtr;
    }

    // Normalize peak slightly
    let peak = 0;
    for (let i = 0; i < Math.min(length, intDelay * 8); i++) {
      const a = Math.abs(out[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.01) {
      const scale = 0.78 / peak;
      for (let i = 0; i < length; i++) out[i] *= scale;
    }

    map.set(midi, buffer);
    return buffer;
  }

  // Create Mixer Bus + Stereo Panning + Room Reverb + Master Compressor
  function createMixerGraph(ctx, destination) {
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 12;
    compressor.ratio.value = 3.8;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.88;

    compressor.connect(masterGain);
    masterGain.connect(destination);

    // Room reverb send bus
    const reverbNode = ctx.createConvolver();
    reverbNode.buffer = createRoomImpulseBuffer(ctx, 1.1);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.24;
    reverbNode.connect(reverbReturn);
    reverbReturn.connect(compressor);

    const channelSpecs = {
      piano:  { pan: -0.22, reverbSend: 0.28 },
      guitar: { pan:  0.26, reverbSend: 0.30 },
      bass:   { pan:  0.00, reverbSend: 0.03 },
      drums:  { pan:  0.00, reverbSend: 0.16 }
    };

    const channels = {};
    for (const [name, spec] of Object.entries(channelSpecs)) {
      const input = ctx.createGain();
      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const gain = ctx.createGain();
      const send = ctx.createGain();
      send.gain.value = spec.reverbSend;

      if (panner) {
        panner.pan.value = spec.pan;
        input.connect(panner);
        panner.connect(gain);
      } else {
        input.connect(gain);
      }
      gain.connect(compressor);
      gain.connect(send);
      send.connect(reverbNode);

      channels[name] = { input, gain, panner, send };
    }

    // Metronome click bus
    const clickGain = ctx.createGain();
    clickGain.gain.value = 0.45;
    clickGain.connect(compressor);

    return {
      channels,
      clickGain,
      compressor,
      masterGain,
      noiseBuffer: createNoiseBuffer(ctx, 1.6)
    };
  }

  // Voice synthesis functions
  function triggerOrganVoice(ctx, dest, event, whenSec, secPerBeat) {
    const durSec = Math.max(0.14, event.durationBeats * secPerBeat);
    const vel = Math.min(1, Math.max(0.08, event.velocity || 0.58));
    const notes = event.notes || [];
    if (!notes.length) return;
    const perNoteGain = (0.24 * vel) / Math.sqrt(Math.max(1, notes.length));

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 2300;
    lpf.Q.value = 0.7;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, whenSec);
    env.gain.linearRampToValueAtTime(1, whenSec + 0.012);
    env.gain.setValueAtTime(1, whenSec + Math.max(0.02, durSec));
    env.gain.exponentialRampToValueAtTime(0.0001, whenSec + durSec + 0.05);

    lpf.connect(env);
    env.connect(dest);

    const stopAt = whenSec + durSec + 0.07;
    for (const midi of notes) {
      const freq = midiToFreq(midi);
      const drawbars = [
        { mult: 1, gain: 0.50 * perNoteGain, detune: 0 },
        { mult: 2, gain: 0.26 * perNoteGain, detune: 3 },
        { mult: 3, gain: 0.14 * perNoteGain, detune: -2 }
      ];
      for (const db of drawbars) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * db.mult, whenSec);
        if (db.detune) osc.detune.setValueAtTime(db.detune, whenSec);
        const g = ctx.createGain();
        g.gain.value = db.gain;
        osc.connect(g);
        g.connect(lpf);
        osc.start(whenSec);
        osc.stop(stopAt);
      }
    }
  }

  function triggerPiano(ctx, buses, event, whenSec, secPerBeat) {
    const dest = buses.channels.piano.input;
    const voice = event.keysVoice || 'piano';
    if (voice === 'organ') {
      triggerOrganVoice(ctx, dest, event, whenSec, secPerBeat);
      return;
    }

    const durSec = Math.max(0.14, event.durationBeats * secPerBeat);
    const vel = Math.min(1, Math.max(0.08, event.velocity || 0.6));
    const notes = event.notes || [];
    const isEp = voice === 'ep';
    const perNoteGain = ((isEp ? 0.32 : 0.28) * vel) / Math.sqrt(Math.max(1, notes.length));

    for (const midi of notes) {
      const freq = midiToFreq(midi);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = isEp ? 1.15 : 0.8;
      if (isEp) {
        filter.frequency.setValueAtTime(1900, whenSec);
      } else {
        filter.frequency.setValueAtTime(1400 + vel * 2400, whenSec);
        filter.frequency.exponentialRampToValueAtTime(650, whenSec + Math.min(1.2, durSec + 0.25));
      }

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, whenSec);
      env.gain.linearRampToValueAtTime(perNoteGain, whenSec + 0.008);
      env.gain.exponentialRampToValueAtTime(Math.max(0.001, perNoteGain * (isEp ? 0.56 : 0.48)), whenSec + Math.min(0.45, durSec * 0.6));
      env.gain.exponentialRampToValueAtTime(0.0001, whenSec + durSec + (isEp ? 0.24 : 0.16));

      const osc1 = ctx.createOscillator();
      osc1.type = isEp ? 'sine' : 'triangle';
      osc1.frequency.setValueAtTime(freq, whenSec);

      const osc2 = ctx.createOscillator();
      osc2.type = isEp ? 'triangle' : 'sine';
      osc2.frequency.setValueAtTime(freq * 2, whenSec);
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = isEp ? 0.16 : 0.22;

      osc1.connect(filter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      filter.connect(env);
      env.connect(dest);

      const stopAt = whenSec + durSec + (isEp ? 0.28 : 0.2);
      osc1.start(whenSec);
      osc2.start(whenSec);
      osc1.stop(stopAt);
      osc2.stop(stopAt);

      // Subtle glassy Rhodes bell-tine attack ping
      if (isEp) {
        const tine = ctx.createOscillator();
        tine.type = 'sine';
        tine.frequency.setValueAtTime(freq * 6, whenSec);
        const tineEnv = ctx.createGain();
        tineEnv.gain.setValueAtTime(0.0001, whenSec);
        tineEnv.gain.linearRampToValueAtTime(0.045 * vel, whenSec + 0.003);
        tineEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.058);
        tine.connect(tineEnv);
        tineEnv.connect(dest);
        tine.start(whenSec);
        tine.stop(whenSec + 0.07);
      }
    }
  }

  function triggerGuitar(ctx, buses, event, whenSec, secPerBeat) {
    const dest = buses.channels.guitar.input;
    const vel = Math.min(1, Math.max(0.08, event.velocity || 0.6));

    if (event.articulation === 'mute') {
      // Muted acoustic chuck
      const src = ctx.createBufferSource();
      src.buffer = buses.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1150, whenSec);
      bp.Q.value = 2.2;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, whenSec);
      env.gain.linearRampToValueAtTime(0.24 * vel, whenSec + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.055);

      src.connect(bp);
      bp.connect(env);
      env.connect(dest);
      src.start(whenSec);
      src.stop(whenSec + 0.065);
      return;
    }

    const notes = event.notes || [];
    if (!notes.length) return;
    const isPalmMute = event.articulation === 'palmMute';
    const durSec = isPalmMute
      ? Math.min(0.14, Math.max(0.07, event.durationBeats * secPerBeat * 0.65))
      : Math.max(0.18, event.durationBeats * secPerBeat);
    const stagger = event.articulation === 'arp'
      ? 0
      : (isPalmMute ? 0.005 : (event.articulation === 'strumUp' ? 0.010 : 0.014));

    // Shared body / palm-mute cabinet resonance filter per strum
    const bodyLow = ctx.createBiquadFilter();
    bodyLow.type = 'peaking';
    bodyLow.frequency.value = isPalmMute ? 145 : 185;
    bodyLow.Q.value = isPalmMute ? 1.4 : 1.2;
    bodyLow.gain.value = isPalmMute ? 4.2 : 3.2;

    const bodyAir = ctx.createBiquadFilter();
    bodyAir.type = 'lowpass';
    bodyAir.frequency.value = isPalmMute ? 560 : 5800;
    if (isPalmMute) bodyAir.Q.value = 1.3;

    bodyLow.connect(bodyAir);
    bodyAir.connect(dest);

    const perStringGain = ((isPalmMute ? 0.44 : 0.36) * vel) / Math.sqrt(Math.max(1, notes.length * 0.65));

    notes.forEach((midi, idx) => {
      const t = whenSec + idx * stagger;
      const buf = getGuitarStringBuffer(ctx, midi);
      const src = ctx.createBufferSource();
      src.buffer = buf;

      const env = ctx.createGain();
      env.gain.setValueAtTime(perStringGain, t);
      const releaseStart = t + Math.min(buf.duration - 0.14, durSec);
      const tail = isPalmMute ? 0.06 : 0.18;
      env.gain.setValueAtTime(perStringGain, Math.max(t + 0.02, releaseStart));
      env.gain.exponentialRampToValueAtTime(0.0001, Math.min(t + buf.duration, releaseStart + tail));

      src.connect(env);
      env.connect(bodyLow);
      src.start(t);
      src.stop(Math.min(t + buf.duration, releaseStart + tail + 0.04));
    });
  }

  function triggerBass(ctx, buses, event, whenSec, secPerBeat, bassTracker) {
    const dest = buses.channels.bass.input;
    const notes = event.notes || [];
    if (!notes.length) return;
    const midi = notes[0];
    const freq = midiToFreq(midi);
    const durSec = Math.max(0.16, event.durationBeats * secPerBeat);
    const vel = Math.min(1, Math.max(0.1, event.velocity || 0.72));

    // Monophonic choke for previous overlapping bass voice so low end stays tight
    if (bassTracker && bassTracker.activeEnv && bassTracker.stopTime > whenSec) {
      try {
        bassTracker.activeEnv.gain.cancelScheduledValues(whenSec);
        bassTracker.activeEnv.gain.setValueAtTime(bassTracker.activeGain || 0.2, whenSec);
        bassTracker.activeEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.022);
      } catch (_) {}
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.4;
    filter.frequency.setValueAtTime(950 + vel * 650, whenSec);
    filter.frequency.exponentialRampToValueAtTime(240, whenSec + 0.085);

    const peakGain = 0.56 * vel;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, whenSec);
    env.gain.linearRampToValueAtTime(peakGain, whenSec + 0.007);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.72, whenSec + 0.09);
    env.gain.exponentialRampToValueAtTime(0.0001, whenSec + durSec + 0.07);

    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(freq, whenSec);

    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sawtooth';
    bodyOsc.frequency.setValueAtTime(freq, whenSec);
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.36;

    subOsc.connect(env);
    bodyOsc.connect(filter);
    filter.connect(bodyGain);
    bodyGain.connect(env);
    env.connect(dest);

    const stopAt = whenSec + durSec + 0.09;
    subOsc.start(whenSec);
    bodyOsc.start(whenSec);
    subOsc.stop(stopAt);
    bodyOsc.stop(stopAt);

    if (bassTracker) {
      bassTracker.activeEnv = env;
      bassTracker.activeGain = peakGain * 0.7;
      bassTracker.stopTime = stopAt;
    }
  }

  function triggerDrum(ctx, buses, event, whenSec, drumTracker) {
    const dest = buses.channels.drums.input;
    const vel = Math.min(1, Math.max(0.08, event.velocity || 0.7));
    const type = event.drumType;

    if (type === 'kick') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, whenSec);
      osc.frequency.exponentialRampToValueAtTime(48, whenSec + 0.055);
      osc.frequency.exponentialRampToValueAtTime(38, whenSec + 0.22);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, whenSec);
      env.gain.linearRampToValueAtTime(0.9 * vel, whenSec + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.28);

      // Subtle beater click
      const click = ctx.createOscillator();
      click.type = 'triangle';
      click.frequency.setValueAtTime(1750, whenSec);
      click.frequency.exponentialRampToValueAtTime(420, whenSec + 0.015);
      const clickEnv = ctx.createGain();
      clickEnv.gain.setValueAtTime(0.22 * vel, whenSec);
      clickEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.018);

      osc.connect(env);
      env.connect(dest);
      click.connect(clickEnv);
      clickEnv.connect(dest);

      osc.start(whenSec);
      osc.stop(whenSec + 0.3);
      click.start(whenSec);
      click.stop(whenSec + 0.022);
      return;
    }

    if (type === 'snare' || type === 'ghostSnare') {
      const isGhost = type === 'ghostSnare';
      const scale = isGhost ? 0.55 : 1.0;

      // Snare drum body
      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(195, whenSec);
      bodyOsc.frequency.exponentialRampToValueAtTime(125, whenSec + 0.065);
      const bodyEnv = ctx.createGain();
      bodyEnv.gain.setValueAtTime(0.42 * vel * scale, whenSec);
      bodyEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + (isGhost ? 0.06 : 0.11));
      bodyOsc.connect(bodyEnv);
      bodyEnv.connect(dest);
      bodyOsc.start(whenSec);
      bodyOsc.stop(whenSec + 0.12);

      // Snare wire noise
      const src = ctx.createBufferSource();
      src.buffer = buses.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1100;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2900;
      bp.Q.value = 0.7;

      const noiseEnv = ctx.createGain();
      noiseEnv.gain.setValueAtTime(0.55 * vel * scale, whenSec);
      noiseEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + (isGhost ? 0.08 : 0.18));

      src.connect(hp);
      hp.connect(bp);
      bp.connect(noiseEnv);
      noiseEnv.connect(dest);
      src.start(whenSec);
      src.stop(whenSec + 0.2);
      return;
    }

    if (type === 'rim') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(840, whenSec);
      osc.frequency.exponentialRampToValueAtTime(460, whenSec + 0.025);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.36 * vel, whenSec);
      env.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.045);
      osc.connect(env);
      env.connect(dest);
      osc.start(whenSec);
      osc.stop(whenSec + 0.05);
      return;
    }

    if (type === 'closedHat' || type === 'openHat') {
      const isOpen = type === 'openHat';
      if (!isOpen && drumTracker && drumTracker.openHatEnv && drumTracker.openHatEnd > whenSec) {
        try {
          drumTracker.openHatEnv.gain.cancelScheduledValues(whenSec);
          drumTracker.openHatEnv.gain.setValueAtTime(0.08, whenSec);
          drumTracker.openHatEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.025);
        } catch (_) {}
      }

      const src = ctx.createBufferSource();
      src.buffer = buses.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6800;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 9600;
      bp.Q.value = 0.8;

      const env = ctx.createGain();
      const tail = isOpen ? 0.34 : 0.055;
      env.gain.setValueAtTime(0.28 * vel, whenSec);
      env.gain.exponentialRampToValueAtTime(0.0001, whenSec + tail);

      src.connect(hp);
      hp.connect(bp);
      bp.connect(env);
      env.connect(dest);
      src.start(whenSec);
      src.stop(whenSec + tail + 0.02);

      if (isOpen && drumTracker) {
        drumTracker.openHatEnv = env;
        drumTracker.openHatEnd = whenSec + tail;
      }
      return;
    }

    if (type === 'ride' || type === 'rideBell') {
      const isBell = type === 'rideBell';
      const src = ctx.createBufferSource();
      src.buffer = buses.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5200;

      const noiseEnv = ctx.createGain();
      noiseEnv.gain.setValueAtTime((isBell ? 0.14 : 0.22) * vel, whenSec);
      noiseEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.45);
      src.connect(hp);
      hp.connect(noiseEnv);
      noiseEnv.connect(dest);
      src.start(whenSec);
      src.stop(whenSec + 0.48);

      const partials = isBell ? [920, 1480, 2320] : [580, 1180];
      partials.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const env = ctx.createGain();
        env.gain.setValueAtTime((isBell ? 0.14 : 0.055) * vel / (idx + 1), whenSec);
        env.gain.exponentialRampToValueAtTime(0.0001, whenSec + (isBell ? 0.4 : 0.3));
        osc.connect(env);
        env.connect(dest);
        osc.start(whenSec);
        osc.stop(whenSec + 0.42);
      });
      return;
    }

    if (type === 'crash') {
      const src = ctx.createBufferSource();
      src.buffer = buses.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3400;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, whenSec);
      env.gain.linearRampToValueAtTime(0.38 * vel, whenSec + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, whenSec + 1.35);

      src.connect(hp);
      hp.connect(env);
      env.connect(dest);
      src.start(whenSec);
      src.stop(whenSec + 1.4);
      return;
    }

    if (type === 'tomHigh' || type === 'tomMid' || type === 'tomLow') {
      const base = type === 'tomHigh' ? 180 : (type === 'tomMid' ? 132 : 95);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * 1.4, whenSec);
      osc.frequency.exponentialRampToValueAtTime(base, whenSec + 0.09);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.55 * vel, whenSec);
      env.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.24);
      osc.connect(env);
      env.connect(dest);
      osc.start(whenSec);
      osc.stop(whenSec + 0.26);
    }
  }

  function triggerMetronomeClick(ctx, buses, whenSec, tier) {
    const isDownbeat = tier === 'downbeat' || tier === true;
    const isSub = tier === 'sub';
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isDownbeat ? 1160 : (isSub ? 620 : 840), whenSec);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, whenSec);
    env.gain.linearRampToValueAtTime(isDownbeat ? 0.36 : (isSub ? 0.11 : 0.22), whenSec + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, whenSec + (isDownbeat ? 0.042 : (isSub ? 0.024 : 0.038)));
    osc.connect(env);
    env.connect(buses.clickGain);
    osc.start(whenSec);
    osc.stop(whenSec + 0.05);
  }

  // --- SAMPLED VOICE LAYER (FluidR3_GM MP3s with Pitch Interpolation) ---
  function findNearestPitchedSample(list, targetMidi) {
    if (!list || !list.length) return null;
    let best = list[0];
    let bestDist = Math.abs(targetMidi - best.midi);
    for (let i = 1; i < list.length; i++) {
      const d = Math.abs(targetMidi - list[i].midi);
      if (d < bestDist) {
        bestDist = d;
        best = list[i];
      }
    }
    return {
      midi: best.midi,
      buffer: best.buffer,
      playbackRate: Math.pow(2, (targetMidi - best.midi) / 12)
    };
  }

  function triggerPianoSampled(ctx, buses, decodedBank, event, whenSec, secPerBeat) {
    const voice = event.keysVoice || 'piano';
    const dest = buses.channels.piano.input;
    if (voice === 'organ') {
      triggerOrganVoice(ctx, dest, event, whenSec, secPerBeat);
      return;
    }

    const list = decodedBank && decodedBank.pitched && decodedBank.pitched.piano;
    if (!list || !list.length) {
      triggerPiano(ctx, buses, event, whenSec, secPerBeat);
      return;
    }
    const isEp = voice === 'ep';
    const durSec = Math.max(0.16, event.durationBeats * secPerBeat);
    const vel = Math.min(1, Math.max(0.1, event.velocity || 0.6));
    const notes = event.notes || [];
    const perNoteGain = ((isEp ? 1.55 : 1.45) * vel) / Math.sqrt(Math.max(1, notes.length * 0.85));

    let epBus = dest;
    if (isEp) {
      const epFilter = ctx.createBiquadFilter();
      epFilter.type = 'lowpass';
      epFilter.frequency.value = Math.round(1050 + vel * 1550);
      epFilter.Q.value = 1.25;
      epFilter.connect(dest);
      epBus = epFilter;
    } else if (vel < 0.78) {
      // Velocity-to-timbre: soft piano touches are warmer/mellower; accented chords stay bright
      const velLpf = ctx.createBiquadFilter();
      velLpf.type = 'lowpass';
      velLpf.frequency.value = Math.round(1350 + vel * 7200);
      velLpf.Q.value = 0.65;
      velLpf.connect(dest);
      epBus = velLpf;
    }

    for (const midi of notes) {
      const match = findNearestPitchedSample(list, midi);
      if (!match || !match.buffer) continue;
      const src = ctx.createBufferSource();
      src.buffer = match.buffer;
      src.playbackRate.value = match.playbackRate;

      const env = ctx.createGain();
      const maxBufDur = match.buffer.duration / match.playbackRate;
      const holdDur = Math.min(Math.max(0.08, durSec), Math.max(0.1, maxBufDur - 0.18));
      env.gain.setValueAtTime(perNoteGain, whenSec);
      env.gain.setValueAtTime(perNoteGain, whenSec + holdDur);
      env.gain.exponentialRampToValueAtTime(0.0001, Math.min(whenSec + maxBufDur, whenSec + holdDur + (isEp ? 0.3 : 0.24)));

      src.connect(env);
      env.connect(epBus);
      src.start(whenSec);
      src.stop(Math.min(whenSec + maxBufDur, whenSec + holdDur + (isEp ? 0.32 : 0.26)));

      if (isEp) {
        const freq = midiToFreq(midi);
        const tine = ctx.createOscillator();
        tine.type = 'sine';
        tine.frequency.setValueAtTime(freq * 6, whenSec);
        const tineEnv = ctx.createGain();
        tineEnv.gain.setValueAtTime(0.0001, whenSec);
        tineEnv.gain.linearRampToValueAtTime(0.042 * vel, whenSec + 0.003);
        tineEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.055);
        tine.connect(tineEnv);
        tineEnv.connect(dest);
        tine.start(whenSec);
        tine.stop(whenSec + 0.068);
      }
    }
  }

  function triggerGuitarSampled(ctx, buses, decodedBank, event, whenSec, secPerBeat) {
    if (event.articulation === 'mute') {
      triggerGuitar(ctx, buses, event, whenSec, secPerBeat);
      return;
    }
    const list = decodedBank && decodedBank.pitched && decodedBank.pitched.guitar;
    if (!list || !list.length) {
      triggerGuitar(ctx, buses, event, whenSec, secPerBeat);
      return;
    }
    const dest = buses.channels.guitar.input;
    const notes = event.notes || [];
    if (!notes.length) return;
    const isPalmMute = event.articulation === 'palmMute';
    const durSec = isPalmMute
      ? Math.min(0.14, Math.max(0.07, event.durationBeats * secPerBeat * 0.65))
      : Math.max(0.18, event.durationBeats * secPerBeat);
    const vel = Math.min(1, Math.max(0.1, event.velocity || 0.6));
    const isUp = event.articulation === 'strumUp';
    // Accented strums are tighter/snappier; soft brushes are looser/airier
    const baseStagger = vel >= 0.76
      ? (isUp ? 0.007 : 0.009)
      : (vel <= 0.48 ? (isUp ? 0.015 : 0.021) : (isUp ? 0.010 : 0.014));
    const stagger = event.articulation === 'arp'
      ? 0
      : (isPalmMute ? 0.005 : baseStagger);
    const perStringGain = ((isPalmMute ? 1.55 : 1.28) * vel) / Math.sqrt(Math.max(1, notes.length * 0.7));

    let targetNode = dest;
    if (isPalmMute) {
      const thump = ctx.createBiquadFilter();
      thump.type = 'peaking';
      thump.frequency.value = 145;
      thump.Q.value = 1.4;
      thump.gain.value = 4.5;

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = 560;
      lpf.Q.value = 1.3;

      thump.connect(lpf);
      lpf.connect(dest);
      targetNode = thump;
    } else if (vel < 0.76) {
      // Soft guitar brushes sound warmer and less bright than full accented strums
      const velLpf = ctx.createBiquadFilter();
      velLpf.type = 'lowpass';
      velLpf.frequency.value = Math.round(1600 + vel * 7600);
      velLpf.Q.value = 0.65;
      velLpf.connect(dest);
      targetNode = velLpf;
    }

    notes.forEach((midi, idx) => {
      const match = findNearestPitchedSample(list, midi);
      if (!match || !match.buffer) return;
      const t = whenSec + idx * stagger;
      const src = ctx.createBufferSource();
      src.buffer = match.buffer;
      src.playbackRate.value = match.playbackRate;

      const env = ctx.createGain();
      const maxBufDur = match.buffer.duration / match.playbackRate;
      const holdDur = Math.min(Math.max(isPalmMute ? 0.04 : 0.08, durSec), Math.max(0.08, maxBufDur - 0.16));
      const tail = isPalmMute ? 0.065 : 0.22;
      env.gain.setValueAtTime(perStringGain, t);
      env.gain.setValueAtTime(perStringGain, t + holdDur);
      env.gain.exponentialRampToValueAtTime(0.0001, Math.min(t + maxBufDur, t + holdDur + tail));

      src.connect(env);
      env.connect(targetNode);
      src.start(t);
      src.stop(Math.min(t + maxBufDur, t + holdDur + tail + 0.02));
    });
  }

  function triggerBassSampled(ctx, buses, decodedBank, event, whenSec, secPerBeat, bassTracker) {
    const list = decodedBank && decodedBank.pitched && decodedBank.pitched.bass;
    if (!list || !list.length) {
      triggerBass(ctx, buses, event, whenSec, secPerBeat, bassTracker);
      return;
    }
    const notes = event.notes || [];
    if (!notes.length) return;
    const match = findNearestPitchedSample(list, notes[0]);
    if (!match || !match.buffer) {
      triggerBass(ctx, buses, event, whenSec, secPerBeat, bassTracker);
      return;
    }

    const dest = buses.channels.bass.input;
    const durSec = Math.max(0.16, event.durationBeats * secPerBeat);
    const vel = Math.min(1, Math.max(0.12, event.velocity || 0.72));

    if (bassTracker && bassTracker.activeEnv && bassTracker.stopTime > whenSec) {
      try {
        bassTracker.activeEnv.gain.cancelScheduledValues(whenSec);
        bassTracker.activeEnv.gain.setValueAtTime(bassTracker.activeGain || 0.4, whenSec);
        bassTracker.activeEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.025);
      } catch (_) {}
    }

    const src = ctx.createBufferSource();
    src.buffer = match.buffer;
    src.playbackRate.value = match.playbackRate;

    const peakGain = 0.96 * vel;
    const maxBufDur = match.buffer.duration / match.playbackRate;
    const holdDur = Math.min(Math.max(0.08, durSec), Math.max(0.1, maxBufDur - 0.1));
    const stopAt = Math.min(whenSec + maxBufDur, whenSec + holdDur + 0.12);

    const env = ctx.createGain();
    env.gain.setValueAtTime(peakGain, whenSec);
    env.gain.setValueAtTime(peakGain, whenSec + holdDur);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

    src.connect(env);
    env.connect(dest);
    src.start(whenSec);
    src.stop(stopAt + 0.01);

    if (bassTracker) {
      bassTracker.activeEnv = env;
      bassTracker.activeGain = peakGain * 0.75;
      bassTracker.stopTime = stopAt;
    }
  }

  function triggerDrumSampled(ctx, buses, decodedBank, event, whenSec, drumTracker) {
    const drumMap = decodedBank && decodedBank.drums;
    const buf = drumMap && drumMap[event.drumType];
    if (!buf) {
      triggerDrum(ctx, buses, event, whenSec, drumTracker);
      return;
    }

    const dest = buses.channels.drums.input;
    const vel = Math.min(1, Math.max(0.1, event.velocity || 0.75));
    const type = event.drumType;

    // Realistic hi-hat choke: closedHat chokes openHat
    if (type === 'closedHat' && drumTracker && drumTracker.openHatEnv && drumTracker.openHatEnd > whenSec) {
      try {
        drumTracker.openHatEnv.gain.cancelScheduledValues(whenSec);
        drumTracker.openHatEnv.gain.setValueAtTime(0.25, whenSec);
        drumTracker.openHatEnv.gain.exponentialRampToValueAtTime(0.0001, whenSec + 0.03);
      } catch (_) {}
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const gainScale = type === 'ghostSnare' ? 1.15 : (type === 'crash' ? 0.85 : 1.05);
    const env = ctx.createGain();
    env.gain.setValueAtTime(vel * gainScale, whenSec);

    src.connect(env);
    env.connect(dest);
    src.start(whenSec);

    if (type === 'openHat' && drumTracker) {
      drumTracker.openHatEnv = env;
      drumTracker.openHatEnd = whenSec + buf.duration;
    }
  }

  function scheduleEventOnBus(ctx, buses, event, whenSec, secPerBeat, trackers, decodedBank) {
    if (decodedBank) {
      if (event.instrument === 'piano') {
        triggerPianoSampled(ctx, buses, decodedBank, event, whenSec, secPerBeat);
      } else if (event.instrument === 'guitar') {
        triggerGuitarSampled(ctx, buses, decodedBank, event, whenSec, secPerBeat);
      } else if (event.instrument === 'bass') {
        triggerBassSampled(ctx, buses, decodedBank, event, whenSec, secPerBeat, trackers.bass);
      } else if (event.instrument === 'drums') {
        triggerDrumSampled(ctx, buses, decodedBank, event, whenSec, trackers.drums);
      }
      return;
    }

    if (event.instrument === 'piano') {
      triggerPiano(ctx, buses, event, whenSec, secPerBeat);
    } else if (event.instrument === 'guitar') {
      triggerGuitar(ctx, buses, event, whenSec, secPerBeat);
    } else if (event.instrument === 'bass') {
      triggerBass(ctx, buses, event, whenSec, secPerBeat, trackers.bass);
    } else if (event.instrument === 'drums') {
      triggerDrum(ctx, buses, event, whenSec, trackers.drums);
    }
  }

  // --- REAL-TIME TRANSPORT ENGINE ---
  function createEngine() {
    let audioCtx = null;
    let buses = null;
    let stateRef = null;
    let timeline = null;

    // Sound mode & bundled FluidR3_GM sample bank state
    let soundMode = 'sampled'; // 'sampled' | 'synth'
    let manifestData = null;
    const rawSampleBytes = new Map(); // url -> ArrayBuffer
    let liveDecodedBank = null;
    let fetchPromise = null;
    let decodePromise = null;
    const sampleStatus = {
      state: 'idle', // 'idle' | 'loading' | 'ready' | 'fallback'
      loaded: 0,
      total: 48,
      packName: 'FluidR3_GM'
    };

    const mixerState = {
      piano:  { volume: 0.78, muted: false, solo: false },
      guitar: { volume: 0.85, muted: false, solo: false },
      bass:   { volume: 0.84, muted: false, solo: false },
      drums:  { volume: 0.88, muted: false, solo: false }
    };
    let masterVolume = 0.88;

    let metronomeEnabled = false;
    let metronomeSubdivision = 1; // 1 (quarter), 2 (eighth), 3 (triplet), 4 (sixteenth)
    let loopMode = 'loopMain'; // 'loopMain' | 'loopAll' | 'once'
    let loopRange = null;      // null | { startBar, endBar } (0-indexed on main)
    let pendingLoopWrap = false;
    let outroArmed = false;

    let isPlaying = false;
    let timerId = null;

    // Bar-by-bar transport scheduling cursors
    let currentSection = 'main';
    let currentBarIndex = 0;
    let nextBarStartTime = 0;
    let lastScheduledBarKey = '';

    // Visual playhead queue
    const scheduledBarEpochs = [];
    const pendingActivityCallbacks = [];

    const trackers = {
      bass: { activeEnv: null, activeGain: 0, stopTime: 0 },
      drums: { openHatEnv: null, openHatEnd: 0 }
    };

    let callbacks = {
      onStateChange: null,
      onActivity: null,
      onStop: null,
      onSampleStatusChange: null,
      onMainLoopCycle: null
    };

    function notifySampleStatus() {
      if (callbacks.onSampleStatusChange) {
        callbacks.onSampleStatusChange(Object.assign({}, sampleStatus));
      }
    }

    async function fetchSampleAssets() {
      if (fetchPromise) return fetchPromise;
      if (typeof fetch !== 'function') {
        sampleStatus.state = 'fallback';
        notifySampleStatus();
        return false;
      }

      fetchPromise = (async () => {
        try {
          sampleStatus.state = 'loading';
          sampleStatus.loaded = 0;
          notifySampleStatus();

          const res = await fetch('samples/manifest.json');
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          manifestData = await res.json();

          const urls = [];
          const insts = manifestData.instruments || {};
          for (const key of ['piano', 'guitar', 'bass']) {
            if (insts[key] && insts[key].notes) {
              Object.values(insts[key].notes).forEach((u) => urls.push(u));
            }
          }
          if (insts.drums && insts.drums.hits) {
            Object.values(insts.drums.hits).forEach((u) => urls.push(u));
          }

          sampleStatus.total = urls.length;
          notifySampleStatus();

          // Fetch in parallel batches of 8 for fast, smooth loading
          const batchSize = 8;
          for (let i = 0; i < urls.length; i += batchSize) {
            const slice = urls.slice(i, i + batchSize);
            await Promise.all(slice.map(async (url) => {
              const r = await fetch(url);
              if (!r.ok) throw new Error(`Failed ${url}`);
              const ab = await r.arrayBuffer();
              rawSampleBytes.set(url, ab);
              sampleStatus.loaded++;
              notifySampleStatus();
            }));
          }

          if (audioCtx) {
            await decodeSamplesForContext(audioCtx).then((bank) => {
              liveDecodedBank = bank;
            });
          }
          sampleStatus.state = 'ready';
          notifySampleStatus();
          return true;
        } catch (_) {
          sampleStatus.state = 'fallback';
          notifySampleStatus();
          return false;
        }
      })();

      return fetchPromise;
    }

    function isAppleMobile() {
      if (typeof navigator === 'undefined') return false;
      const ua = navigator.userAgent || '';
      const maxTouch = Number(navigator.maxTouchPoints || 0);
      return /iPad|iPhone|iPod/i.test(ua) || (/Macintosh/i.test(ua) && maxTouch > 1);
    }

    function configureAudioSession(preferredType) {
      try {
        if (typeof navigator !== 'undefined' && navigator.audioSession) {
          const cur = navigator.audioSession.type;
          const next = preferredType || 'playback';
          if (cur !== next && cur !== 'play-and-record') {
            navigator.audioSession.type = next;
          }
        }
      } catch (_) {}
    }

    function unlockWebKitAudio(ctx) {
      if (!ctx) return;
      try {
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      } catch (_) {}
    }

    function safeDecodeAudioData(targetCtx, arrayBuf) {
      return new Promise((resolve, reject) => {
        try {
          const maybePromise = targetCtx.decodeAudioData(
            arrayBuf,
            (decoded) => resolve(decoded),
            (err) => reject(err || new Error('decodeAudioData failed'))
          );
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(resolve, reject);
          }
        } catch (err) {
          reject(err);
        }
      });
    }

    async function decodeSamplesForContext(targetCtx) {
      if (!manifestData || rawSampleBytes.size === 0) return null;
      const bank = {
        pitched: { piano: [], guitar: [], bass: [] },
        drums: {}
      };
      const insts = manifestData.instruments || {};

      for (const key of ['piano', 'guitar', 'bass']) {
        const notesMap = (insts[key] && insts[key].notes) || {};
        const entries = Object.entries(notesMap);
        const decoded = await Promise.all(entries.map(async ([midiStr, url]) => {
          const ab = rawSampleBytes.get(url);
          if (!ab) return null;
          try {
            const audioBuf = await safeDecodeAudioData(targetCtx, ab.slice(0));
            return { midi: Number(midiStr), buffer: audioBuf };
          } catch (_) {
            return null;
          }
        }));
        bank.pitched[key] = decoded.filter(Boolean).sort((a, b) => a.midi - b.midi);
      }

      const drumHits = (insts.drums && insts.drums.hits) || {};
      await Promise.all(Object.entries(drumHits).map(async ([hitName, url]) => {
        const ab = rawSampleBytes.get(url);
        if (!ab) return;
        try {
          bank.drums[hitName] = await safeDecodeAudioData(targetCtx, ab.slice(0));
        } catch (_) {}
      }));

      return bank;
    }

    function ensureLiveDecodedBank() {
      if (liveDecodedBank || !audioCtx || rawSampleBytes.size === 0 || decodePromise) return;
      decodePromise = decodeSamplesForContext(audioCtx).then((bank) => {
        liveDecodedBank = bank;
        decodePromise = null;
        if (sampleStatus.state !== 'ready' && bank) {
          sampleStatus.state = 'ready';
          notifySampleStatus();
        }
      }).catch(() => {
        decodePromise = null;
      });
    }

    function getActiveDecodedBank() {
      if (soundMode !== 'sampled') return null;
      if (liveDecodedBank) return liveDecodedBank;
      ensureLiveDecodedBank();
      return null;
    }

    let webkitUnlocked = false;
    let playGeneration = 0;

    function ensureContext() {
      configureAudioSession('playback');
      if (!audioCtx) {
        const AudioCtx = root.AudioContext || root.webkitAudioContext;
        const appleMobile = isAppleMobile();
        try {
          audioCtx = appleMobile
            ? new AudioCtx({ latencyHint: 'interactive' })
            : new AudioCtx({ latencyHint: 'interactive', sampleRate: 48000 });
        } catch (_) {
          try {
            audioCtx = new AudioCtx({ latencyHint: 'interactive' });
          } catch (__) {
            audioCtx = new AudioCtx();
          }
        }
        buses = createMixerGraph(audioCtx, audioCtx.destination);
        applyMixerGains();
      }
      if (audioCtx.state !== 'running') {
        try { audioCtx.resume(); } catch (_) {}
      }
      if (!webkitUnlocked) {
        webkitUnlocked = true;
        unlockWebKitAudio(audioCtx);
      }
      ensureLiveDecodedBank();
      return audioCtx;
    }

    function setSoundMode(mode) {
      soundMode = mode === 'synth' ? 'synth' : 'sampled';
      if (soundMode === 'sampled' && sampleStatus.state === 'idle') {
        fetchSampleAssets();
      }
      if (callbacks.onStateChange) callbacks.onStateChange();
    }

    function getSoundMode() {
      return soundMode;
    }

    function getSampleStatus() {
      return Object.assign({}, sampleStatus);
    }

    function preloadSamples() {
      return fetchSampleAssets();
    }

    function applyMixerGains() {
      if (!buses || !audioCtx) return;
      const anySolo = Object.values(mixerState).some((ch) => ch.solo);
      const now = audioCtx.currentTime;
      for (const [name, ch] of Object.entries(mixerState)) {
        const active = anySolo ? (ch.solo && !ch.muted) : !ch.muted;
        const targetGain = active ? ch.volume : 0;
        buses.channels[name].gain.gain.setTargetAtTime(targetGain, now, 0.015);
      }
      if (buses.masterGain) {
        buses.masterGain.gain.setTargetAtTime(masterVolume, now, 0.015);
      }
    }

    function setMasterVolume(vol) {
      const v = Number(vol);
      if (!Number.isFinite(v)) return masterVolume;
      masterVolume = Math.max(0, Math.min(1.25, v));
      applyMixerGains();
      return masterVolume;
    }

    function getMasterVolume() {
      return masterVolume;
    }

    function setMixerChannel(name, patch) {
      if (!mixerState[name]) return;
      Object.assign(mixerState[name], patch);
      applyMixerGains();
    }

    function getMixerState() {
      return JSON.parse(JSON.stringify(mixerState));
    }

    function setMetronome(enabled) {
      metronomeEnabled = !!enabled;
    }

    function setMetronomeSubdivision(sub) {
      const n = Number(sub);
      metronomeSubdivision = [1, 2, 3, 4].includes(n) ? n : 1;
    }

    function getMetronomeSubdivision() {
      return metronomeSubdivision;
    }

    function setBpm(nextBpm) {
      const clamped = Math.max(40, Math.min(240, Math.round(Number(nextBpm) || 100)));
      if (stateRef) stateRef.bpm = clamped;
      return clamped;
    }

    function getLoopRange() {
      return loopRange ? { startBar: loopRange.startBar, endBar: loopRange.endBar } : null;
    }

    function setLoopRange(range) {
      const maxBars = (timeline && timeline.sections.main.length)
        || (stateRef && stateRef.sections && stateRef.sections.main && stateRef.sections.main.length)
        || 16;
      loopRange = normalizeLoopRange(range, maxBars);
      if (loopRange) {
        outroArmed = false;
        if (isPlaying && (currentSection !== 'main' || currentBarIndex < loopRange.startBar || currentBarIndex > loopRange.endBar)) {
          currentSection = 'main';
          currentBarIndex = loopRange.startBar;
          pendingLoopWrap = false;
        }
      }
      if (callbacks.onStateChange) callbacks.onStateChange();
      return getLoopRange();
    }

    function setLoopMode(mode) {
      loopMode = mode;
      if (mode !== 'loopMain') outroArmed = false;
    }

    function armOutro() {
      if (stateRef && stateRef.outroEnabled && currentSection === 'main') {
        outroArmed = true;
        if (callbacks.onStateChange) callbacks.onStateChange();
      }
    }

    function updateArrangement(newState) {
      stateRef = newState;
      timeline = Patterns.generateTimelineEvents(newState);
      if (loopRange) {
        loopRange = normalizeLoopRange(loopRange, timeline.sections.main.length);
      }
      // Clamp cursor safely if bar count shrank while playing
      if (isPlaying) {
        const secArr = timeline.sections[currentSection] || [];
        if (!secArr.length) {
          currentSection = 'main';
          currentBarIndex = 0;
        } else if (currentBarIndex >= secArr.length) {
          currentBarIndex = secArr.length - 1;
        }
      }
    }

    function advanceCursor() {
      if (loopRange) {
        const mainBars = timeline.sections.main || [];
        if (!mainBars.length) return false;
        const effStart = Math.min(mainBars.length - 1, loopRange.startBar);
        const effEnd = Math.min(mainBars.length - 1, loopRange.endBar);
        if (currentSection !== 'main') {
          currentSection = 'main';
          currentBarIndex = effStart;
          return true;
        }
        currentBarIndex++;
        if (currentBarIndex <= effEnd) {
          return true;
        }
        currentBarIndex = effStart;
        pendingLoopWrap = true;
        return true;
      }

      const hasIntro = stateRef.introEnabled && timeline.sections.intro.length > 0;
      const hasOutro = stateRef.outroEnabled && timeline.sections.outro.length > 0;
      const secArr = timeline.sections[currentSection] || [];

      currentBarIndex++;
      if (currentBarIndex < secArr.length) {
        return true;
      }

      // Section completed
      if (currentSection === 'intro') {
        currentSection = 'main';
        currentBarIndex = 0;
        return true;
      }

      if (currentSection === 'main') {
        if (loopMode === 'loopMain') {
          if (outroArmed && hasOutro) {
            outroArmed = false;
            currentSection = 'outro';
            currentBarIndex = 0;
            return true;
          }
          currentSection = 'main';
          currentBarIndex = 0;
          pendingLoopWrap = true;
          return true;
        }
        if (hasOutro) {
          currentSection = 'outro';
          currentBarIndex = 0;
          return true;
        }
        if (loopMode === 'loopAll') {
          currentSection = hasIntro ? 'intro' : 'main';
          currentBarIndex = 0;
          pendingLoopWrap = true;
          return true;
        }
        return false; // 'once' completed
      }

      if (currentSection === 'outro') {
        if (loopMode === 'loopAll') {
          currentSection = hasIntro ? 'intro' : 'main';
          currentBarIndex = 0;
          pendingLoopWrap = true;
          return true;
        }
        return false; // Stopped cleanly after Outro
      }

      return false;
    }

    function scheduleBar(secName, barIdx, barStartSec) {
      const secBars = timeline.sections[secName] || [];
      const barEvents = secBars[barIdx];
      if (!barEvents) return 0;

      const bpm = Math.max(40, Math.min(240, stateRef.bpm || 100));
      const secPerBeat = 60 / bpm;
      const beatsPerBar = stateRef.beatsPerBar || 4;
      const barDurSec = beatsPerBar * secPerBeat;

      // Record epoch for accurate 60fps playhead
      scheduledBarEpochs.push({
        section: secName,
        barIndex: barIdx,
        startSec: barStartSec,
        endSec: barStartSec + barDurSec,
        beatsPerBar,
        secPerBeat
      });
      if (scheduledBarEpochs.length > 16) scheduledBarEpochs.shift();

      const allEvents = [
        ...barEvents.piano,
        ...barEvents.guitar,
        ...barEvents.bass,
        ...barEvents.drums
      ];

      const activeBank = getActiveDecodedBank();
      for (const ev of allEvents) {
        const whenSec = barStartSec + ev.timeBeats * secPerBeat;
        scheduleEventOnBus(audioCtx, buses, ev, whenSec, secPerBeat, trackers, activeBank);

        if (callbacks.onActivity) {
          pendingActivityCallbacks.push({
            whenSec,
            instrument: ev.instrument,
            velocity: ev.velocity || 0.6
          });
        }
      }

      if (metronomeEnabled) {
        const sub = metronomeSubdivision || 1;
        for (let b = 0; b < beatsPerBar; b++) {
          for (let s = 0; s < sub; s++) {
            const clickSec = barStartSec + (b + s / sub) * secPerBeat;
            const tier = s === 0 ? (b === 0 ? 'downbeat' : 'beat') : 'sub';
            triggerMetronomeClick(audioCtx, buses, clickSec, tier);
          }
        }
      }

      return barDurSec;
    }

    function schedulerTick() {
      if (!isPlaying || !audioCtx || !stateRef || !timeline) return;

      const lookaheadSec = 0.22;
      const now = audioCtx.currentTime;

      // Flush activity meter callbacks
      if (callbacks.onActivity && pendingActivityCallbacks.length) {
        while (pendingActivityCallbacks.length && pendingActivityCallbacks[0].whenSec <= now + 0.02) {
          const item = pendingActivityCallbacks.shift();
          callbacks.onActivity(item.instrument, item.velocity);
        }
      }

      while (nextBarStartTime < now + lookaheadSec) {
        const key = `${currentSection}:${currentBarIndex}:${nextBarStartTime.toFixed(4)}`;
        if (key === lastScheduledBarKey) break;
        lastScheduledBarKey = key;

        if (pendingLoopWrap) {
          pendingLoopWrap = false;
          if (callbacks.onMainLoopCycle) {
            callbacks.onMainLoopCycle({
              section: currentSection,
              barIndex: currentBarIndex,
              whenSec: nextBarStartTime
            });
          }
        }

        const barDurSec = scheduleBar(currentSection, currentBarIndex, nextBarStartTime);
        if (barDurSec <= 0) {
          stop();
          return;
        }
        nextBarStartTime += barDurSec;

        const hasMore = advanceCursor();
        if (!hasMore) {
          // Schedule auto-stop cleanly after final bar finishes ringing
          const endTime = nextBarStartTime;
          const waitMs = Math.max(50, (endTime - audioCtx.currentTime) * 1000 + 80);
          setTimeout(() => {
            if (isPlaying && audioCtx && audioCtx.currentTime >= endTime - 0.05) {
              stop();
            }
          }, waitMs);
          break;
        }
      }
    }

    function play(startSection, startBarIndex) {
      if (!stateRef) return;
      const ctx = ensureContext();
      updateArrangement(stateRef);

      stop(true);
      const gen = ++playGeneration;
      isPlaying = true;
      outroArmed = false;
      pendingLoopWrap = false;

      const hasIntro = stateRef.introEnabled && timeline.sections.intro.length > 0;
      if (startSection && timeline.sections[startSection] && timeline.sections[startSection].length) {
        currentSection = startSection;
        currentBarIndex = Math.max(0, Math.min(startBarIndex || 0, timeline.sections[startSection].length - 1));
      } else if (loopRange && timeline.sections.main.length) {
        currentSection = 'main';
        currentBarIndex = Math.min(timeline.sections.main.length - 1, loopRange.startBar);
      } else {
        currentSection = hasIntro ? 'intro' : 'main';
        currentBarIndex = 0;
      }

      scheduledBarEpochs.length = 0;
      pendingActivityCallbacks.length = 0;
      lastScheduledBarKey = '';

      const startScheduler = () => {
        if (!isPlaying || gen !== playGeneration) return;
        nextBarStartTime = ctx.currentTime + 0.06;
        schedulerTick();
        timerId = setInterval(schedulerTick, 25);
      };

      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        try {
          const p = ctx.resume();
          if (p && typeof p.then === 'function') {
            p.then(startScheduler, startScheduler);
          } else {
            startScheduler();
          }
        } catch (_) {
          startScheduler();
        }
      } else {
        startScheduler();
      }

      if (callbacks.onStateChange) callbacks.onStateChange();
    }

    function stop(silent) {
      playGeneration++;
      isPlaying = false;
      outroArmed = false;
      pendingLoopWrap = false;
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
      scheduledBarEpochs.length = 0;
      pendingActivityCallbacks.length = 0;
      if (!silent) {
        if (callbacks.onStop) callbacks.onStop();
        if (callbacks.onStateChange) callbacks.onStateChange();
      }
    }

    function getVisualPosition() {
      if (!isPlaying || !audioCtx || !scheduledBarEpochs.length) {
        return { playing: false, section: 'main', barIndex: 0, beatFloat: 0, outroArmed };
      }
      const now = audioCtx.currentTime;
      let active = scheduledBarEpochs[0];
      for (let i = scheduledBarEpochs.length - 1; i >= 0; i--) {
        if (now >= scheduledBarEpochs[i].startSec) {
          active = scheduledBarEpochs[i];
          break;
        }
      }
      const elapsed = Math.max(0, now - active.startSec);
      const beatFloat = Math.min(active.beatsPerBar - 0.001, elapsed / active.secPerBeat);
      return {
        playing: true,
        section: active.section,
        barIndex: active.barIndex,
        beatFloat,
        beatsPerBar: active.beatsPerBar,
        barStartSec: active.startSec,
        secPerBeat: active.secPerBeat,
        nowSec: now,
        outroArmed
      };
    }

    function auditionChord(parsedChord) {
      if (!parsedChord || parsedChord.type !== 'chord') return;
      const ctx = ensureContext();
      const Chords = root.BackingTrack.Chords;
      const now = ctx.currentTime + 0.015;
      const guitarNotes = Chords.buildGuitarVoicing(parsedChord);
      const pianoVoicing = Chords.buildPianoVoicing(parsedChord, [], 3);
      const activeBank = getActiveDecodedBank();

      scheduleEventOnBus(ctx, buses, {
        instrument: 'guitar',
        notes: guitarNotes,
        durationBeats: 1.5,
        velocity: 0.65,
        articulation: 'strumDown'
      }, now, 0.55, trackers, activeBank);

      scheduleEventOnBus(ctx, buses, {
        instrument: 'piano',
        notes: pianoVoicing.all,
        durationBeats: 1.3,
        velocity: 0.42,
        articulation: 'pad'
      }, now, 0.55, trackers, activeBank);
    }

    function auditionNoteSequence(midiNotes, opts) {
      const notes = Array.isArray(midiNotes) ? midiNotes.filter((n) => Number.isFinite(Number(n))).map((n) => Math.round(Number(n))) : [];
      if (!notes.length) return;
      const options = opts || {};
      const ctx = ensureContext();
      const activeBank = getActiveDecodedBank();
      const inst = options.instrument === 'guitar' ? 'guitar' : 'piano';
      const mode = options.mode || 'melodic';
      const stepSec = Math.max(0.08, Number(options.stepSec) || 0.34);
      const durBeats = Math.max(0.3, Number(options.durBeats) || 1.1);
      const secPerBeat = 0.55;
      const baseWhen = ctx.currentTime + 0.02;

      if (options.droneMidi !== null && options.droneMidi !== undefined && Number.isFinite(Number(options.droneMidi))) {
        const totalDroneBeats = Math.max(1.8, ((notes.length * stepSec) + 0.6) / secPerBeat);
        scheduleEventOnBus(ctx, buses, {
          instrument: 'piano',
          notes: [Math.round(Number(options.droneMidi))],
          durationBeats: totalDroneBeats,
          velocity: 0.24,
          articulation: 'pad'
        }, baseWhen, secPerBeat, trackers, activeBank);
      }

      if (mode === 'harmonic') {
        scheduleEventOnBus(ctx, buses, {
          instrument: inst,
          notes,
          durationBeats: Math.max(1.6, durBeats),
          velocity: 0.66,
          articulation: inst === 'guitar' ? 'strumDown' : 'pad'
        }, baseWhen, secPerBeat, trackers, activeBank);
        return;
      }

      if (mode === 'arpeggioThenBlock') {
        const arpStep = Math.max(0.09, options.stepSec || 0.16);
        notes.forEach((midi, idx) => {
          scheduleEventOnBus(ctx, buses, {
            instrument: inst,
            notes: [midi],
            durationBeats: 1.5,
            velocity: 0.56,
            articulation: inst === 'guitar' ? 'arp' : 'pad'
          }, baseWhen + idx * arpStep, secPerBeat, trackers, activeBank);
        });
        const blockWhen = baseWhen + notes.length * arpStep + 0.26;
        scheduleEventOnBus(ctx, buses, {
          instrument: inst,
          notes,
          durationBeats: 2.2,
          velocity: 0.64,
          articulation: inst === 'guitar' ? 'strumDown' : 'pad'
        }, blockWhen, secPerBeat, trackers, activeBank);
        return;
      }

      // Default 'melodic': play notes sequentially
      notes.forEach((midi, idx) => {
        scheduleEventOnBus(ctx, buses, {
          instrument: inst,
          notes: [midi],
          durationBeats: durBeats,
          velocity: idx === 0 ? 0.68 : 0.62,
          articulation: inst === 'guitar' ? 'arp' : 'pad'
        }, baseWhen + idx * stepSec, secPerBeat, trackers, activeBank);
      });
    }

    function getUnmutedPreviewBuses(ctx) {
      const previewInput = ctx.createGain();
      previewInput.gain.value = 0.92;
      previewInput.connect(buses.compressor);
      return {
        channels: {
          piano: { input: previewInput },
          guitar: { input: previewInput },
          bass: { input: previewInput },
          drums: { input: previewInput }
        },
        clickGain: buses.clickGain,
        compressor: buses.compressor,
        masterGain: buses.masterGain,
        noiseBuffer: buses.noiseBuffer
      };
    }

    function auditionStrumPattern(steps, chord, bpm, beatsPerBar) {
      if (!Array.isArray(steps) || !steps.length) return;
      const ctx = ensureContext();
      const schedule = () => {
        const Chords = root.BackingTrack.Chords;
        const bpb = Number(beatsPerBar) || 4;
        const safeBpm = Math.max(40, Math.min(240, Number(bpm) || 100));
        const secPerBeat = 60 / safeBpm;
        const stepDurBeats = bpb / steps.length;
        const targetChord = (chord && chord.type === 'chord')
          ? chord
          : (Chords ? Chords.parseChord('Am', { root: 'A', mode: 'minor' }) : null);
        const voicing = (targetChord && Chords) ? Chords.buildGuitarVoicing(targetChord) : [45, 52, 57, 60, 64];
        const baseWhen = ctx.currentTime + 0.03;
        const activeBank = getActiveDecodedBank();
        const previewBuses = getUnmutedPreviewBuses(ctx);

        steps.forEach((tok, idx) => {
          if (!tok || tok === '-') return;
          const when = baseWhen + idx * stepDurBeats * secPerBeat;
          if (tok === 'X') {
            scheduleEventOnBus(ctx, previewBuses, {
              instrument: 'guitar',
              notes: voicing.slice(-4),
              durationBeats: 0.14,
              velocity: 0.68,
              articulation: 'mute',
              isMute: true
            }, when, secPerBeat, trackers, activeBank);
            return;
          }
          const isDown = tok === 'D' || tok === 'D>';
          const isAccent = tok === 'D>' || tok === 'U>';
          const chosenNotes = isAccent ? voicing : (isDown ? voicing : voicing.slice(-4));
          scheduleEventOnBus(ctx, previewBuses, {
            instrument: 'guitar',
            notes: chosenNotes,
            durationBeats: Math.max(0.28, stepDurBeats * 1.45),
            velocity: isAccent ? 0.92 : 0.66,
            articulation: isDown ? 'strumDown' : 'strumUp'
          }, when, secPerBeat, trackers, activeBank);
        });
      };
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        try {
          const p = ctx.resume();
          if (p && typeof p.then === 'function') {
            p.then(schedule, schedule);
            return;
          }
        } catch (_) {}
      }
      schedule();
    }

    function auditionBassPattern(steps, chord, bpm, beatsPerBar, instrumentMode) {
      if (!Array.isArray(steps) || !steps.length) return;
      const ctx = ensureContext();
      const schedule = () => {
        const Chords = root.BackingTrack.Chords;
        const BassGrooves = root.BackingTrack.BassGrooves;
        if (!BassGrooves) return;
        const bpb = Number(beatsPerBar) || 4;
        const safeBpm = Math.max(40, Math.min(240, Number(bpm) || 100));
        const secPerBeat = 60 / safeBpm;
        const stepDurBeats = bpb / steps.length;
        const targetChord = (chord && chord.type === 'chord')
          ? chord
          : (Chords ? Chords.parseChord('Am', { root: 'A', mode: 'minor' }) : null);
        const baseWhen = ctx.currentTime + 0.03;
        const activeBank = getActiveDecodedBank();
        const previewBuses = getUnmutedPreviewBuses(ctx);

        steps.forEach((tok, idx) => {
          if (!tok || tok === '-') return;
          const resolved = BassGrooves.resolveTargetNoteForToken(tok, targetChord, instrumentMode);
          if (!resolved) return;
          const when = baseWhen + idx * stepDurBeats * secPerBeat;
          if (resolved.isMute) {
            scheduleEventOnBus(ctx, previewBuses, {
              instrument: 'bass',
              notes: [instrumentMode === 'bass5' ? 23 : 28],
              durationBeats: 0.09,
              velocity: 0.42,
              articulation: 'mute',
              isMute: true
            }, when, secPerBeat, trackers, activeBank);
            return;
          }
          const isAccent = tok === 'R' || tok === '8';
          scheduleEventOnBus(ctx, previewBuses, {
            instrument: 'bass',
            notes: [resolved.midi],
            durationBeats: Math.max(0.22, stepDurBeats * 1.65),
            velocity: isAccent ? 0.92 : 0.76,
            articulation: 'finger'
          }, when, secPerBeat, trackers, activeBank);
        });
      };
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        try {
          const p = ctx.resume();
          if (p && typeof p.then === 'function') {
            p.then(schedule, schedule);
            return;
          }
        } catch (_) {}
      }
      schedule();
    }

    // Export full arrangement (Intro + Main + Outro) to 16-bit PCM WAV Blob
    async function exportWav(state) {
      const arranged = Patterns.generateTimelineEvents(state);
      const bpm = Math.max(40, Math.min(240, state.bpm || 100));
      const secPerBeat = 60 / bpm;
      const beatsPerBar = state.beatsPerBar || 4;
      const barDurSec = beatsPerBar * secPerBeat;

      const sequence = [];
      for (const secName of arranged.activeSectionNames) {
        const bars = arranged.sections[secName] || [];
        for (let i = 0; i < bars.length; i++) {
          sequence.push({ secName, barIndex: i, barEvents: bars[i] });
        }
      }

      const musicDurSec = sequence.length * barDurSec;
      const totalDurSec = musicDurSec + 1.8;
      const sampleRate = 44100;
      const totalFrames = Math.ceil(totalDurSec * sampleRate);

      const OfflineCtx = root.OfflineAudioContext || root.webkitOfflineAudioContext;
      const offCtx = new OfflineCtx(2, totalFrames, sampleRate);
      const offBuses = createMixerGraph(offCtx, offCtx.destination);

      let offDecodedBank = null;
      if (soundMode === 'sampled') {
        if (sampleStatus.state === 'idle' || sampleStatus.state === 'loading') {
          await fetchSampleAssets();
        }
        if (rawSampleBytes.size > 0) {
          offDecodedBank = await decodeSamplesForContext(offCtx);
        }
      }

      const anySolo = Object.values(mixerState).some((ch) => ch.solo);
      for (const [name, ch] of Object.entries(mixerState)) {
        const active = anySolo ? (ch.solo && !ch.muted) : !ch.muted;
        offBuses.channels[name].gain.gain.value = active ? ch.volume : 0;
      }

      const offTrackers = {
        bass: { activeEnv: null, activeGain: 0, stopTime: 0 },
        drums: { openHatEnv: null, openHatEnd: 0 }
      };

      sequence.forEach((item, seqIdx) => {
        const barStart = 0.05 + seqIdx * barDurSec;
        const evs = [
          ...item.barEvents.piano,
          ...item.barEvents.guitar,
          ...item.barEvents.bass,
          ...item.barEvents.drums
        ];
        for (const ev of evs) {
          scheduleEventOnBus(offCtx, offBuses, ev, barStart + ev.timeBeats * secPerBeat, secPerBeat, offTrackers, offDecodedBank);
        }
      });

      const rendered = await offCtx.startRendering();
      const wavBlob = audioBufferToWavBlob(rendered);
      const filename = `backing-track-${state.genre || 'rock'}-${bpm}bpm.wav`;
      return { blob: wavBlob, filename, durationSeconds: musicDurSec };
    }

    return {
      updateArrangement,
      play,
      stop,
      isPlaying: () => isPlaying,
      getContext: () => ensureContext(),
      getMasterNode: () => {
        ensureContext();
        return buses ? buses.masterGain : null;
      },
      armOutro,
      isOutroArmed: () => outroArmed,
      setLoopMode,
      setLoopRange,
      getLoopRange,
      setMetronome,
      setMetronomeSubdivision,
      getMetronomeSubdivision,
      setBpm,
      setMasterVolume,
      getMasterVolume,
      setMixerChannel,
      getMixerState,
      setSoundMode,
      getSoundMode,
      getSampleStatus,
      preloadSamples,
      getVisualPosition,
      auditionChord,
      auditionNoteSequence,
      auditionStrumPattern,
      auditionBassPattern,
      exportWav,
      setCallbacks(cb) {
        callbacks = Object.assign(callbacks, cb || {});
      }
    };
  }

  function floatChannelsToWavBlob(channels, sampleRate) {
    const channelList = Array.isArray(channels) ? channels.filter(Boolean) : [];
    const numChannels = Math.max(1, channelList.length);
    const sr = Math.max(8000, Math.round(Number(sampleRate) || 44100));
    const numFrames = channelList.length ? channelList[0].length : 0;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const dataSize = numFrames * blockAlign;
    const buf = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buf);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < numChannels; c++) {
        const ch = channelList[c];
        const raw = i < ch.length ? ch[i] : 0;
        const s = Math.max(-1, Math.min(1, raw));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }

    if (typeof Blob === 'function') {
      return new Blob([buf], { type: 'audio/wav' });
    }
    return new Uint8Array(buf);
  }

  function audioBufferToWavBlob(audioBuffer) {
    const channels = [];
    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      channels.push(audioBuffer.getChannelData(c));
    }
    return floatChannelsToWavBlob(channels, audioBuffer.sampleRate);
  }

  function normalizeLoopRange(range, mainBarCount) {
    const count = Math.floor(Number(mainBarCount) || 0);
    if (!range || count <= 0) return null;
    const rawStart = Number(range.startBar);
    const rawEnd = Number(range.endBar);
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) return null;
    const a = Math.max(0, Math.min(count - 1, Math.floor(rawStart)));
    const b = Math.max(0, Math.min(count - 1, Math.floor(rawEnd)));
    return { startBar: Math.min(a, b), endBar: Math.max(a, b) };
  }

  const AudioEngineAPI = {
    createEngine,
    normalizeLoopRange,
    audioBufferToWavBlob,
    floatChannelsToWavBlob,
    findNearestPitchedSample,
    getGuitarStringBuffer,
    createMixerGraph
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.AudioEngine = AudioEngineAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AudioEngineAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
