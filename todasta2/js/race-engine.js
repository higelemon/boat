// =========================================================================
// 7. フォーメーション理論＆レースシミュレーション（戸田実戦・展開連動評価モデル）
// =========================================================================
function computeFormationLists(models) {
  const boatMap = {};
  models.forEach(m => { boatMap[m.boat] = m; });

  const winSortedBoats = [...models]
    .sort((a, b) => (b.winPower ?? b.totalPower ?? 0) - (a.winPower ?? a.totalPower ?? 0))
    .map(r => r.boat);

  const winPowers = models.map(r => r.winPower ?? 0);
  const maxWp = Math.max(...winPowers);
  const expWinMap = {};
  let sumExpWin = 0;
  models.forEach(r => {
    const w = Math.exp(((r.winPower ?? 0) - maxWp) * 0.85);
    expWinMap[r.boat] = w;
    sumExpWin += w;
  });
  const winProbMap = {};
  models.forEach(r => {
    winProbMap[r.boat] = expWinMap[r.boat] / sumExpWin;
  });

  const firstList = winSortedBoats.slice(0, 2);

  const SUJI_SECOND_BONUS = {
    1: { 2: 0.42, 3: 0.34, 4: 0.24, 5: 0.08, 6: -0.05 },
    2: { 1: 0.45, 3: 0.30, 4: 0.22, 5: 0.06, 6: -0.06 },
    3: { 4: 0.42, 1: 0.36, 2: 0.18, 5: 0.20, 6: 0.00 },
    4: { 5: 0.38, 1: 0.30, 2: 0.22, 3: 0.18, 6: 0.10 },
    5: { 1: 0.28, 4: 0.28, 6: 0.24, 2: 0.18, 3: 0.16 },
    6: { 1: 0.24, 5: 0.24, 4: 0.20, 2: 0.16, 3: 0.14 }
  };

  const secondScoreMap = {};
  models.forEach(r => {
    const c = (r._raw && r._raw.entryCourse) || r.boat;
    const axis1 = boatMap[firstList[0]];
    const axis2 = boatMap[firstList[1]];
    const c1 = (axis1 && axis1._raw && axis1._raw.entryCourse) || firstList[0];
    const c2 = (axis2 && axis2._raw && axis2._raw.entryCourse) || firstList[1];
    const suji1 = (SUJI_SECOND_BONUS[c1] && SUJI_SECOND_BONUS[c1][c]) || 0;
    const suji2 = (SUJI_SECOND_BONUS[c2] && SUJI_SECOND_BONUS[c2][c]) || 0;
    secondScoreMap[r.boat] = (r.placePower ?? 0) + suji1 * 0.65 + suji2 * 0.35;
  });

  const secondSortedBoats = [...models]
    .sort((a, b) => secondScoreMap[b.boat] - secondScoreMap[a.boat])
    .map(r => r.boat);

  const thirdSortedBoats = [...models]
    .sort((a, b) => (b.thirdPower ?? b.placePower ?? 0) - (a.thirdPower ?? a.placePower ?? 0))
    .map(r => r.boat);

  const secVals = Object.values(secondScoreMap);
  const maxSec = Math.max(...secVals);
  const expPlaceMap = {};
  models.forEach(r => {
    expPlaceMap[r.boat] = Math.exp((secondScoreMap[r.boat] - maxSec) * 0.78);
  });

  const getComboProb = (f, s, t) => {
    const p1 = winProbMap[f] || 0.05;
    const rem2 = models.filter(r => r.boat !== f).reduce((acc, r) => acc + expPlaceMap[r.boat], 0);
    const p2 = rem2 > 0 ? (expPlaceMap[s] / rem2) : 0.2;
    const rem3 = models.filter(r => r.boat !== f && r.boat !== s).reduce((acc, r) => acc + expPlaceMap[r.boat], 0);
    const p3 = rem3 > 0 ? (expPlaceMap[t] / rem3) : 0.25;
    return p1 * p2 * p3;
  };

  const topWinShare = (winProbMap[firstList[0]] || 0) + (winProbMap[firstList[1]] || 0);
  const secondCount = topWinShare >= 0.62 ? 3 : 4;
  const secondList = [...new Set([...firstList, ...secondSortedBoats])].slice(0, secondCount);
  const thirdList = [...new Set([...secondList, ...thirdSortedBoats])].slice(0, 4);

  return {
    firstList,
    secondList,
    thirdList,
    winProbMap,
    getComboProb
  };
}

