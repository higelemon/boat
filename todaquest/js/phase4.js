function buildFormationTickets(ranked) {
  var g1 = ranked[0].goldEarned;
  var g2 = ranked[1].goldEarned;
  var g3 = ranked[2].goldEarned;
  var gap12 = g1 - g2;
  var gap23 = g2 - g3;

  var first = [], second = [], third = [], strat = '';
  if (gap12 >= 300) {
    first = [ranked[0].teiban];
    if (gap23 >= 200) {
      second = [ranked[1].teiban, ranked[2].teiban];
      third = [ranked[1].teiban, ranked[2].teiban, ranked[3].teiban, ranked[4].teiban, ranked[5].teiban];
      strat = '1着鉄板・本線絞り型（8点）';
    } else {
      second = [ranked[1].teiban, ranked[2].teiban, ranked[3].teiban];
      third = [ranked[1].teiban, ranked[2].teiban, ranked[3].teiban, ranked[4].teiban, ranked[5].teiban];
      strat = '1着軸・ヒモ手広型（12点）';
    }
  } else if (gap23 >= 180) {
    first = [ranked[0].teiban, ranked[1].teiban];
    second = [ranked[0].teiban, ranked[1].teiban, ranked[2].teiban];
    third = [ranked[0].teiban, ranked[1].teiban, ranked[2].teiban, ranked[3].teiban, ranked[4].teiban];
    strat = '2強折り返し・バランス型（12点）';
  } else {
    first = [ranked[0].teiban, ranked[1].teiban];
    second = [ranked[0].teiban, ranked[1].teiban, ranked[2].teiban];
    third = [ranked[0].teiban, ranked[1].teiban, ranked[2].teiban, ranked[3].teiban, ranked[4].teiban, ranked[5].teiban];
    strat = '混戦対応・高配当カバー型（16点）';
  }

  var combos = [];
  for (var i = 0; i < first.length; i++) {
    var a = first[i];
    for (var j = 0; j < second.length; j++) {
      var b = second[j];
      if (a === b) continue;
      for (var k = 0; k < third.length; k++) {
        var c = third[k];
        if (c === a || c === b) continue;
        combos.push([a, b, c]);
      }
    }
  }
  return { firstBoats: first, secondBoats: second, thirdBoats: third, combos: combos.slice(0, 16), strategyName: strat };
}

function renderPhase4() {
  var ranked = state.party.slice().sort(function(a, b) {
    return (b.goldEarned - a.goldEarned) || (b.damageDealt - a.damageDealt);
  });
  var maxGold = Math.max(1, ranked[0].goldEarned);

  if ($('#battleOutcomeBadge')) {
    var bothDead = state.battle.bossHp <= 0 && state.battle.queenHp <= 0;
    $('#battleOutcomeBadge').textContent = bothDead
      ? '★ ' + state.battle.turn + 'ターンで完全討伐成功！'
      : '★ ' + state.battle.turn + 'ターン完走！';
  }

  if ($('#goldRankingList')) {
    $('#goldRankingList').innerHTML = ranked.map(function(p, idx) {
      var pct = clamp(Math.round((p.goldEarned / maxGold) * 100), 10, 100);
      var badge = idx === 0 ? '1着本命軸' : (idx === 1 ? '対抗・筆頭' : '連下・ヒモ穴');
      return '<div class="p-3 rounded-lg border-2 ' + (idx === 0 ? 'border-yellow-400 bg-yellow-950/20' : 'border-slate-700 bg-slate-950/90') + '">' +
        '<div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">' +
          '<div class="flex items-center gap-2.5">' +
            '<span class="font-mono font-bold text-sm ' + (idx === 0 ? 'text-yellow-300' : 'text-slate-400') + '">' + (idx + 1) + '位</span>' +
            renderRacerSpriteSvg(p, p.gender, 'w-8 h-8') +
            '<span class="boat-badge boat-' + p.teiban + '">' + p.teiban + '</span>' +
            '<span class="font-bold text-white">' + esc(p.name) + '</span>' +
            '<span class="text-xs text-cyan-300 font-bold">[' + esc(p.jobShort) + ']</span>' +
            '<span class="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-600">' + badge + '</span>' +
          '</div>' +
          '<div class="flex items-center gap-3 text-xs sm:text-sm font-mono">' +
            '<span class="text-slate-400">与ダメ:' + p.damageDealt + ' / 会心:' + p.critCount + '</span>' +
            '<span class="text-yellow-300 font-bold text-base">' + p.goldEarned.toLocaleString() + ' G</span>' +
          '</div>' +
        '</div>' +
        '<div class="w-full h-2.5 bg-slate-900 rounded overflow-hidden border border-slate-700"><div class="h-full ' + (idx === 0 ? 'bg-yellow-400' : 'bg-emerald-400') + '" style="width:' + pct + '%"></div></div>' +
      '</div>';
    }).join('');
  }

  var form = buildFormationTickets(ranked);
  var notation = form.firstBoats.join('') + ' - ' + form.secondBoats.join('') + ' - ' + form.thirdBoats.join('');

  if ($('#formationNotation')) $('#formationNotation').textContent = notation;
  if ($('#formationStrategyTag')) $('#formationStrategyTag').textContent = form.strategyName;
  if ($('#ticketCountBadge')) $('#ticketCountBadge').textContent = '計 ' + form.combos.length + '点';

  if ($('#formationMatrix')) {
    $('#formationMatrix').innerHTML = [
      { label: '1着（アタマ）', boats: form.firstBoats },
      { label: '2着（相手）', boats: form.secondBoats },
      { label: '3着（ヒモ）', boats: form.thirdBoats }
    ].map(function(s) {
      return '<div class="p-3 rounded-lg border border-slate-600 bg-slate-900/90 flex items-center justify-between gap-2">' +
        '<span class="text-xs font-bold text-slate-300">' + s.label + '</span>' +
        '<div class="flex items-center gap-1.5">' + s.boats.map(function(b) { return '<span class="boat-badge boat-' + b + '">' + b + '</span>'; }).join('') + '</div>' +
      '</div>';
    }).join('');
  }

  if ($('#ticketsGrid')) {
    $('#ticketsGrid').innerHTML = form.combos.map(function(combo, i) {
      var key = combo.join('');
      var odd = state.oddsMap[key] || ((12.5 + i * 4.2).toFixed(1) + '倍');
      var main = i < 2;
      return '<div class="p-2.5 rounded-lg border-2 ' + (main ? 'border-yellow-400 bg-yellow-950/25' : 'border-slate-600 bg-slate-900/90') + ' flex items-center justify-between gap-2">' +
        '<div class="flex items-center gap-1">' +
          '<span class="boat-badge boat-' + combo[0] + ' !w-6 !h-6 !text-xs">' + combo[0] + '</span>' +
          '<span class="text-slate-400 text-xs">-</span>' +
          '<span class="boat-badge boat-' + combo[1] + ' !w-6 !h-6 !text-xs">' + combo[1] + '</span>' +
          '<span class="text-slate-400 text-xs">-</span>' +
          '<span class="boat-badge boat-' + combo[2] + ' !w-6 !h-6 !text-xs">' + combo[2] + '</span>' +
        '</div>' +
        '<div class="text-right">' +
          '<div class="text-[10px] ' + (main ? 'text-yellow-300 font-bold' : 'text-slate-400') + '">' + (main ? '★本線' : '押さえ') + '</div>' +
          '<div class="text-xs font-mono text-cyan-200">' + odd + '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }
}
