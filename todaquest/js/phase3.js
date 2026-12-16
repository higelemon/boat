// ============================================================================
// Phase 3: 雑魚・中ボス戦（4コマPNGモーション）＆ 魔王戦（全12ターン）
// ============================================================================
(function () {
  var MOB_FRAMES = {
    bat: [
      'pic/bat_1.png',
      'pic/bat_2.png',
      'pic/bat_3.png',
      'pic/bat_4.png'
    ],
    slime: [
      'pic/slime_1.png',
      'pic/slime_2.png',
      'pic/slime_3.png',
      'pic/slime_4.png'
    ],
    golem: [
      'pic/golem_1.png',
      'pic/golem_2.png',
      'pic/golem_3.png',
      'pic/golem_4.png'
    ]
  };

  var mobState = {
    active: false,
    mobId: 'bat',
    mobName: 'フライングこうもり',
    hp: 260,
    maxHp: 260,
    atk: 24,
    frameIdx: 0,
    turn: 1,
    animTimer: null,
    stepTimer: null,
    onCleared: null
  };

  var bossAutoTimer = null;
  var bossQueue = [];
  var bossFinished = false;
  var bossTurn = 1;
  var bossMaxTurns = 12;
  var bossHp = 2200;
  var bossMaxHp = 2200;
  var queenHp = 2000;
  var queenMaxHp = 2000;
  var bossAwakened = false;
  var bossFinalForm = false;
  var queenAwakened = false;
  var rngSeed = 123456789;

  function nextRng() {
    var t = (rngSeed += 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function calcSeed() {
    var party = (typeof state !== 'undefined' && Array.isArray(state.party)) ? state.party : [];
    var s = String((typeof state !== 'undefined' && state.raceTitle) || 'TODA');
    for (var i = 0; i < party.length; i++) {
      var p = party[i];
      s += '|' + (p.teiban || i + 1) + ':' + (p.name || '') + ':' + (p.atk || 60) + ':' + (p.maxHp || 400);
    }
    var h = 2166136261 >>> 0;
    for (var j = 0; j < s.length; j++) {
      h ^= s.charCodeAt(j);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 123456789;
  }

  function clearAllTimers() {
    if (mobState.animTimer) {
      clearInterval(mobState.animTimer);
      mobState.animTimer = null;
    }
    if (mobState.stepTimer) {
      clearTimeout(mobState.stepTimer);
      mobState.stepTimer = null;
    }
    if (bossAutoTimer) {
      clearInterval(bossAutoTimer);
      bossAutoTimer = null;
    }
  }

  function setBossSpritesVisible(visible) {
    var bossWrap = document.getElementById('bossSpriteWrap');
    var queenWrap = document.getElementById('queenSpriteWrap');
    if (bossWrap) bossWrap.classList.toggle('hidden', !visible);
    if (queenWrap) queenWrap.classList.toggle('hidden', !visible);
  }

  function addLog(msg, cls) {
    var log = document.getElementById('battleLog');
    if (!log) return;
    var d = document.createElement('div');
    d.className = (cls || 'text-slate-100') + ' break-words whitespace-normal';
    d.textContent = msg;
    log.appendChild(d);
    while (log.children.length > 7) {
      log.removeChild(log.firstElementChild);
    }
  }

  function getParty() {
    if (typeof state !== 'undefined' && Array.isArray(state.party) && state.party.length > 0) {
      return state.party;
    }
    return [
      { teiban: 1, name: '1号艇', jobShort: 'せんし', gender: 'M', hp: 420, maxHp: 420, mp: 100, maxMp: 100, atk: 75, spd: 70, dex: 65, int: 60, luk: 60, mpCost: 24, normalAttack: 'こんしん斬り', spellName: 'やいばくだき', ultName: '全身全霊まくり斬り', damageDealt: 0, goldEarned: 0, critCount: 0 }
    ];
  }

  function renderPartyBar() {
    var bar = document.getElementById('battlePartyBar');
    if (!bar) return;
    var party = getParty();

    bar.innerHTML = party.map(function (p) {
      var hp = (typeof p.hp === 'number') ? p.hp : (p.maxHp || 400);
      var maxHp = Math.max(1, p.maxHp || hp || 400);
      var mp = (typeof p.mp === 'number') ? p.mp : (p.maxMp || 100);
      var maxMp = Math.max(1, p.maxMp || mp || 100);
      var mpCost = p.mpCost || 24;
      var ratio = hp / maxHp;
      var dead = hp <= 0;
      var mpOut = mp < mpCost;
      var teiban = p.teiban || 1;
      var safeName = (typeof esc === 'function') ? esc(p.name) : String(p.name || '');
      var safeJob = (typeof esc === 'function') ? esc(p.jobShort || p.job || 'せんし') : String(p.jobShort || p.job || 'せんし');
      var spriteHtml = (typeof renderRacerSpriteSvg === 'function')
        ? renderRacerSpriteSvg(p, p.gender, 'w-7 h-7 sm:w-10 sm:h-10')
        : '<span class="text-xs font-bold">' + teiban + '</span>';

      var borderCls = dead
        ? 'border-red-500 bg-red-950/50 text-red-400'
        : (ratio < 0.35 ? 'border-yellow-400 bg-yellow-950/35 text-yellow-300' : 'border-white bg-slate-950 text-white');
      var hpColor = dead ? 'text-red-400' : (ratio < 0.35 ? 'text-yellow-300' : 'text-emerald-400');
      var mpColor = mpOut ? 'text-rose-400' : 'text-cyan-300';

      return '<div class="relative p-1.5 sm:p-2.5 rounded-lg border-2 ' + borderCls + ' text-xs flex items-center justify-between gap-1.5 sm:gap-2.5">' +
        '<div class="flex items-center gap-1.5 sm:gap-2 font-bold min-w-0">' +
          '<div class="relative shrink-0">' +
            spriteHtml +
            '<span class="boat-badge boat-' + teiban + ' !w-3.5 !h-3.5 !text-[9px] sm:!w-4 sm:!h-4 sm:!text-[10px] absolute -top-1 -left-1">' + teiban + '</span>' +
          '</div>' +
          '<div class="min-w-0">' +
            '<div class="truncate text-xs sm:text-base leading-tight">' + safeName + (dead ? ' <span class="text-[9px] text-red-400 font-bold">[不能]</span>' : '') + '</div>' +
            '<div class="text-[10px] sm:text-[11px] text-cyan-300 truncate leading-tight">' + (p.gender === 'F' ? '♀' : '♂') + ' ' + safeJob + (mpOut && !dead ? ' <span class="text-rose-400">[MP切]</span>' : '') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="shrink-0 text-right font-mono leading-tight space-y-0.5">' +
          '<div class="flex items-baseline justify-end gap-1"><span class="text-[10px] text-slate-400 font-bold">H</span><span class="text-xs sm:text-base font-bold ' + hpColor + '">' + Math.max(0, hp) + '</span><span class="hidden sm:inline text-[11px] text-slate-500">/' + maxHp + '</span></div>' +
          '<div class="flex items-baseline justify-end gap-1"><span class="text-[10px] text-slate-400 font-bold">M</span><span class="text-xs sm:text-base font-bold ' + mpColor + '">' + Math.max(0, mp) + '</span><span class="hidden sm:inline text-[11px] text-slate-500">/' + maxMp + '</span></div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  // --------------------------------------------------------------------------
  // 雑魚・中ボス戦（4コマPNGモーション表示＋オート進行）
  // --------------------------------------------------------------------------
  function renderMobFrame() {
    if (!mobState.active) return;
    var mobWrap = document.getElementById('mobStageWrap');
    var img = document.getElementById('mobAnimImg');
    var label = document.getElementById('mobNameLabel');
    if (!mobWrap || !img) return;

    var frames = MOB_FRAMES[mobState.mobId] || MOB_FRAMES.bat;
    img.src = frames[mobState.frameIdx % frames.length];
    img.alt = mobState.mobName;
    if (label) label.textContent = mobState.mobName;

    mobState.frameIdx = (mobState.frameIdx + 1) % frames.length;
  }

  function showMobStage() {
    setBossSpritesVisible(false);
    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap) {
      mobWrap.classList.remove('hidden');
      mobWrap.classList.add('flex');
    }
    renderMobFrame();
  }

  function hideMobStage() {
    if (mobState.animTimer) {
      clearInterval(mobState.animTimer);
      mobState.animTimer = null;
    }
    if (mobState.stepTimer) {
      clearTimeout(mobState.stepTimer);
      mobState.stepTimer = null;
    }
    mobState.active = false;
    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap) {
      mobWrap.classList.add('hidden');
      mobWrap.classList.remove('flex');
    }
    setBossSpritesVisible(true);
  }

  function runMobTurn() {
    if (!mobState.active) return;

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第' + mobState.turn + 'ターン（' + mobState.mobName + '戦）';
    }
    renderPartyBar();

    var party = getParty();
    var alive = party.filter(function (p) { return (p.hp == null ? 1 : p.hp) > 0; });
    if (alive.length === 0) alive = party;

    var attacker = alive[(mobState.turn - 1) % alive.length];
    var baseAtk = Number(attacker.atk) || 70;
    var partyScale = Math.max(1, Math.min(3.2, alive.length * 0.55));
    var dmg = Math.max(30, Math.round((baseAtk * 0.8 + nextRng() * 25) * partyScale));

    mobState.hp = Math.max(0, mobState.hp - dmg);
    if (typeof SoundFX !== 'undefined' && SoundFX.attack) {
      try { SoundFX.attack(); } catch (e) {}
    }
    addLog('▶ ' + (attacker.name || 'パーティー') + 'の攻撃！ ' + mobState.mobName + 'に ' + dmg + ' のダメージ！', 'text-cyan-300');

    if (mobState.hp <= 0) {
      if (mobState.animTimer) {
        clearInterval(mobState.animTimer);
        mobState.animTimer = null;
      }
      if (mobState.stepTimer) {
        clearTimeout(mobState.stepTimer);
        mobState.stepTimer = null;
      }
      mobState.active = false;
      if (typeof SoundFX !== 'undefined' && SoundFX.confirm) {
        try { SoundFX.confirm(); } catch (e) {}
      }
      addLog('★ ' + mobState.mobName + 'を たおした！', 'text-yellow-300 font-bold');

      mobState.stepTimer = setTimeout(function () {
        var cb = mobState.onCleared;
        mobState.onCleared = null;
        hideMobStage();
        if (typeof cb === 'function') {
          cb();
        } else if (typeof goToPhase === 'function') {
          goToPhase('field');
        }
      }, 850);
      return;
    }

    mobState.stepTimer = setTimeout(function () {
      if (!mobState.active) return;
      var target = alive[Math.floor(nextRng() * alive.length)];
      var enemyDmg = Math.max(8, Math.round(mobState.atk * (0.65 + nextRng() * 0.35)));
      if (typeof target.hp === 'number') {
        target.hp = Math.max(1, target.hp - enemyDmg);
      }
      renderPartyBar();

      if (typeof SoundFX !== 'undefined' && SoundFX.damageTaken) {
        try { SoundFX.damageTaken(); } catch (e) {}
      }
      addLog('◆ ' + mobState.mobName + 'の攻撃！ ' + (target.name || 'なかま') + 'は ' + enemyDmg + ' のダメージ！', 'text-red-300');

      mobState.turn++;
      mobState.stepTimer = setTimeout(runMobTurn, 750);
    }, 650);
  }

  window.initMobBattleInPhase3 = function (mobTemplate, onCleared) {
    clearAllTimers();
    var tpl = mobTemplate || {};
    mobState.active = true;
    mobState.mobId = tpl.id || 'bat';
    mobState.mobName = tpl.name || 'フライングこうもり';
    mobState.maxHp = Number(tpl.hp) || 260;
    mobState.hp = mobState.maxHp;
    mobState.atk = Number(tpl.atk) || 24;
    mobState.frameIdx = 0;
    mobState.turn = 1;
    mobState.onCleared = onCleared;

    showMobStage();
    renderPartyBar();

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      logEl.innerHTML = '';
    }
    addLog('＊ ' + mobState.mobName + 'が あらわれた！', 'text-yellow-300 font-bold');

    mobState.animTimer = setInterval(renderMobFrame, 190);
    mobState.stepTimer = setTimeout(runMobTurn, 600);
  };

  // --------------------------------------------------------------------------
  // 魔王戦（全12ターン・元の戦闘ロジック＆ログ表記）
  // --------------------------------------------------------------------------
  function getStageText(t) {
    if (t <= 2) return 'ピット離れ・コース取り';
    if (t <= 4) return 'スリット全速スタート攻防';
    if (t <= 7) return '第1ターンマーク旋回攻防';
    if (t <= 10) return 'バックストレッチ〜2M死闘';
    return '最終周回・ゴール前直線';
  }

  function buildBossTurnQueue() {
    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第' + bossTurn + 'ターン（' + getStageText(bossTurn) + '）';
    }

    var party = getParty();
    var alive = party.filter(function (p) { return (p.hp == null ? 1 : p.hp) > 0; });
    alive.sort(function (a, b) {
      return ((b.spd || 60) + nextRng() * 14) - ((a.spd || 60) + nextRng() * 14);
    });

    bossQueue = [];
    for (var i = 0; i < alive.length; i++) {
      bossQueue.push({ type: 'racer', teiban: alive[i].teiban });
    }
    bossQueue.push({ type: 'boss' });
  }

  function stepBossBattle() {
    if (bossFinished) return;

    if (!bossQueue || bossQueue.length === 0) {
      if (bossTurn >= bossMaxTurns) {
        finishBossBattle();
        return;
      }
      bossTurn++;
      buildBossTurnQueue();
    }

    var act = bossQueue.shift();
    if (!act) return;

    var party = getParty();

    if (act.type === 'racer') {
      var p = party.find(function (x) { return x.teiban === act.teiban; });
      if (p && (p.hp == null ? 1 : p.hp) > 0) {
        var targets = [];
        if (bossHp > 0) targets.push({ id: 'boss', name: 'ウインビー' });
        if (queenHp > 0) targets.push({ id: 'queen', name: 'ウインク' });
        if (targets.length === 0) {
          finishBossBattle();
          return;
        }
        var target = targets[Math.floor(nextRng() * targets.length)];
        var atkStat = Number(p.atk) || 70;
        var isCrit = nextRng() < Math.min(0.25, 0.06 + (Number(p.luk) || 50) / 700);
        var dmg = Math.round(atkStat * (0.9 + nextRng() * 0.25) * (isCrit ? 1.45 : 1.0));

        if (typeof p.damageDealt === 'number') p.damageDealt += dmg;
        if (typeof p.goldEarned === 'number') p.goldEarned += Math.round(dmg * (isCrit ? 1.25 : 1.0));
        if (isCrit && typeof p.critCount === 'number') p.critCount++;

        if (target.id === 'boss') {
          bossHp = Math.max(0, bossHp - dmg);
        } else {
          queenHp = Math.max(0, queenHp - dmg);
        }

        if (typeof SoundFX !== 'undefined') {
          try {
            if (isCrit && SoundFX.crit) SoundFX.crit();
            else if (SoundFX.attack) SoundFX.attack();
          } catch (e) {}
        }

        if (isCrit) {
          addLog('▶ ' + p.name + 'の会心の一撃！「' + (p.normalAttack || 'こんしん斬り') + '」が' + target.name + 'に炸裂！', 'text-yellow-300 font-bold');
        } else {
          addLog('▶ ' + p.name + 'の「' + (p.normalAttack || 'こんしん斬り') + '」が' + target.name + 'をおそう！', 'text-white');
        }
      }
    } else if (act.type === 'boss') {
      var alive = party.filter(function (x) { return (x.hp == null ? 1 : x.hp) > 0; });
      if (alive.length > 0 && (bossHp > 0 || queenHp > 0)) {
        var isAll = nextRng() < 0.45;
        var actorName = bossHp > 0 ? '魔王ウインビー' : '魔女王ウインク';
        var skillName = bossHp > 0 ? '戸田のせまい水面・荒川濁流' : '小悪魔の川風・引き波トラップ';

        if (typeof SoundFX !== 'undefined' && SoundFX.damageTaken) {
          try { SoundFX.damageTaken(); } catch (e) {}
        }

        if (isAll) {
          addLog('◆ ' + actorName + 'の「' + skillName + '」！ 荒川の激流がパーティを襲う！', 'text-red-400 font-bold');
          for (var i = 0; i < alive.length; i++) {
            var takenAll = Math.max(8, Math.round(32 * (0.8 + nextRng() * 0.4)));
            alive[i].hp = Math.max(0, alive[i].hp - takenAll);
          }
        } else {
          var victim = alive[Math.floor(nextRng() * alive.length)];
          var takenOne = Math.max(14, Math.round(62 * (0.85 + nextRng() * 0.4)));
          victim.hp = Math.max(0, victim.hp - takenOne);
          addLog('◆ ' + actorName + 'の「' + skillName + '」が ' + victim.name + 'をおそう！', 'text-red-300');
        }
      }
    }

    if (!bossAwakened && bossHp > 0 && bossHp <= bossMaxHp * 0.6) {
      bossAwakened = true;
      addLog('━━ 魔王ウインビーが 第二形態「しん・ウインビー」へ覚醒！ ━━', 'text-yellow-300 font-bold');
    }
    if (!bossFinalForm && bossHp > 0 && (bossHp <= bossMaxHp * 0.28 || queenHp <= 0)) {
      bossFinalForm = true;
      addLog('━━ ウインビーが最終第三形態「覇王・究極ウインビー」へ超覚醒！！ ━━', 'text-cyan-300 font-bold');
    }
    if (!queenAwakened && queenHp > 0 && queenHp <= queenMaxHp * 0.5) {
      queenAwakened = true;
      addLog('━━ 魔女王ウインクが 妖艶な魔力を解き放ち「しん・ウインク」へ覚醒！ ━━', 'text-pink-300 font-bold');
    }

    if (typeof state !== 'undefined' && state.battle) {
      state.battle.turn = bossTurn;
      state.battle.bossHp = bossHp;
      state.battle.queenHp = queenHp;
    }

    renderPartyBar();

    var anyAlive = party.some(function (x) { return (x.hp == null ? 1 : x.hp) > 0; });
    if ((bossHp <= 0 && queenHp <= 0) || !anyAlive || (bossTurn >= bossMaxTurns && bossQueue.length === 0)) {
      finishBossBattle();
    }
  }

  function finishBossBattle() {
    if (bossFinished) return;
    bossFinished = true;
    if (bossAutoTimer) {
      clearInterval(bossAutoTimer);
      bossAutoTimer = null;
    }

    var party = getParty();
    for (var i = 0; i < party.length; i++) {
      var p = party[i];
      if (typeof p.goldEarned === 'number') {
        if ((p.hp == null ? 1 : p.hp) > 0) {
          p.goldEarned += Math.round(150 + ((p.hp || 1) / Math.max(1, p.maxHp || 1)) * 200);
        } else {
          p.goldEarned = Math.floor(p.goldEarned * 0.5);
        }
      }
    }

    if (typeof state !== 'undefined' && state.battle) {
      state.battle.turn = bossTurn;
      state.battle.bossHp = bossHp;
      state.battle.queenHp = queenHp;
      state.battle.finished = true;
    }

    var win = bossHp <= 0 && queenHp <= 0;
    if (win) {
      if (typeof SoundFX !== 'undefined' && SoundFX.victory) {
        try { SoundFX.victory(); } catch (e) {}
      }
      addLog('★ 魔王ウインビーと 魔女王ウインクを すべて討伐しました！！', 'text-yellow-300 font-bold');
    } else {
      if (typeof SoundFX !== 'undefined' && SoundFX.confirm) {
        try { SoundFX.confirm(); } catch (e) {}
      }
      addLog('★ 全' + bossMaxTurns + 'ターン完走！ 獲得ゴールドを集計します。', 'text-cyan-300 font-bold');
    }

    setTimeout(function () {
      if (typeof renderPhase4 === 'function') {
        try { renderPhase4(); } catch (e) {}
      }
      if (typeof goToPhase === 'function') {
        goToPhase(4);
      }
    }, 1000);
  }

  window.initBattle = function () {
    clearAllTimers();
    hideMobStage();

    var party = getParty();
    var sumPower = 0;
    for (var i = 0; i < party.length; i++) {
      sumPower += Number(party[i].totalPower) || ((Number(party[i].atk) || 70) * 3);
    }
    var totalEnemyHp = Math.round(sumPower * 2.15);
    bossMaxHp = Math.max(1200, Math.round(totalEnemyHp * 0.53));
    queenMaxHp = Math.max(800, totalEnemyHp - bossMaxHp);
    bossHp = bossMaxHp;
    queenHp = queenMaxHp;
    bossTurn = 1;
    bossFinished = false;
    bossAwakened = false;
    bossFinalForm = false;
    queenAwakened = false;
    rngSeed = calcSeed();

    if (typeof state !== 'undefined' && state.battle) {
      state.battle.turn = 1;
      state.battle.maxTurns = bossMaxTurns;
      state.battle.bossMaxHp = bossMaxHp;
      state.battle.bossHp = bossHp;
      state.battle.queenMaxHp = queenMaxHp;
      state.battle.queenHp = queenHp;
      state.battle.finished = false;
    }

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      logEl.innerHTML = '';
    }
    addLog('＊ 魔王ウインビーと 魔女王ウインクが 戸田水面にあらわれた！', 'text-red-400 font-bold');
    addLog('＊ 「全12ターンの死闘を生き延び、われらの荒川水面を制してみよ！」', 'text-yellow-300');

    buildBossTurnQueue();
    renderPartyBar();

    bossAutoTimer = setInterval(stepBossBattle, 520);
  };
})();