function buildDeterministicRaceSimulation() {
  const { horses, conditions, raceInfo, waterWeather } = state;
  const sig = `SIM-${raceInfo.date}-R${raceInfo.rno}-${conditions.weather}-${conditions.surface}-${conditions.trackState}-` +
    horses.map(h => `${h.boat}:${h.horseName}:${h.jockey.regNo}`).join('|');
  const rng = createDeterministicRng(sig);

  const ww = waterWeather || { windSpeed: 2, waveCm: 2, windType: 'calm', isReal: false };
  const useRealWeather = Boolean(ww.isReal);
  const isHeadwind = useRealWeather && ww.windType === 'headwind' && ww.windSpeed >= 3;
  const isTailwind = useRealWeather && ww.windType === 'tailwind' && ww.windSpeed >= 3;
  const strongWindFactor = useRealWeather ? Math.max(0, (ww.windSpeed - 2) * 0.14) : 0;

  const totalFrames = 192;
  const hasRealBeforeAll = horses.some(h => h._raw.hasRealBeforeInfo);

  const avgWin = horses.reduce((acc, h) => acc + (h._raw.winRate || 5.0), 0) / horses.length;
  const avgTwo = horses.reduce((acc, h) => acc + (h._raw.twoRate || 34.0), 0) / horses.length;
  const avgMotor = horses.reduce((acc, h) => acc + (h._raw.motorRate || 34.0), 0) / horses.length;
  const avgBoat = horses.reduce((acc, h) => acc + (h._raw.boatRate || 33.5), 0) / horses.length;
  const avgMawari = horses.reduce((acc, h) => acc + (h._raw.mawariTime || 5.70), 0) / horses.length;
  const avgChokusen = horses.reduce((acc, h) => acc + (h._raw.chokusenTime || 6.80), 0) / horses.length;

  const courseMap = {};
  horses.forEach(h => {
    const c = h._raw.entryCourse || h.boat;
    courseMap[c] = h;
  });

  const TODA_WIN_LOGIT = { 1: 1.38, 2: 0.34, 3: 0.28, 4: 0.14, 5: -0.36, 6: -1.18 };
  const TODA_PLACE_LOGIT = { 1: 0.95, 2: 0.56, 3: 0.45, 4: 0.32, 5: -0.14, 6: -0.68 };
  const TODA_THIRD_LOGIT = { 1: 0.72, 2: 0.52, 3: 0.46, 4: 0.38, 5: 0.06, 6: -0.32 };

  const getSkillIndex = (h) => {
    if (!h || !h._raw) return 0;
    const r = h._raw;
    const w = (r.winRate * 0.7 + (r.localWinRate || r.winRate) * 0.3) - avgWin;
    const m = ((r.motorRate || 34.0) - avgMotor) * 0.04;
    const fl = (r.fCount || 0) * -0.55 + (r.lCount || 0) * -0.35;
    const st = typeof r.baseAvgSt === 'number' ? (0.16 - r.baseAvgSt) * 6.5 : 0;
    return w * 0.55 + m + fl + st;
  };

  const s1 = getSkillIndex(courseMap[1]);
  const s2 = getSkillIndex(courseMap[2]);
  const s3 = getSkillIndex(courseMap[3]);
  const s4 = getSkillIndex(courseMap[4]);

  const boat2WallStrength = Math.max(-1.2, Math.min(1.2, s2));
  const boat3AttackStrength = Math.max(-0.8, Math.min(1.4, s3 - boat2WallStrength * 0.45));
  const boat1Raw = courseMap[1] ? courseMap[1]._raw : null;
  const boat1Weakness = boat1Raw
    ? Math.max(0, (avgWin - boat1Raw.winRate) * 0.45 + (boat1Raw.fCount || 0) * 0.55 + (boat1Raw.rank === 'B2' ? 0.55 : boat1Raw.rank === 'B1' ? 0.15 : 0))
    : 0;

  const horseModels = horses.map((h, idx) => {
    const s = h.stats;
    const raw = h._raw;
    const actualCourse = raw.entryCourse || h.boat;

    const blendedWin = raw.winRate * 0.70 + (raw.localWinRate || raw.winRate) * 0.30;
    const blendedTwo = raw.twoRate * 0.70 + (raw.localTwoRate || raw.twoRate) * 0.30;
    const threeRateVal = raw.threeRate || Math.min(88.0, blendedTwo * 1.48);

    const relWin = blendedWin - avgWin;
    const relTwo = (blendedTwo - avgTwo) / 15.0;
    const relThree = (threeRateVal - 50.0) / 25.0;
    const rankAdj = raw.rank === 'A1' ? 0.38 : raw.rank === 'A2' ? 0.16 : raw.rank === 'B1' ? -0.06 : -0.45;

    const relMotor = ((raw.motorRate || 34.0) - avgMotor) / 12.0;
    const relBoat = ((raw.boatRate || 33.5) - avgBoat) / 20.0;

    const flPenalty = (raw.fCount || 0) * -0.48 + (raw.lCount || 0) * -0.30;
    const realAvgSt = typeof raw.baseAvgSt === 'number' ? raw.baseAvgSt : null;
    const stScore = realAvgSt !== null ? Math.max(-0.6, Math.min(0.6, (0.16 - realAvgSt) * 8.0)) : 0;

    let beforeWinAdj = 0;
    let beforePlaceAdj = 0;
    if (raw.hasRealBeforeInfo && hasRealBeforeAll) {
      const effSt = (raw.exhibitSt || 0.16) + (raw.isExhibitionFlying ? 0.025 : 0);
      const exStAdv = Math.max(-0.5, Math.min(0.5, (0.16 - effSt) * 6.5));
      const mawariAdv = Math.max(-0.6, Math.min(0.6, (avgMawari - raw.mawariTime) * 3.8));
      const chokusenAdv = Math.max(-0.6, Math.min(0.6, (avgChokusen - raw.chokusenTime) * 3.5));
      beforeWinAdj = exStAdv * 0.45 + chokusenAdv * 0.45 + mawariAdv * 0.35 + (raw.isExhibitionFlying ? -0.30 : 0);
      beforePlaceAdj = mawariAdv * 0.55 + chokusenAdv * 0.25 + exStAdv * 0.20;
    }

    let personalCourseAdj = 0;
    const cStat = raw.courseStats && raw.courseStats[actualCourse];
    if (cStat && typeof cStat.winPct === 'number') {
      const baseCourseWin = actualCourse === 1 ? 44 : actualCourse === 2 ? 16 : actualCourse === 3 ? 15 : actualCourse === 4 ? 13 : actualCourse === 5 ? 8 : 3;
      personalCourseAdj = Math.max(-0.55, Math.min(0.55, (cStat.winPct - baseCourseWin) * 0.022));
    }
    const seriesAdj = raw.hasRealSeries ? Math.max(-0.4, Math.min(0.4, (raw.seriesTrendScore || 0) * 0.20)) : 0;

    let windAdj = 0;
    if (isHeadwind) {
      if (actualCourse === 1) windAdj -= 0.28 + strongWindFactor;
      else if (actualCourse === 3 || actualCourse === 4) windAdj += 0.22 + strongWindFactor * 0.6;
    } else if (isTailwind) {
      if (actualCourse === 1 || actualCourse === 2) windAdj += 0.22 + strongWindFactor * 0.5;
      else if (actualCourse >= 5) windAdj -= 0.18;
    }

    let raceFlowWinAdj = 0;
    let raceFlowPlaceAdj = 0;
    if (actualCourse === 1) {
      raceFlowWinAdj = boat2WallStrength * 0.22 - Math.max(0, boat3AttackStrength) * 0.26 - boat1Weakness * 0.35;
      raceFlowPlaceAdj = boat2WallStrength * 0.12 - Math.max(0, boat3AttackStrength) * 0.15;
    } else if (actualCourse === 2) {
      raceFlowWinAdj = boat1Weakness * 0.36 + (s2 > s1 ? 0.16 : 0);
      raceFlowPlaceAdj = boat1Weakness * 0.14 + 0.10;
    } else if (actualCourse === 3) {
      raceFlowWinAdj = Math.max(0, -boat2WallStrength) * 0.34 + boat1Weakness * 0.28;
      raceFlowPlaceAdj = Math.max(0, -boat2WallStrength) * 0.20 + boat1Weakness * 0.12;
    } else if (actualCourse === 4) {
      raceFlowWinAdj = Math.max(0, boat3AttackStrength) * 0.30 + boat1Weakness * 0.18;
      raceFlowPlaceAdj = Math.max(0, boat3AttackStrength) * 0.32 + Math.max(0, -boat2WallStrength) * 0.14;
    } else if (actualCourse === 5) {
      const boat4Attack = Math.max(0, s4 - s3 * 0.3);
      raceFlowWinAdj = boat4Attack * 0.22 + Math.max(0, boat3AttackStrength) * 0.14;
      raceFlowPlaceAdj = boat4Attack * 0.28 + Math.max(0, boat3AttackStrength) * 0.22;
    } else {
      raceFlowPlaceAdj = Math.max(0, boat3AttackStrength) * 0.15;
    }

    const winPower =
      (TODA_WIN_LOGIT[actualCourse] ?? -0.5) +
      relWin * 0.56 +
      relTwo * 0.22 +
      rankAdj +
      relMotor * 0.42 +
      relBoat * 0.10 +
      flPenalty +
      stScore * 0.65 +
      personalCourseAdj +
      seriesAdj +
      beforeWinAdj +
      windAdj +
      raceFlowWinAdj;

    const placePower =
      (TODA_PLACE_LOGIT[actualCourse] ?? -0.3) +
      relWin * 0.42 +
      relTwo * 0.44 +
      rankAdj * 0.75 +
      relMotor * 0.46 +
      relBoat * 0.14 +
      flPenalty * 0.65 +
      stScore * 0.35 +
      personalCourseAdj * 0.65 +
      seriesAdj * 0.8 +
      beforePlaceAdj +
      raceFlowPlaceAdj;

    const thirdPower =
      (TODA_THIRD_LOGIT[actualCourse] ?? -0.2) +
      relWin * 0.32 +
      relTwo * 0.32 +
      relThree * 0.42 +
      rankAdj * 0.55 +
      relMotor * 0.38 +
      relBoat * 0.16 +
      seriesAdj * 0.6 +
      beforePlaceAdj * 0.75 +
      raceFlowPlaceAdj * 0.85;

    const totalPower = winPower * 0.55 + placePower * 0.30 + thirdPower * 0.15;

    const stForAnim = realAvgSt !== null ? realAvgSt : (raw.exhibitSt || 0.16);
    let startStatus = 'normal';
    let startDelta = 0;
    if (stForAnim <= 0.13) {
      startStatus = 'great';
      startDelta = 0.014;
    } else if (stForAnim >= 0.19) {
      startStatus = 'late';
      startDelta = -0.015;
    }

    let routeType = 'mid';
    let routeLabel = '中を割る';
    if (actualCourse === 1) {
      routeType = 'in';
      routeLabel = 'イン突き！';
    } else if (actualCourse >= 5) {
      routeType = 'out';
      routeLabel = '外へ持ち出す！';
    } else {
      routeType = rng() < 0.45 ? 'in' : 'mid';
      routeLabel = routeType === 'in' ? 'イン突き！' : '馬群を捌く！';
    }

    return {
      idx,
      boat: h.boat,
      horseName: h.horseName,
      runningStyle: s.runningStyle,
      stats: s,
      startStatus,
      startDelta,
      routeType,
      routeLabel,
      winPower,
      placePower,
      thirdPower,
      totalPower,
      _raw: raw
    };
  });

  const formLists = computeFormationLists(horseModels);
  const priorityOrderedBoats = [];
  [...formLists.firstList, ...formLists.secondList, ...formLists.thirdList].forEach(b => {
    if (!priorityOrderedBoats.includes(b)) priorityOrderedBoats.push(b);
  });
  [...horseModels]
    .sort((a, b) => b.totalPower - a.totalPower)
    .forEach(m => {
      if (!priorityOrderedBoats.includes(m.boat)) priorityOrderedBoats.push(m.boat);
    });

  const rankedModels = priorityOrderedBoats.map(b => horseModels.find(m => m.boat === b));
  const rankByBoat = {};
  rankedModels.forEach((m, rIdx) => {
    rankByBoat[m.boat] = rIdx + 1;
  });

  const baseWinnerSec = conditions.surface === 'turf'
    ? (conditions.trackState === 'good' ? 107.2 : 109.4)
    : (conditions.trackState === 'good' ? 111.5 : 113.8);

  const finishSecByBoat = {};
  rankedModels.forEach((m, rIdx) => {
    if (rIdx === 0) {
      finishSecByBoat[m.boat] = Number(baseWinnerSec.toFixed(1));
    } else {
      const powerGap = Math.max(0.2, Math.abs(rankedModels[0].totalPower - m.totalPower));
      const secGap = Math.min(4.8, 0.1 + powerGap * 0.25 + rIdx * 0.11);
      finishSecByBoat[m.boat] = Number((baseWinnerSec + secGap).toFixed(1));
    }
  });

  const targetEndProgByBoat = {};
  rankedModels.forEach((m, rIdx) => {
    if (rIdx === 0) {
      targetEndProgByBoat[m.boat] = 1.0;
    } else {
      const secDiff = finishSecByBoat[m.boat] - finishSecByBoat[rankedModels[0].boat];
      targetEndProgByBoat[m.boat] = Math.max(0.955, 1.0 - secDiff * 0.0082);
    }
  });

  const postGoalFrames = 26;
  state.goalFrameIndex = totalFrames;

  const frames = [];
  for (let f = 0; f <= totalFrames + postGoalFrames; f++) {
    const isPostGoal = f > totalFrames;
    const postRatio = isPostGoal ? (f - totalFrames) / postGoalFrames : 0;
    const t = isPostGoal ? 1.0 : f / totalFrames;

    const rawEntries = horseModels.map(m => {
      const endProg = targetEndProgByBoat[m.boat];

      const easeCurve = t < 0.14
        ? Math.pow(t / 0.14, 1.28) * 0.14
        : t;

      const styleMidOffset = m.runningStyle === '逃げ'
        ? Math.sin(t * Math.PI) * 0.024
        : m.runningStyle === '先行'
          ? Math.sin(t * Math.PI) * 0.013
          : m.runningStyle === '差し'
            ? -Math.sin(t * Math.PI) * 0.012
            : -Math.sin(t * Math.PI) * 0.024;

      const startWindow = Math.sin(Math.min(1, t / 0.45) * Math.PI);
      const startOffset = m.startDelta * startWindow;

      const isSpurting = !isPostGoal && t > 0.66 && (m.stats.guts >= 68 || rankByBoat[m.boat] <= 3);

      const baseProg = easeCurve * endProg;
      const midBlend = Math.sin(t * Math.PI);

      const runOutEase = 1 - Math.pow(1 - postRatio, 1.45);
      const runOutExtra = isPostGoal ? 0.088 * runOutEase : 0;

      const prog = f === 0
        ? 0
        : f === totalFrames
          ? endProg
          : isPostGoal
            ? endProg + runOutExtra
            : Math.max(0, Math.min(endProg, baseProg + (styleMidOffset + startOffset) * midBlend));

      return {
        boat: m.boat,
        horseName: m.horseName,
        runningStyle: m.runningStyle,
        startStatus: m.startStatus,
        routeType: m.routeType,
        routeLabel: m.routeLabel,
        progress: prog,
        isSpurting,
        finalRank: rankByBoat[m.boat],
        finishTimeSec: finishSecByBoat[m.boat],
        winPower: m.winPower,
        placePower: m.placePower,
        thirdPower: m.thirdPower,
        totalPower: m.totalPower,
        liveRank: 1,
        laneY: 44 + m.idx * 4.5
      };
    });

    const sortedLive = [...rawEntries].sort((a, b) => b.progress - a.progress);
    sortedLive.forEach((item, rIdx) => {
      item.liveRank = rIdx + 1;
    });

    rawEntries.forEach(item => {
      const gateLaneY = 44 + (item.boat - 1) * 4.5;
      const railLaneY = 42.8 + (item.liveRank - 1) * 1.15;

      const cornerShift = item.routeType === 'in'
        ? 42.5 + (item.liveRank - 1) * 1.1
        : item.routeType === 'mid'
          ? 49.5 + (item.boat % 3) * 2.1
          : 56.5 + (item.boat % 3) * 2.4;

      if (t < 0.06) {
        item.laneY = gateLaneY;
      } else if (t < 0.22) {
        const u = (t - 0.06) / 0.16;
        const smoothU = u * u * (3 - 2 * u);
        item.laneY = gateLaneY * (1 - smoothU) + railLaneY * smoothU;
      } else if (t < 0.64) {
        item.laneY = railLaneY;
      } else if (t < 0.78) {
        const u = (t - 0.64) / 0.14;
        const smoothU = u * u * (3 - 2 * u);
        item.laneY = railLaneY * (1 - smoothU) + cornerShift * smoothU;
      } else {
        item.laneY = cornerShift;
      }
    });

    frames.push(rawEntries);
  }

  state.raceFrames = frames;
}

