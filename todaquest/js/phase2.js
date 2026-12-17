function resolveRacerEquipment(r, exStats) {
  if (r && r.isAbsent) {
    return {
      hasItem: false,
      name: '欠場・出走なし',
      reason: '欠場（返還）',
      mod: { hp: 0, mp: 0, atk: 0, spd: 0, dex: 0, int: 0, luk: 0 }
    };
  }

  exStats = exStats || {};
  var tilt = Number(r.tiltc);
  if (isNaN(tilt)) tilt = -0.5;
  var parts = String(r.parts || '').trim();
  var ctaiju = Number(r.ctaiju) || 0;
  var m2ren = Number(r.m2ren) || 30;

  var isBestIsshu = exStats.minIsshu != null && r.isshu != null && r.isshu <= exStats.minIsshu + 0.01;
  var isBestMawari = exStats.minMawari != null && r.mawari != null && r.mawari <= exStats.minMawari + 0.01;
  var isBestChokusen = exStats.minChokusen != null && r.chokusen != null && r.chokusen <= exStats.minChokusen + 0.01;
  var isBestTtime = exStats.avgTtime != null && r.ttime != null && r.ttime <= exStats.avgTtime - 0.04;

  var item = null;
  if (isBestIsshu && isBestMawari && isBestChokusen) {
    item = { name: 'ルトの聖剣', reason: 'オリジナル展示 一周・まわり足・直線すべて1番時計', mod: { atk: 16, dex: 16, spd: 14, mp: 15 } };
  } else if (isBestIsshu && isBestMawari) {
    item = { name: 'ルトの盾', reason: 'オリジナル展示 一周＆まわり足トップ時計', mod: { atk: 14, dex: 14, spd: 8, mp: 12 } };
  } else if (isBestIsshu && isBestChokusen) {
    item = { name: 'ルトの鎧', reason: 'オリジナル展示 一周＆直線トップ時計', mod: { atk: 14, spd: 14, int: 6, mp: 10 } };
  } else if (isBestMawari && isBestChokusen) {
    item = { name: 'ルトの兜', reason: 'オリジナル展示 まわり足＆直線トップ時計', mod: { dex: 14, spd: 14, atk: 6 } };
  } else if (tilt >= 0.5) {
    item = { name: 'チルトの魔槍', reason: 'チルト+0.5°（戸田最大角度・まくり一撃仕様）', mod: { atk: 14, spd: 10, luk: 14, mp: 10 } };
  } else if (/リング|ピストン|シリンダ|クランク/.test(parts)) {
    item = { name: 'チェンジアーマー', reason: '部品交換（' + parts + '）でパワー底上げ', mod: { atk: 14, hp: 25, luk: 8 } };
  } else if (/ギヤ|キャリア|シャフト|電気|キャブ/.test(parts)) {
    item = { name: '整備巧者の鎧', reason: '部品交換（' + parts + '）で回転・回り足調整', mod: { dex: 12, int: 10, mp: 15 } };
  } else if (parts && parts !== '-' && parts !== 'なし') {
    item = { name: '直前バトルギア', reason: '部品交換（' + parts + '）', mod: { atk: 10, dex: 10, hp: 15 } };
  } else if (isBestIsshu) {
    item = { name: '戸田の水神剣', reason: 'オリジナル展示 一周タイム1位', mod: { atk: 12, dex: 8, int: 8, mp: 10 } };
  } else if (isBestMawari) {
    item = { name: '旋風の短剣', reason: 'オリジナル展示 まわり足タイム1位', mod: { dex: 15, atk: 6, int: 6 } };
  } else if (isBestChokusen) {
    item = { name: '韋駄天ブーツ', reason: 'オリジナル展示 直線タイム1位', mod: { spd: 15, atk: 8 } };
  } else if (m2ren >= 42) {
    item = { name: '超抜モーター鎧', reason: 'モーター2連対率 ' + m2ren.toFixed(1) + '%', mod: { hp: 25, mp: 15, atk: 12 } };
  } else if (isBestTtime) {
    item = { name: '一番時計バングル', reason: '展示好時計', mod: { spd: 14, int: 6 } };
  } else if (ctaiju > 0) {
    item = { name: '重量調整ベルト', reason: '調整重量 +' + ctaiju.toFixed(1) + 'kg', mod: { hp: 20, atk: 6 } };
  }

  var totalMod = { hp: 0, mp: 0, atk: 0, spd: 0, dex: 0, int: 0, luk: 0 };
  if (item && item.mod) {
    for (var k in item.mod) {
      if (Object.prototype.hasOwnProperty.call(item.mod, k)) totalMod[k] = item.mod[k];
    }
  }

  return {
    hasItem: !!item,
    name: item ? item.name : 'そうびなし',
    reason: item ? item.reason : '標準セッティング（部品交換なし）',
    mod: totalMod
  };
}

