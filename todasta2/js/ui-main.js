// =========================================================================
// 6. 出走馬データ生成 & 競馬新聞風ステータス画面描画
// =========================================================================
function switchPhase(nextPhase) {
  state.phase = nextPhase;
  const map = {
    loading: 'phase-loading',
    showcase: 'phase-showcase',
    race: 'phase-race',
    results: 'phase-results'
  };

  Object.entries(map).forEach(([key, elId]) => {
    const el = document.getElementById(elId);
    if (el) el.classList.toggle('hidden', key !== nextPhase);
  });

  const order = ['loading', 'showcase', 'race', 'results'];
  const activeIdx = order.indexOf(nextPhase);

  order.forEach((_, idx) => {
    const nStep = document.getElementById(`nav-step-${idx + 1}`);
    const mStep = document.getElementById(`m-step-${idx + 1}`);
    if (nStep) {
      nStep.className = idx === activeIdx
        ? 'px-2 py-0.5 rounded-full bg-lime-400 text-emerald-950'
        : 'px-2 py-0.5 rounded-full text-emerald-100 opacity-75';
    }
    if (mStep) {
      mStep.className = idx === activeIdx ? 'text-lime-300' : 'opacity-60';
    }
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function buildDeterministicHorsesAndConditions(racers, raceName, hd, rno) {
  const rng = createDeterministicRng(`cond-${hd}-${rno}`);
  const ww = state.waterWeather || { windSpeed: 2, waveCm: 2 };
  const weather = (ww.windSpeed >= 5 || rng() < 0.22) ? 'rain' : 'sunny';
  const surface = (rno % 3 === 0) ? 'dirt' : 'turf';
  const trackState = weather === 'rain' ? (rng() < 0.5 ? 'heavy' : 'bad') : 'good';

  state.conditions = {
    raceName: raceName || `戸田 第${rno}レース`,
    weather,
    surface,
    trackState
  };

  const usedNames = new Set();
  state.horses = racers.map((r, idx) => {
    const boat = r.boat || (idx + 1);
    const hRng = createDeterministicRng(`horse-${hd}-${rno}-${r.regNo || boat}-${boat}`);
    const horseName = generateHorseNameFromRacer(r, boat, usedNames);

    const coat = COAT_PALETTE[Math.floor(hRng() * COAT_PALETTE.length)];
    const speed = Math.min(99, Math.max(45, Math.round(52 + (r.winRate || 5.0) * 5.2)));
    const stamina = Math.min(99, Math.max(45, Math.round(48 + (r.motorRate || 34.0) * 0.95)));
    const guts = Math.min(99, Math.max(45, Math.round(50 + (r.twoRate || 34.0) * 0.85)));
    const start = Math.min(99, Math.max(45, Math.round(92 - ((r.exhibitSt || 0.16) * 180))));
    const temperament = Math.min(99, Math.max(45, Math.round(start - (r.fCount || 0) * 7 - (r.lCount || 0) * 5)));

    const runningStyle = boat === 1 ? '逃げ' : boat <= 3 ? '先行' : boat <= 5 ? '差し' : '追込';

    return {
      boat,
      horseName,
      gender: r.gender || '♂',
      coat,
      jockey: {
        name: r.name || `選手${boat}`,
        regNo: r.regNo || '',
        rank: r.rank || 'B1'
      },
      stats: {
        speed,
        stamina,
        guts,
        temperament,
        start,
        runningStyle
      },
      _raw: r
    };
  });
}

function renderNewspaperPhase() {
  const { raceInfo, conditions, horses } = state;
  const condLabels = getConditionLabels();

  document.getElementById('showcase-course-badge').textContent = condLabels.courseWithSurface;
  document.getElementById('showcase-date-badge').textContent = raceInfo.date;
  document.getElementById('showcase-weather-badge').textContent = condLabels.weatherWithTrack;
  document.getElementById('showcase-race-title').textContent = `戸田 ${raceInfo.rno}R｜${conditions.raceName}`;

  const grid = document.getElementById('newspaper-horses-grid');
  if (!grid) return;

  grid.innerHTML = horses.map(h => `
    <div class="bg-white rounded-xl p-2 border-2 border-emerald-800/30 gate-top-${h.boat} shadow-sm flex flex-col justify-between gap-1.5">
      <div>
        <div class="flex items-center justify-between gap-1 mb-1">
          <span class="gate-${h.boat} text-xs font-black px-2 py-0.5 rounded border shadow-xs">${h.boat}枠</span>
          <span class="${getRunningStyleBadge(h.stats.runningStyle)} text-[10px] font-black px-1.5 py-0.5 rounded">${h.stats.runningStyle}</span>
        </div>
        ${buildCuteHorseSvg(h, { mode: 'card' })}
        <div class="font-newspaper font-black text-sm text-slate-900 text-center truncate mt-1">${h.horseName}</div>
        <div class="text-[10px] font-bold text-emerald-800 text-center truncate">
          ${h.jockey.name}（${h.jockey.rank}）${h.gender}
        </div>
      </div>

      <div class="bg-emerald-50/80 rounded-lg p-1.5 text-[10px] font-bold text-slate-700 space-y-0.5 border border-emerald-200">
        <div class="flex justify-between"><span>スピード</span><span class="font-mono font-black text-emerald-900">${h.stats.speed}</span></div>
        <div class="flex justify-between"><span>スタミナ</span><span class="font-mono font-black text-emerald-900">${h.stats.stamina}</span></div>
        <div class="flex justify-between"><span>勝負根性</span><span class="font-mono font-black text-emerald-900">${h.stats.guts}</span></div>
        <div class="flex justify-between"><span>気性</span><span class="font-mono font-black text-emerald-900">${h.stats.temperament ?? h.stats.start}</span></div>
      </div>
    </div>
  `).join('');
}

// =========================================================================
// 10. レース結果＆推奨3連単フォーメーション算出（公式オッズ未取得時は「－」表示）
// =========================================================================
function formatRaceTime(sec) {
  const mins = Math.floor(sec / 60);
  const rem = (sec - mins * 60).toFixed(1).padStart(4, '0');
  return `${mins}:${rem}`;
}

async function renderResultsPhase() {
  const { raceInfo, conditions, horses, raceFrames } = state;
  const finalEntries = raceFrames[raceFrames.length - 1] || [];
  const condLabels = getConditionLabels();
  const rnoLabel = `戸田 ${raceInfo.rno}R`;

  if (raceInfo.date) {
    const hd = raceInfo.date.replace(/-/g, '');
    const tasks = [];
    if (!state.officialResult || !state.officialResult.payout || Object.keys(state.realOddsMap || {}).length === 0) {
      tasks.push(fetchOfficialResultFromBoatrace(hd, raceInfo.rno).then((fetchedRes) => {
        if (fetchedRes) {
          state.officialResult = fetchedRes;
          if (fetchedRes.odds > 0 && !state.realOddsMap[fetchedRes.combo]) {
            state.realOddsMap[fetchedRes.combo] = fetchedRes.odds;
          }
          const snapKey = `${hd}-R${raceInfo.rno}`;
          const existingSnap = raceSnapshotMap.get(snapKey);
          if (existingSnap) {
            saveRaceSnapshot(hd, raceInfo.rno, {
              ...existingSnap,
              realOddsMap: state.realOddsMap,
              officialResult: state.officialResult
            });
          }
        }
      }).catch(() => {}));
    }
    if (tasks.length > 0) {
      await Promise.all(tasks);
    }
  }

  const ranked = [...finalEntries]
    .sort((a, b) => a.finalRank - b.finalRank)
    .map(entry => {
      const horseObj = horses.find(h => h.boat === entry.boat);
      return {
        ...horseObj,
        finalRank: entry.finalRank,
        finishTimeSec: entry.finishTimeSec,
        winPower: entry.winPower,
        placePower: entry.placePower,
        thirdPower: entry.thirdPower,
        totalPower: entry.totalPower,
        startStatus: entry.startStatus
      };
    });

  document.getElementById('official-result-text').textContent = `${rnoLabel} 公式確定結果・配当を取得中...`;
  document.getElementById('official-payout-pill').classList.add('hidden');
  document.getElementById('official-hit-badge').textContent = '取得中';
  document.getElementById('results-rno-pill').textContent = `${rnoLabel}（${raceInfo.date}）`;
  document.getElementById('results-race-title').textContent = `${rnoLabel} レース結果確定｜${conditions.raceName}`;
  document.getElementById('results-course-badge').textContent = `確定着順・${condLabels.courseWithSurface}`;
  document.getElementById('results-cond-badge').textContent = condLabels.weatherWithTrack;

  const listEl = document.getElementById('results-ranking-list');
  listEl.innerHTML = '';

  const winnerTime = ranked[0] ? ranked[0].finishTimeSec : 108.0;

  ranked.forEach((item, idx) => {
    const rank = idx + 1;
    const isTop3 = rank <= 3;
    const diffSec = rank === 1 ? '---' : `+${(item.finishTimeSec - winnerTime).toFixed(1)}秒`;

    const rowBg = rank === 1
      ? 'bg-gradient-to-r from-lime-50 to-emerald-100 border-emerald-700 shadow-sm'
      : isTop3
        ? 'bg-emerald-50/70 border-emerald-400'
        : 'bg-white border-slate-200 opacity-90';

    const rankBadge = rank === 1
      ? `<span class="bg-amber-500 text-white text-xs font-black px-2.5 py-0.5 rounded-full shadow-sm">👑 1着</span>`
      : isTop3
        ? `<span class="bg-emerald-700 text-white text-xs font-black px-2.5 py-0.5 rounded-full">🏅 ${rank}着</span>`
        : `<span class="bg-slate-200 text-slate-700 text-xs font-black px-2.5 py-0.5 rounded-full">${rank}着</span>`;

    const row = document.createElement('div');
    row.className = `${rowBg} border-2 rounded-2xl p-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2`;
    row.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="relative shrink-0">
          ${buildCuteHorseSvg(item, { frame: 0, mode: 'sm' })}
          <span class="gate-${item.boat} absolute -top-1 -left-1 w-5 h-5 rounded-md border font-black text-[10px] flex items-center justify-center shadow">
            ${item.boat}
          </span>
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            ${rankBadge}
            <span class="font-newspaper font-black text-sm sm:text-base text-slate-900 truncate">
              ${item.horseName}
            </span>
            <span class="${getRunningStyleBadge(item.stats.runningStyle)} text-[9px] font-black px-1.5 py-0.2 rounded">
              ${item.stats.runningStyle}
            </span>
          </div>
          <div class="text-[10px] sm:text-xs text-emerald-900 font-bold truncate mt-0.5">
            騎手：${item.jockey.name}（${item.jockey.rank}）｜${item.gender} ${item.coat.name}
          </div>
        </div>
      </div>

      <div class="text-right shrink-0">
        <div class="font-mono font-black text-sm sm:text-lg ${isTop3 ? 'text-emerald-900' : 'text-slate-600'} leading-tight">
          ${formatRaceTime(item.finishTimeSec)}
        </div>
        <div class="text-[10px] sm:text-xs font-bold text-slate-500 font-mono">
          着差 ${diffSec}
        </div>
      </div>
    `;
    listEl.appendChild(row);
  });

  generateAndRenderTrifectaBets(ranked);
}

function getOfficialTrifectaOdds(f, s, t) {
  const code = `${f}-${s}-${t}`;
  if (state.realOddsMap && typeof state.realOddsMap[code] === 'number' && state.realOddsMap[code] > 0) {
    return state.realOddsMap[code];
  }
  return null;
}

function computeCompositeOdds(bets) {
  if (!bets || bets.length === 0) return null;
  const validBets = bets.filter(b => typeof b.odds === 'number' && b.odds > 0);
  if (validBets.length !== bets.length) return null;
  const invSum = validBets.reduce((acc, b) => acc + 1 / b.odds, 0);
  return invSum > 0 ? 1 / invSum : null;
}

function expandFormationCombos(firstList, secondList, thirdList) {
  const combos = [];
  const seen = new Set();
  firstList.forEach(f => {
    secondList.forEach(s => {
      if (f === s) return;
      thirdList.forEach(t => {
        if (t === f || t === s) return;
        const key = `${f}-${s}-${t}`;
        if (!seen.has(key)) {
          seen.add(key);
          combos.push([f, s, t]);
        }
      });
    });
  });
  return combos;
}

function formatFormationFromLists(firstList, secondList, thirdList) {
  const fStr = [...new Set(firstList)].sort((a, b) => a - b).join('');
  const sStr = [...new Set(secondList)].sort((a, b) => a - b).join('');
  const tStr = [...new Set(thirdList)].sort((a, b) => a - b).join('');
  return `${fStr}-${sStr}-${tStr}`;
}

function generateAndRenderTrifectaBets(ranked) {
  const rnoLabel = `戸田 ${state.raceInfo.rno}R`;
  const formLists = computeFormationLists(ranked);
  const firstList = formLists.firstList;
  const secondList = formLists.secondList;
  let thirdList = formLists.thirdList;
  const winProbMap = formLists.winProbMap;
  const getComboProb = formLists.getComboProb;

  let entropy = 0;
  ranked.forEach(r => {
    const p = Math.max(1e-6, winProbMap[r.boat]);
    entropy -= p * Math.log2(p);
  });
  const confidencePct = Math.round(Math.max(30, Math.min(96, (1 - (entropy - 1.2) / 1.4) * 100)));

  let finalCombos = expandFormationCombos(firstList, secondList, thirdList);

  const buildBetList = (combos) => combos.map((c, seqIdx) => {
    const [f, s, t] = c;
    const code = `${f}-${s}-${t}`;
    const odds = getOfficialTrifectaOdds(f, s, t);
    const prob = getComboProb(f, s, t);
    const isReal = typeof odds === 'number' && odds > 0;
    const isOfficialHit = Boolean(state.officialResult && state.officialResult.combo === code);
    return {
      code,
      boats: c,
      odds,
      prob,
      seqIdx,
      isReal,
      isOfficialHit,
      isMain: f === firstList[0] && (s === secondList[0] || s === secondList[1])
    };
  });

  let betResults = buildBetList(finalCombos);
  let compositeVal = computeCompositeOdds(betResults);

  if (compositeVal !== null && compositeVal < 1.40 && thirdList.length > 4) {
    thirdList = thirdList.slice(0, 4);
    finalCombos = expandFormationCombos(firstList, secondList, thirdList);
    betResults = buildBetList(finalCombos);
    compositeVal = computeCompositeOdds(betResults);
  }

  betResults.sort((a, b) => {
    if (a.isReal && b.isReal) return a.odds - b.odds;
    if (a.isReal) return -1;
    if (b.isReal) return 1;
    return b.prob - a.prob;
  });

  const formationText = formatFormationFromLists(firstList, secondList, thirdList);
  state.latestFormationText = formationText;

  const compositeOddsText = compositeVal !== null ? `${compositeVal.toFixed(2)}倍` : '－';
  const hasAnyRealOdds = betResults.some(b => b.isReal);

  const tierLabel = confidencePct >= 72
    ? `🎯 信頼度${confidencePct}%・本線勝負型`
    : confidencePct >= 52
      ? `⚖️ 信頼度${confidencePct}%・バランス型`
      : `🌊 信頼度${confidencePct}%・波乱警戒（少額推奨）`;

  const coverRatePct = Math.min(72, Math.round(betResults.reduce((acc, b) => acc + b.prob, 0) * 100));
  const strategyComment = `${rnoLabel} 1着適性上位【${firstList.join('・')}番】を軸に、連対適性上位を2・3着へ最適配置した3連単フォーメーション【${formationText}】（${betResults.length}点／理論カバー率${coverRatePct}%）です。`;

  document.getElementById('bets-rno-pill').textContent = rnoLabel;
  document.getElementById('formation-rno-label').textContent = `📐 ${rnoLabel} 3連単フォーメーション`;

  const oddsSourcePill = document.getElementById('odds-source-pill');
  const betHeadingEl = document.getElementById('bet-section-heading');
  if (hasAnyRealOdds) {
    oddsSourcePill.textContent = '公式実オッズ反映';
    oddsSourcePill.className = 'bg-lime-300 text-emerald-950 px-1.5 rounded-full';
    betHeadingEl.textContent = `${rnoLabel} 推奨3連単フォーメーション＆公式オッズ`;
  } else {
    oddsSourcePill.textContent = '公式オッズ未取得';
    oddsSourcePill.className = 'bg-slate-200 text-slate-700 px-1.5 rounded-full';
    betHeadingEl.textContent = `${rnoLabel} 推奨3連単フォーメーション＆公式オッズ`;
  }

  const resultBanner = document.getElementById('official-result-banner');
  const labelPill = document.getElementById('official-result-label-pill');
  const resultTextEl = document.getElementById('official-result-text');
  const payoutPill = document.getElementById('official-payout-pill');
  const hitBadge = document.getElementById('official-hit-badge');

  resultBanner.classList.remove('hidden');
  if (state.officialResult && state.officialResult.combo) {
    const hitBet = betResults.find(b => b.code === state.officialResult.combo);
    resultBanner.className = 'bg-gradient-to-r from-amber-50 to-yellow-100 border-2 border-amber-500 rounded-2xl p-3 mb-3 flex flex-wrap items-center justify-between gap-2 shadow-sm';
    labelPill.textContent = 'ボートレース公式確定';
    labelPill.className = 'bg-amber-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full';
    const kimaritePart = state.officialResult.kimarite ? `（${state.officialResult.kimarite}）` : '';
    resultTextEl.textContent = `${rnoLabel} 3連単【 ${state.officialResult.combo} 】${kimaritePart}`;

    if (state.officialResult.payout > 0) {
      payoutPill.classList.remove('hidden');
      payoutPill.textContent = `配当 ${state.officialResult.payout.toLocaleString()}円（${state.officialResult.odds.toFixed(1)}倍）`;
    } else {
      payoutPill.classList.remove('hidden');
      payoutPill.textContent = '配当 －';
    }

    if (hitBet) {
      hitBadge.textContent = '㊗ 推奨買い目的中！';
      hitBadge.className = 'text-xs font-black px-2.5 py-0.5 rounded-full bg-rose-600 text-white shadow';
    } else {
      hitBadge.textContent = '確定済レース';
      hitBadge.className = 'text-xs font-black px-2.5 py-0.5 rounded-full bg-slate-700 text-white';
    }
  } else {
    resultBanner.className = 'bg-slate-100 border-2 border-slate-300 rounded-2xl p-3 mb-3 flex flex-wrap items-center justify-between gap-2';
    labelPill.textContent = '公式結果・配当';
    labelPill.className = 'bg-slate-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full';
    resultTextEl.textContent = `${rnoLabel} レース未確定（または公式結果未取得）`;
    payoutPill.classList.remove('hidden');
    payoutPill.textContent = '配当 －';
    hitBadge.textContent = '確定待ち';
    hitBadge.className = 'text-xs font-black px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-600';
  }

  document.getElementById('formation-notation-badge').textContent = formationText;
  document.getElementById('bet-count-pill').textContent = `${betResults.length}点`;
  document.getElementById('summary-bet-points').textContent = betResults.length;
  document.getElementById('summary-composite-odds').textContent = compositeOddsText;
  document.getElementById('bet-tier-badge').textContent = tierLabel;
  document.getElementById('bet-strategy-comment').textContent = strategyComment;

  const betsGrid = document.getElementById('trifecta-bets-grid');
  betsGrid.innerHTML = '';

  betResults.forEach(bet => {
    const [f, s, t] = bet.boats;
    const card = document.createElement('div');
    card.className = `bg-white rounded-2xl p-2 sm:p-3 border-2 ${
      bet.isOfficialHit
        ? 'border-rose-600 bg-rose-50/70 shadow-md'
        : bet.isMain
          ? 'border-emerald-700 shadow-md'
          : 'border-slate-300'
    } flex items-center justify-between gap-1`;

    const tagHtml = bet.isOfficialHit
      ? '<span class="text-[9px] sm:text-[10px] font-black bg-rose-600 text-white px-1.5 py-0.5 rounded">㊗ 的中</span>'
      : bet.isMain
        ? '<span class="text-[9px] sm:text-[10px] font-black bg-emerald-100 text-emerald-900 px-1.5 py-0.5 rounded">本命軸</span>'
        : (bet.isReal && bet.odds >= 40)
          ? '<span class="text-[9px] sm:text-[10px] font-black bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">高配当穴</span>'
          : '<span class="text-[9px] sm:text-[10px] font-black bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">押さえ</span>';

    const oddsMainHtml = bet.isReal
      ? `${bet.odds.toFixed(1)}<span class="text-[10px] sm:text-xs ml-0.5">倍</span>`
      : '－';
    const oddsColorCls = bet.isOfficialHit
      ? 'text-rose-600'
      : !bet.isReal
        ? 'text-slate-400'
        : bet.odds >= 40
          ? 'text-amber-700'
          : 'text-emerald-900';

    card.innerHTML = `
      <div class="min-w-0">
        <div class="flex items-center gap-0.5 sm:gap-1">
          <span class="gate-${f} w-5 h-5 sm:w-6 sm:h-6 rounded text-[11px] sm:text-xs font-black border flex items-center justify-center">${f}</span>
          <span class="text-slate-400 font-black text-[10px] sm:text-xs">-</span>
          <span class="gate-${s} w-5 h-5 sm:w-6 sm:h-6 rounded text-[11px] sm:text-xs font-black border flex items-center justify-center">${s}</span>
          <span class="text-slate-400 font-black text-[10px] sm:text-xs">-</span>
          <span class="gate-${t} w-5 h-5 sm:w-6 sm:h-6 rounded text-[11px] sm:text-xs font-black border flex items-center justify-center">${t}</span>
        </div>
        <div class="mt-1">${tagHtml}</div>
      </div>
      <div class="text-right shrink-0">
        <div class="text-[9px] sm:text-[10px] ${bet.isReal ? 'text-emerald-700' : 'text-slate-400'} font-bold">
          ${bet.isReal ? '公式オッズ' : 'オッズ'}
        </div>
        <div class="font-mono font-black text-sm sm:text-lg ${oddsColorCls}">
          ${oddsMainHtml}
        </div>
      </div>
    `;
    betsGrid.appendChild(card);
  });

  state.latestBetResults = betResults;
}

// =========================================================================
// 11. イベントリスナー初期化
// =========================================================================
window.addEventListener('DOMContentLoaded', () => {
  loadRaceSnapshotsFromStorage();
  loadRacerMasterCsv();

  const dateInput = document.getElementById('select-date');
  const formatLocalDate = (d) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  dateInput.value = formatLocalDate(new Date());

  document.getElementById('btn-date-today').addEventListener('click', () => {
    dateInput.value = formatLocalDate(new Date());
    sfx.playClick();
  });

  document.getElementById('btn-date-yesterday').addEventListener('click', () => {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    dateInput.value = formatLocalDate(y);
    sfx.playClick();
  });

  document.getElementById('btn-sound-toggle').addEventListener('click', () => {
    const isOn = sfx.toggle();
    document.getElementById('sound-icon').textContent = isOn ? '🔊' : '🔇';
    document.getElementById('sound-label').textContent = isOn ? 'ON' : 'OFF';
    if (isOn) sfx.playClick();
  });

  document.getElementById('btn-fetch-remote').addEventListener('click', handleFetchRemoteData);

  document.getElementById('btn-back-to-load').addEventListener('click', () => {
    switchPhase('loading');
  });

  document.getElementById('btn-start-race').addEventListener('click', startRacePhase);

  document.getElementById('btn-speed-toggle').addEventListener('click', (e) => {
    state.raceSpeed = state.raceSpeed === 1 ? 2 : 1;
    e.target.textContent = state.raceSpeed === 2 ? '▶ 1倍速' : '⏩ 2倍速';
    sfx.playClick();
  });

  document.getElementById('btn-replay-same').addEventListener('click', startRacePhase);

  document.getElementById('btn-back-to-newspaper').addEventListener('click', () => {
    renderNewspaperPhase();
    switchPhase('showcase');
  });

  document.getElementById('btn-new-race').addEventListener('click', () => {
    switchPhase('loading');
  });

  document.getElementById('btn-copy-bets').addEventListener('click', () => {
    if (!state.latestBetResults) return;
    const rnoLabel = `戸田 ${state.raceInfo.rno}R`;
    const header = `【戸田スタリオン2】${rnoLabel} ${state.conditions.raceName} 3連単フォーメーション: ${state.latestFormationText}（${state.latestBetResults.length}点）\n`;
    const lines = state.latestBetResults.map(b => `${b.code} (${b.isReal ? `${b.odds.toFixed(1)}倍` : '－'})`).join('\n');
    const fullText = header + lines;

    const ta = document.createElement('textarea');
    ta.value = fullText;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      sfx.playClick();
      showToast(`${rnoLabel} 3連単フォーメーション＆買い目をコピーしました！`, 'success');
    } catch (err) {
      showToast('コピーに失敗しました', 'warn');
    }
    document.body.removeChild(ta);
  });
});