// =========================================================================
// 8. レース描画＆アニメーション制御
// =========================================================================
const NOSE_ANCHOR_X_RATIO = 0.92;
const NOSE_ANCHOR_Y_RATIO = 0.62;
const GOAL_LINE_X_PERCENT = 64.0;

function stopRaceTimers() {
  if (state.raceTimerId) {
    clearInterval(state.raceTimerId);
    state.raceTimerId = null;
  }
}

function startRacePhase() {
  stopRaceTimers();
  buildDeterministicRaceSimulation();

  state.currentFrameIdx = 0;
  state.raceSpeed = 1;
  state.gateOpened = false;
  sfx.crowdPlayedThisRun = false;

  const condLabels = getConditionLabels();
  document.getElementById('btn-speed-toggle').textContent = '⏩ 2倍速';
  document.getElementById('race-header-title').textContent = `戸田 ${state.raceInfo.rno}R｜${state.conditions.raceName}`;
  document.getElementById('race-cond-pill').textContent = `戸田1800m ${condLabels.summary}`;
  document.getElementById('race-phase-badge').textContent = 'ゲート待機中';
  document.getElementById('race-event-banner').classList.add('hidden');
  document.getElementById('race-remaining-text').textContent = '1800m';
  document.getElementById('race-progress-bar').style.width = '0%';
  document.getElementById('minimap-lap-text').textContent = 'ゲート待機';
  document.getElementById('center-call-overlay').classList.add('hidden');

  switchPhase('race');

  renderStartingGates(false, 0);
  renderRaceFrame(0);
  sfx.playFanfare();

  document.getElementById('race-live-ticker').textContent =
    `🎺 ファンファーレ！戸田${state.raceInfo.rno}R（1800m・3周）全6頭の鼻先がゴール板前のスタートラインに揃いました！`;

  setTimeout(() => {
    if (state.phase !== 'race') return;
    state.gateOpened = true;
    renderStartingGates(true, 0);
    sfx.playGateOpen();

    document.getElementById('race-phase-badge').textContent = '発走・1/3周目';
    showCenterCall('スタート');

    const frame1 = state.raceFrames[2] || [];
    const lateHorses = frame1.filter(h => h.startStatus === 'late').map(h => `${h.boat}番${h.horseName}`);
    const greatHorses = frame1.filter(h => h.startStatus === 'great').map(h => `${h.boat}番${h.horseName}`);

    if (lateHorses.length > 0) {
      document.getElementById('race-live-ticker').textContent =
        `スタート！おっと、${lateHorses.join('・')}が出遅れた！鼻先がスタートラインを切って3周の戦いが始まります！`;
    } else if (greatHorses.length > 0) {
      document.getElementById('race-live-ticker').textContent =
        `スタート！${greatHorses.join('・')}が好ダッシュでハナ先を切って先行争いへ！`;
    } else {
      document.getElementById('race-live-ticker').textContent =
        `スタート！6頭の鼻先が一斉にラインを切った！戸田競馬場1800m（左回り3周）が始まりました！`;
    }

    state.raceTimerId = setInterval(tickRaceLoop, 130);
  }, 1350);
}