function buildPartyStats() {
  var calcMetricStats = function(key) {
    var vals = [];
    for (var idx = 0; idx < state.racers.length; idx++) {
      if (state.racers[idx].isAbsent) continue;
      var v = state.racers[idx][key];
      if (v != null && !isNaN(v) && v > 0) vals.push(Number(v));
    }
    if (vals.length === 0) return { avg: null, min: null };
    var sum = 0, minVal = vals[0];
    for (var m = 0; m < vals.length; m++) {
      sum += vals[m];
      if (vals[m] < minVal) minVal = vals[m];
    }
    return { avg: sum / vals.length, min: minVal };
  };

  var ttimeStat = calcMetricStats('ttime');
  var isshuStat = calcMetricStats('isshu');
  var mawariStat = calcMetricStats('mawari');
  var chokusenStat = calcMetricStats('chokusen');

  var exStats = {
    avgTtime: ttimeStat.avg, minTtime: ttimeStat.min,
    avgIsshu: isshuStat.avg, minIsshu: isshuStat.min,
    avgMawari: mawariStat.avg, minMawari: mawariStat.min,
    avgChokusen: chokusenStat.avg, minChokusen: chokusenStat.min
  };

  var courseAtk = [0, 12, 6, 9, 10, 5, 4];
  var courseDex = [0, 6, 12, 8, 10, 11, 7];
  var courseLuk = [0, 2, 3, 5, 7, 9, 11];

  state.party = state.racers.map(function(r) {
    var isAbsent = Boolean(r.isAbsent);
    var gender = r.gender || detectRacerGender(r.name);
    r.gender = gender;

    var baseObj = {};
    for (var key in r) {
      if (Object.prototype.hasOwnProperty.call(r, key)) baseObj[key] = r[key];
    }

    if (isAbsent) {
      var emptyGear = resolveRacerEquipment(r, exStats);
      baseObj.isAbsent = true;
      baseObj.gender = gender;
      baseObj.gear = emptyGear;
      baseObj.oriMod = { hp: 0, mp: 0, atk: 0, spd: 0, dex: 0, int: 0, luk: 0, total: 0 };
      baseObj.jobKey = 'absent';
      baseObj.job = '欠場';
      baseObj.jobShort = '欠場（返還）';
      baseObj.role = '欠場';
      baseObj.normalAttack = '-';
      baseObj.spellName = '-';
      baseObj.ultName = '-';
      baseObj.mpCost = 0;
      baseObj.maxHp = 0; baseObj.hp = 0;
      baseObj.maxMp = 0; baseObj.mp = 0;
      baseObj.atk = 0; baseObj.spd = 0; baseObj.dex = 0; baseObj.int = 0; baseObj.luk = 0;
      baseObj.totalPower = 0;
      baseObj.damageDealt = 0; baseObj.goldEarned = 0; baseObj.critCount = 0; baseObj.spellCount = 0; baseObj.koPenaltyApplied = false;
      return baseObj;
    }

    var kyuBonus = r.kyu === 'A1' ? 9 : (r.kyu === 'A2' ? 5 : (r.kyu === 'B1' ? 2 : 0));
    var zsyo = clamp(Number(r.zsyo) || 4.8, 3.2, 8.2);
    var jsyo = clamp(Number(r.jsyo) || zsyo, 3.2, 8.2);
    var m2ren = clamp(Number(r.m2ren) || 30, 15, 65);
    var histST = Number(r.courseStats && r.courseStats.avgST) || Number(r.p_st) || 0.17;
    var sst = (r.sst != null && !isNaN(r.sst)) ? Number(r.sst) : histST;
    var effST = histST * 0.6 + sst * 0.4;

    var ttimeEdge = (exStats.avgTtime != null && r.ttime != null) ? clamp((exStats.avgTtime - r.ttime) * 190, -14, 18) : 0;
    var isshuEdge = (exStats.avgIsshu != null && r.isshu != null) ? clamp((exStats.avgIsshu - r.isshu) * 48, -16, 22) : 0;
    var mawariEdge = (exStats.avgMawari != null && r.mawari != null) ? clamp((exStats.avgMawari - r.mawari) * 155, -16, 24) : 0;
    var chokusenEdge = (exStats.avgChokusen != null && r.chokusen != null) ? clamp((exStats.avgChokusen - r.chokusen) * 185, -16, 24) : 0;

    var oriMod = {
      hp: Math.round(isshuEdge * 0.9),
      mp: Math.round((isshuEdge + mawariEdge) * 0.5),
      atk: Math.round(isshuEdge * 0.7 + chokusenEdge * 0.5),
      spd: Math.round(chokusenEdge * 0.9 + isshuEdge * 0.4),
      dex: Math.round(mawariEdge * 1.0 + isshuEdge * 0.5),
      int: Math.round((isshuEdge + mawariEdge) * 0.48),
      luk: Math.round(Math.max(0, chokusenEdge) * 0.3)
    };
    oriMod.total = oriMod.hp + oriMod.mp + oriMod.atk + oriMod.spd + oriMod.dex + oriMod.int + oriMod.luk;

    var tilt = Number(r.tiltc) || 0;
    var c1 = (r.courseStats && r.courseStats.first != null) ? r.courseStats.first : (r.teiban === 1 ? 42 : 15);
    var c23 = ((r.courseStats && r.courseStats.second != null) ? r.courseStats.second : 18) + ((r.courseStats && r.courseStats.third != null) ? r.courseStats.third : 18);

    var maxHp = Math.round(310 + kyuBonus * 2.5 + zsyo * 14 + jsyo * 14 + oriMod.hp + (r.teiban <= 2 ? 18 : 0));
    var maxMp = Math.round(62 + m2ren * 1.25 + ttimeEdge * 0.8 + oriMod.mp + Math.max(0, tilt) * 12 + kyuBonus * 1.2);
    var atk = Math.round(48 + courseAtk[r.teiban] + jsyo * 3.8 + c1 * 0.35 + (m2ren - 30) * 0.55 + oriMod.atk + kyuBonus * 0.4);
    var spd = Math.round(52 + clamp((0.20 - effST) * 480, -12, 48) + ttimeEdge * 0.75 + oriMod.spd + kyuBonus * 0.3);
    var dex = Math.round(48 + courseDex[r.teiban] + c23 * 0.58 + Math.max(0, jsyo - zsyo) * 8 + (m2ren - 28) * 0.45 + oriMod.dex + kyuBonus * 0.4);
    var intStat = Math.round(48 + zsyo * 4.5 + (m2ren - 25) * 0.52 + Math.abs(tilt) * 10 + ttimeEdge * 0.4 + oriMod.int + kyuBonus * 0.45);
    var underdogBonus = (r.kyu === 'B1' || r.kyu === 'B2') ? 6 : (r.kyu === 'A2' ? 3 : 0);
    var luk = Math.round(40 + courseLuk[r.teiban] + underdogBonus + (state.wind.speed >= 3 ? 6 : 2) + Math.max(0, tilt) * 10 + oriMod.luk + (40 - Math.min(40, c1)) * 0.22);

    var gear = resolveRacerEquipment(r, exStats);
    maxHp += gear.mod.hp || 0;
    maxMp += gear.mod.mp || 0;
    atk += gear.mod.atk || 0;
    spd += gear.mod.spd || 0;
    dex += gear.mod.dex || 0;
    intStat += gear.mod.int || 0;
    luk += gear.mod.luk || 0;

    var jobInfo = determineJobByStats({ hp: maxHp, atk: atk, spd: spd, dex: dex, int: intStat, luk: luk }, r.kyu, r);

    baseObj.isAbsent = false;
    baseObj.gender = gender;
    baseObj.gear = gear;
    baseObj.oriMod = oriMod;
    baseObj.jobKey = jobInfo.jobKey;
    baseObj.job = jobInfo.jobName;
    baseObj.jobShort = jobInfo.jobName;
    baseObj.role = jobInfo.role;
    baseObj.normalAttack = jobInfo.normalAttack;
    baseObj.spellName = jobInfo.spellName;
    baseObj.ultName = jobInfo.ultName;
    baseObj.mpCost = jobInfo.mpCost;
    baseObj.maxHp = maxHp; baseObj.hp = maxHp;
    baseObj.maxMp = maxMp; baseObj.mp = maxMp;
    baseObj.atk = atk; baseObj.spd = spd; baseObj.dex = dex; baseObj.int = intStat; baseObj.luk = luk;
    baseObj.totalPower = Math.round(maxHp * 0.18 + maxMp * 0.45 + atk + spd + dex + intStat + luk);
    baseObj.damageDealt = 0; baseObj.goldEarned = 0; baseObj.critCount = 0; baseObj.spellCount = 0; baseObj.koPenaltyApplied = false;
    return baseObj;
  });
}

