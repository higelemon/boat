// todasta_tactics.js : 戸田スタリオン 回収率特化・戦術別買い目圧縮エンジン
window.TodaStallionTactics = (function () {
  const SUJI_SECOND_BONUS = {
    1: { 2: 0.44, 3: 0.35, 4: 0.25, 5: 0.08, 6: -0.06 },
    2: { 1: 0.45, 3: 0.30, 4: 0.22, 5: 0.06, 6: -0.06 },
    3: { 4: 0.44, 1: 0.35, 2: 0.16, 5: 0.22, 6: 0.00 },
    4: { 5: 0.42, 1: 0.30, 2: 0.18, 3: 0.14, 6: 0.14 },
    5: { 1: 0.28, 4: 0.30, 6: 0.26, 2: 0.16, 3: 0.14 },
    6: { 1: 0.24, 5: 0.26, 4: 0.22, 2: 0.14, 3: 0.12 }
  };

  function computeTacticalPlan(models) {
    const boatMap = {};
    models.forEach((m) => { boatMap[m.boat] = m; });

    const winPowers = models.map((r) => r.winPower ?? 0);
    const maxWp = Math.max(...winPowers);
    const expWinMap = {};
    let sumExpWin = 0;
    models.forEach((r) => {
      const w = Math.exp(((r.winPower ?? 0) - maxWp) * 0.92);
      expWinMap[r.boat] = w;
      sumExpWin += w;
    });
    const winProbMap = {};
    models.forEach((r) => { winProbMap[r.boat] = expWinMap[r.boat] / sumExpWin; });

    const inProb = winProbMap[1] || 0.35;
    const r2 = boatMap[2]?._raw || {};
    const r3 = boatMap[3]?._raw || {};
    const r4 = boatMap[4]?._raw || {};

    const b2Win = (r2.winRate || 5.0) * 0.6 + (r2.localWinRate || r2.winRate || 5.0) * 0.4;
    const b3Win = (r3.winRate || 5.0) * 0.6 + (r3.localWinRate || r3.winRate || 5.0) * 0.4;
    const wallScore = ((b2Win * 0.4 + b3Win * 0.6) - 5.50) +
      (((r4.baseAvgSt || 0.16) - Math.min(r2.baseAvgSt || 0.16, r3.baseAvgSt || 0.16)) * 10.0);

    const getPlaceScore = (axisBoat, targetBoat) => {
      const m = boatMap[targetBoat];
      const suji = (SUJI_SECOND_BONUS[axisBoat] && SUJI_SECOND_BONUS[axisBoat][targetBoat]) || 0;
      return (m?.placePower ?? 0) + suji * 0.75;
    };

    const getThirdScore = (axisBoat, targetBoat) => {
      const m = boatMap[targetBoat];
      const suji = (SUJI_SECOND_BONUS[axisBoat] && SUJI_SECOND_BONUS[axisBoat][targetBoat]) || 0;
      return (m?.thirdPower ?? m?.placePower ?? 0) + suji * 0.45;
    };

    const getComboProb = (f, s, t) => {
      const p1 = winProbMap[f] || 0.05;
      const others2 = models.filter((r) => r.boat !== f);
      const sSum = others2.reduce((acc, r) => acc + Math.exp(getPlaceScore(f, r.boat) * 0.80), 0);
      const p2 = sSum > 0 ? Math.exp(getPlaceScore(f, s) * 0.80) / sSum : 0.2;

      const others3 = models.filter((r) => r.boat !== f && r.boat !== s);
      const tSum = others3.reduce((acc, r) => acc + Math.exp(getThirdScore(f, r.boat) * 0.75), 0);
      const p3 = tSum > 0 ? Math.exp(getThirdScore(f, t) * 0.75) / tSum : 0.25;
      return p1 * p2 * p3;
    };

    let modeId = 'balanced';
    let modeBadgeText = '⚖️ バランス圧縮';
    let modeBadgeClass = 'bg-amber-500 text-emerald-950';
    let rawCombos = [];
    let strategyComment = '';

    const rankNon1ByPlace = [2, 3, 4, 5, 6].sort((a, b) => getPlaceScore(1, b) - getPlaceScore(1, a));
    const rankNon1ByThird = [2, 3, 4, 5, 6].sort((a, b) => getThirdScore(1, b) - getThirdScore(1, a));

    if (inProb >= 0.58 && wallScore >= 0.35) {
      modeId = 'iron_in';
      modeBadgeText = '🔥 鉄板イン圧縮（少点数勝負）';
      modeBadgeClass = 'bg-rose-600 text-white';
      const sec = rankNon1ByPlace.slice(0, 2);
      const thd = [...new Set([...sec, ...rankNon1ByThird.slice(0, 3)])].slice(0, 3);
      sec.forEach((s) => thd.forEach((t) => { if (s !== t) rawCombos.push([1, s, t]); }));
      strategyComment = `1号艇の逃げ期待度が高く（${(inProb * 100).toFixed(1)}%）、壁強度も+${wallScore.toFixed(2)}ptと盤石。点数を${rawCombos.length}点に圧縮して厚張りで差益を狙う鉄板戦術です。`;
    } else if (inProb >= 0.48 && wallScore < 0.35) {
      modeId = 'weak_wall_in';
      modeBadgeText = '💎 壁薄ヒモ荒れ（1-2-3消し）';
      modeBadgeClass = 'bg-sky-600 text-white';
      const outerSec = [3, 4, 5, 6].sort((a, b) => getPlaceScore(1, b) - getPlaceScore(1, a)).slice(0, 2);
      const thd = [...new Set([...outerSec, ...rankNon1ByThird.slice(0, 4)])].slice(0, 4);
      outerSec.forEach((s) => thd.forEach((t) => {
        if (s !== t && !(s === 2 && t === 3)) rawCombos.push([1, s, t]);
      }));
      strategyComment = `1号艇は残すものの2・3号艇の壁が薄く（${wallScore >= 0 ? '+' : ''}${wallScore.toFixed(2)}pt）、差し・まくり差しが2着に突き抜ける展開。過剰人気の「1-2-3」を切って高回収を狙います。`;
    } else if (inProb < 0.36) {
      modeId = 'kado_attack';
      modeBadgeText = '⚡ カド一撃・まくり狙い';
      modeBadgeClass = 'bg-purple-600 text-white';
      const attackHeads = [2, 3, 4, 5].sort((a, b) => (winProbMap[b] || 0) - (winProbMap[a] || 0)).slice(0, 2);
      attackHeads.forEach((f) => {
        const secCands = [1, 2, 3, 4, 5, 6]
          .filter((b) => b !== f && !(f >= 4 && b === 3))
          .sort((a, b) => getPlaceScore(f, b) - getPlaceScore(f, a))
          .slice(0, 2);
        const thdCands = [1, 2, 3, 4, 5, 6]
          .filter((b) => b !== f && !(f >= 4 && b === 3))
          .sort((a, b) => getThirdScore(f, b) - getThirdScore(f, a))
          .slice(0, 3);
        secCands.forEach((s) => thdCands.forEach((t) => { if (s !== t) rawCombos.push([f, s, t]); }));
      });
      strategyComment = `1号艇の期待度が${(inProb * 100).toFixed(1)}%と低く、${attackHeads.join('・')}号艇の攻めが決まる展開。まくられて潰れる艇を消去し、連動する外枠へ絞り込みました。`;
    } else {
      modeId = 'ken_caution';
      modeBadgeText = '⚠️ 混戦グレー（見ケン／少額推奨）';
      modeBadgeClass = 'bg-slate-700 text-amber-300';
      const topHeads = [1, 2, 3].sort((a, b) => (winProbMap[b] || 0) - (winProbMap[a] || 0)).slice(0, 2);
      topHeads.forEach((f) => {
        const secCands = [1, 2, 3, 4].filter((b) => b !== f).sort((a, b) => getPlaceScore(f, b) - getPlaceScore(f, a)).slice(0, 2);
        const thdCands = [1, 2, 3, 4, 5].filter((b) => b !== f).sort((a, b) => getThirdScore(f, b) - getThirdScore(f, a)).slice(0, 3);
        secCands.forEach((s) => thdCands.forEach((t) => { if (s !== t) rawCombos.push([f, s, t]); }));
      });
      strategyComment = `1号艇の期待度が${(inProb * 100).toFixed(1)}%でイン残りと2・3コース差しが拮抗する最も期待値が割れやすいゾーンです。無理せず「見（ケン）」または上限6点までの少額投資を推奨します。`;
    }

    const uniqueCombos = [];
    const seenSet = new Set();
    rawCombos.forEach(([f, s, t]) => {
      const key = `${f}-${s}-${t}`;
      if (!seenSet.has(key) && uniqueCombos.length < 8) {
        seenSet.add(key);
        uniqueCombos.push([f, s, t]);
      }
    });

    return {
      modeId,
      modeBadgeText,
      modeBadgeClass,
      inProb,
      wallScore,
      combos: uniqueCombos,
      firstList: [...new Set(uniqueCombos.map((c) => c[0]))],
      secondList: [...new Set(uniqueCombos.map((c) => c[1]))],
      thirdList: [...new Set(uniqueCombos.map((c) => c[2]))],
      winProbMap,
      getComboProb,
      strategyComment
    };
  }

  function allocateStakes(bets, totalBudget) {
    if (!bets || bets.length === 0) return;
    const allHaveOdds = bets.every((b) => typeof b.odds === 'number' && b.odds > 0);
    const weights = bets.map((b) => (allHaveOdds ? 1 / b.odds : Math.max(0.01, b.prob)));
    const sumW = weights.reduce((a, b) => a + b, 0);

    const allocated = weights.map((w) => Math.max(100, Math.floor((totalBudget * (w / sumW)) / 100) * 100));
    let currentSum = allocated.reduce((a, b) => a + b, 0);
    let idx = 0;
    while (currentSum + 100 <= totalBudget && bets.length > 0) {
      allocated[idx % bets.length] += 100;
      currentSum += 100;
      idx++;
    }
    bets.forEach((b, i) => {
      b.stake = allocated[i];
      b.expectedReturn = b.isReal ? Math.round(b.stake * b.odds) : null;
    });
  }

  function optimizeBets(ranked, getOddsFn, officialResult, totalBudget = 3000) {
    const plan = computeTacticalPlan(ranked);
    let betResults = plan.combos.map((c, seqIdx) => {
      const [f, s, t] = c;
      const code = `${f}-${s}-${t}`;
      const odds = getOddsFn(f, s, t);
      const prob = plan.getComboProb(f, s, t);
      const isReal = typeof odds === 'number' && odds > 0;
      const isOfficialHit = Boolean(officialResult && officialResult.combo === code);
      return { code, boats: c, odds, prob, seqIdx, isReal, isOfficialHit, isMain: seqIdx < 2, stake: 100, expectedReturn: null };
    });

    betResults.sort((a, b) => {
      if (a.isReal && b.isReal) return a.odds - b.odds;
      if (a.isReal) return -1;
      if (b.isReal) return 1;
      return b.prob - a.prob;
    });

    const calcComp = (list) => {
      const valid = list.filter((b) => typeof b.odds === 'number' && b.odds > 0);
      if (!list.length || valid.length !== list.length) return null;
      const inv = valid.reduce((acc, b) => acc + 1 / b.odds, 0);
      return inv > 0 ? 1 / inv : null;
    };

    let compositeVal = calcComp(betResults);
    while (compositeVal !== null && compositeVal < 1.85 && betResults.length > 2) {
      if (betResults[0].odds < 5.0 && !betResults[0].isOfficialHit) betResults.shift();
      else betResults.pop();
      compositeVal = calcComp(betResults);
    }

    allocateStakes(betResults, totalBudget);

    const fStr = [...new Set(betResults.map((b) => b.boats[0]))].sort((a, b) => a - b).join('');
    const sStr = [...new Set(betResults.map((b) => b.boats[1]))].sort((a, b) => a - b).join('');
    const tStr = [...new Set(betResults.map((b) => b.boats[2]))].sort((a, b) => a - b).join('');

    return {
      plan,
      betResults,
      formationText: `${fStr}-${sStr}-${tStr}`,
      compositeVal,
      totalStake: betResults.reduce((acc, b) => acc + b.stake, 0)
    };
  }

  return { computeTacticalPlan, optimizeBets };
})();