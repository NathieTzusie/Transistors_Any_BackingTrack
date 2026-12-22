(function (root) {
  'use strict';

  const Chords = root.BackingTrack ? root.BackingTrack.Chords : require('./chords.js');
  function resolveSongForm() {
    if (root.BackingTrack && root.BackingTrack.SongForm) return root.BackingTrack.SongForm;
    if (typeof require === 'function') {
      try { return require('./song-form.js'); } catch (_) { return null; }
    }
    return null;
  }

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
    },
    metal: {
      id: 'metal',
      name: 'Hard Rock / Metal',
      shortName: '硬摇滚 / 金属',
      swing: 0,
      description: '紧致闷音强力和弦推进、双踩底鼓与极具冲击力的齐奏切口'
    },
    neosoul: {
      id: 'neosoul',
      name: 'Neo-Soul / R&B',
      shortName: '新灵魂乐',
      swing: 0.08,
      description: '温暖灵动的七九和弦切分、口袋律动贝斯与松弛后仰鼓点'
    }
  };

  const KEY_VOICES = [
    { id: 'piano', name: '原声钢琴 (Piano)', gmProgram: 0 },
    { id: 'ep',    name: 'Rhodes 电钢琴',     gmProgram: 4 },
    { id: 'organ', name: 'Hammond 风琴',      gmProgram: 16 }
  ];

  const COMPLEXITY_LEVELS = [
    { level: 1, name: 'Lv.1 极简', desc: '全音符铺底与稳定根音节拍，最容易听清和弦色彩' },
    { level: 2, name: 'Lv.2 基础', desc: '经典下上扫弦、根音-五音贝斯与标准鼓组律动' },
    { level: 3, name: 'Lv.3 律动', desc: '加入闷音切分、柱式切分伴奏、八度贝斯与过门加花' },
    { level: 4, name: 'Lv.4 活跃', desc: '丰富七九和弦声部、经过音贝斯行进与开放镲重音' },
    { level: 5, name: 'Lv.5 复杂', desc: '专业录音室级演奏：半音行走贝斯、抢拍预置与动态加花' }
  ];

  function resolveSwingOffset(genre, swingAmount, beatsPerBar) {
    if (beatsPerBar === 6) return 0;
    if (swingAmount === undefined || swingAmount === null || swingAmount === 'auto' || swingAmount === '') {
      return (GENRES[genre] && GENRES[genre].swing) || 0;
    }
    const pct = Math.max(0, Math.min(100, Number(swingAmount) || 0));
    return (pct / 100) * 0.255;
  }

  // Calculate swing offset in beats for a 16th-note step (0..15 or 0..23 in 6/8)
  function stepToTimeBeats(stepIdx, genre, beatsPerBar, swingAmount) {
    const base = stepIdx * 0.25;
    const swing = resolveSwingOffset(genre, swingAmount, beatsPerBar);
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

  // Generate bar beat descriptors: resolved chord & attack/articulation flags at each beat
  function resolveBarBeats(barData, beatsPerBar, songKey, carryChord) {
    const rawBeats = (barData && barData.beats) || [];
    const resolved = [];
    let current = carryChord || null;
    let activeStopMode = false;
    let activeDynamic = (carryChord && carryChord.dynamic) || 'normal';

    for (let b = 0; b < beatsPerBar; b++) {
      const token = rawBeats[b] || 'hold';
      if (token === 'NC') {
        current = null;
        activeStopMode = false;
        activeDynamic = 'normal';
        resolved.push({
          beat: b,
          token: 'NC',
          chord: null,
          isChordAttack: false,
          isStopHit: false,
          isStopSilence: false,
          isAnticipated: false,
          dynamic: 'normal',
          isAccent: false,
          isSoft: false
        });
      } else if (token === 'hold') {
        const dyn = current ? activeDynamic : 'normal';
        resolved.push({
          beat: b,
          token: 'hold',
          chord: current,
          isChordAttack: false,
          isStopHit: false,
          isStopSilence: Boolean(current && activeStopMode),
          isAnticipated: false,
          dynamic: dyn,
          isAccent: dyn === 'accent',
          isSoft: dyn === 'soft'
        });
      } else {
        const parsed = Chords.parseChord(token, songKey);
        if (parsed.valid && parsed.type === 'chord') {
          current = parsed;
          activeStopMode = Boolean(parsed.stopTime);
          activeDynamic = parsed.dynamic || 'normal';
          resolved.push({
            beat: b,
            token: parsed.tokenSymbol || parsed.symbol,
            chord: parsed,
            isChordAttack: true,
            isStopHit: activeStopMode,
            isStopSilence: false,
            isAnticipated: Boolean(parsed.anticipate),
            dynamic: activeDynamic,
            isAccent: activeDynamic === 'accent',
            isSoft: activeDynamic === 'soft'
          });
        } else {
          current = null;
          activeStopMode = false;
          activeDynamic = 'normal';
          resolved.push({
            beat: b,
            token: 'NC',
            chord: null,
            isChordAttack: false,
            isStopHit: false,
            isStopSilence: false,
            isAnticipated: false,
            dynamic: 'normal',
            isAccent: false,
            isSoft: false
          });
        }
      }
    }

    return { resolved, exitChord: current };
  }

  function isBeatAnticipated(ctx, beatIdx) {
    if (beatIdx === 0 && ctx.prevBarAnticipatedBeat0) return true;
    const rb = ctx.resolvedBeats && ctx.resolvedBeats[beatIdx];
    return Boolean(beatIdx > 0 && rb && rb.isChordAttack && rb.isAnticipated);
  }

  function getAnticipatedNextChord(ctx, beatIdx) {
    const { resolvedBeats, beatsPerBar, nextBarFirstChord } = ctx;
    if (beatsPerBar === 6) return null;
    if (beatIdx + 1 < beatsPerBar) {
      const nextRb = resolvedBeats[beatIdx + 1];
      if (nextRb && nextRb.isChordAttack && nextRb.isAnticipated && nextRb.chord) {
        return nextRb.chord;
      }
      return null;
    }
    if (beatIdx === beatsPerBar - 1 && nextBarFirstChord && nextBarFirstChord.anticipate) {
      return nextBarFirstChord;
    }
    return null;
  }

  // --- PIANO / KEYS EVENT GENERATOR ---
  function generatePianoBar(ctx) {
    const { resolvedBeats, beatsPerBar, genre, complexity, prevPianoVoicing, swingAmount } = ctx;
    const keysVoice = ctx.keysVoice || 'piano';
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

    // Helper: push piano/keys event
    const addPiano = (stepIdx, durBeats, notes, vel, art) => {
      if (!notes || !notes.length) return;
      events.push({
        instrument: 'piano',
        keysVoice,
        timeBeats: stepToTimeBeats(stepIdx, genre, beatsPerBar, swingAmount),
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

      // Early 8th-note anticipation push for the upcoming chord (checked before stop-silence/NC)
      const pushChord = sub === 2 ? getAnticipatedNextChord(ctx, beatIdx) : null;
      if (pushChord) {
        const pushVoicing = Chords.buildPianoVoicing(pushChord, lastVoicing, complexity);
        addPiano(step, pushChord.stopTime ? 0.36 : 1.35, pushVoicing.all, pushChord.stopTime ? 0.78 : 0.66, pushChord.stopTime ? 'staccato' : 'comp');
        continue;
      }
      if (sub === 3 && getAnticipatedNextChord(ctx, beatIdx)) {
        continue;
      }

      if (!rb || !rb.chord || rb.isStopSilence) continue;

      const voicing = beatVoicings[beatIdx];
      if (!voicing) continue;

      // Skip re-attacking beat if it was already anticipated half a beat earlier
      if (isBeatAnticipated(ctx, beatIdx)) {
        if (rb.isStopHit) continue;
        if (sub === 0) continue;
      }

      // Synchronized Stop-Time break hit (!)
      if (rb.isStopHit) {
        if (sub === 0) {
          addPiano(step, 0.35, voicing.all, 0.78, 'staccato');
        }
        continue;
      }

      const isBarStart = step === 0;
      const isBeatStart = sub === 0;
      const isForcedAttack = isBeatStart && rb.isChordAttack;

      // Determine how long until next chord attack or bar end
      let beatsUntilNextChange = 1;
      for (let b = beatIdx + 1; b < beatsPerBar; b++) {
        if (resolvedBeats[b].isChordAttack || !resolvedBeats[b].chord || resolvedBeats[b].isStopSilence) break;
        beatsUntilNextChange++;
      }

      if (complexity === 1) {
        if (isBarStart || isForcedAttack) {
          addPiano(step, Math.max(0.9, beatsUntilNextChange - 0.08), voicing.all, 0.56, 'pad');
        }
        continue;
      }

      if (genre === 'metal' && beatsPerBar !== 6) {
        const low = voicing.leftHand[0] || 45;
        const padNotes = [low, low + 7, low + 12];
        if (isBarStart || isForcedAttack) {
          addPiano(step, Math.max(1.2, beatsUntilNextChange - 0.1), padNotes, 0.54, 'pad');
        } else if (complexity >= 4 && isBeatStart && beatIdx === 2) {
          addPiano(step, 0.8, padNotes, 0.56, 'comp');
        }
        continue;
      }

      if (genre === 'neosoul' && beatsPerBar !== 6) {
        const rh = voicing.rightHand;
        if (complexity === 2) {
          if (isBarStart || isForcedAttack) {
            addPiano(step, Math.max(1.1, beatsUntilNextChange - 0.2), voicing.all, 0.62, 'pad');
          } else if (step === 6) {
            addPiano(step, 0.9, rh, 0.5, 'comp');
          }
        } else if (complexity === 3) {
          if (isBarStart || isForcedAttack) {
            addPiano(step, 1.3, voicing.all, 0.64, 'pad');
          } else if (step === 6) {
            addPiano(step, 0.95, rh, 0.56, 'comp');
          } else if (step === 14) {
            addPiano(step, 0.55, rh, 0.48, 'comp');
          }
        } else {
          if (isBarStart || isForcedAttack) {
            addPiano(step, 1.35, voicing.all, 0.66, 'pad');
          } else if (step === 3 && complexity >= 5) {
            addPiano(step, 0.35, [rh[rh.length - 1]], 0.42, 'arp');
          } else if (step === 6) {
            addPiano(step, 0.85, rh, 0.58, 'comp');
          } else if (step === 11) {
            addPiano(step, 0.45, rh.slice(0, 3), 0.48, 'comp');
          } else if (step === 14) {
            addPiano(step, 0.55, rh, 0.52, 'comp');
          }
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
    const { resolvedBeats, beatsPerBar, genre, complexity, swingAmount } = ctx;
    const events = [];
    const stepsPerBar = beatsPerBar * 4;

    const beatVoicings = resolvedBeats.map((rb) => {
      if (!rb.chord) return null;
      return Chords.buildGuitarVoicing(rb.chord);
    });

    const addStrum = (stepIdx, durBeats, notes, vel, dir) => {
      if (dir !== 'mute' && (!notes || !notes.length)) return;
      const art = dir === 'mute'
        ? 'mute'
        : (dir === 'palmMute'
          ? 'palmMute'
          : (dir === 'arp' ? 'arp' : (dir === 'up' ? 'strumUp' : 'strumDown')));
      events.push({
        instrument: 'guitar',
        timeBeats: stepToTimeBeats(stepIdx, genre, beatsPerBar, swingAmount),
        durationBeats: durBeats,
        notes: dir === 'mute' ? [] : (dir === 'up' ? notes.slice().reverse() : notes),
        velocity: vel,
        articulation: art
      });
    };

    for (let step = 0; step < stepsPerBar; step++) {
      const beatIdx = Math.floor(step / 4);
      const sub = step % 4;
      const rb = resolvedBeats[beatIdx];

      // Early 8th-note anticipation push (checked before stop-silence/NC)
      const nextPush = getAnticipatedNextChord(ctx, beatIdx);
      if (nextPush && sub === 2) {
        const pushNotes = Chords.buildGuitarVoicing(nextPush);
        if (pushNotes && pushNotes.length) {
          addStrum(step, nextPush.stopTime ? 0.35 : 1.35, pushNotes, nextPush.stopTime ? 0.82 : 0.68, 'down');
        }
        continue;
      }
      if (nextPush && sub === 3) continue;

      if (!rb || !rb.chord || rb.isStopSilence) continue;

      const notes = beatVoicings[beatIdx];
      if (!notes || !notes.length) continue;

      // Skip re-attacking beat if already anticipated half a beat earlier
      if (isBeatAnticipated(ctx, beatIdx)) {
        if (rb.isStopHit) continue;
        if (sub === 0) continue;
      }

      // Synchronized Stop-Time break hit (!)
      if (rb.isStopHit) {
        if (sub === 0) {
          addStrum(step, 0.35, notes, 0.82, 'down');
        }
        continue;
      }

      const isBarStart = step === 0;
      const isForcedAttack = sub === 0 && rb.isChordAttack;

      if (complexity === 1) {
        if (isBarStart || isForcedAttack) {
          addStrum(step, beatsPerBar === 6 ? 2.6 : 1.8, notes, 0.65, 'down');
        }
        continue;
      }

      if (genre === 'metal' && beatsPerBar !== 6) {
        const rootNote = notes[0];
        const powerNotes = [rootNote, Math.min(rootNote + 7, 64), Math.min(rootNote + 12, 69)];
        if (complexity === 2) {
          if (isBarStart || isForcedAttack || (sub === 0 && beatIdx === 2)) {
            addStrum(step, 0.9, powerNotes, 0.78, 'down');
          } else if (sub === 2) {
            addStrum(step, 0.22, powerNotes.slice(0, 2), 0.64, 'palmMute');
          }
        } else if (complexity === 3) {
          if (isBarStart || isForcedAttack || step === 10) {
            addStrum(step, 0.55, powerNotes, 0.8, 'down');
          } else if (sub === 0 || sub === 2) {
            addStrum(step, 0.22, powerNotes.slice(0, 2), sub === 0 ? 0.68 : 0.58, 'palmMute');
          }
        } else {
          // Lv.4-5 classic Metal gallop chug with open power-chord accents
          const isOpenAccent = isBarStart || isForcedAttack || step === 12;
          const isGallop = sub === 0 || sub === 2 || (sub === 3 && (complexity === 5 || beatIdx % 2 === 0));
          if (isOpenAccent) {
            addStrum(step, 0.45, powerNotes, 0.84, 'down');
          } else if (isGallop) {
            addStrum(step, 0.2, powerNotes.slice(0, 2), sub === 0 ? 0.7 : 0.56, 'palmMute');
          }
        }
        continue;
      }

      if (genre === 'neosoul' && beatsPerBar !== 6) {
        const upper = notes.slice(-3);
        if (complexity === 2) {
          if (isBarStart || isForcedAttack) {
            addStrum(step, 1.4, upper, 0.54, 'down');
          } else if (step === 12) {
            addStrum(step, 0.65, upper, 0.46, 'up');
          }
        } else if (complexity === 3) {
          if (step === 4 || step === 12) {
            addStrum(step, 0.55, upper, 0.58, 'down');
          } else if (step === 14) {
            addStrum(step, 0.38, upper.slice(-2), 0.46, 'up');
          }
        } else {
          if (isForcedAttack || step === 4 || step === 12) {
            addStrum(step, 0.48, upper, step === 4 ? 0.6 : 0.54, 'down');
          } else if (step === 7 || (complexity === 5 && step === 14)) {
            addStrum(step, 0.32, upper.slice(-2), 0.46, 'up');
          } else if (step === 10) {
            addStrum(step, 0.12, [], 0.38, 'mute');
          }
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
    const { resolvedBeats, beatsPerBar, genre, complexity, nextBarFirstChord, swingAmount } = ctx;
    const events = [];
    const stepsPerBar = beatsPerBar * 4;

    const addBass = (stepIdx, durBeats, midi, vel) => {
      if (midi == null) return;
      events.push({
        instrument: 'bass',
        timeBeats: stepToTimeBeats(stepIdx, genre, beatsPerBar, swingAmount),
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

      // Early 8th-note anticipation push (checked before stop-silence/NC)
      const nextPush = getAnticipatedNextChord(ctx, beatIdx);
      if (nextPush && sub === 2) {
        const pushRoot = getRootBassMidi(nextPush);
        if (pushRoot != null) {
          addBass(step, nextPush.stopTime ? 0.35 : 1.35, pushRoot, nextPush.stopTime ? 0.88 : 0.78);
        }
        continue;
      }
      if (nextPush && sub === 3) continue;

      if (!rb || !rb.chord || rb.isStopSilence) continue;

      // Skip re-attacking beat if already anticipated half a beat earlier
      if (isBeatAnticipated(ctx, beatIdx)) {
        if (rb.isStopHit) continue;
        if (sub === 0) continue;
      }

      const rootMidi = getRootBassMidi(rb.chord);
      const fifthMidi = getFifthBassMidi(rb.chord, rootMidi);
      const thirdMidi = getThirdBassMidi(rb.chord, rootMidi);
      const octMidi = rootMidi + 12;

      // Synchronized Stop-Time break hit (!)
      if (rb.isStopHit) {
        if (sub === 0) {
          addBass(step, 0.35, rootMidi, 0.88);
        }
        continue;
      }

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

      if (genre === 'metal' && beatsPerBar !== 6) {
        if (complexity === 2) {
          if (isBarStart || isForcedAttack || sub === 0) {
            addBass(step, 0.72, rootMidi, 0.82);
          }
        } else if (complexity === 3) {
          if (sub === 0 || sub === 2) {
            addBass(step, 0.38, rootMidi, sub === 0 ? 0.84 : 0.72);
          }
        } else {
          // Lv.4-5 galloping metal bass locked to guitar chugs
          const isGallop = sub === 0 || sub === 2 || (sub === 3 && (complexity === 5 || beatIdx % 2 === 0));
          if (isGallop) {
            const pitch = (beatIdx === 3 && sub === 3)
              ? getApproachBassMidi(rb.chord, nextChord, rootMidi)
              : ((beatIdx === 2 && sub === 2 && complexity === 5) ? fifthMidi : rootMidi);
            addBass(step, 0.22, pitch, sub === 0 ? 0.86 : 0.68);
          }
        }
        continue;
      }

      if (genre === 'neosoul' && beatsPerBar !== 6) {
        if (complexity === 2) {
          if (isBarStart || isForcedAttack) addBass(step, 1.45, rootMidi, 0.8);
          else if (step === 8) addBass(step, 1.1, fifthMidi, 0.7);
        } else if (complexity === 3) {
          if (isBarStart || isForcedAttack) addBass(step, 1.4, rootMidi, 0.82);
          else if (step === 7) addBass(step, 0.28, thirdMidi, 0.64);
          else if (step === 8) addBass(step, 1.15, fifthMidi, 0.72);
          else if (step === 14) addBass(step, 0.45, rootMidi, 0.66);
        } else {
          if (isBarStart || isForcedAttack) addBass(step, 1.35, rootMidi, 0.84);
          else if (step === 7) addBass(step, 0.26, thirdMidi, 0.66);
          else if (step === 8) addBass(step, 0.9, fifthMidi, 0.74);
          else if (step === 11 && complexity === 5) addBass(step, 0.28, octMidi <= 55 ? octMidi : thirdMidi, 0.64);
          else if (step === 14) addBass(step, 0.3, getApproachBassMidi(rb.chord, nextChord, rootMidi), 0.66);
          else if (step === 15 && complexity === 5) addBass(step, 0.22, fifthMidi, 0.56);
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
      resolvedBeats,
      beatsPerBar,
      genre,
      complexity,
      section,
      barIndexInSection,
      totalBarsInSection,
      hasChordsInBar,
      swingAmount
    } = ctx;

    const events = [];
    const stepsPerBar = beatsPerBar * 4;
    const isLastBarInSection = barIndexInSection === totalBarsInSection - 1;
    const isFillBar = (isLastBarInSection && section === 'intro')
      || ((barIndexInSection % 4 === 3 || isLastBarInSection) && complexity >= 3);

    const addDrum = (stepIdx, drumType, vel) => {
      events.push({
        instrument: 'drums',
        timeBeats: stepToTimeBeats(stepIdx, genre, beatsPerBar, swingAmount),
        durationBeats: 0.25,
        drumType,
        velocity: vel,
        articulation: 'drum'
      });
    };

    // Special drums-only Outro ending on final bar
    if (section === 'outro' && !hasChordsInBar && isLastBarInSection) {
      if (totalBarsInSection > 1) {
        addDrum(0, 'kick', 0.92);
        addDrum(0, 'crash', 0.86);
        addDrum(0, 'snare', 0.72);
        return events;
      } else if (beatsPerBar === 6) {
        addDrum(0, 'kick', 0.85);
        addDrum(0, 'closedHat', 0.65);
        addDrum(8, 'tomHigh', 0.72);
        addDrum(12, 'snare', 0.8);
        addDrum(16, 'tomMid', 0.76);
        addDrum(20, 'kick', 0.92);
        addDrum(20, 'crash', 0.86);
        return events;
      } else {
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
        for (let b = 0; b < beatsPerBar; b++) {
          addDrum(b * 4, 'closedHat', b === 0 ? 0.8 : (beatsPerBar === 6 && b === 3 ? 0.74 : 0.62));
          if (complexity >= 2 && b === (beatsPerBar === 6 ? 3 : 2)) addDrum(b * 4, 'kick', 0.72);
          if (complexity >= 3 && b === (beatsPerBar === 6 ? 5 : 3)) addDrum(b * 4 + (beatsPerBar === 6 ? 0 : 2), 'snare', 0.62);
        }
        return events;
      }
    }

    // Crash on Bar 1 of Main or section entry (skip if beat 0 itself was anticipated)
    const firstRb = resolvedBeats && resolvedBeats[0];
    if (barIndexInSection === 0 && (section === 'main' || (section === 'intro' && hasChordsInBar))) {
      if (complexity >= 2 && !isBeatAnticipated(ctx, 0) && !(firstRb && firstRb.isStopSilence)) {
        addDrum(0, 'crash', 0.75);
      }
    }

    // Dedicated compound 6/8 Slow Blues drum groove
    if (beatsPerBar === 6) {
      for (let step = 0; step < stepsPerBar; step++) {
        const beatIdx = Math.floor(step / 4);
        const sub = step % 4;
        const rb = resolvedBeats && resolvedBeats[beatIdx];
        if (rb && rb.isStopSilence) continue;
        if (rb && rb.isStopHit) {
          if (sub === 0) {
            addDrum(step, 'kick', 0.92);
            addDrum(step, 'snare', 0.84);
            addDrum(step, complexity >= 2 ? 'crash' : 'closedHat', 0.8);
          }
          continue;
        }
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

        if (step === 0) {
          addDrum(step, 'kick', 0.9);
        } else if (complexity >= 2 && step === 20) {
          addDrum(step, 'kick', 0.72);
        } else if (complexity >= 4 && step === 10) {
          addDrum(step, 'kick', 0.66);
        }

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
      const rb = resolvedBeats && resolvedBeats[beatIdx];

      // Early 8th-note anticipation push hit on drums (checked before stop-silence)
      const nextPush = getAnticipatedNextChord(ctx, beatIdx);
      if (nextPush && sub === 2) {
        addDrum(step, 'kick', 0.86);
        if (nextPush.stopTime) {
          addDrum(step, 'snare', 0.84);
          if (complexity >= 2) addDrum(step, 'crash', 0.78);
        } else if (complexity >= 3) {
          addDrum(step, 'crash', 0.66);
        }
        continue;
      }
      if (nextPush && sub === 3) continue;

      if (rb && rb.isStopSilence) continue;

      if (rb && rb.isStopHit) {
        if (isBeatAnticipated(ctx, beatIdx)) continue;
        if (sub === 0) {
          addDrum(step, 'kick', 0.92);
          addDrum(step, 'snare', 0.84);
          addDrum(step, complexity >= 2 ? 'crash' : 'closedHat', 0.8);
        }
        continue;
      }

      if (isBeatAnticipated(ctx, beatIdx) && sub === 0) {
        continue;
      }

      const inFillZone = isFillBar && beatIdx === beatsPerBar - 1;

      if (inFillZone) {
        if (genre === 'metal') {
          if (sub === 0) { addDrum(step, 'snare', 0.88); addDrum(step, 'kick', 0.84); }
          if (sub === 1 && complexity >= 4) addDrum(step, 'tomHigh', 0.78);
          if (sub === 2) { addDrum(step, 'tomMid', 0.82); addDrum(step, 'kick', 0.8); }
          if (sub === 3) addDrum(step, 'tomLow', 0.86);
          continue;
        }
        if (genre === 'neosoul') {
          if (sub === 0) addDrum(step, 'ghostSnare', 0.56);
          if (sub === 2) addDrum(step, 'rim', 0.68);
          if (sub === 3 && complexity >= 4) addDrum(step, 'tomMid', 0.62);
          continue;
        }
      }

      if (genre === 'metal') {
        const metalKicks = complexity === 1 ? [0, 8]
          : (complexity === 2 ? [0, 6, 8, 10]
            : (complexity === 3 ? [0, 2, 8, 10]
              : (complexity === 4 ? [0, 6, 8, 10, 11, 14] : [0, 2, 3, 6, 8, 10, 11, 14, 15])));
        if (metalKicks.includes(step)) {
          addDrum(step, 'kick', step === 0 || step === 8 ? 0.94 : 0.8);
        }
        if (step === 4 || step === 12) {
          addDrum(step, 'snare', 0.92);
        }
        if (sub === 0 || sub === 2) {
          const cymbal = complexity >= 4
            ? 'openHat'
            : (complexity >= 3 ? (step % 4 === 0 ? 'rideBell' : 'ride') : 'closedHat');
          addDrum(step, cymbal, sub === 0 ? 0.72 : 0.58);
        }
        continue;
      }

      if (genre === 'neosoul') {
        const neoKicks = complexity === 1 ? [0, 10]
          : (complexity <= 3 ? [0, 7, 10] : [0, 7, 10, 15]);
        if (neoKicks.includes(step)) {
          addDrum(step, 'kick', step === 0 ? 0.86 : 0.68);
        }
        if (step === 4 || step === 12) {
          addDrum(step, complexity <= 2 ? 'rim' : 'snare', complexity <= 2 ? 0.72 : 0.78);
        } else if (complexity >= 3 && (step === 9 || step === 15)) {
          addDrum(step, 'ghostSnare', 0.34);
        }
        if (complexity === 1) {
          if (sub === 0) addDrum(step, 'closedHat', 0.52);
        } else if (complexity >= 4 && step === 14) {
          addDrum(step, 'openHat', 0.48);
        } else if (sub === 0 || sub === 2) {
          addDrum(step, 'closedHat', sub === 0 ? 0.56 : 0.38);
        }
        continue;
      }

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

  const DYNAMICS_PROFILES = {
    soft:     { id: 'soft',     name: '柔和 (Soft)',         contrast: 0.72, baseScale: 0.88, accentBoost: 1.12, softCut: 0.64 },
    natural:  { id: 'natural',  name: '自然 (Natural)',      contrast: 1.0,  baseScale: 1.0,  accentBoost: 1.22, softCut: 0.58 },
    punchy:   { id: 'punchy',   name: '强律动 (Punchy)',     contrast: 1.35, baseScale: 1.02, accentBoost: 1.32, softCut: 0.48 },
    backbeat: { id: 'backbeat', name: '反拍重音 (2/4拍)',    contrast: 1.25, baseScale: 1.0,  accentBoost: 1.30, softCut: 0.56 },
    offbeat:  { id: 'offbeat',  name: '切分反拍 (&拍)',      contrast: 1.25, baseScale: 1.0,  accentBoost: 1.30, softCut: 0.55 }
  };

  function clampVel(v, minV, maxV) {
    return Math.max(minV, Math.min(maxV, Math.round(v * 1000) / 1000));
  }

  // Deterministic micro-humanization (±3.5%) so repeats feel alive without breaking test reproducibility
  function microHumanFactor(barIndex, step, instIdx) {
    const seed = ((barIndex + 1) * 37 + (step + 1) * 17 + instIdx * 13) % 19;
    return 1 + ((seed - 9) / 9) * 0.035;
  }

  // Thin guitar/piano chord notes when playing softly ("和弦不弹满")
  function thinChordNotesForDynamic(notes, instrument, tier, articulation, isExplicitSoft) {
    if (!Array.isArray(notes) || notes.length <= 2) return notes;
    if (tier === 'accent') return notes;

    if (instrument === 'guitar') {
      if (articulation === 'mute' || articulation === 'arp' || articulation === 'palmMute') {
        return notes;
      }
      // Determine ascending pitch order while preserving strum direction at the end
      const isUp = articulation === 'strumUp';
      const sorted = notes.slice().sort((a, b) => a - b);

      if (tier === 'soft') {
        // Soft brush: play only top 2-3 treble strings (never slam all 6 strings)
        const keepCount = isExplicitSoft ? Math.min(3, sorted.length) : (sorted.length >= 5 ? 3 : 2);
        const topStrings = sorted.slice(-keepCount);
        return isUp ? topStrings.reverse() : topStrings;
      }
      // Normal mid-bar strum: drop muddy lowest bass string if 5-6 strings
      if (sorted.length >= 5) {
        const midHigh = sorted.slice(1);
        return isUp ? midHigh.reverse() : midHigh;
      }
      return notes;
    }

    if (instrument === 'piano') {
      const sorted = notes.slice().sort((a, b) => a - b);
      if (tier === 'soft') {
        // Soft piano touch: drop left-hand bass & keep only top 2-3 upper guide tones
        const keepCount = isExplicitSoft ? 2 : (sorted.length >= 4 ? 2 : Math.min(2, sorted.length));
        return sorted.slice(-keepCount);
      }
      return notes;
    }

    return notes;
  }

  function applyBarDynamics(events, ctx, instType) {
    if (!Array.isArray(events) || !events.length) return events;
    const dynId = DYNAMICS_PROFILES[ctx.dynamics] ? ctx.dynamics : 'natural';
    const profile = DYNAMICS_PROFILES[dynId];
    const beatsPerBar = ctx.beatsPerBar || 4;
    const barIdx = ctx.barIndexInSection || 0;
    const instIdx = instType === 'piano' ? 1 : (instType === 'guitar' ? 2 : (instType === 'bass' ? 3 : 4));

    const isBackbeatMode = dynId === 'backbeat';
    const isOffbeatMode = dynId === 'offbeat';

    const beatWeights4 = isBackbeatMode
      ? [0.76, 1.12, 0.78, 1.14]
      : (isOffbeatMode ? [0.92, 1.0, 0.92, 1.0] : [1.08, 0.78, 0.92, 0.80]);
    const beatWeights3 = isBackbeatMode
      ? [0.78, 1.12, 0.88]
      : (isOffbeatMode ? [0.92, 1.0, 1.0] : [1.10, 0.74, 0.80]);
    const beatWeights6 = isBackbeatMode
      ? [0.80, 0.70, 0.74, 1.14, 0.70, 0.88]
      : (isOffbeatMode ? [0.92, 0.96, 1.0, 0.96, 0.96, 1.0] : [1.10, 0.68, 0.74, 0.94, 0.70, 0.76]);
    const beatWeights = beatsPerBar === 6 ? beatWeights6 : (beatsPerBar === 3 ? beatWeights3 : beatWeights4);

    const isMetricBackbeat = (bIdx) => (
      (beatsPerBar === 4 && (bIdx === 1 || bIdx === 3))
      || (beatsPerBar === 3 && bIdx === 1)
      || (beatsPerBar === 6 && bIdx === 3)
    );

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const step = Math.max(0, typeof ev.step === 'number' ? Math.floor(ev.step) : Math.round((ev.timeBeats || 0) * 4));
      const beatIdx = Math.min(beatsPerBar - 1, Math.floor(step / 4));
      const subStep = step % 4;
      const rb = ctx.resolvedBeats && ctx.resolvedBeats[beatIdx];
      const explicitDyn = rb ? (rb.dynamic || 'normal') : 'normal';
      const isExplicitAccent = explicitDyn === 'accent';
      const isExplicitSoft = explicitDyn === 'soft';

      // Determine dynamic tier: 'accent' | 'normal' | 'soft'
      let tier = 'normal';
      if (isExplicitAccent) {
        tier = 'accent';
      } else if (isExplicitSoft) {
        tier = 'soft';
      } else if (instType === 'drums') {
        const dt = ev.drumType;
        if (dt === 'snare') {
          const isBack = isMetricBackbeat(beatIdx) && subStep === 0;
          tier = isBack ? 'accent' : (subStep !== 0 ? 'soft' : 'normal');
        } else if (dt === 'kick') {
          tier = (beatIdx === 0 && subStep === 0) ? 'accent' : (subStep !== 0 ? 'soft' : 'normal');
        } else if (dt === 'hihatClosed' || dt === 'ride') {
          if (isOffbeatMode) {
            tier = subStep === 2 ? 'accent' : (subStep === 0 ? 'soft' : 'normal');
          } else if (isBackbeatMode) {
            tier = (subStep === 0 && isMetricBackbeat(beatIdx)) ? 'accent' : (subStep !== 0 ? 'soft' : 'normal');
          } else if (subStep !== 0) {
            tier = 'soft';
          } else if (beatIdx === 0 || (beatsPerBar === 4 && beatIdx === 2) || (beatsPerBar === 6 && beatIdx === 3)) {
            tier = 'accent';
          } else {
            tier = 'normal';
          }
        }
      } else if (isBackbeatMode) {
        // 2 & 4 Backbeat Accent: chords hit full on 2/4, pull back softly on 1/3; bass stays grounded on beat 1
        if (subStep === 0 && isMetricBackbeat(beatIdx)) {
          tier = 'accent';
        } else if (subStep === 0) {
          tier = (instType === 'bass' && beatIdx === 0) ? 'normal' : 'soft';
        } else {
          tier = 'soft';
        }
      } else if (isOffbeatMode) {
        // Syncopated "&" Upbeat Accent: 8th off-beats (&) pop brightly, on-beats play light/partial
        if (subStep === 2) {
          tier = 'accent';
        } else if (subStep === 0) {
          tier = (instType === 'bass' && beatIdx === 0) ? 'normal' : 'soft';
        } else {
          tier = 'soft';
        }
      } else {
        // Standard melodic / harmonic instruments (soft / natural / punchy)
        const isDownbeat = beatIdx === 0 && subStep === 0;
        const isFreshChordAttack = Boolean(rb && rb.isChordAttack && subStep === 0);
        if (isDownbeat) {
          tier = 'accent';
        } else if (subStep === 1 || subStep === 3) {
          tier = 'soft';
        } else if (subStep === 2) {
          // Off-beat 8th note: soft brush unless it's an anticipated chord push
          const isPush = Boolean(rb && rb.isAnticipated);
          tier = isPush ? 'normal' : 'soft';
        } else if (isFreshChordAttack && (beatIdx === 2 || (beatsPerBar === 6 && beatIdx === 3))) {
          tier = 'normal';
        } else if (beatIdx === 1 || beatIdx === 3) {
          // On-beat weak beats: normal (or soft in 'soft' profile)
          tier = (dynId === 'soft' && instType !== 'bass') ? 'soft' : 'normal';
        }
      }

      // Compute velocity multiplier from metric weight + tier + profile contrast
      const metricW = beatWeights[beatIdx] !== undefined ? beatWeights[beatIdx] : 0.85;
      const metricDelta = (metricW - 1) * profile.contrast;
      let mult = (1 + metricDelta) * profile.baseScale;

      if (tier === 'accent') {
        mult *= isExplicitAccent ? (profile.accentBoost * 1.06) : profile.accentBoost;
      } else if (tier === 'soft') {
        mult *= isExplicitSoft ? (profile.softCut * 0.88) : profile.softCut;
      }

      // Extra hi-hat breathing separation (flips to on-beat pull-back in offbeat mode)
      if (instType === 'drums' && (ev.drumType === 'hihatClosed' || ev.drumType === 'ride')) {
        if (isOffbeatMode && subStep === 0) {
          mult *= 0.80;
        } else if (!isOffbeatMode && subStep !== 0) {
          mult *= 0.82;
        }
      }

      mult *= microHumanFactor(barIdx, step, instIdx);

      let baseVel = typeof ev.velocity === 'number' ? ev.velocity : 0.65;
      // Lift originally quiet upstrokes when explicitly promoted to off-beat/backbeat accent
      if (tier === 'accent' && (isOffbeatMode || isBackbeatMode || isExplicitAccent) && instType !== 'drums') {
        baseVel = Math.max(baseVel, 0.64);
      }
      ev.velocity = clampVel(baseVel * mult, 0.16, 0.98);
      ev.dynamicTier = tier;

      // Apply partial-chord thinning for guitar and piano
      if ((instType === 'guitar' || instType === 'piano') && Array.isArray(ev.notes)) {
        // Keep beat 0 downbeat full in standard modes unless explicitly marked ~soft or backbeat/offbeat mode
        const allowNormalThin = !(beatIdx === 0 && subStep === 0) || isExplicitSoft || isBackbeatMode || isOffbeatMode;
        if (tier === 'soft' || (tier === 'normal' && allowNormalThin)) {
          ev.notes = thinChordNotesForDynamic(ev.notes, instType, tier, ev.articulation, isExplicitSoft);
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
    const dynamics = DYNAMICS_PROFILES[context.dynamics] ? context.dynamics : 'natural';

    const { resolved, exitChord } = resolveBarBeats(barData, beatsPerBar, songKey, context.carryChord);
    const hasChordsInBar = resolved.some((rb) => rb.chord !== null);

    const ctx = {
      resolvedBeats: resolved,
      beatsPerBar,
      songKey,
      genre,
      keysVoice: context.keysVoice || 'piano',
      swingAmount: context.swingAmount !== undefined ? context.swingAmount : 'auto',
      dynamics,
      complexity,
      section: context.section || 'main',
      barIndexInSection: context.barIndexInSection || 0,
      totalBarsInSection: context.totalBarsInSection || 1,
      hasChordsInBar,
      prevPianoVoicing: context.prevPianoVoicing || [],
      nextBarFirstChord: context.nextBarFirstChord || null,
      prevBarAnticipatedBeat0: Boolean(context.prevBarAnticipatedBeat0)
    };

    const pianoRes = generatePianoBar(ctx);
    const guitarEvents = generateGuitarBar(ctx);
    const bassEvents = generateBassBar(ctx);
    const drumsEvents = generateDrumsBar(ctx);

    applyBarDynamics(pianoRes.events, ctx, 'piano');
    applyBarDynamics(guitarEvents, ctx, 'guitar');
    applyBarDynamics(bassEvents, ctx, 'bass');
    applyBarDynamics(drumsEvents, ctx, 'drums');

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
    const keysVoice = state.keysVoice || 'piano';
    const swingAmount = state.swingAmount !== undefined ? state.swingAmount : 'auto';
    const dynamics = DYNAMICS_PROFILES[state.dynamics] ? state.dynamics : 'natural';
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
    const SongForm = resolveSongForm();

    for (const secName of ['intro', 'main', 'outro']) {
      const hasMultiSpecs = secName === 'main' && SongForm && state.songForm;
      const specs = hasMultiSpecs
        ? SongForm.expandMainSpecs(state, Chords)
        : ((state.sections && state.sections[secName]) || []).map((bar, idx, arr) => ({
            bar,
            sectionId: 'A',
            sectionLabel: 'MAIN',
            chainIndex: 0,
            barInSection: idx,
            totalBarsInSection: arr.length,
            isFormSectionStart: idx === 0,
            complexity,
            isMultiForm: false
          }));

      let prevBarAnticipatedBeat0 = false;
      // Reset carryChord at section boundary unless first beat of bar 1 is 'hold'
      if (secName === 'intro' || secName === 'outro') {
        const firstTok = specs[0] && specs[0].bar && specs[0].bar.beats && specs[0].bar.beats[0];
        if (!firstTok || firstTok === 'NC' || firstTok === 'hold') {
          carryChord = null;
        }
      }

      for (let i = 0; i < specs.length; i++) {
        const spec = specs[i];
        const barData = spec.bar;
        if (secName === 'main' && spec.isMultiForm && spec.isFormSectionStart && i > 0) {
          const firstTok = barData && barData.beats && barData.beats[0];
          if (firstTok !== 'hold') {
            carryChord = null;
          }
        }

        const nextSpec = specs[i + 1] || null;
        const nextBar = nextSpec ? nextSpec.bar : null;
        let nextBarFirstChord = null;
        if (nextBar && nextBar.beats && nextBar.beats[0] && nextBar.beats[0] !== 'NC' && nextBar.beats[0] !== 'hold') {
          const p = Chords.parseChord(nextBar.beats[0], songKey);
          if (p.valid && p.type === 'chord') nextBarFirstChord = p;
        }

        const barOut = generateBarEvents(barData, {
          beatsPerBar,
          songKey,
          genre,
          keysVoice,
          swingAmount,
          dynamics,
          complexity: spec.complexity,
          section: secName,
          barIndexInSection: spec.barInSection,
          totalBarsInSection: spec.totalBarsInSection,
          carryChord,
          prevPianoVoicing,
          nextBarFirstChord,
          prevBarAnticipatedBeat0
        });

        if (secName === 'main') {
          barOut.formSectionId = spec.sectionId;
          barOut.formSectionLabel = spec.sectionLabel;
          barOut.chainIndex = spec.chainIndex;
          barOut.barInSection = spec.barInSection;
          barOut.totalBarsInSection = spec.totalBarsInSection;
          barOut.sectionComplexity = spec.complexity;
          barOut.isFormSectionStart = spec.isFormSectionStart;
          barOut.isMultiForm = spec.isMultiForm;
        }

        carryChord = barOut.exitChord;
        prevPianoVoicing = barOut.exitPianoVoicing;
        prevBarAnticipatedBeat0 = Boolean(nextBarFirstChord && nextBarFirstChord.anticipate);
        sectionsOut[secName].push(barOut);
      }
    }

    return {
      genre,
      keysVoice,
      swingAmount,
      dynamics,
      complexity,
      beatsPerBar,
      activeSectionNames,
      sections: sectionsOut
    };
  }

  const PatternsAPI = {
    GENRES,
    KEY_VOICES,
    COMPLEXITY_LEVELS,
    DYNAMICS_PROFILES,
    resolveSwingOffset,
    stepToTimeBeats,
    resolveBarBeats,
    thinChordNotesForDynamic,
    generateBarEvents,
    generateTimelineEvents
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.Patterns = PatternsAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = PatternsAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