function showCenterCall(text) {
  const overlay = document.getElementById('center-call-overlay');
  const badge = document.getElementById('center-call-badge');
  if (!overlay || !badge) return;
  badge.textContent = text;
  overlay.classList.remove('hidden');
  badge.classList.remove('animate-start-call');
  void badge.offsetWidth;
  badge.classList.add('animate-start-call');
  setTimeout(() => {
    overlay.classList.add('hidden');
  }, 1300);
}

function renderStartingGates(isOpen, cameraPx) {
  const layer = document.getElementById('starting-gate-layer');
  if (!layer) return;

  if (cameraPx > 950) {
    layer.innerHTML = '';
    return;
  }

  const shiftX = -cameraPx;
  const stallsHtml = state.horses.map((horse, idx) => {
    const laneY = 44 + idx * 4.5;
    const gateColor = GATE_MENKO_COLORS[horse.boat] || GATE_MENKO_COLORS[1];

    return `
      <div class="absolute flex items-center"
           style="top: ${laneY}%; left: calc(${GOAL_LINE_X_PERCENT}% + ${shiftX}px); transform: translate(-100%, -50%); z-index: ${10 + idx};">
        <div class="starting-gate-box w-20 sm:w-24 h-11 sm:h-13 rounded-md relative flex items-center justify-between px-1.5">
          <span class="gate-${horse.boat} text-[10px] font-black px-1.5 py-0.5 rounded border shadow">
            ${horse.boat}
          </span>
          <div class="text-[8px] text-slate-300 font-bold tracking-tighter">START</div>
          <div class="gate-door ${isOpen ? 'gate-door-open' : ''} absolute right-0 top-0 bottom-0 w-2 rounded-r border-l-2 border-white"
               style="background-color: ${gateColor.bg};"></div>
        </div>
      </div>
    `;
  }).join('');

  layer.innerHTML = stallsHtml;
}

