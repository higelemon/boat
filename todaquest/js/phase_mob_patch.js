// ============================================================================
// Phase 3 雑魚・中ボス戦 4コマアニメ＆雑魚/魔王オートバトル進行パッチ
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

  var mobBattle = {
    active: false,
    mobId: 'bat',
    mobName: 'フライングこうもり',
    hp: 260,
    maxHp: 260,
    atk: 24,
    frameIdx: 0,
    animTimer: null,
    battleTimer: null,
    onCleared: null,
    turn: 1
  };

  var bossBattle = {
    active: false,
    hp: 2200,
    maxHp: 2200,
    turn: 1,
    timerId: null
  };

  function clearMobTimers() {
    if (mobBattle.animTimer) {
      clearInterval(mobBattle.animTimer);
      mobBattle.animTimer = null;
    }
    if (mobBattle.battleTimer) {
      clearTimeout(mobBattle.battleTimer);
      mobBattle.battleTimer = null;
    }
  }

  function clearBossTimer() {
    if (bossBattle.timerId) {
      clearTimeout(bossBattle.timerId);
      bossBattle.timerId = null;
    }
  }

  function appendBattleLog(text, colorClass) {
    var logEl = document.getElementById('battleLog');
    if (!logEl) return;
    var line = document.createElement('div');
    line.className = colorClass || 'text-slate-100';
    line.textContent = text;
    logEl.appendChild(line);
    while (logEl.children.length > 8) {
      logEl.removeChild(logEl.firstChild);
    }
    logEl.scrollTop = logEl.scrollHeight;
  }

  function setBossWrapsHidden(hidden) {
    var ids = ['bossSpriteWrap', 'queenSpriteWrap', 'bossStageWrap'];
    for (var i = 0; i < ids.length; i++) {
      var el = document.getElementById(ids[i]);
      if (el) el.classList.toggle('hidden', hidden);
    }
  }

  function getStageBox() {
    return document.getElementById('battleStageBox') ||
           document.getElementById('mobStageWrap') ||
           document.querySelector('#phase3 .relative');
  }

  function getPartyList() {
    if (typeof state !== 'undefined' && Array.isArray(state.party) && state.party.length > 0) {
      return state.party;
    }
    return [
      { name: '1号艇', atk: 75, hp: 450, maxHp: 450, mp: 80, maxMp: 80, goldEarned: 0, damageDealt: 0, critCount: 0, teiban: 1, jobShort: 'ゆうしゃ', gender: 'M' }
    ];
  }

  // 左側「#battlePartyBar」のステータス描画
  function renderBattlePartyStatus() {
    var bar = document.getElementById('battlePartyBar');
    if (!bar) return;

    var party = getPartyList();
    bar.innerHTML = party.map(function (p) {
      var hp = (typeof p.hp === 'number') ? p.hp : (p.maxHp || 350);
      var maxHp = Math.max(1, p.maxHp || hp || 350);
      var mp = (typeof p.mp === 'number') ? p.mp : (p.maxMp || 80);
      var maxMp = Math.max(1, p.maxMp || mp || 80);
      var hpPct = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
      var mpPct = Math.max(0, Math.min(100, Math.round((mp / maxMp) * 100)));
      var teiban = p.teiban || 1;
      var safeName = (typeof esc === 'function') ? esc(p.name) : String(p.name || '');
      var safeJob = (typeof esc === 'function') ? esc(p.jobShort || p.job || '') : String(p.jobShort || p.job || '');

      var spriteHtml = (typeof renderRacerSpriteSvg === 'function')
        ? renderRacerSpriteSvg(p, p.gender, 'w-8 h-8 sm:w-9 sm:h-9')
        : '<span class="text-xs font-bold text-white">' + teiban + '</span>';

      return '<div class="p-1.5 sm:p-2 rounded-lg border border-slate-600 bg-slate-950/95 flex items-center gap-2">' +
        '<div class="relative shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded bg-slate-900 border border-slate-700 flex items-center justify-center">' +
          spriteHtml +
          '<span class="boat-badge boat-' + teiban + ' !w-4 !h-4 !text-[10px] absolute -top-1.5 -left-1.5">' + teiban + '</span>' +
        '</div>' +
        '<div class="min-w-0 flex-1">' +
          '<div class="flex items-center justify-between gap-1">' +
            '<span class="text-xs font-bold text-white truncate">' + safeName + '</span>' +
            '<span class="text-[10px] text-cyan-300 shrink-0">' + safeJob + '</span>' +
          '</div>' +
          '<div class="mt-1 space-y-0.5 text-[10px] font-mono">' +
            '<div class="flex items-center justify-between text-emerald-300">' +
              '<span>HP</span><span>' + Math.max(0, hp) + '/' + maxHp + '</span>' +
            '</div>' +
            '<div class="w-full h-1.5 bg-slate-800 rounded overflow-hidden">' +
              '<div class="h-full bg-emerald-400 transition-all duration-150" style="width:' + hpPct + '%"></div>' +
            '</div>' +
            '<div class="flex items-center justify-between text-cyan-300">' +
              '<span>MP</span><span>' + Math.max(0, mp) + '/' + maxMp + '</span>' +
            '</div>' +
            '<div class="w-full h-1 bg-slate-800 rounded overflow-hidden">' +
              '<div class="h-full bg-cyan-400 transition-all duration-150" style="width:' + mpPct + '%"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function updateMobVisual() {
    if (!mobBattle.active) return;
    var stage = getStageBox();
    if (!stage) return;

    setBossWrapsHidden(true);

    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap) mobWrap.classList.remove('hidden');

    var frames = MOB_FRAMES[mobBattle.mobId] || MOB_FRAMES.bat;
    var src = frames[mobBattle.frameIdx % frames.length];

    var view = document.getElementById('mobPatchStageView');
    if (!view) {
      view = document.createElement('div');
      view.id = 'mobPatchStageView';
      view.className = 'relative z-20 flex flex-col items-center justify-center shrink-0 select-none pointer-events-none';
      stage.appendChild(view);
    }

    view.innerHTML =
      '<div class="relative w-36 h-36 sm:w-60 sm:h-60 flex items-center justify-center">' +
        '<img src="' + src + '" alt="' + mobBattle.mobName + '" ' +
        'class="w-full h-full object-contain select-none pointer-events-none" ' +
        'style="image-rendering:pixelated;">' +
      '</div>' +
      '<span class="text-xs sm:text-sm font-bold text-yellow-300 mt-0.5">' + mobBattle.mobName + '</span>';

    mobBattle.frameIdx = (mobBattle.frameIdx + 1) % frames.length;
  }

  function removeMobVisual() {
    var view = document.getElementById('mobPatchStageView');
    if (view && view.parentElement) {
      view.parentElement.removeChild(view);
    }
  }

  // 雑魚・中ボス戦オートターン
  function runMobAutoTurn() {
    if (!mobBattle.active) return;

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第' + mobBattle.turn + 'ターン（' + mobBattle.mobName + '戦）';
    }

    renderBattlePartyStatus();

    var party = getPartyList();
    var alive = party.filter(function (p) { return (p.hp == null ? 1 : p.hp) > 0; });
    if (alive.length === 0) alive = party;

    var attacker = alive[(mobBattle.turn - 1) % alive.length];
    var baseAtk = Number(attacker.atk) || 65;
    var partyScale = Math.max(1, Math.min(3.2, alive.length * 0.55));
    var dmg = Math.max(25, Math.round((baseAtk * 0.75 + Math.random() * 24) * partyScale));

    mobBattle.hp = Math.max(0, mobBattle.hp - dmg);
    if (typeof SoundFX !== 'undefined' && SoundFX.attack) {
      try { SoundFX.attack(); } catch (e) {}
    }

    appendBattleLog('＊ ' + (attacker.name || 'パーティー') + 'の こうげき！ ' + mobBattle.mobName + 'に ' + dmg + ' のダメージ！', 'text-cyan-200');
    updateMobVisual();

    if (mobBattle.hp <= 0) {
      clearMobTimers();
      mobBattle.active = false;
      if (typeof SoundFX !== 'undefined' && SoundFX.confirm) {
        try { SoundFX.confirm(); } catch (e) {}
      }
      appendBattleLog('★ ' + mobBattle.mobName + 'を たおした！', 'text-yellow-300 font-bold');

      mobBattle.battleTimer = setTimeout(function () {
        removeMobVisual();
        setBossWrapsHidden(false);
        var cb = mobBattle.onCleared;
        mobBattle.onCleared = null;
        if (typeof cb === 'function') {
          cb();
        } else if (typeof goToPhase === 'function') {
          goToPhase('field');
        }
      }, 900);
      return;
    }

    mobBattle.battleTimer = setTimeout(function () {
      if (!mobBattle.active) return;
      var target = alive[Math.floor(Math.random() * alive.length)];
      var enemyDmg = Math.max(8, Math.round(mobBattle.atk * (0.65 + Math.random() * 0.35)));
      if (typeof target.hp === 'number') {
        target.hp = Math.max(1, target.hp - enemyDmg);
      }
      renderBattlePartyStatus();

      if (typeof SoundFX !== 'undefined' && SoundFX.damageTaken) {
        try { SoundFX.damageTaken(); } catch (e) {}
      }
      appendBattleLog('＊ ' + mobBattle.mobName + 'の こうげき！ ' + (target.name || 'なかま') + 'は ' + enemyDmg + ' のダメージ！', 'text-rose-300');

      mobBattle.turn++;
      mobBattle.battleTimer = setTimeout(runMobAutoTurn, 800);
    }, 700);
  }

  // 魔王戦オートターン（完了後は phase4 へ遷移）
  function runBossAutoTurn() {
    if (!bossBattle.active) return;

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第' + bossBattle.turn + 'ターン（魔王城決戦）';
    }

    renderBattlePartyStatus();

    var party = getPartyList();
    var attacker = party[(bossBattle.turn - 1) % party.length];
    var baseAtk = Number(attacker.atk) || 75;
    var dmg = Math.max(120, Math.round(baseAtk * 2.6 + Math.random() * 140));

    if (typeof attacker.damageDealt === 'number') attacker.damageDealt += dmg;
    if (typeof attacker.goldEarned === 'number') attacker.goldEarned += dmg * 3;
    if (Math.random() < 0.25 && typeof attacker.critCount === 'number') attacker.critCount++;

    bossBattle.hp = Math.max(0, bossBattle.hp - dmg);
    if (typeof state !== 'undefined' && state.battle) {
      state.battle.turn = bossBattle.turn;
      state.battle.bossHp = bossBattle.hp;
      state.battle.queenHp = 0;
    }

    if (typeof SoundFX !== 'undefined' && SoundFX.attack) {
      try { SoundFX.attack(); } catch (e) {}
    }

    appendBattleLog(
      '＊ ' + (attacker.name || 'パーティー') + 'の 必殺攻撃！ 魔王ウインビー＆魔女王ウインクに ' + dmg + ' のダメージ！（残HP: ' + bossBattle.hp + '）',
      'text-yellow-200'
    );

    if (bossBattle.hp <= 0 || bossBattle.turn >= 8) {
      clearBossTimer();
      bossBattle.active = false;
      if (typeof state !== 'undefined' && state.battle) {
        state.battle.turn = bossBattle.turn;
        state.battle.bossHp = 0;
        state.battle.queenHp = 0;
        state.battle.finished = true;
      }

      if (typeof SoundFX !== 'undefined' && SoundFX.victory) {
        try { SoundFX.victory(); } catch (e) {}
      }
      appendBattleLog('★ 魔王ウインビーと 魔女王ウインクを うちたおした！', 'text-yellow-300 font-bold');

      bossBattle.timerId = setTimeout(function () {
        if (typeof renderPhase4 === 'function') {
          try { renderPhase4(); } catch (e) {}
        }
        if (typeof goToPhase === 'function') {
          goToPhase(4);
        } else {
          var p3 = document.getElementById('phase3');
          var p4 = document.getElementById('phase4');
          if (p3) p3.classList.add('hidden');
          if (p4) p4.classList.remove('hidden');
        }
      }, 1100);
      return;
    }

    bossBattle.turn++;
    bossBattle.timerId = setTimeout(runBossAutoTurn, 750);
  }

  window.initMobBattleInPhase3 = function (mobTemplate, onCleared) {
    clearMobTimers();
    clearBossTimer();
    bossBattle.active = false;
    removeMobVisual();

    var tpl = mobTemplate || {};
    mobBattle.active = true;
    mobBattle.mobId = tpl.id || 'bat';
    mobBattle.mobName = tpl.name || 'フライングこうもり';
    mobBattle.maxHp = Number(tpl.hp) || 260;
    mobBattle.hp = mobBattle.maxHp;
    mobBattle.atk = Number(tpl.atk) || 24;
    mobBattle.frameIdx = 0;
    mobBattle.turn = 1;
    mobBattle.onCleared = onCleared;

    setBossWrapsHidden(true);
    renderBattlePartyStatus();

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      logEl.innerHTML = '<div class="text-yellow-300 font-bold">＊ ' + mobBattle.mobName + 'が あらわれた！</div>';
    }

    updateMobVisual();
    mobBattle.animTimer = setInterval(updateMobVisual, 190);
    mobBattle.battleTimer = setTimeout(runMobAutoTurn, 650);
  };

  window.initBattle = function () {
    clearMobTimers();
    clearBossTimer();
    mobBattle.active = false;
    removeMobVisual();
    setBossWrapsHidden(false);
    renderBattlePartyStatus();

    var party = getPartyList();
    var totalPower = party.reduce(function (sum, p) {
      return sum + (Number(p.atk) || 65);
    }, 0);

    bossBattle.active = true;
    bossBattle.maxHp = Math.max(1200, totalPower * 3);
    bossBattle.hp = bossBattle.maxHp;
    bossBattle.turn = 1;

    if (typeof state !== 'undefined' && state.battle) {
      state.battle.turn = 1;
      state.battle.bossMaxHp = bossBattle.maxHp;
      state.battle.bossHp = bossBattle.maxHp;
      state.battle.queenHp = bossBattle.maxHp;
      state.battle.finished = false;
    }

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第1ターン（魔王城決戦）';
    }

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      logEl.innerHTML = '<div class="text-yellow-300 font-bold">＊ 魔王ウインビーと 魔女王ウインクが たちふさがった！</div>';
    }

    bossBattle.timerId = setTimeout(runBossAutoTurn, 750);
  };
})();
