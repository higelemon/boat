function buildFormationTickets(ranked) {
  var activeRanked = ranked.filter(function(p) { return !p.isAbsent; });
  if (activeRanked.length < 3) {
    return { firstBoats: [], secondBoats: [], thirdBoats: [], combos: [], strategyName: '出走艇不足' };
  }

  var pickTeibans = function(indices) {
    var out = [];
    for (var idx = 0; idx < indices.length; idx++) {
      if (activeRanked[indices[idx]]) {
        out.push(activeRanked[indices[idx]].teiban);
      }
    }
    return out;
  };

  var g1 = activeRanked[0].goldEarned;
  var g2 = activeRanked[1].goldEarned;
  var g3 = activeRanked[2].goldEarned;
  var gap12 = g1 - g2;
  var gap23 = g2 - g3;

  var first = [], second = [], third = [], baseStrat = '';
  if (gap12 >= 300) {
    first = pickTeibans([0]);
    if (gap23 >= 200) {
      second = pickTeibans([1, 2]);
      third = pickTeibans([1, 2, 3, 4, 5]);
      baseStrat = '1着鉄板・本線絞り型';
    } else {
      second = pickTeibans([1, 2, 3]);
      third = pickTeibans([1, 2, 3, 4, 5]);
      baseStrat = '1着軸・ヒモ手広型';
    }
  } else if (gap23 >= 180) {
    first = pickTeibans([0, 1]);
    second = pickTeibans([0, 1, 2]);
    third = pickTeibans([0, 1, 2, 3, 4]);
    baseStrat = '2強折り返し・バランス型';
  } else {
    first = pickTeibans([0, 1]);
    second = pickTeibans([0, 1, 2]);
    third = pickTeibans([0, 1, 2, 3, 4, 5]);
    baseStrat = '混戦対応・高配当カバー型';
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

  var finalCombos = combos.slice(0, 16);
  var strat = baseStrat + '（' + finalCombos.length + '点' + (activeRanked.length < 6 ? '・' + activeRanked.length + '艇立て' : '') + '）';
  return { firstBoats: first, secondBoats: second, thirdBoats: third, combos: finalCombos, strategyName: strat };
}

function renderPhase4() {
  var ranked = state.party.slice().sort(function(a, b) {
    if (Boolean(a.isAbsent) !== Boolean(b.isAbsent)) {
      return a.isAbsent ? 1 : -1;
    }
    if (a.isAbsent && b.isAbsent) {
      return a.teiban - b.teiban;
    }
    return (b.goldEarned - a.goldEarned) || (b.damageDealt - a.damageDealt);
  });

  if ($('#battleOutcomeBadge')) {
    var bothDead = state.battle.bossHp <= 0 && state.battle.queenHp <= 0;
    $('#battleOutcomeBadge').textContent = bothDead
      ? '★ ' + state.battle.turn + 'ターンで完全討伐成功！'
      : '★ ' + state.battle.turn + 'ターン完走！';
  }

  if ($('#goldRankingList')) {
    var boatBgStyles = {
      1: 'background-color:#f8fafc; border-color:#cbd5e1;', // 1号艇：白
      2: 'background-color:#1e293b; border-color:#94a3b8;', // 2号艇：黒（輪郭が見える濃紺黒）
      3: 'background-color:#dc2626; border-color:#fca5a5;', // 3号艇：赤
      4: 'background-color:#2563eb; border-color:#93c5fd;', // 4号艇：青
      5: 'background-color:#eab308; border-color:#fef08a;', // 5号艇：黄
      6: 'background-color:#16a34a; border-color:#86efac;'  // 6号艇：緑
    };

    $('#goldRankingList').innerHTML = ranked.map(function(p, idx) {
      var isAbsent = Boolean(p.isAbsent);
      var rankLabel = isAbsent ? '欠場' : ((idx + 1) + '位');
      var badge = isAbsent ? '返還・欠場' : (idx === 0 ? '1着本命軸' : (idx === 1 ? '対抗・筆頭' : '連下・ヒモ穴'));
      var bgStyle = boatBgStyles[p.teiban] || 'background-color:#0f172a; border-color:#475569;';
      var cardCls = isAbsent
        ? 'border-slate-600 bg-slate-900/60 opacity-60'
        : (idx === 0 ? 'border-yellow-400 bg-yellow-950/20' : 'border-slate-700 bg-slate-950/90');
      var spriteWrapCls = isAbsent
        ? 'relative p-1 rounded-lg border-2 shrink-0 grayscale opacity-70'
        : 'relative p-1 rounded-lg border-2 shrink-0';
      var rightStats = isAbsent
        ? '<span class="text-slate-400">戦闘不参加</span><span class="text-slate-400 font-bold text-base">0 G</span>'
        : '<span class="text-slate-400">与ダメ:' + p.damageDealt + ' / 会心:' + p.critCount + '</span><span class="text-yellow-300 font-bold text-base">' + p.goldEarned.toLocaleString() + ' G</span>';

      return '<div class="p-3 rounded-lg border-2 ' + cardCls + '">' +
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<div class="flex items-center gap-3">' +
            '<span class="font-mono font-bold text-sm ' + (!isAbsent && idx === 0 ? 'text-yellow-300' : 'text-slate-400') + '">' + rankLabel + '</span>' +
            '<div class="' + spriteWrapCls + '" style="' + bgStyle + '">' +
              renderRacerSpriteSvg(p, p.gender, 'w-10 h-10') +
              '<span class="boat-badge boat-' + p.teiban + ' !w-5 !h-5 !text-xs absolute -top-2 -left-2">' + p.teiban + '</span>' +
            '</div>' +
            '<div class="min-w-0">' +
              '<div class="font-bold text-white leading-tight">' + esc(p.name) + '</div>' +
              '<div class="text-xs text-cyan-300 font-bold leading-tight mt-0.5">' + esc(p.jobShort) + '</div>' +
            '</div>' +
            '<span class="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-600">' + badge + '</span>' +
          '</div>' +
          '<div class="flex items-center gap-3 text-xs sm:text-sm font-mono">' +
            rightStats +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  var form = buildFormationTickets(ranked);
  var notation = form.combos.length > 0
    ? form.firstBoats.join('') + ' - ' + form.secondBoats.join('') + ' - ' + form.thirdBoats.join('')
    : '-';

  if ($('#formationNotation')) $('#formationNotation').textContent = notation;
  if ($('#formationStrategyTag')) $('#formationStrategyTag').textContent = form.strategyName;
  if ($('#ticketCountBadge')) $('#ticketCountBadge').textContent = '計 ' + form.combos.length + '点';

  if ($('#formationMatrix')) {
    $('#formationMatrix').innerHTML = [
      { label: '1着', boats: form.firstBoats },
      { label: '2着', boats: form.secondBoats },
      { label: '3着', boats: form.thirdBoats }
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

// ============================================================================
// Phase 4 拡張: ボートレース公式確定結果・配当・的中表示（戸田スタリオン準拠）
// ============================================================================
(function () {
  var VERCEL_RACE_API_URL = 'https://boat-iota-eight.vercel.app/api/race';
  var TODA_DATA_BASE_URL = 'https://higelemon.github.io/boat/data';
  var officialResultCache = {};

  function getTodayJstHd() {
    var now = new Date();
    var jst = new Date(now.getTime() + (now.getTimezoneOffset() + 540) * 60000);
    return (
      String(jst.getFullYear()) +
      String(jst.getMonth() + 1).padStart(2, '0') +
      String(jst.getDate()).padStart(2, '0')
    );
  }

  function extractResultFromPayload(raw) {
    if (!raw || !raw.result || !raw.result.combo) return null;
    var combo = String(raw.result.combo).trim();
    if (!/^[1-6]-[1-6]-[1-6]$/.test(combo)) return null;
    var payout = Number(raw.result.payout3t != null ? raw.result.payout3t : (raw.result.payout || 0));
    var odds = payout > 0
      ? Math.round((payout / 100) * 10) / 10
      : (raw.odds3t && Number(raw.odds3t[combo]) > 0 ? Number(raw.odds3t[combo]) : 0);
    return {
      combo: combo,
      payout: payout,
      odds: odds,
      kimarite: raw.result.kimarite || ''
    };
  }

  function fetchJsonTimeout(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (!done) {
          done = true;
          reject(new Error('timeout'));
        }
      }, timeoutMs || 6000);

      fetch(url, { cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (json) {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve(json);
          }
        })
        .catch(function (err) {
          if (!done) {
            done = true;
            clearTimeout(timer);
            reject(err);
          }
        });
    });
  }

  async function fetchOfficialResultForQuest(hd, rno) {
    var cacheKey = hd + '-R' + rno;
    if (officialResultCache[cacheKey]) {
      return officialResultCache[cacheKey];
    }

    // 1. Vercel リアルタイムAPI (/api/race)
    try {
      var apiUrl = VERCEL_RACE_API_URL + '?date=' + hd + '&rno=' + rno + '&_t=' + Date.now();
      var apiJson = await fetchJsonTimeout(apiUrl, 9000);
      var res1 = extractResultFromPayload(apiJson);
      if (res1) {
        officialResultCache[cacheKey] = res1;
        return res1;
      }
    } catch (e) {}

    // 2. 管理JSON (toda_{hd}.json)
    try {
      var managedUrl = TODA_DATA_BASE_URL + '/toda_' + hd + '.json?t=' + Date.now();
      var managedJson = await fetchJsonTimeout(managedUrl, 4500);
      var res2 = managedJson && managedJson.races
        ? extractResultFromPayload(managedJson.races[String(rno)])
        : null;
      if (res2) {
        officialResultCache[cacheKey] = res2;
        return res2;
      }
    } catch (e) {}

    // 3. 当日のみ toda_latest.json
    if (hd === getTodayJstHd()) {
      try {
        var latestUrl = TODA_DATA_BASE_URL + '/toda_latest.json?t=' + Date.now();
        var latestJson = await fetchJsonTimeout(latestUrl, 4500);
        if (latestJson && String(latestJson.date || '').replace(/\D/g, '') === hd && latestJson.races) {
          var res3 = extractResultFromPayload(latestJson.races[String(rno)]);
          if (res3) {
            officialResultCache[cacheKey] = res3;
            return res3;
          }
        }
      } catch (e) {}
    }

    return null;
  }

  function getCurrentRaceDateAndNo() {
    var dateEl = document.getElementById('dateInput');
    var raceEl = document.getElementById('raceSelect');
    var dateStr = dateEl && dateEl.value ? dateEl.value : '';
    var hd = dateStr.replace(/\D/g, '');
    var rno = raceEl && raceEl.value ? Number(raceEl.value) : 1;
    return { dateStr: dateStr, hd: hd, rno: rno };
  }

  function ensureOfficialBannerContainer() {
    var existing = document.getElementById('dqOfficialResultBanner');
    if (existing) return existing;

    var banner = document.createElement('div');
    banner.id = 'dqOfficialResultBanner';
    banner.className = 'my-3 rounded-xl border-2 p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2 shadow-sm';

    // #goldRankingList の直後に挿入（ランキングとフォーメーションの間）
    var rankingList = document.getElementById('goldRankingList');
    if (rankingList && rankingList.parentNode) {
      rankingList.parentNode.insertBefore(banner, rankingList.nextSibling);
      return banner;
    }

    var phase4 = document.getElementById('phase4');
    if (!phase4) return null;
    var win = phase4.querySelector('.dq-window') || phase4;
    win.appendChild(banner);
    return banner;
  }

  function highlightHitBetCards(combo) {
    var grid = document.getElementById('ticketsGrid');
    if (!grid) return false;

    var oldBadges = grid.querySelectorAll('.dq-hit-mark-badge');
    for (var i = 0; i < oldBadges.length; i++) oldBadges[i].remove();

    var hitFound = false;
    var cards = grid.children;
    for (var j = 0; j < cards.length; j++) {
      var card = cards[j];
      var compact = (card.textContent || '').replace(/\s+/g, '');
      var m = compact.match(/[1-6]-[1-6]-[1-6]/);
      if (m && m[0] === combo) {
        card.style.borderColor = '#dc2626';
        card.style.backgroundColor = 'rgba(254, 226, 226, 0.92)';
        card.style.boxShadow = '0 0 0 2px rgba(220, 38, 38, 0.25)';

        var badge = document.createElement('span');
        badge.className = 'dq-hit-mark-badge inline-block ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0';
        badge.style.backgroundColor = '#dc2626';
        badge.style.color = '#ffffff';
        badge.textContent = '㊗ 的中';
        card.appendChild(badge);
        hitFound = true;
      }
    }
    return hitFound;
  }

  function renderOfficialBanner(banner, rnoLabel, result, isHit) {
    if (!banner) return;

    if (!result) {
      banner.style.backgroundColor = 'rgba(235, 220, 186, 0.95)';
      banner.style.borderColor = '#8c6239';
      banner.innerHTML =
        '<div class="flex flex-wrap items-center gap-2">' +
          '<span class="text-[10px] font-bold px-2 py-0.5 rounded" style="background:#5c462e;color:#fff;">公式結果・配当</span>' +
          '<span class="font-mono font-bold text-xs sm:text-sm" style="color:#2a1d10;">' + rnoLabel + ' レース未確定（または公式結果未取得）</span>' +
          '<span class="font-mono font-bold text-xs px-2 py-0.5 rounded border" style="background:#fdf6e7;border-color:#8c6239;color:#5c462e;">配当 －</span>' +
        '</div>' +
        '<span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full" style="background:#e2cca0;color:#5c462e;">確定待ち</span>';
      return;
    }

    var kimariteText = result.kimarite ? '（' + result.kimarite + '）' : '';
    var payoutText = result.payout > 0
      ? '配当 ' + result.payout.toLocaleString() + '円（' + result.odds.toFixed(1) + '倍）'
      : '配当 －';

    banner.style.background = isHit
      ? 'linear-gradient(90deg, #fef2f2 0%, #fef3c7 100%)'
      : 'linear-gradient(90deg, #fffbeb 0%, #fef3c7 100%)';
    banner.style.borderColor = isHit ? '#dc2626' : '#b45309';

    var hitBadgeHtml = isHit
      ? '<span class="text-xs font-bold px-2.5 py-0.5 rounded-full shadow" style="background:#dc2626;color:#ffffff;">㊗ 推奨買い目的中！</span>'
      : '<span class="text-xs font-bold px-2.5 py-0.5 rounded-full" style="background:#5c3d1e;color:#fffbeb;">確定済レース</span>';

    banner.innerHTML =
      '<div class="flex flex-wrap items-center gap-2">' +
        '<span class="text-[10px] font-bold px-2 py-0.5 rounded" style="background:#b45309;color:#ffffff;">ボートレース公式確定</span>' +
        '<span class="font-mono font-bold text-sm sm:text-base" style="color:#2a1d10;">' + rnoLabel + ' 3連単【 ' + result.combo + ' 】' + kimariteText + '</span>' +
        '<span class="font-mono font-bold text-xs sm:text-sm px-2 py-0.5 rounded border" style="background:#ffffff;border-color:#d97706;color:#78350f;">' + payoutText + '</span>' +
      '</div>' +
      hitBadgeHtml;
  }

  async function updatePhase4OfficialResult() {
    var info = getCurrentRaceDateAndNo();
    if (!info.hd) return;

    var rnoLabel = '戸田 ' + info.rno + 'R';
    var banner = ensureOfficialBannerContainer();
    if (!banner) return;

    banner.style.backgroundColor = 'rgba(247, 237, 214, 0.94)';
    banner.style.borderColor = '#8c6239';
    banner.innerHTML =
      '<div class="flex items-center gap-2">' +
        '<span class="text-[10px] font-bold px-2 py-0.5 rounded" style="background:#8c6239;color:#fff;">公式結果確認</span>' +
        '<span class="font-mono font-bold text-xs sm:text-sm" style="color:#2a1d10;">' + rnoLabel + ' 公式確定結果・配当を取得中...</span>' +
      '</div>';

    var result = await fetchOfficialResultForQuest(info.hd, info.rno);
    var isHit = result ? highlightHitBetCards(result.combo) : false;
    renderOfficialBanner(banner, rnoLabel, result, isHit);
  }

  // renderPhase4 実行後に自動で確定結果・的中判定を反映
  if (typeof window.renderPhase4 === 'function') {
    var origRenderPhase4 = window.renderPhase4;
    window.renderPhase4 = function () {
      var ret = origRenderPhase4.apply(this, arguments);
      setTimeout(updatePhase4OfficialResult, 60);
      return ret;
    };
  }
})();
// ============================================================================
// Phase 4 スマホ専用タブ切り替え（推奨買い目 ⇔ ランキング）
// ============================================================================
(function () {
  var activeTab = 'ranking'; // 初期表示: 'bets'（推奨買い目） / 'ranking'（ランキング）

  function applyPhase4MobileTab(tabName) {
    activeTab = tabName;
    var rankingList = document.getElementById('goldRankingList');
    var ticketsGrid = document.getElementById('ticketsGrid');
    var rankingSec = rankingList ? rankingList.parentElement : null;
    var betsSec = ticketsGrid ? ticketsGrid.parentElement : null;

    if (rankingSec) rankingSec.classList.toggle('p4-mobile-hidden', tabName !== 'ranking');
    if (betsSec) betsSec.classList.toggle('p4-mobile-hidden', tabName !== 'bets');

    var btnBets = document.getElementById('p4TabBetsBtn');
    var btnRank = document.getElementById('p4TabRankBtn');
    if (btnBets && btnRank) {
      var activeStyle = 'background:#7c4a1d;color:#fffbeb;border-color:#4a2b0f;box-shadow:inset 0 -2px 0 rgba(0,0,0,0.2);';
      var idleStyle = 'background:#f5e6c8;color:#5c3d1e;border-color:#b08d57;box-shadow:none;';
      btnBets.setAttribute('style', tabName === 'bets' ? activeStyle : idleStyle);
      btnRank.setAttribute('style', tabName === 'ranking' ? activeStyle : idleStyle);
    }
  }

  function setupPhase4MobileTabs() {
    var rankingList = document.getElementById('goldRankingList');
    var rankingSec = rankingList ? rankingList.parentElement : null;
    if (!rankingSec || !rankingSec.parentNode) return;

    var tabBar = document.getElementById('p4MobileTabs');
    if (!tabBar) {
      tabBar = document.createElement('div');
      tabBar.id = 'p4MobileTabs';
      tabBar.className = 'sm:hidden grid grid-cols-2 gap-1.5 mb-2.5';
      tabBar.innerHTML =
        '<button type="button" id="p4TabBetsBtn" class="py-2 px-2 rounded-lg border-2 font-bold text-xs transition">🎯 推奨買い目</button>' +
        '<button type="button" id="p4TabRankBtn" class="py-2 px-2 rounded-lg border-2 font-bold text-xs transition">👑 ランキング</button>';

      rankingSec.parentNode.insertBefore(tabBar, rankingSec);

      document.getElementById('p4TabBetsBtn').addEventListener('click', function () {
        if (typeof SoundFX !== 'undefined' && SoundFX.cursor) SoundFX.cursor();
        applyPhase4MobileTab('bets');
      });
      document.getElementById('p4TabRankBtn').addEventListener('click', function () {
        if (typeof SoundFX !== 'undefined' && SoundFX.cursor) SoundFX.cursor();
        applyPhase4MobileTab('ranking');
      });
    }

    // 公式確定バナーをタブのすぐ上に配置（どちらのタブでも常時表示）
    var banner = document.getElementById('dqOfficialResultBanner');
    if (banner && tabBar.parentNode) {
      tabBar.parentNode.insertBefore(banner, tabBar);
    }

    applyPhase4MobileTab(activeTab);
  }

  if (typeof window.renderPhase4 === 'function') {
    var prevRenderPhase4 = window.renderPhase4;
    window.renderPhase4 = function () {
      var ret = prevRenderPhase4.apply(this, arguments);
      setTimeout(setupPhase4MobileTabs, 90);
      return ret;
    };
  }
})();