function tickRaceLoop() {
  const step = state.raceSpeed === 2 ? 2 : 1;
  const prevIdx = state.currentFrameIdx;
  const goalIdx = state.goalFrameIndex || (state.raceFrames.length - 1);
  state.currentFrameIdx = Math.min(state.raceFrames.length - 1, state.currentFrameIdx + step);

  renderRaceFrame(state.currentFrameIdx);

  if (state.currentFrameIdx % 4 === 0) {
    sfx.playHoofBeat();
  }

  if (prevIdx < goalIdx && state.currentFrameIdx >= goalIdx) {
    sfx.playGoalFanfare();
    const winner = state.raceFrames[goalIdx].find(h => h.finalRank === 1);
    document.getElementById('race-live-ticker').textContent =
      `🏁 ゴールイン！！戸田${state.raceInfo.rno}R 優勝は ${winner.boat}番【${winner.horseName}】！各馬ゴール板を駆け抜けます！`;
  }

  if (state.currentFrameIdx >= state.raceFrames.length - 1) {
    stopRaceTimers();

    setTimeout(() => {
      renderResultsPhase();
      switchPhase('results');
    }, 420);
  }
}

function renderRaceFrame(frameIdx) {
  const entries = state.raceFrames[frameIdx];
  if (!entries) return;

  const leader = entries.reduce((best, cur) => (cur.progress > best.progress ? cur : best), entries[0]);
  const leaderNoseProg = Math.min(1, leader.progress);
  const goalIdx = state.goalFrameIndex || (state.raceFrames.length - 1);
  const isPostGoal = frameIdx > goalIdx;
  const timeRatio = Math.min(1, frameIdx / goalIdx);

  const remMeters = Math.max(0, Math.round(1800 * (1 - leaderNoseProg)));
  document.getElementById('race-remaining-text').textContent = `${remMeters}m`;
  document.getElementById('race-progress-bar').style.width = `${Math.round(leaderNoseProg * 100)}%`;

  const phaseBadge = document.getElementById('race-phase-badge');
  const eventBanner = document.getElementById('race-event-banner');
  const minimapLap = document.getElementById('minimap-lap-text');
  const ticker = document.getElementById('race-live-ticker');

  if (!state.gateOpened) {
    minimapLap.textContent = 'ゲート待機';
  } else if (isPostGoal) {
    phaseBadge.textContent = 'ゴール入線・駆け抜け';
    minimapLap.textContent = 'GOAL 通過！';
    eventBanner.classList.remove('hidden');
    eventBanner.textContent = '🏁 ゴール板を通過！全馬が無事に駆け抜けました！';
  } else if (leaderNoseProg < 0.333) {
    phaseBadge.textContent = '1/3周目（左回り）';
    minimapLap.textContent = '1 / 3 周目';
    if (frameIdx === 28) {
      const front = entries.find(e => e.liveRank === 1);
      ticker.textContent = `1周目！${front.boat}番【${front.horseName}】（${front.runningStyle}）がハナを切って1回目のコーナーへ！`;
    }
  } else if (leaderNoseProg < 0.667) {
    phaseBadge.textContent = '2/3周目（中盤）';
    minimapLap.textContent = '2 / 3 周目';
    if (frameIdx === 64) {
      ticker.textContent = `道中は全馬が内ラチ沿いに一団となって最短距離をキープ！勝負は3周目へ！`;
    } else if (frameIdx === 88) {
      const sorted = [...entries].sort((a, b) => a.liveRank - b.liveRank);
      ticker.textContent = `2周目完了！先頭はインの${sorted[0].boat}番${sorted[0].horseName}、直後に${sorted[1].boat}番${sorted[1].horseName}！`;
    }
  } else if (leaderNoseProg < 0.87) {
    phaseBadge.textContent = '3/3周目 最終コーナー';
    minimapLap.textContent = '3 / 3 周目';
    eventBanner.classList.remove('hidden');
    eventBanner.textContent = '🔥 最終コーナー手前！各馬が抜け出しの進路を選択して一気に散開！';
    if (frameIdx === 120) {
      const outMovers = entries.filter(e => e.routeType === 'out').map(e => `${e.boat}番${e.horseName}`);
      const inMovers = entries.filter(e => e.routeType === 'in').map(e => `${e.boat}番${e.horseName}`);
      if (outMovers.length > 0 && inMovers.length > 0) {
        ticker.textContent = `最終コーナー手前！${inMovers[0]}がインを突き、${outMovers[0]}は外へ持ち出して進出開始！`;
      } else {
        ticker.textContent = `最終コーナー手前！馬群が一気に横へ広がり、各馬が勝負の進路を選択！`;
      }
    }
  } else {
    phaseBadge.textContent = '3/3周目 最後の直線！';
    minimapLap.textContent = '最後の直線！';
    eventBanner.classList.remove('hidden');
    eventBanner.textContent = '⚡ 最後の直線！スタンドの大歓声の中、激しい叩き合い！';

    sfx.playCrowdCheer();

    if (frameIdx === 158) {
      const top2 = [...entries].sort((a, b) => a.liveRank - b.liveRank).slice(0, 2);
      ticker.textContent = `最後の直線！${top2[0].boat}番${top2[0].horseName}と${top2[1].boat}番${top2[1].horseName}が並んだ！ゴール板まであとわずか！`;
    }
  }

  const cameraProg = isPostGoal ? 1.0 : leaderNoseProg;
  const cameraPx = cameraProg * 5400;
  renderStartingGates(state.gateOpened, cameraPx);

  const isGoalReached = frameIdx >= goalIdx;
  drawRaceBackgroundCanvas(cameraPx, isGoalReached);
  drawRainCanvas(frameIdx);
  updateCourseMinimap(entries);

  const trackLayer = document.getElementById('horses-track-layer');
  if (!trackLayer) return;

  const animFrame = Math.floor(frameIdx / 2) % 4;
  const html = entries.map((entry, idx) => {
    const horseObj = state.horses[idx];
    const laneY = typeof entry.laneY === 'number'
      ? entry.laneY
      : Math.min(67, Math.max(42.5, 44 + idx * 4.5));

    const relDiff = entry.progress - cameraProg;
    const noseScreenX = !state.gateOpened
      ? GOAL_LINE_X_PERCENT
      : isPostGoal
        ? Math.min(132, Math.max(12, GOAL_LINE_X_PERCENT + relDiff * 1450))
        : Math.min(86, Math.max(12, GOAL_LINE_X_PERCENT + relDiff * 1450));

    const bobClass = !state.gateOpened
      ? 'animate-gate-idle'
      : entry.isSpurting
        ? 'animate-gallop-fast'
        : 'animate-gallop';

    let actionTagHtml = '';
    if (state.gateOpened && timeRatio > 0.01 && timeRatio < 0.24) {
      if (entry.startStatus === 'great') {
        actionTagHtml = `<span class="bg-amber-400 text-emerald-950 text-[8px] sm:text-[9px] font-black px-1.5 py-0.2 rounded-full shadow mb-0.5 whitespace-nowrap">⚡好スタート</span>`;
      } else if (entry.startStatus === 'late') {
        actionTagHtml = `<span class="bg-sky-200 text-slate-900 text-[8px] sm:text-[9px] font-black px-1.5 py-0.2 rounded-full shadow mb-0.5 whitespace-nowrap">💦出遅れ</span>`;
      }
    } else if (state.gateOpened && !isPostGoal && timeRatio >= 0.64 && timeRatio < 0.84) {
      actionTagHtml = `<span class="bg-lime-300 text-emerald-950 text-[8px] sm:text-[9px] font-black px-1.5 py-0.2 rounded-full shadow mb-0.5 whitespace-nowrap">${entry.routeLabel}</span>`;
    }

    return `
      <div class="absolute flex flex-col items-end"
           style="top: ${laneY}%; left: ${noseScreenX}%; transform: translate(-${NOSE_ANCHOR_X_RATIO * 100}%, -${NOSE_ANCHOR_Y_RATIO * 100}%); z-index: ${20 + Math.round(laneY)};">
        ${actionTagHtml ? `<div class="self-center flex flex-col items-center">${actionTagHtml}</div>` : ''}
        <div class="${bobClass} relative">
          ${buildCuteHorseSvg(horseObj, {
            frame: state.gateOpened ? (animFrame + idx) % 4 : 0,
            mode: 'race',
            isSpurting: entry.isSpurting
          })}
        </div>
      </div>
    `;
  }).join('');

  trackLayer.innerHTML = html;
}

