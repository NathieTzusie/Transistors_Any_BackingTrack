(function (root) {
  'use strict';

  const Chords = root.BackingTrack ? root.BackingTrack.Chords : require('./chords.js');

  const GENRES = {
    rock: {
      id: 'rock',
      name: 'Pop / Rock',
      shortName: '流行摇滚',
      swing: 0,
      description: '均衡清晰的流行摇滚伴奏，适合旋律与推弦 Solo 练习'
    },
    blues: {
      id: 'blues',
      name: 'Blues Shuffle',
      shortName: '布鲁斯摇摆',
      swing: 0.16,
      description: '经典三连音 Shuffle 摇摆律动，搭配电吉他五声音阶绝佳'
    },
    funk: {
      id: 'funk',
      name: 'Funk Groove',
      shortName: '放克律动',
      swing: 0.03,
      description: '16分切分闷音扫弦与跳跃贝斯线，练习切分与紧致扫弦'
    },
    jazz: {
      id: 'jazz',
      name: 'Jazz Swing',
      shortName: '爵士摇摆',
      swing: 0.17,
      description: 'Walking Bass 行走贝斯、Ride 叮叮镲与切分 Piano Comping'
    },
    ballad: {
      id: 'ballad',
      name: 'Bossa / Ballad',
      shortName: '抒情 / 波萨',
      swing: 0,
      description: '温暖分解琶音与柔和鼓边敲击，适合慢板旋律与延音表达'
    }
  };

  const COMPLEXITY_LEVELS = [
    { level: 1, name: 'Lv.1 极简', desc: '全音符铺底与稳定根音节拍，最容易听清和弦色彩' },
    { level: 2, name: 'Lv.2 基础', desc: '经典下上扫弦、根音-五音贝斯与标准鼓组律动' },
    { level: 3, name: 'Lv.3 律动', desc: '加入闷音切分、柱式切分伴奏、八度贝斯与过门加花' },
    { level: 4, name: 'Lv.4 活跃', desc: '丰富七九和弦声部、经过音贝斯行进与开放镲重音' },
    { level: 5, name: 'Lv.5 复杂', desc: '专业录音室级演奏：半音行走贝斯、抢拍预置与动态加花' }
  ];

  // Calculate swing offset in beats for a 16th-note step (0..15 or 0..23 in 6/8)
  function stepToTimeBeats(stepIdx, genre, beatsPerBar) {
    const base = stepIdx * 0.25;
    if (beatsPerBar === 6) return base;
    const swing = (GENRES[genre] && GENRES[genre].swing) || 0;
    if (!swing) return base;
    const mod4 = stepIdx % 4;
    if (mod4 === 2) return base + swing; // Swung offbeat 8th note
    if (mod4 === 3) return base + swing * 0.5;
    return base;
  }

  // Pick a bass MIDI note in E1 (28) .. G3 (55)
  function getRootBassMidi(chord) {
    if (!chord || chord.type !== 'chord') return null;
    const pc = chord.hasSlashBass ? chord.bassPc : chord.rootPc;
    let midi = 36 + pc; // C2..B2
    if (midi > 45) midi -= 12; // Keep low range E1 (28) .. A2 (45) -> C2=36..A2=45, or B1=35
    if (midi < 28) midi += 12;
    return midi;
  }

  function getFifthBassMidi(chord, rootMidi) {
    if (!chord || chord.type !== 'chord' || rootMidi == null) return null;
    const hasDim5 = chord.intervals.includes(6) && !chord.intervals.includes(7);
    const hasAug5 = chord.intervals.includes(8) && !chord.intervals.includes(7);
    const fifthInterval = hasDim5 ? 6 : (hasAug5 ? 8 : 7);
    let fifthMidi = rootMidi + fifthInterval;
    if (fifthMidi > 52) fifthMidi -= 12;
    return fifthMidi;
  }

  function getThirdBassMidi(chord, rootMidi) {
    if (!chord || chord.type !== 'chord' || rootMidi == null) return null;
    const iv = chord.intervals.includes(3) ? 3 : (chord.intervals.includes(4) ? 4 : 7);
    return rootMidi + iv;
  }

  function getApproachBassMidi(chord, nextChord, rootMidi) {
    if (!nextChord || nextChord.type !== 'chord') {
      return rootMidi + 7;
    }
    const nextRoot = getRootBassMidi(nextChord);
    if (nextRoot == null) return rootMidi + 5;
    // Half-step below or above nextRoot
    const candidate = nextRoot - 1 >= 28 ? nextRoot - 1 : nextRoot + 1;
    if (candidate === rootMidi) return nextRoot + 2;
    return candidate;
  }

  // Generate bar beat descriptors: resolved chord & attack flag at each beat
  function resolveBarBeats(barData, beatsPerBar, songKey, carryChord) {
    const rawBeats = (barData && barData.beats) || [];
    const resolved = [];
    let current = carryChord || null;

    for (let b = 0; b < beatsPerBar; b++) {
      const token = rawBeats[b] || 'hold';
      if (token === 'NC') {
        current = null;
        resolved.push({ beat: b, token: 'NC', chord: null, isChordAttack: false });
      } else if (token === 'hold') {
        resolved.push({ beat: b, token: 'hold', chord: current, isChordAttack: false });
      } else {
        const parsed = Chords.parseChord(token, songKey);
        if (parsed.valid && parsed.type === 'chord') {
          current = parsed;
          resolved.push({ beat: b, token: parsed.symbol, chord: parsed, isChordAttack: true });
        } else {
          current = null;
          resolved.push({ beat: b, token: 'NC', chord: null, isChordAttack: false });
        }
      }
    }

    return { resolved, exitChord: current };
  }

  // --- PIANO EVENT GENERATOR ---
  function generatePianoBar(ctx) {
    const { resolvedBeats, beatsPerBar, genre, complexity, prevPianoVoicing } = ctx;
    const events = [];
    let lastVoicing = prevPianoVoicing || [];
    const stepsPerBar = beatsPerBar * 4;

    // Cache voicings per beat so mid-bar chord changes switch cleanly
    const beatVoicings = resolvedBeats.map((rb) => {
      if (!rb.chord) return null;
      const v = Chords.buildPianoVoicing(rb.chord, lastVoicing, complexity);
      lastVoicing = v.rightHand;
      return v;
    });

    // Helper: push piano event
    const addPiano = (stepIdx, durBeats, notes, vel, art) => {
      if (!notes || !notes.length) return;
      events.push({
        instrument: 'piano',
        timeBeats: stepToTimeBeats(stepIdx, genre, beatsPerBar),
        durationBeats: durBeats,
        notes,
        velocity: vel,
        articulation: art || 'comp'
      });
    };

    for (let step = 0; step < stepsPerBar; step++) {
      const beatIdx = Math.floor(step / 4);
      const sub = step % 4;
      const rb = resolvedBeats[beatIdx];
      if (!rb || !rb.chord) continue; // Strict NC / empty Intro-Outro silence

      const voicing = beatVoicings[beatIdx];
      if (!voicing) continue;

      const isBarStart = step === 0;
      const isBeatStart = sub === 0;
      const isForcedAttack = isBeatStart && rb.isChordAttack;

      // Determine how long until next chord attack or bar end
      let beatsUntilNextChange = 1;
      for (let b = beatIdx + 1; b < beatsPerBar; b++) {
        if (resolvedBeats[b].isChordAttack || !resolvedBeats[b].chord) break;
        beatsUntilNextChange++;
      }

      if (complexity === 1) {
        if (isBarStart || isForcedAttack) {
          addPiano(step, Math.max(0.9, beatsUntilNextChange - 0.08), voicing.all, 0.56, 'pad');
        }
        continue;
      }

      if (beatsPerBar === 6) {
        const rh = voicing.rightHand;
        if (complexity === 2) {
          if (isBarStart || isForcedAttack || (isBeatStart && beatIdx === 3)) {
            addPiano(step, Math.min(2.6, Math.max(0.9, beatsUntilNextChange - 0.12)), voicing.all, beatIdx === 0 || isForcedAttack ? 0.62 : 0.54, 'comp');
          }
        } else {
          // Lv.3-5 rolling 6/8 Slow Blues / Gospel piano arpeggio
          if (isBeatStart) {
            if (beatIdx === 0 || isForcedAttack) {
              addPiano(step, Math.min(2.7, Math.max(1.2, beatsUntilNextChange - 0.1)), voicing.leftHand, 0.6, 'pad');
              addPiano(step, 0.9, [rh[0]], 0.58, 'arp');
            } else if (beatIdx === 1) {
              addPiano(step, 0.78, [rh[Math.min(1, rh.length - 1)]], 0.48, 'arp');
            } else if (beatIdx === 2) {
              addPiano(step, 0.78, [rh[Math.min(2, rh.length - 1)]], 0.52, 'arp');
            } else if (beatIdx === 3) {
              addPiano(step, 1.35, rh, 0.6, 'comp');
            } else if (beatIdx === 4) {
              addPiano(step, 0.78, [rh[Math.min(1, rh.length - 1)]], 0.47, 'arp');
            } else if (beatIdx === 5) {
              addPiano(step, 0.78, [rh[rh.length - 1]], 0.5, 'arp');
            }
          } else if (complexity === 5 && sub === 2 && (beatIdx === 2 || beatIdx === 5)) {
            addPiano(step, 0.35, [rh[rh.length - 1]], 0.4, 'arp');
          }
        }
        continue;
      }

      if (genre === 'ballad') {
        if (complexity === 2) {
          if (isBarStart || isForcedAttack) {
            addPiano(step, Math.max(0.9, beatsUntilNextChange - 0.1), voicing.all, 0.62, 'pad');
          } else if (isBeatStart && beatIdx === 2) {
            addPiano(step, 1.5, voicing.rightHand, 0.44, 'comp');
          }
        } else if (complexity === 3) {
          if (isBarStart || isForcedAttack) {
            addPiano(step, 1.3, voicing.leftHand, 0.58, 'pad');
            addPiano(step, 0.85, voicing.rightHand, 0.58, 'comp');
          } else if (sub === 2 && beatIdx % 2 === 1) {
            addPiano(step, 0.6, voicing.rightHand, 0.45, 'comp');
          } else if (isBeatStart && beatIdx === 2) {
            addPiano(step, 1.2, voicing.all, 0.54, 'comp');
          }
        } else {
          // Lv 4-5 Ballad broken chord arpeggio + warm pad
          if (isBarStart || isForcedAttack) {
            addPiano(step, 1.6, voicing.leftHand, 0.6, 'pad');
          }
          const rh = voicing.rightHand;
          if (sub === 0) {
            addPiano(step, 0.45, [rh[0]], 0.52, 'arp');
          } else if (sub === 2) {
            addPiano(step, 0.45, rh.slice(1, 3), 0.48, 'arp');
          } else if (complexity === 5 && sub === 3 && beatIdx % 2 === 1) {
            addPiano(step, 0.3, [rh[rh.length - 1]], 0.42, 'arp');
          }
        }
        continue;
      }

      if (genre === 'jazz') {
        // Jazz comping patterns (Charleston & syncopated offbeats)
        if (complexity === 2) {
          if (isBarStart || isForcedAttack || (isBeatStart && beatIdx === 2)) {
            addPiano(step, 0.75, voicing.all, 0.55, 'comp');
          }
        } else if (complexity === 3) {
          if (isBarStart || isForcedAttack) {
            addPiano(step, 0.65, voicing.all, 0.6, 'comp');
          } else if (beatIdx === 1 && sub === 2) {
            addPiano(step, 0.55, voicing.rightHand, 0.52, 'comp');
          } else if (beatIdx === 3 && sub === 2 && beatsPerBar >= 4) {
            addPiano(step, 0.45, voicing.rightHand, 0.48, 'comp');
          }
        } else {
          // Lv 4-5 Jazz syncopated comping
          if (isBarStart || isForcedAttack) {
            addPiano(step, 0.55, voicing.all, 0.62, 'comp');
          } else if ((beatIdx === 0 && sub === 2) || (beatIdx === 1 && sub === 2) || (beatIdx === 2 && sub === 2 && complexity === 5) || (beatIdx === 3 && sub === 2)) {
            addPiano(step, 0.42, voicing.rightHand, 0.48 + (complexity === 5 ? 0.06 : 0), 'comp');
          } else if (complexity === 5 && beatIdx === 2 && sub === 0) {
            addPiano(step, 0.35, voicing.leftHand, 0.45, 'comp');
          }
        }
        continue;
      }

      if (genre === 'funk') {
        if (complexity === 2) {
          if (isBarStart || isForcedAttack || (isBeatStart && beatIdx === 2)) {
            addPiano(step, 0.45, voicing.all, 0.6, 'comp');
          }
        } else if (complexity === 3) {
          if (isBarStart || isForcedAttack || (beatIdx === 1 && sub === 2) || (beatIdx === 2 && sub === 3)) {
            addPiano(step, 0.3, voicing.rightHand, 0.62, 'comp');
          }
          if (isBeatStart && (beatIdx === 0 || beatIdx === 2)) {
            addPiano(step, 0.4, voicing.leftHand, 0.55, 'comp');
          }
        } else {
          // Lv 4-5 Funk staccato clav-like chops
          const funkHits = complexity === 4
            ? [0, 3, 6, 10, 14]
            : [0, 3, 6, 9, 10, 12, 14, 15];
          if (isForcedAttack || funkHits.includes(step)) {
            const isStrong = step === 0 || step === 6 || step === 10;
            addPiano(step, 0.24, isStrong ? voicing.all : voicing.rightHand, isStrong ? 0.68 : 0.52, 'comp');
          }
        }
        continue;
      }

      // Rock & Blues Piano
      if (complexity === 2) {
        if (isBarStart || isForcedAttack || (isBeatStart && beatIdx === 2)) {
          addPiano(step, 1.4, voicing.all, 0.6, 'comp');
        }
      } else if (complexity === 3) {
        if (isBarStart || isForcedAttack) {
          addPiano(step, 0.75, voicing.all, 0.64, 'comp');
        } else if (isBeatStart) {
          addPiano(step, 0.65, voicing.rightHand, 0.54, 'comp');
        } else if (sub === 2 && beatIdx === 1) {
          addPiano(step, 0.45, voicing.rightHand, 0.46, 'comp');
        }
      } else if (complexity === 4) {
        if (isBarStart || isForcedAttack) {
          addPiano(step, 0.65, voicing.all, 0.66, 'comp');
        } else if (isBeatStart) {
          addPiano(step, 0.45, voicing.rightHand, 0.56, 'comp');
        } else if (sub === 2 && (beatIdx === 1 || beatIdx === 3)) {
          addPiano(step, 0.35, voicing.rightHand, 0.48, 'comp');
        }
      } else {
        // Lv 5 Rock/Blues energetic comping + anticipation
        if (isBarStart || isForcedAttack) {
          addPiano(step, 0.5, voicing.all, 0.7, 'comp');
        } else if (isBeatStart) {
          addPiano(step, 0.42, voicing.rightHand, 0.58, 'comp');
        } else if (sub === 2) {
          addPiano(step, 0.32, voicing.rightHand, 0.47, 'comp');
        } else if (sub === 3 && beatIdx === 2) {
          addPiano(step, 0.25, [voicing.rightHand[0], voicing.rightHand[voicing.rightHand.length - 1]], 0.44, 'comp');
        }
      }
    }

    return { events, exitVoicing: lastVoicing };
  }

  // --- ACOUSTIC GUITAR EVENT GENERATOR ---
  function generateGuitarBar(ctx) {
    const { resolvedBeats, beatsPerBar, genre, complexity } = ctx;
    const events = [];
    const stepsPerBar = beatsPerBar * 4;

    const beatVoicings = resolvedBeats.map((rb) => {
      if (!rb.chord) return null;
      return Chords.buildGuitarVoicing(rb.chord);
    });

    const addStrum = (stepIdx, durBeats, notes, vel, dir) => {
      if (dir !== 'mute' && (!notes || !notes.length)) return;
      events.push({
        instrument: 'guitar',
        timeBeats: stepToTimeBeats(stepIdx, genre, beatsPerBar),
        durationBeats: durBeats,
        notes: dir === 'mute' ? [] : (dir === 'up' ? notes.slice().reverse() : notes),
        velocity: vel,
        articulation: dir === 'mute' ? 'mute' : (dir === 'arp' ? 'arp' : (dir === 'up' ? 'strumUp' : 'strumDown'))
      });
    };

    for (let step = 0; step < stepsPerBar; step++) {
      const beatIdx = Math.floor(step / 4);
      const sub = step % 4;
      const rb = resolvedBeats[beatIdx];
      if (!rb || !rb.chord) continue; // Strict NC / empty Intro-Outro silence

      const notes = beatVoicings[beatIdx];
      if (!notes || !notes.length) continue;

      const isBarStart = step === 0;
      const isForcedAttack = sub === 0 && rb.isChordAttack;

      if (complexity === 1) {
        if (isBarStart || isForcedAttack) {
          addStrum(step, beatsPerBar === 6 ? 2.6 : 1.8, notes, 0.65, 'down');
        }
        continue;
      }

      if (beatsPerBar === 6) {
        if (complexity === 2) {
          if (isBarStart || isForcedAttack) {
            addStrum(step, 2.6, notes, 0.64, 'down');
          } else if (sub === 0 && beatIdx === 3) {
            addStrum(step, 2.4, notes.slice(1), 0.54, 'down');
          }
        } else {
          // Lv.3-5 sweeping 6/8 slow-blues acoustic arpeggio
          const arpIdx = [0, 2, 3, 5, 4, 3];
          if (sub === 0) {
            const strIdx = Math.min(notes.length - 1, arpIdx[beatIdx % arpIdx.length]);
            const vel = beatIdx === 0 ? 0.66 : (beatIdx === 3 ? 0.62 : 0.48);
            addStrum(step, 1.15, [notes[strIdx]], vel, 'arp');
            if (isForcedAttack && strIdx !== 0) {
              addStrum(step, 1.6, [notes[0]], 0.64, 'arp');
            }
          } else if (complexity === 5 && beatIdx === 5 && sub === 2) {
            addStrum(step, 0.45, [notes[notes.length - 1]], 0.42, 'arp');
          }
        }
        continue;
      }

      if (genre === 'ballad') {
        // Fingerpicked arpeggio patterns
        if (complexity === 2) {
          if (isBarStart || isForcedAttack) {
            addStrum(step, 1.6, notes, 0.62, 'down');
          } else if (sub === 0 && beatIdx === 2) {
            addStrum(step, 1.2, notes.slice(1), 0.5, 'up');
          }
        } else {
          // Arpeggio string-by-string across 8th notes (or 16th at Lv5)
          const idxOrder = [0, 2, 3, 4, 5, 4, 3, 4];
          if (sub === 0 || sub === 2) {
            const eighthIdx = Math.floor(step / 2) % idxOrder.length;
            const strIdx = Math.min(notes.length - 1, idxOrder[eighthIdx]);
            addStrum(step, 0.9, [notes[strIdx]], sub === 0 ? 0.62 : 0.5, 'arp');
            if (isForcedAttack && strIdx !== 0) {
              addStrum(step, 1.1, [notes[0]], 0.64, 'arp');
            }
          } else if (complexity === 5 && (step === 7 || step === 15)) {
            const highNote = notes[notes.length - 1];
            addStrum(step, 0.4, [highNote], 0.42, 'arp');
          }
        }
        continue;
      }

      if (genre === 'jazz') {
        if (complexity === 2) {
          if (isBarStart || isForcedAttack || (sub === 0 && beatIdx === 2)) {
            addStrum(step, 0.7, notes.slice(0, 4), 0.58, 'down');
          }
        } else if (complexity === 3) {
          // Freddie Green quarter-note acoustic guitar pulse
          if (sub === 0) {
            addStrum(step, 0.55, notes.slice(0, 4), beatIdx % 2 === 0 ? 0.62 : 0.5, 'down');
          }
        } else {
          // Syncopated jazz guitar comping
          if (isForcedAttack || sub === 0) {
            addStrum(step, 0.48, notes.slice(0, 4), beatIdx === 0 || beatIdx === 2 ? 0.62 : 0.48, 'down');
          } else if (complexity === 5 && (step === 6 || step === 14)) {
            addStrum(step, 0.35, notes.slice(-3), 0.46, 'up');
          }
        }
        continue;
      }

      if (genre === 'funk') {
        if (complexity === 2) {
          if (isForcedAttack || step === 0 || step === 8) {
            addStrum(step, 0.35, notes.slice(-4), 0.65, 'down');
          } else if (step === 6 || step === 14) {
            addStrum(step, 0.25, notes.slice(-3), 0.52, 'up');
          }
        } else if (complexity === 3) {
          // Classic 16th funk scratch & accent
          if (isForcedAttack || step === 0 || step === 6 || step === 10) {
            addStrum(step, 0.25, notes.slice(-4), 0.66, step === 6 ? 'up' : 'down');
          } else if (step === 2 || step === 4 || step === 8 || step === 12 || step === 14) {
            addStrum(step, 0.12, [], 0.44, 'mute');
          }
        } else {
          // Lv 4-5 tight 16th funk rhythm guitar
          const accentSteps = complexity === 4 ? [0, 3, 6, 10, 14] : [0, 3, 6, 9, 10, 14, 15];
          if (isForcedAttack || accentSteps.includes(step)) {
            const isUp = step % 4 === 2 || step % 4 === 3;
            addStrum(step, 0.2, notes.slice(-4), step === 0 ? 0.72 : 0.58, isUp ? 'up' : 'down');
          } else if (complexity === 5 || step % 2 === 0) {
            addStrum(step, 0.1, [], 0.38, 'mute');
          }
        }
        continue;
      }

      if (genre === 'blues') {
        if (complexity === 2) {
          if (isForcedAttack || step === 0 || step === 8) {
            addStrum(step, 0.85, notes, 0.65, 'down');
          } else if (step === 6 || step === 14) {
            addStrum(step, 0.4, notes.slice(-3), 0.52, 'up');
          }
        } else {
          // Blues shuffle strum
          if (isForcedAttack || sub === 0) {
            addStrum(step, 0.55, notes, beatIdx === 0 || beatIdx === 2 ? 0.66 : 0.54, 'down');
          } else if (sub === 2 && (complexity >= 4 || beatIdx === 1 || beatIdx === 3)) {
            addStrum(step, 0.32, notes.slice(-3), 0.48, 'up');
          }
        }
        continue;
      }

      // Rock / Pop strumming patterns
      if (complexity === 2) {
        // D - D U - U D U
        if (isForcedAttack || step === 0 || step === 4 || step === 12) {
          addStrum(step, 0.7, notes, 0.65, 'down');
        } else if (step === 6 || step === 10 || step === 14) {
          addStrum(step, 0.45, notes.slice(-4), 0.52, 'up');
        }
      } else if (complexity === 3) {
        if (isForcedAttack || step === 0 || step === 4 || step === 12) {
          addStrum(step, 0.55, notes, 0.68, 'down');
        } else if (step === 6 || step === 10 || step === 14) {
          addStrum(step, 0.4, notes.slice(-4), 0.56, 'up');
        } else if (step === 8) {
          addStrum(step, 0.14, [], 0.42, 'mute');
        }
      } else if (complexity === 4) {
        if (isForcedAttack || step === 0 || step === 4 || step === 8 || step === 12) {
          addStrum(step, 0.45, notes, step === 0 ? 0.72 : 0.6, 'down');
        } else if (step === 6 || step === 10 || step === 14) {
          addStrum(step, 0.35, notes.slice(-4), 0.54, 'up');
        } else if (step === 2 || step === 11) {
          addStrum(step, 0.12, [], 0.38, 'mute');
        }
      } else {
        // Lv 5 full 16th acoustic strumming + chucks
        if (isForcedAttack || step === 0 || step === 4 || step === 8 || step === 12) {
          addStrum(step, 0.38, notes, step === 0 ? 0.74 : 0.62, 'down');
        } else if (step === 2 || step === 6 || step === 10 || step === 14) {
          addStrum(step, 0.3, notes.slice(-4), 0.52, 'up');
        } else if (step === 3 || step === 7 || step === 11 || step === 15) {
          addStrum(step, 0.1, [], 0.36, 'mute');
        }
      }
    }

    return events;
  }

  // --- BASS EVENT GENERATOR ---
  function generateBassBar(ctx) {
    const { resolvedBeats, beatsPerBar, genre, complexity, nextBarFirstChord } = ctx;
    const events = [];
    const stepsPerBar = beatsPerBar * 4;

    const addBass = (stepIdx, durBeats, midi, vel) => {
      if (midi == null) return;
      events.push({
        instrument: 'bass',
        timeBeats: stepToTimeBeats(stepIdx, genre, beatsPerBar),
        durationBeats: durBeats,
        notes: [midi],
        velocity: vel,
        articulation: 'bass'
      });
    };

    for (let step = 0; step < stepsPerBar; step++) {
      const beatIdx = Math.floor(step / 4);
      const sub = step % 4;
      const rb = resolvedBeats[beatIdx];
      if (!rb || !rb.chord) continue; // Strict NC / empty Intro-Outro silence

      const rootMidi = getRootBassMidi(rb.chord);
      const fifthMidi = getFifthBassMidi(rb.chord, rootMidi);
      const thirdMidi = getThirdBassMidi(rb.chord, rootMidi);
      const octMidi = rootMidi + 12;

      // Determine next chord for approach tones on the last beat
      let nextChord = null;
      for (let b = beatIdx + 1; b < beatsPerBar; b++) {
        if (resolvedBeats[b].isChordAttack) {
          nextChord = resolvedBeats[b].chord;
          break;
        }
      }
      if (!nextChord && beatIdx === beatsPerBar - 1) {
        nextChord = nextBarFirstChord;
      }

      const isBarStart = step === 0;
      const isForcedAttack = sub === 0 && rb.isChordAttack;

      if (complexity === 1) {
        if (isBarStart || isForcedAttack) {
          addBass(step, beatsPerBar === 6 ? 2.6 : 1.8, rootMidi, 0.72);
        }
        continue;
      }

      if (beatsPerBar === 6) {
        if (complexity === 2) {
          if (isBarStart || isForcedAttack) {
            addBass(step, 2.6, rootMidi, 0.76);
          } else if (sub === 0 && beatIdx === 3) {
            addBass(step, 2.6, fifthMidi, 0.7);
          }
        } else if (complexity === 3) {
          if (sub === 0) {
            if (isBarStart || isForcedAttack) addBass(step, 1.8, rootMidi, 0.78);
            else if (beatIdx === 2) addBass(step, 0.85, fifthMidi, 0.66);
            else if (beatIdx === 3) addBass(step, 1.8, octMidi <= 55 ? octMidi : rootMidi, 0.72);
            else if (beatIdx === 5) addBass(step, 0.85, getApproachBassMidi(rb.chord, nextChord, rootMidi), 0.64);
          }
        } else {
          // Lv.4-5 classic 6/8 walking slow-blues bass line
          if (sub === 0) {
            const walkNotes = [
              rootMidi,
              thirdMidi,
              fifthMidi,
              octMidi <= 55 ? octMidi : fifthMidi,
              fifthMidi,
              getApproachBassMidi(rb.chord, nextChord, rootMidi)
            ];
            const pitch = isForcedAttack ? rootMidi : walkNotes[beatIdx % 6];
            addBass(step, 0.86, pitch, beatIdx === 0 || beatIdx === 3 ? 0.8 : 0.64);
          } else if (complexity === 5 && beatIdx === 5 && sub === 2) {
            addBass(step, 0.35, getApproachBassMidi(rb.chord, nextChord, rootMidi), 0.56);
          }
        }
        continue;
      }

      if (genre === 'jazz') {
        // Walking bass line across every beat!
        if (sub === 0) {
          if (beatIdx === 0 || isForcedAttack) {
            addBass(step, 0.92, rootMidi, 0.76);
          } else if (beatIdx === 1) {
            addBass(step, 0.92, complexity >= 3 ? thirdMidi : rootMidi, 0.68);
          } else if (beatIdx === 2) {
            addBass(step, 0.92, fifthMidi, 0.7);
          } else {
            const approach = complexity >= 3
              ? getApproachBassMidi(rb.chord, nextChord, rootMidi)
              : fifthMidi;
            addBass(step, 0.92, approach, 0.68);
          }
        } else if (complexity === 5 && beatIdx === 3 && sub === 2) {
          // Subtle ghost skip note before bar 1
          addBass(step, 0.3, getApproachBassMidi(rb.chord, nextChord, rootMidi), 0.52);
        }
        continue;
      }

      if (genre === 'ballad') {
        // Bossa / Ballad root-fifth feel
        if (complexity === 2) {
          if (isBarStart || isForcedAttack) addBass(step, 1.8, rootMidi, 0.72);
          else if (sub === 0 && beatIdx === 2) addBass(step, 1.6, fifthMidi, 0.64);
        } else {
          if (isBarStart || isForcedAttack) {
            addBass(step, 1.35, rootMidi, 0.74);
          } else if (step === 6) {
            addBass(step, 0.45, fifthMidi, 0.6);
          } else if (step === 8) {
            addBass(step, 1.35, fifthMidi, 0.68);
          } else if (complexity >= 4 && step === 14) {
            addBass(step, 0.45, complexity === 5 ? getApproachBassMidi(rb.chord, nextChord, rootMidi) : rootMidi, 0.62);
          }
        }
        continue;
      }

      if (genre === 'funk') {
        if (complexity === 2) {
          if (isForcedAttack || step === 0 || step === 8) addBass(step, 0.7, rootMidi, 0.78);
          else if (step === 14) addBass(step, 0.35, octMidi, 0.66);
        } else if (complexity === 3) {
          if (isForcedAttack || step === 0) addBass(step, 0.55, rootMidi, 0.8);
          else if (step === 6) addBass(step, 0.25, octMidi, 0.68);
          else if (step === 8) addBass(step, 0.45, rootMidi, 0.74);
          else if (step === 10) addBass(step, 0.28, fifthMidi, 0.68);
          else if (step === 14) addBass(step, 0.32, octMidi, 0.68);
        } else {
          // Lv 4-5 syncopated funk bass with octave pops
          const pattern = complexity === 4 ? [0, 3, 6, 8, 10, 14] : [0, 2, 3, 6, 8, 10, 12, 14, 15];
          if (isForcedAttack || pattern.includes(step)) {
            let note = rootMidi;
            if (step === 6 || step === 14) note = octMidi;
            else if (step === 10) note = fifthMidi;
            else if (step === 3 || step === 15) note = complexity === 5 ? getApproachBassMidi(rb.chord, nextChord, rootMidi) : fifthMidi;
            addBass(step, 0.26, note, step === 0 ? 0.84 : 0.66);
          }
        }
        continue;
      }

      if (genre === 'blues') {
        // Blues Shuffle walking boogie
        if (complexity === 2) {
          if (isForcedAttack || sub === 0) {
            addBass(step, 0.85, beatIdx % 2 === 0 ? rootMidi : fifthMidi, 0.76);
          }
        } else {
          const boogie = [rootMidi, thirdMidi, fifthMidi, rootMidi + 9];
          if (sub === 0) {
            addBass(step, 0.62, boogie[beatIdx % 4], 0.78);
          } else if (complexity >= 4 && sub === 2) {
            const skipNote = beatIdx === 3 && complexity === 5
              ? getApproachBassMidi(rb.chord, nextChord, rootMidi)
              : rootMidi;
            addBass(step, 0.32, skipNote, 0.6);
          }
        }
        continue;
      }

      // Rock / Pop Bass
      if (complexity === 2) {
        if (isForcedAttack || step === 0 || step === 8) {
          addBass(step, 1.4, beatIdx === 2 && !isForcedAttack ? fifthMidi : rootMidi, 0.78);
        }
      } else if (complexity === 3) {
        if (isForcedAttack || step === 0 || step === 8) {
          addBass(step, 0.85, rootMidi, 0.8);
        } else if (step === 6 || step === 10) {
          addBass(step, 0.42, fifthMidi, 0.68);
        } else if (step === 14) {
          addBass(step, 0.42, rootMidi, 0.66);
        }
      } else if (complexity === 4) {
        if (sub === 0 || sub === 2) {
          const note = (beatIdx === 3 && sub === 2)
            ? getApproachBassMidi(rb.chord, nextChord, rootMidi)
            : (beatIdx === 2 && sub === 0 ? fifthMidi : rootMidi);
          addBass(step, 0.44, note, sub === 0 ? 0.78 : 0.64);
        }
      } else {
        // Lv 5 driving 8ths + syncopated pushes + passing tone
        if (isForcedAttack || sub === 0 || sub === 2 || step === 7 || step === 15) {
          let note = rootMidi;
          if (beatIdx === 1 && sub === 2) note = fifthMidi;
          else if (beatIdx === 2 && sub === 2) note = octMidi;
          else if (beatIdx === 3 && sub === 2) note = getApproachBassMidi(rb.chord, nextChord, rootMidi);
          else if (step === 15) note = getApproachBassMidi(rb.chord, nextChord, rootMidi);
          addBass(step, 0.36, note, sub === 0 ? 0.82 : 0.62);
        }
      }
    }

    return events;
  }

  // --- DRUMS EVENT GENERATOR ---
  function generateDrumsBar(ctx) {
    const {
      beatsPerBar,
      genre,
      complexity,
      section,
      barIndexInSection,
      totalBarsInSection,
      hasChordsInBar
    } = ctx;

    const events = [];
    const stepsPerBar = beatsPerBar * 4;
    const isLastBarInSection = barIndexInSection === totalBarsInSection - 1;
    const isFillBar = (isLastBarInSection && section === 'intro')
      || ((barIndexInSection % 4 === 3 || isLastBarInSection) && complexity >= 3);

    const addDrum = (stepIdx, drumType, vel) => {
      events.push({
        instrument: 'drums',
        timeBeats: stepToTimeBeats(stepIdx, genre, beatsPerBar),
        durationBeats: 0.25,
        drumType,
        velocity: vel,
        articulation: 'drum'
      });
    };

    // Special drums-only Outro ending on final bar
    if (section === 'outro' && !hasChordsInBar && isLastBarInSection) {
      if (totalBarsInSection > 1) {
        // Previous outro bars played groove + fill; final bar lands crisp closing hit
        addDrum(0, 'kick', 0.92);
        addDrum(0, 'crash', 0.86);
        addDrum(0, 'snare', 0.72);
        return events;
      } else if (beatsPerBar === 6) {
        // Single-bar 6/8 drums-only outro
        addDrum(0, 'kick', 0.85);
        addDrum(0, 'closedHat', 0.65);
        addDrum(8, 'tomHigh', 0.72);
        addDrum(12, 'snare', 0.8);
        addDrum(16, 'tomMid', 0.76);
        addDrum(20, 'kick', 0.92);
        addDrum(20, 'crash', 0.86);
        return events;
      } else {
        // Single-bar drums-only outro: groove beat 1-2, quick fill beat 3, crash+kick beat 4
        addDrum(0, 'kick', 0.85);
        addDrum(0, 'closedHat', 0.65);
        addDrum(4, 'snare', 0.8);
        addDrum(4, 'closedHat', 0.6);
        addDrum(8, 'tomHigh', 0.72);
        addDrum(10, 'tomMid', 0.76);
        addDrum(12, 'kick', 0.92);
        addDrum(12, 'crash', 0.86);
        return events;
      }
    }

    // Special drums-only Intro bar (clean groove / count-in feel + transition fill)
    if (section === 'intro' && !hasChordsInBar) {
      if (barIndexInSection === 0 && totalBarsInSection >= 2) {
        // Bar 1 of drums-only intro: crisp hi-hat count + light groove
        for (let b = 0; b < beatsPerBar; b++) {
          addDrum(b * 4, 'closedHat', b === 0 ? 0.8 : (beatsPerBar === 6 && b === 3 ? 0.74 : 0.62));
          if (complexity >= 2 && b === (beatsPerBar === 6 ? 3 : 2)) addDrum(b * 4, 'kick', 0.72);
          if (complexity >= 3 && b === (beatsPerBar === 6 ? 5 : 3)) addDrum(b * 4 + (beatsPerBar === 6 ? 0 : 2), 'snare', 0.62);
        }
        return events;
      }
    }

    // Crash on Bar 1 of Main or section entry
    if (barIndexInSection === 0 && (section === 'main' || (section === 'intro' && hasChordsInBar))) {
      if (complexity >= 2) {
        addDrum(0, 'crash', 0.75);
      }
    }

    // Dedicated compound 6/8 Slow Blues drum groove
    if (beatsPerBar === 6) {
      for (let step = 0; step < stepsPerBar; step++) {
        const beatIdx = Math.floor(step / 4);
        const sub = step % 4;
        const inFillZone = isFillBar && beatIdx >= 4;

        if (inFillZone) {
          if (beatIdx === 4 && sub === 0) addDrum(step, 'snare', 0.76);
          if (beatIdx === 4 && sub === 2 && complexity >= 4) addDrum(step, 'tomHigh', 0.72);
          if (beatIdx === 5 && sub === 0) addDrum(step, 'tomMid', 0.76);
          if (beatIdx === 5 && sub === 2 && complexity >= 4) addDrum(step, 'tomLow', 0.8);
          continue;
        }

        if (sub === 0) {
          const rideType = complexity >= 4
            ? (beatIdx === 0 ? 'rideBell' : 'ride')
            : 'closedHat';
          const hatVel = (beatIdx === 0 || beatIdx === 3) ? 0.72 : 0.48;
          addDrum(step, rideType, hatVel);
        }

        // Kick on beat 1 (step 0), pickup on beat 6 (step 20) at Lv.2+, syncopated step 10 at Lv.4+
        if (step === 0) {
          addDrum(step, 'kick', 0.9);
        } else if (complexity >= 2 && step === 20) {
          addDrum(step, 'kick', 0.72);
        } else if (complexity >= 4 && step === 10) {
          addDrum(step, 'kick', 0.66);
        }

        // Fat Slow Blues backbeat snare on beat 4 (index 3, step 12)
        if (step === 12) {
          addDrum(step, complexity === 1 ? 'rim' : 'snare', complexity === 1 ? 0.68 : 0.88);
        } else if (complexity >= 4 && step === 22) {
          addDrum(step, 'ghostSnare', 0.36);
        }
      }
      return events;
    }

    for (let step = 0; step < stepsPerBar; step++) {
      const beatIdx = Math.floor(step / 4);
      const sub = step % 4;
      const inFillZone = isFillBar && beatIdx === beatsPerBar - 1;

      if (inFillZone) {
        // Musical drum fill on last beat of section/phrase
        if (genre === 'jazz') {
          if (sub === 0) addDrum(step, 'snare', 0.74);
          if (sub === 2) addDrum(step, 'tomHigh', 0.72);
          if (sub === 3 && complexity >= 4) addDrum(step, 'kick', 0.75);
        } else if (genre === 'ballad') {
          if (sub === 0) addDrum(step, 'rim', 0.65);
          if (sub === 2) addDrum(step, 'tomMid', 0.65);
        } else {
          if (sub === 0) addDrum(step, 'snare', 0.78);
          if (sub === 1 && complexity >= 4) addDrum(step, 'snare', 0.64);
          if (sub === 2) addDrum(step, 'tomHigh', 0.75);
          if (sub === 3 && complexity >= 4) addDrum(step, 'tomLow', 0.78);
          if (sub === 0) addDrum(step, 'kick', 0.72);
        }
        continue;
      }

      if (genre === 'jazz') {
        // Ride pattern: 1, 2, 2&, 3, 4, 4&
        if (sub === 0) {
          addDrum(step, complexity >= 4 && beatIdx % 2 === 0 ? 'rideBell' : 'ride', beatIdx === 0 ? 0.78 : 0.64);
        } else if (sub === 2 && (beatIdx === 1 || beatIdx === 3)) {
          addDrum(step, 'ride', 0.56);
        }
        // Hi-hat chick on 2 & 4
        if (sub === 0 && (beatIdx === 1 || beatIdx === 3)) {
          addDrum(step, 'closedHat', 0.62);
        }
        // Feathered kick & comping snare
        if (step === 0 || (complexity >= 4 && step === 8)) {
          addDrum(step, 'kick', 0.62);
        }
        if (complexity === 1 && (step === 4 || step === 12)) {
          addDrum(step, 'rim', 0.5);
        } else if (complexity >= 2 && (step === 4 || step === 12)) {
          addDrum(step, 'ghostSnare', 0.45);
        }
        if (complexity >= 4 && step === 10) {
          addDrum(step, 'snare', 0.58);
        }
        continue;
      }

      if (genre === 'ballad') {
        // Bossa / soft ballad groove
        if (step === 0 || step === 6 || (complexity >= 3 && step === 8) || (complexity >= 4 && step === 14)) {
          addDrum(step, 'kick', step === 0 ? 0.76 : 0.62);
        }
        // Bossa clave on rimshot
        if (step === 0 || step === 3 || step === 6 || step === 10 || step === 12) {
          if (complexity >= 2 || step === 4 || step === 12) {
            addDrum(step, 'rim', 0.58);
          }
        }
        if (sub === 0 || (complexity >= 2 && sub === 2)) {
          addDrum(step, 'closedHat', sub === 0 ? 0.52 : 0.36);
        }
        continue;
      }

      if (genre === 'funk') {
        // Syncopated 16th funk groove
        const kickSteps = complexity === 1 ? [0, 8]
          : (complexity <= 3 ? [0, 6, 10] : [0, 3, 6, 10, 14]);
        if (kickSteps.includes(step)) {
          addDrum(step, 'kick', step === 0 ? 0.88 : 0.74);
        }
        if (step === 4 || step === 12) {
          addDrum(step, 'snare', 0.86);
        } else if (complexity >= 3 && (step === 7 || step === 9 || (complexity === 5 && step === 15))) {
          addDrum(step, 'ghostSnare', 0.36);
        }
        if (complexity === 1) {
          if (sub === 0) addDrum(step, 'closedHat', 0.62);
        } else if (complexity === 2) {
          if (sub === 0 || sub === 2) addDrum(step, 'closedHat', sub === 0 ? 0.64 : 0.48);
        } else {
          // 16th hi-hats with open-hat barks
          if (complexity >= 4 && step === 14) {
            addDrum(step, 'openHat', 0.62);
          } else {
            addDrum(step, 'closedHat', sub === 0 ? 0.64 : (sub === 2 ? 0.48 : 0.32));
          }
        }
        continue;
      }

      if (genre === 'blues') {
        // Blues shuffle kick-snare + swung ride/hat
        if (step === 0 || step === 8 || (complexity >= 4 && step === 10)) {
          addDrum(step, 'kick', 0.84);
        }
        if (step === 4 || step === 12) {
          addDrum(step, 'snare', 0.82);
        } else if (complexity >= 4 && step === 14) {
          addDrum(step, 'ghostSnare', 0.38);
        }
        if (complexity === 1) {
          if (sub === 0) addDrum(step, 'closedHat', 0.6);
        } else if (sub === 0 || sub === 2) {
          addDrum(step, complexity >= 4 ? 'ride' : 'closedHat', sub === 0 ? 0.66 : 0.46);
        }
        continue;
      }

      // Rock / Pop Drums
      const rockKicks = complexity === 1 ? [0, 8]
        : (complexity === 2 ? [0, 8, 10]
          : (complexity <= 4 ? [0, 6, 8, 10] : [0, 3, 6, 8, 10, 14]));
      if (rockKicks.includes(step)) {
        addDrum(step, 'kick', step === 0 ? 0.9 : 0.78);
      }
      if (step === 4 || step === 12) {
        addDrum(step, 'snare', 0.86);
      } else if (complexity >= 4 && (step === 7 || step === 9)) {
        addDrum(step, 'ghostSnare', 0.35);
      }
      if (complexity === 1) {
        if (sub === 0) addDrum(step, 'closedHat', 0.62);
      } else if (complexity <= 3) {
        if (sub === 0 || sub === 2) {
          addDrum(step, complexity === 3 && step === 14 ? 'openHat' : 'closedHat', sub === 0 ? 0.66 : 0.48);
        }
      } else {
        // Lv 4-5 energetic 8th/16th hats + ride accents
        if (step === 14) {
          addDrum(step, 'openHat', 0.62);
        } else if (sub === 0 || sub === 2 || (complexity === 5 && sub === 3)) {
          addDrum(step, 'closedHat', sub === 0 ? 0.68 : 0.45);
        }
      }
    }

    return events;
  }

  // Generate bar events for a single bar
  function generateBarEvents(barData, context) {
    const beatsPerBar = context.beatsPerBar || 4;
    const songKey = context.songKey || { root: 'C', mode: 'major' };
    const genre = context.genre || 'rock';
    const complexity = Math.min(5, Math.max(1, context.complexity || 3));

    const { resolved, exitChord } = resolveBarBeats(barData, beatsPerBar, songKey, context.carryChord);
    const hasChordsInBar = resolved.some((rb) => rb.chord !== null);

    const ctx = {
      resolvedBeats: resolved,
      beatsPerBar,
      songKey,
      genre,
      complexity,
      section: context.section || 'main',
      barIndexInSection: context.barIndexInSection || 0,
      totalBarsInSection: context.totalBarsInSection || 1,
      hasChordsInBar,
      prevPianoVoicing: context.prevPianoVoicing || [],
      nextBarFirstChord: context.nextBarFirstChord || null
    };

    const pianoRes = generatePianoBar(ctx);
    const guitarEvents = generateGuitarBar(ctx);
    const bassEvents = generateBassBar(ctx);
    const drumsEvents = generateDrumsBar(ctx);

    return {
      resolvedBeats: resolved,
      exitChord,
      exitPianoVoicing: pianoRes.exitVoicing,
      hasChordsInBar,
      piano: pianoRes.events,
      guitar: guitarEvents,
      bass: bassEvents,
      drums: drumsEvents
    };
  }

  // Generate full arranged timeline for Intro + Main + Outro
  function generateTimelineEvents(state) {
    const beatsPerBar = state.beatsPerBar || 4;
    const songKey = state.songKey || { root: 'C', mode: 'major' };
    const genre = state.genre || 'rock';
    const complexity = Math.min(5, Math.max(1, state.complexity || 3));

    const sectionsOut = {
      intro: [],
      main: [],
      outro: []
    };

    const activeSectionNames = [];
    if (state.introEnabled && state.sections.intro && state.sections.intro.length) activeSectionNames.push('intro');
    activeSectionNames.push('main');
    if (state.outroEnabled && state.sections.outro && state.sections.outro.length) activeSectionNames.push('outro');

    let carryChord = null;
    let prevPianoVoicing = [];

    for (const secName of ['intro', 'main', 'outro']) {
      const bars = (state.sections && state.sections[secName]) || [];
      // Reset carryChord at section boundary unless first beat of bar 1 is 'hold'
      if (secName === 'intro' || secName === 'outro') {
        // Intro/Outro bar 1 shouldn't accidentally inherit a chord from previous section unless explicitly set
        const firstTok = bars[0] && bars[0].beats && bars[0].beats[0];
        if (!firstTok || firstTok === 'NC' || firstTok === 'hold') {
          carryChord = null;
        }
      }

      for (let i = 0; i < bars.length; i++) {
        const nextBar = bars[i + 1] || null;
        let nextBarFirstChord = null;
        if (nextBar && nextBar.beats && nextBar.beats[0] && nextBar.beats[0] !== 'NC' && nextBar.beats[0] !== 'hold') {
          const p = Chords.parseChord(nextBar.beats[0], songKey);
          if (p.valid && p.type === 'chord') nextBarFirstChord = p;
        }

        const barOut = generateBarEvents(bars[i], {
          beatsPerBar,
          songKey,
          genre,
          complexity,
          section: secName,
          barIndexInSection: i,
          totalBarsInSection: bars.length,
          carryChord,
          prevPianoVoicing,
          nextBarFirstChord
        });

        carryChord = barOut.exitChord;
        prevPianoVoicing = barOut.exitPianoVoicing;
        sectionsOut[secName].push(barOut);
      }
    }

    return {
      genre,
      complexity,
      beatsPerBar,
      activeSectionNames,
      sections: sectionsOut
    };
  }

  const PatternsAPI = {
    GENRES,
    COMPLEXITY_LEVELS,
    stepToTimeBeats,
    resolveBarBeats,
    generateBarEvents,
    generateTimelineEvents
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Patterns = PatternsAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PatternsAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