function renderPhase2() {
  var grid = $('#partySetupGrid');
  if (!grid) return;

  grid.innerHTML = state.party.map(function(p) {
    var isAbsent = Boolean(p.isAbsent);
    var isF = p.gender === 'F';
    var g = p.gear;
    var cardBorderCls = isAbsent ? 'border-slate-600 bg-slate-900/60 opacity-65' : 'border-slate-500 bg-slate-950/95';
    var absentBadge = isAbsent ? ' <span class="text-[10px] px-1 py-0.5 rounded bg-rose-900/80 border border-rose-500 text-rose-200 font-bold">[欠場]</span>' : '';
    var jobTextCls = isAbsent ? 'text-rose-400' : 'text-cyan-300';

    return '<div class="p-2 sm:p-4 rounded-xl border-2 ' + cardBorderCls + ' flex flex-col justify-between space-y-2.5 sm:space-y-3">' +
      '<div>' +
        '<div class="flex items-center justify-between gap-1 sm:gap-2 pb-2 border-b border-slate-700">' +
          '<div class="flex items-center gap-1.5 sm:gap-2.5 flex-1 min-w-0">' +
            '<div class="relative p-0.5 sm:p-1 rounded-lg border border-slate-600 bg-slate-900 shrink-0">' +
              renderRacerSpriteSvg(p, p.gender, 'w-10 h-10 sm:w-12 sm:h-12') +
              '<span class="boat-badge boat-' + p.teiban + ' !w-4 !h-4 !text-[10px] sm:!w-5 sm:!h-5 sm:!text-xs absolute -top-1.5 -left-1.5 sm:-top-2 sm:-left-2">' + p.teiban + '</span>' +
            '</div>' +
            '<div class="flex-1 min-w-0">' +
              '<div class="font-bold text-[13px] sm:text-base text-white leading-snug break-all sm:break-normal">' + esc(p.name) + absentBadge + '</div>' +
              '<div class="flex items-center gap-1 mt-0.5">' +
                '<span class="text-[11px] sm:text-xs ' + jobTextCls + ' font-bold leading-tight">' + esc(p.jobShort) + '</span>' +
                '<span class="text-[10px] sm:text-xs px-1 rounded bg-yellow-950/90 border border-yellow-500/60 text-yellow-300 font-mono font-bold shrink-0 leading-tight">[' + esc(p.kyu) + ']</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          (isAbsent
            ? '<span class="text-[11px] py-1 px-1.5 rounded border border-slate-600 text-slate-400 font-bold shrink-0">欠場</span>'
            : '<button type="button" data-teiban="' + p.teiban + '" class="gender-toggle-btn dq-btn text-xs py-1 px-1.5 sm:px-2 shrink-0 ' + (isF ? 'border-pink-400 text-pink-300' : 'border-sky-400 text-sky-300') + '">' + (isF ? '♀' : '♂') + '</button>') +
        '</div>' +
        '<div class="grid grid-cols-2 gap-1.5 my-2.5 text-xs">' +
          '<div class="px-2 sm:px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 flex justify-between items-center font-bold ' + (isAbsent ? 'text-slate-400' : 'text-emerald-400') + '"><span>HP</span><span class="font-mono text-xs sm:text-sm">' + (isAbsent ? '-' : p.maxHp) + '</span></div>' +
          '<div class="px-2 sm:px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 flex justify-between items-center font-bold ' + (isAbsent ? 'text-slate-400' : 'text-cyan-400') + '"><span>MP</span><span class="font-mono text-xs sm:text-sm">' + (isAbsent ? '-' : p.maxMp) + '</span></div>' +
          '<div class="px-2 sm:px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200 text-[11px] sm:text-xs">' + (!isAbsent && (p.jobKey === 'senshi' || p.jobKey === 'yuusha') ? '★ちから' : 'ちから') + '</span><span class="font-mono ' + (isAbsent ? 'text-slate-400' : 'text-rose-300') + ' font-bold text-xs sm:text-sm">' + (isAbsent ? '-' : p.atk) + '</span></div>' +
          '<div class="px-2 sm:px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200 text-[11px] sm:text-xs">' + (!isAbsent && p.jobKey === 'butouka' ? '★すばやさ' : 'すばやさ') + '</span><span class="font-mono ' + (isAbsent ? 'text-slate-400' : 'text-yellow-300') + ' font-bold text-xs sm:text-sm">' + (isAbsent ? '-' : p.spd) + '</span></div>' +
          '<div class="px-2 sm:px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200 text-[11px] sm:text-xs">' + (!isAbsent && p.jobKey === 'touzoku' ? '★きようさ' : 'きようさ') + '</span><span class="font-mono ' + (isAbsent ? 'text-slate-400' : 'text-orange-300') + ' font-bold text-xs sm:text-sm">' + (isAbsent ? '-' : p.dex) + '</span></div>' +
          '<div class="px-2 sm:px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200 text-[11px] sm:text-xs">' + (!isAbsent && (p.jobKey === 'kenja' || p.jobKey === 'mahoutsukai' || p.jobKey === 'souryo') ? '★かしこさ' : 'かしこさ') + '</span><span class="font-mono ' + (isAbsent ? 'text-slate-400' : 'text-purple-300') + ' font-bold text-xs sm:text-sm">' + (isAbsent ? '-' : p.int) + '</span></div>' +
          '<div class="px-2 sm:px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200 text-[11px] sm:text-xs">' + (!isAbsent && p.jobType === 'luk' ? '★うんのよさ' : 'うんのよさ') + '</span><span class="font-mono ' + (isAbsent ? 'text-slate-400' : 'text-pink-300') + ' font-bold text-xs sm:text-sm">' + (isAbsent ? '-' : p.luk) + '</span></div>' +
          '<div class="px-2 sm:px-2.5 py-1.5 rounded bg-slate-900/90 border ' + (g.hasItem ? 'border-yellow-500/80' : 'border-slate-800') + ' flex items-center justify-between gap-1 min-w-0" title="' + esc(g.reason) + '">' +
            '<span class="' + (g.hasItem ? 'text-yellow-300' : 'text-slate-500') + ' font-bold shrink-0">E</span>' +
            '<span class="' + (g.hasItem ? 'text-white font-bold text-[11px] sm:text-xs' : 'text-slate-500 text-[11px] sm:text-xs') + ' truncate">' + esc(g.name) + '</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');

  var genderBtns = $$('.gender-toggle-btn');
  for (var i = 0; i < genderBtns.length; i++) {
    genderBtns[i].addEventListener('click', function(e) {
      SoundFX.cursor();
      var tb = Number(e.currentTarget.getAttribute('data-teiban'));
      var r = state.racers.find(function(x) { return x.teiban === tb; });
      if (!r || r.isAbsent) return;
      r.gender = r.gender === 'F' ? 'M' : 'F';
      buildPartyStats();
      renderPhase2();
      if (typeof renderPhase1Table === 'function') renderPhase1Table();
    });
  }
}
function getKyuBadgeHtml(kyu) {
  var k = String(kyu || '').trim();
  var cls = 'bg-slate-800 border-slate-500 text-slate-200';
  if (k === 'A1') {
    cls = 'bg-yellow-400 border-yellow-200 text-slate-950';
  } else if (k === 'A2') {
    cls = 'bg-amber-900/90 border-amber-400 text-amber-200';
  } else if (k === 'B1') {
    cls = 'bg-sky-950/90 border-sky-500/70 text-sky-200';
  } else if (k === 'B2') {
    cls = 'bg-slate-800/90 border-slate-500/70 text-slate-300';
  }
  return '<span class="text-[11px] sm:text-xs px-1.5 py-0.5 rounded border font-mono font-bold shrink-0 leading-none ' + cls + '">[' + esc(k) + ']</span>';
}