// =========================================================================
// 9. 背景キャンバス描画
// =========================================================================
function drawRaceBackgroundCanvas(cameraPx, isGoalReached = false) {
  const canvas = document.getElementById('race-bg-canvas');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const W = Math.max(300, Math.floor(rect.width * dpr));
  const H = Math.max(200, Math.floor(rect.height * dpr));

  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);

  const { weather, surface, trackState } = state.conditions;

  const skyGrad = ctx.createLinearGradient(0, 0, 0, H * 0.40);
  if (weather === 'rain') {
    skyGrad.addColorStop(0, '#475569');
    skyGrad.addColorStop(1, '#94a3b8');
  } else {
    skyGrad.addColorStop(0, '#0284c7');
    skyGrad.addColorStop(0.65, '#7dd3fc');
    skyGrad.addColorStop(1, '#e0f2fe');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H * 0.42);

  if (weather !== 'rain') {
    const cloudShift = (cameraPx * 0.03) % (W + 240);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * (W * 0.34) - cloudShift + W + 240) % (W + 240)) - 120;
      const cy = H * (0.09 + (i % 2) * 0.06);
      ctx.beginPath();
      ctx.arc(cx, cy, H * 0.032, 0, Math.PI * 2);
      ctx.arc(cx + H * 0.028, cy - H * 0.008, H * 0.038, 0, Math.PI * 2);
      ctx.arc(cx + H * 0.058, cy, H * 0.030, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const mountainShift = (cameraPx * 0.05) % W;
  ctx.fillStyle = weather === 'rain' ? '#1e3a2f' : '#15803d';
  ctx.beginPath();
  ctx.moveTo(0, H * 0.38);
  for (let x = -W; x <= W * 2; x += 80) {
    const sx = x - mountainShift;
    const peakY = H * 0.21 + Math.sin((x / 160)) * (H * 0.042);
    ctx.lineTo(sx, peakY);
  }
  ctx.lineTo(W * 2, H * 0.40);
  ctx.closePath();
  ctx.fill();

  const treeSpacing = W * 0.085;
  const treeShift = (cameraPx * 0.22) % treeSpacing;
  for (let x = -treeSpacing; x < W + treeSpacing * 2; x += treeSpacing) {
    const tx = x - treeShift;
    const ty = H * 0.35;
    ctx.fillStyle = weather === 'rain' ? '#14532d' : '#166534';
    ctx.beginPath();
    ctx.arc(tx, ty - H * 0.025, H * 0.036, 0, Math.PI * 2);
    ctx.arc(tx + treeSpacing * 0.48, ty - H * 0.018, H * 0.030, 0, Math.PI * 2);
    ctx.fill();
  }

  const fenceY = H * 0.36;
  ctx.fillStyle = '#14532d';
  ctx.fillRect(0, fenceY - H * 0.028, W, H * 0.032);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, fenceY, W, H * 0.016);

  const trackTop = fenceY + H * 0.016;
  const trackBottom = H * 0.91;
  const trackH = trackBottom - trackTop;

  const trackGrad = ctx.createLinearGradient(0, trackTop, 0, trackBottom);
  if (surface === 'turf') {
    const darkMul = trackState === 'bad' || trackState === 'heavy' ? '#14532d' : '#15803d';
    const lightMul = trackState === 'bad' || trackState === 'heavy' ? '#166534' : '#22c55e';
    trackGrad.addColorStop(0, darkMul);
    trackGrad.addColorStop(0.5, lightMul);
    trackGrad.addColorStop(1, '#16a34a');
  } else {
    const dirtTop = trackState === 'bad' || trackState === 'heavy' ? '#78350f' : '#b45309';
    const dirtBot = trackState === 'bad' || trackState === 'heavy' ? '#92400e' : '#d97706';
    trackGrad.addColorStop(0, dirtTop);
    trackGrad.addColorStop(0.5, dirtBot);
    trackGrad.addColorStop(1, '#b45309');
  }
  ctx.fillStyle = trackGrad;
  ctx.fillRect(0, trackTop, W, trackH);

  const stripeW = W * 0.09;
  const stripeShift = (cameraPx * 1.15) % (stripeW * 2);
  ctx.fillStyle = surface === 'turf' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(254, 243, 199, 0.09)';
  for (let x = -stripeW * 2; x < W + stripeW * 2; x += stripeW * 2) {
    ctx.fillRect(x - stripeShift, trackTop, stripeW, trackH);
  }

  const furlongSpacing = W * 0.65;
  const furlongShift = (cameraPx * 1.15) % furlongSpacing;
  for (let x = -furlongSpacing; x < W + furlongSpacing; x += furlongSpacing) {
    const fx = x - furlongShift;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(fx - 3, trackTop - H * 0.045, 6, H * 0.048);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(fx - 4, trackTop - H * 0.045, 8, H * 0.014);
  }

  const lapPx = 1800;
  const baseGoalX = W * (GOAL_LINE_X_PERCENT / 100);
  const lapOffset = cameraPx % lapPx;
  const candidateGoalXs = [
    baseGoalX - lapOffset * dpr,
    baseGoalX + (lapPx - lapOffset) * dpr
  ];

  candidateGoalXs.forEach(gx => {
    if (gx >= -60 * dpr && gx <= W + 60 * dpr) {
      const isExactLine = Math.abs(gx - baseGoalX) < 3 * dpr;
      ctx.strokeStyle = isGoalReached && isExactLine ? '#facc15' : 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = (isGoalReached && isExactLine ? 6 : 4) * dpr;
      ctx.beginPath();
      ctx.moveTo(gx, trackTop);
      ctx.lineTo(gx, trackBottom);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx - 3 * dpr, fenceY - H * 0.14, 6 * dpr, H * 0.15);
      ctx.beginPath();
      ctx.arc(gx, fenceY - H * 0.14, 13 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  });

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, trackBottom, W, H * 0.022);
  ctx.fillStyle = '#064e3b';
  ctx.fillRect(0, trackBottom + H * 0.022, W, H * 0.07);

  const postSpacing = W * 0.07;
  const postShift = (cameraPx * 1.25) % postSpacing;
  ctx.fillStyle = '#e2e8f0';
  for (let x = -postSpacing; x < W + postSpacing; x += postSpacing) {
    ctx.fillRect(x - postShift, trackBottom, 4 * dpr, H * 0.055);
  }
}

