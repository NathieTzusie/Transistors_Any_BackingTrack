(function (root) {
  'use strict';

  const PERFECT_MS = 28;
  const OK_MS = 70;
  const MATCH_WINDOW_MS = 140;
  const DIR_CONF_THRESHOLD = 0.60;

  function buildCoachingReport(stats, opts) {
    const options = opts || {};
    const coachKind = options.coachKind === 'bass' ? 'bass' : 'guitar';
    const isBass = coachKind === 'bass';
    const detectionMode = options.detectionMode === 'timing' ? 'timing' : 'full';
    const expected = stats.totalExpected || 0;
    const hitCount = stats.hitCount || 0;
    const missCount = Math.max(0, expected - hitCount);
    const extraCount = stats.extraCount || 0;
    const avgOffsetMs = stats.timingSamples.length
      ? Math.round(stats.timingSamples.reduce((a, b) => a + b, 0) / stats.timingSamples.length)
      : 0;

    const timingScore = expected > 0
      ? Math.max(0, Math.min(100, Math.round(stats.timingPointSum / expected)))
      : 100;

    const directionScore = (!isBass && detectionMode === 'full' && stats.directionChecked > 0)
      ? Math.round((stats.directionCorrect / stats.directionChecked) * 100)
      : null;

    const chordScore = (!isBass && detectionMode === 'full' && stats.chordChecked > 0)
      ? Math.round((stats.chordScoreSum / stats.chordChecked) * 100)
      : null;

    const pitchScore = (isBass && detectionMode === 'full' && stats.pitchChecked > 0)
      ? Math.round((stats.pitchScoreSum / stats.pitchChecked) * 100)
      : null;

    const muteScore = (isBass && detectionMode === 'full' && stats.muteChecked > 0)
      ? Math.round(((stats.muteChecked - stats.muteMissed) / stats.muteChecked) * 100)
      : null;

    let overallScore = timingScore;
    if (detectionMode === 'full') {
      if (isBass) {
        let wSum = 0.55;
        let valSum = timingScore * 0.55;
        if (pitchScore !== null) {
          valSum += pitchScore * 0.35;
          wSum += 0.35;
        }
        if (muteScore !== null) {
          valSum += muteScore * 0.10;
          wSum += 0.10;
        }
        overallScore = Math.round(valSum / wSum);
      } else {
        let wSum = 0.6;
        let valSum = timingScore * 0.6;
        if (directionScore !== null) {
          valSum += directionScore * 0.2;
          wSum += 0.2;
        }
        if (chordScore !== null) {
          valSum += chordScore * 0.2;
          wSum += 0.2;
        }
        overallScore = Math.round(valSum / wSum);
      }
    }

    const suggestions = [];

    // 1. Specific beat-level timing bias
    const stepEntries = Array.from(stats.byStep.values());
    const lateSteps = stepEntries
      .filter((s) => s.deltas.length >= (isBass ? 1 : 2))
      .map((s) => ({
        step: s,
        avgMs: Math.round(s.deltas.reduce((a, b) => a + b, 0) / s.deltas.length)
      }))
      .sort((a, b) => Math.abs(b.avgMs) - Math.abs(a.avgMs));

    if (lateSteps.length && Math.abs(lateSteps[0].avgMs) >= 24) {
      const top = lateSteps[0];
      const lbl = top.step.beatLabel || `第 ${top.step.stepIndex + 1} 格`;
      const actionHint = isBass
        ? (top.step.direction === 'mute' ? '左手闷音止音' : '右手拨弦落点')
        : (top.step.direction === 'up' ? '上扫起手' : (top.step.direction === 'mute' ? '切音落手' : '下扫起手'));
      if (top.avgMs > 0) {
        suggestions.push({
          type: 'timing',
          priority: 1,
          beatLabel: lbl,
          text: isBass
            ? `第 ${lbl} 拍贝斯落点偏拖 +${top.avgMs}ms，试着紧贴底鼓把${actionHint}稍微提前一点。`
            : `第 ${lbl} 拍平均偏慢 +${top.avgMs}ms，${actionHint}可以再提前一点、稍微快一些。`
        });
      } else {
        suggestions.push({
          type: 'timing',
          priority: 1,
          beatLabel: lbl,
          text: isBass
            ? `第 ${lbl} 拍贝斯略微抢拍 ${top.avgMs}ms，把重心沉稳坐进 Kick-Bass 口袋里。`
            : `第 ${lbl} 拍平均抢拍 ${top.avgMs}ms，建议放松右手、听稳鼓组把这一拍稍微放慢一点。`
        });
      }
    }

    // 2. Global rushing / dragging bias
    if (stats.timingSamples.length >= 4 && Math.abs(avgOffsetMs) >= 18) {
      suggestions.push({
        type: 'timing-global',
        priority: 2,
        text: avgOffsetMs > 0
          ? (isBass
            ? `整体贝斯律动偏拖拍（平均 +${avgOffsetMs}ms），请检查延迟校准值，并紧盯底鼓重拍同步起手。`
            : `整体节奏偏拖拍（平均 +${avgOffsetMs}ms），可确认延迟校准值是否正确，或盯着重拍提前半拍蓄力。`)
          : (isBass
            ? `整体有轻微抢拍倾向（平均 ${avgOffsetMs}ms），建议听稳底鼓后稍微“靠后坐”半毫拍会更有 Pocket 感。`
            : `整体有轻微抢拍倾向（平均 ${avgOffsetMs}ms），试着把重心坐稳在底鼓与军鼓的“口袋”上。`)
      });
    }

    // 3. Mode-specific pitch / direction / chord diagnostics
    if (detectionMode === 'full') {
      if (isBass) {
        const wrongNotes = Array.from(stats.wrongPitchByStep.values())
          .sort((a, b) => b.count - a.count);
        if (wrongNotes.length) {
          const w = wrongNotes[0];
          const detail = w.detectedNoteName
            ? `检测到「${w.detectedNoteName}」，目标应为「${w.expectedNoteName}」`
            : `未准确命中目标音「${w.expectedNoteName}」`;
          suggestions.push({
            type: 'pitch',
            priority: 1,
            beatLabel: w.beatLabel,
            text: `第 ${w.beatLabel} 拍（${w.chordSymbol || '当前和弦'}）${detail}，请检查左手品位或换和弦提前准备。`
          });
        }
      } else {
        const badDirs = stepEntries
          .filter((s) => s.dirWrong >= 2 || (s.dirWrong >= 1 && s.dirChecked === 1))
          .sort((a, b) => b.dirWrong - a.dirWrong);
        if (badDirs.length) {
          const d = badDirs[0];
          const expectedArrow = d.direction === 'up' ? '上扫 ↑' : '下扫 ↓';
          const gotArrow = d.direction === 'up' ? '下扫' : '上扫';
          suggestions.push({
            type: 'direction',
            priority: 1,
            beatLabel: d.beatLabel,
            text: `第 ${d.beatLabel} 拍检测到疑似「${gotArrow}」特征（目标为${expectedArrow}），注意保持右手 16 分音符钟摆上下交替，不要连续同向扫弦。`
          });
        }

        // 4. Low-string bleed warning
        const bleedEntries = Array.from(stats.bleedByChord.entries())
          .sort((a, b) => b[1].count - a[1].count);
        if (bleedEntries.length) {
          const [chordSym, info] = bleedEntries[0];
          const strName = info.bleedNoteName || '低音空弦';
          suggestions.push({
            type: 'chord',
            priority: 1,
            chordSymbol: chordSym,
            text: `和弦 ${chordSym || ''} 检测到低音区非和弦音（疑似误扫${strName}），建议从根音弦起扫或用左手大拇指轻闷 6 弦。`
          });
        }

        // 5. Missing root / muted string warning
        const lowMatchEntries = Array.from(stats.lowMatchByChord.entries())
          .sort((a, b) => b[1] - a[1]);
        if (lowMatchEntries.length && !bleedEntries.length) {
          const [chordSym] = lowMatchEntries[0];
          suggestions.push({
            type: 'chord-match',
            priority: 2,
            chordSymbol: chordSym,
            text: `和弦 ${chordSym} 附近和弦音纯度偏低，请检查左手按弦是否提前到位、有没有手指误闷邻弦。`
          });
        }
      }
    }

    // 6. Muted chuck / ghost note crispness
    if (stats.muteChecked > 0 && stats.muteMissed >= 1) {
      suggestions.push({
        type: 'mute',
        priority: 2,
        text: isBass
          ? '闷音 Ghost (✕) 余音偏长不够紧致，左手轻触琴弦并配合右手及时护弦止音。'
          : '切音拍 (✕) 余音偏长不够干脆，右手掌缘可以在扫弦同时更早轻贴琴弦止音。'
      });
    }

    // 7. High miss count / extra strokes
    if (expected >= 4 && missCount / expected >= 0.35) {
      suggestions.push({
        type: 'coverage',
        priority: 2,
        text: isBass
          ? `漏弹了 ${missCount} 个目标贝斯音符，可先放慢 BPM 练稳基础根音与切分落点。`
          : `漏扫了 ${missCount} 次目标拍点，可以先切到「弹速训练」把 BPM 降慢 15%，先练稳右手动作路径。`
      });
    } else if (extraCount >= 3) {
      suggestions.push({
        type: 'extra',
        priority: 3,
        text: isBass
          ? `检测到 ${extraCount} 次多余拨弦，注意休止拍及时护弦消音、控制空弦共振。`
          : `检测到 ${extraCount} 次多余扫弦（可能是空挥拍不小心碰到了琴弦），注意空挥拍右手保持悬空不触弦。`
      });
    }

    // 8. Positive reinforcement when clean
    if (expected > 0 && overallScore >= 88 && !suggestions.some((s) => s.priority === 1)) {
      suggestions.unshift({
        type: 'praise',
        priority: 0,
        text: isBass
          ? `贝斯 Pocket 非常稳（综合 ${overallScore} 分）！底鼓贴合度与音准都在线，可开启「A+B 组合」挑战过门加花。`
          : `律动非常扎实（综合 ${overallScore} 分）！可以尝试开启「A+B 组合」进阶，或将 BPM 提高 6–8。`
      });
    }

    if (!suggestions.length && expected === 0) {
      suggestions.push({
        type: 'info',
        priority: 3,
        text: isBass
          ? '点击「开始贝斯检测」跟着底鼓弹奏低音线，或点「模拟贝斯律动演示」立即体验音高与口袋评分。'
          : '点击「开始节奏检测」跟着鼓组扫弦，或点「模拟扫弦演示」立即查看实时评分与改进建议。'
      });
    }

    suggestions.sort((a, b) => a.priority - b.priority);

    const perStepStats = stepEntries
      .sort((a, b) => a.stepIndex - b.stepIndex)
      .map((s) => ({
        stepIndex: s.stepIndex,
        beatLabel: s.beatLabel,
        direction: s.direction,
        hits: s.deltas.length,
        avgOffsetMs: s.deltas.length ? Math.round(s.deltas.reduce((a, b) => a + b, 0) / s.deltas.length) : 0,
        dirChecked: s.dirChecked,
        dirWrong: s.dirWrong
      }));

    return {
      coachKind,
      overallScore,
      timingScore,
      directionScore,
      chordScore,
      pitchScore,
      muteScore,
      avgOffsetMs,
      totalExpected: expected,
      hitCount,
      missCount,
      extraCount,
      perStepStats,
      suggestions: suggestions.slice(0, 5)
    };
  }

  function createSession(opts) {
    const options = opts || {};
    let coachKind = options.coachKind === 'bass' ? 'bass' : 'guitar';
    let latencyOffsetMs = Number(options.latencyOffsetMs) || 0;
    let detectionMode = options.detectionMode === 'timing' ? 'timing' : 'full';
    const expectedQueue = []; // { id, stepIndex, beatLabel, expectedTimeSec, token, direction, isAccent, chordSymbol, targetMidi, targetPc, targetNoteName, matched }
    let nextEvId = 1;
    let stats = createEmptyStats();

    function createEmptyStats() {
      return {
        totalExpected: 0,
        hitCount: 0,
        extraCount: 0,
        timingPointSum: 0,
        timingSamples: [],
        directionChecked: 0,
        directionCorrect: 0,
        chordChecked: 0,
        chordScoreSum: 0,
        pitchChecked: 0,
        pitchScoreSum: 0,
        muteChecked: 0,
        muteMissed: 0,
        byStep: new Map(),
        bleedByChord: new Map(),
        lowMatchByChord: new Map(),
        wrongPitchByStep: new Map(),
        recentJudgments: []
      };
    }

    function reset() {
      expectedQueue.length = 0;
      stats = createEmptyStats();
    }

    function configure(patch) {
      if (!patch || typeof patch !== 'object') return;
      if (patch.coachKind === 'bass' || patch.coachKind === 'guitar') {
        coachKind = patch.coachKind;
      }
      if (typeof patch.latencyOffsetMs === 'number') {
        latencyOffsetMs = Math.max(-150, Math.min(150, patch.latencyOffsetMs));
      }
      if (patch.detectionMode === 'timing' || patch.detectionMode === 'full') {
        detectionMode = patch.detectionMode;
      }
    }

    function registerExpectedEvents(events) {
      if (!Array.isArray(events)) return;
      for (const ev of events) {
        expectedQueue.push(Object.assign({}, ev, {
          id: nextEvId++,
          matched: false,
          expired: false
        }));
      }
    }

    function ensureStepBucket(ev) {
      let b = stats.byStep.get(ev.stepIndex);
      if (!b) {
        b = {
          stepIndex: ev.stepIndex,
          beatLabel: ev.beatLabel,
          direction: ev.direction,
          deltas: [],
          dirChecked: 0,
          dirWrong: 0
        };
        stats.byStep.set(ev.stepIndex, b);
      }
      return b;
    }

    function flushExpired(nowSec) {
      const expiredJudgments = [];
      const cutoff = nowSec - (MATCH_WINDOW_MS / 1000) - 0.04;
      for (const ev of expectedQueue) {
        if (!ev.matched && !ev.expired && ev.expectedTimeSec < cutoff) {
          ev.expired = true;
          stats.totalExpected++;
          const j = {
            kind: 'miss',
            stepIndex: ev.stepIndex,
            beatLabel: ev.beatLabel,
            deltaMs: null,
            directionOk: null,
            chordOk: null
          };
          expiredJudgments.push(j);
          stats.recentJudgments.push(j);
          if (stats.recentJudgments.length > 24) stats.recentJudgments.shift();
        }
      }
      // Trim very old items
      while (expectedQueue.length > 128 && (expectedQueue[0].matched || expectedQueue[0].expired)) {
        expectedQueue.shift();
      }
      return expiredJudgments;
    }

    function ingestHit(hit) {
      if (!hit || typeof hit.onsetTimeSec !== 'number') return null;
      const compensatedSec = hit.onsetTimeSec - latencyOffsetMs / 1000;
      flushExpired(compensatedSec);

      let bestEv = null;
      let bestAbsMs = Infinity;
      let bestDeltaMs = 0;

      for (const ev of expectedQueue) {
        if (ev.matched || ev.expired) continue;
        const deltaMs = (compensatedSec - ev.expectedTimeSec) * 1000;
        const absMs = Math.abs(deltaMs);
        if (absMs <= MATCH_WINDOW_MS && absMs < bestAbsMs) {
          bestAbsMs = absMs;
          bestDeltaMs = deltaMs;
          bestEv = ev;
        }
      }

      if (!bestEv) {
        stats.extraCount++;
        const extraJ = {
          kind: 'extra',
          stepIndex: -1,
          beatLabel: '—',
          deltaMs: 0,
          directionOk: null,
          chordOk: null
        };
        stats.recentJudgments.push(extraJ);
        if (stats.recentJudgments.length > 24) stats.recentJudgments.shift();
        return extraJ;
      }

      bestEv.matched = true;
      stats.totalExpected++;
      stats.hitCount++;
      const roundedDelta = Math.round(bestDeltaMs);
      stats.timingSamples.push(roundedDelta);

      let kind = 'late';
      let pts = 35;
      if (bestAbsMs <= PERFECT_MS) {
        kind = 'perfect';
        pts = 100;
      } else if (bestAbsMs <= OK_MS) {
        kind = roundedDelta < 0 ? 'early' : 'late';
        pts = Math.round(85 - ((bestAbsMs - PERFECT_MS) / (OK_MS - PERFECT_MS)) * 25);
      } else {
        kind = roundedDelta < 0 ? 'early' : 'late';
        pts = 35;
      }
      stats.timingPointSum += pts;

      const bucket = ensureStepBucket(bestEv);
      bucket.deltas.push(roundedDelta);

      let directionOk = null;
      let chordOk = null;
      let pitchOk = null;
      let muteOk = null;

      if (bestEv.direction === 'mute') {
        stats.muteChecked++;
        muteOk = Boolean(hit.isMuted);
        if (!muteOk) stats.muteMissed++;
      } else if (detectionMode === 'full') {
        if (coachKind === 'bass') {
          if (typeof hit.pitchScore === 'number') {
            stats.pitchChecked++;
            stats.pitchScoreSum += Math.max(0, Math.min(1, hit.pitchScore));
            pitchOk = Boolean(hit.pitchOk);
            if (!pitchOk) {
              const wKey = `${bestEv.stepIndex}:${bestEv.chordSymbol || ''}`;
              const prev = stats.wrongPitchByStep.get(wKey) || {
                count: 0,
                beatLabel: bestEv.beatLabel,
                chordSymbol: bestEv.chordSymbol || '',
                expectedNoteName: bestEv.targetNoteName || hit.expectedNoteName || '',
                detectedNoteName: hit.detectedNoteName || ''
              };
              prev.count++;
              if (hit.detectedNoteName) prev.detectedNoteName = hit.detectedNoteName;
              stats.wrongPitchByStep.set(wKey, prev);
            }
          }
        } else {
          // Direction grading ONLY when confidence >= threshold
          const conf = Number(hit.directionConfidence) || 0;
          if (conf >= DIR_CONF_THRESHOLD && (hit.direction === 'down' || hit.direction === 'up')) {
            stats.directionChecked++;
            bucket.dirChecked++;
            directionOk = hit.direction === bestEv.direction;
            if (directionOk) stats.directionCorrect++;
            else bucket.dirWrong++;
          }

          // Chord coverage & low-string bleed grading
          if (typeof hit.chordMatchScore === 'number' && bestEv.chordSymbol) {
            stats.chordChecked++;
            stats.chordScoreSum += hit.chordMatchScore;
            chordOk = hit.chordMatchScore >= 0.58 && !hit.lowStringBleed;
            if (hit.lowStringBleed) {
              const prev = stats.bleedByChord.get(bestEv.chordSymbol) || { count: 0, bleedNoteName: hit.bleedNoteName || '' };
              prev.count++;
              if (hit.bleedNoteName) prev.bleedNoteName = hit.bleedNoteName;
              stats.bleedByChord.set(bestEv.chordSymbol, prev);
            } else if (hit.chordMatchScore < 0.55) {
              stats.lowMatchByChord.set(bestEv.chordSymbol, (stats.lowMatchByChord.get(bestEv.chordSymbol) || 0) + 1);
            }
          }
        }
      }

      const judgment = {
        kind,
        stepIndex: bestEv.stepIndex,
        beatLabel: bestEv.beatLabel,
        expectedDirection: bestEv.direction,
        detectedDirection: hit.direction || 'unknown',
        directionConfidence: hit.directionConfidence || 0,
        deltaMs: roundedDelta,
        directionOk,
        chordOk,
        pitchOk,
        muteOk,
        detectedNoteName: hit.detectedNoteName || '',
        expectedNoteName: bestEv.targetNoteName || hit.expectedNoteName || '',
        lowStringBleed: Boolean(hit.lowStringBleed),
        chordSymbol: bestEv.chordSymbol
      };
      stats.recentJudgments.push(judgment);
      if (stats.recentJudgments.length > 24) stats.recentJudgments.shift();
      return judgment;
    }

    function getReport() {
      return Object.assign(
        buildCoachingReport(stats, { coachKind, detectionMode }),
        {
          coachKind,
          detectionMode,
          latencyOffsetMs,
          recentJudgments: stats.recentJudgments.slice()
        }
      );
    }

    return {
      reset,
      configure,
      registerExpectedEvents,
      flushExpired,
      ingestHit,
      getReport
    };
  }

  const RhythmCoachAPI = {
    PERFECT_MS,
    OK_MS,
    MATCH_WINDOW_MS,
    DIR_CONF_THRESHOLD,
    buildCoachingReport,
    createSession
  };

  root.BackingTrack = root.BackingTrack || {};
  root.BackingTrack.RhythmCoach = RhythmCoachAPI;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RhythmCoachAPI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