function drawRainCanvas(frameIdx) {
  const canvas = document.getElementById('race-weather-canvas');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const W = Math.max(300, Math.floor(rect.width));
  const H = Math.max(200, Math.floor(rect.height));
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  if (state.conditions.weather !== 'rain') return;

  ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (let i = 0; i < 65; i++) {
    const rx = ((i * 73 + frameIdx * 29) % (W + 40)) - 20;
    const ry = ((i * 41 + frameIdx * 47) % H);
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 8, ry + 18);
  }
  ctx.stroke();
}

function updateCourseMinimap(entries) {
  const dotsLayer = document.getElementById('minimap-dots-layer');
  if (!dotsLayer) return;

  const gateDotFill = {
    1: '#ffffff',
    2: '#1e293b',
    3: '#ef4444',
    4: '#3b82f6',
    5: '#facc15',
    6: '#22c55e'
  };

  const getTrackPoint = (entry) => {
    const prog = entry.progress;
    const lapPhase = (prog * 3) % 1;
    let railSpread = 0;
    if (prog >= 0.64) {
      const factor = Math.min(1, (prog - 0.64) / 0.14);
      if (entry.routeType === 'out') railSpread = 5.5 * factor;
      else if (entry.routeType === 'mid') railSpread = 2.8 * factor;
      else railSpread = 0.4 * factor;
    } else {
      railSpread = ((entry.liveRank || 1) - 1) * 0.45;
    }

    const rx = 20 + railSpread;
    const ry = 27 + railSpread;
    const topY = 46 - ry;
    const botY = 46 + ry;

    if (lapPhase < 0.20) {
      const u = lapPhase / 0.20;
      return { x: 80 + u * 42, y: botY };
    } else if (lapPhase < 0.30) {
      const u = (lapPhase - 0.20) / 0.10;
      const ang = Math.PI * 0.5 - u * Math.PI;
      return { x: 122 + Math.cos(ang) * rx, y: 46 + Math.sin(ang) * ry };
    } else if (lapPhase < 0.70) {
      const u = (lapPhase - 0.30) / 0.40;
      return { x: 122 - u * 84, y: topY };
    } else if (lapPhase < 0.80) {
      const u = (lapPhase - 0.70) / 0.10;
      const ang = -Math.PI * 0.5 - u * Math.PI;
      return { x: 38 + Math.cos(ang) * rx, y: 46 + Math.sin(ang) * ry };
    } else {
      const u = (lapPhase - 0.80) / 0.20;
      return { x: 38 + u * 42, y: botY };
    }
  };

  dotsLayer.innerHTML = entries.map(e => {
    const pt = getTrackPoint(e);
    return `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.4" fill="${gateDotFill[e.boat]}" stroke="#064e3b" stroke-width="1"/>`;
  }).join('');
}