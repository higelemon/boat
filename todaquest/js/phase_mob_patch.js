// ============================================================================
// Phase 3 雑魚・中ボス戦 4コマアニメーション＆オート進行パッチ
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

  function updateMobVisual() {
    if (!mobBattle.active) return;
    var stage = getStageBox();
    if (!stage) return;

    setBossWrapsHidden(true);

    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap) mobWrap.classList.remove('hidden');

    var frames = MOB_FRAMES[mobBattle.mobId] || MOB_FRAMES.bat;
    var src = frames[mobBattle.frameIdx % frames.length];
    var hpPct = Math.max(0, Math.min(100, Math.round((mobBattle.hp / mobBattle.maxHp) * 100)));

    var view = document.getElementById('mobPatchStageView');
    if (!view) {
      view = document.createElement('div');
      view.id = 'mobPatchStageView';
      view.className = 'relative z-20 flex flex-col items-center justify-center w-full py-2 select-none pointer-events-none';
      stage.appendChild(view);
    }

    view.innerHTML =
      '<div class="mb-1.5 px-3 py-1 rounded bg-slate-950/90 border border-slate-500 text-center min-w-[170px]">' +
        '<div class="text-xs sm:text-sm font-bold text-yellow-300">' + mobBattle.mobName + '</div>' +
        '<div class="w-36 sm:w-44 h-2 bg-slate-800 rounded overflow-hidden mx-auto mt-1 border border-slate-600">' +
          '<div class="h-full bg-emerald-400 transition-all duration-150" style="width:' + hpPct + '%"></div>' +
        '</div>' +
        '<div class="text-[10px] font-mono text-slate-300 mt-0.5">HP ' + Math.max(0, mobBattle.hp) + ' / ' + mobBattle.maxHp + '</div>' +
      '</div>' +
      '<img src="' + src + '" alt="' + mobBattle.mobName + '" ' +
      'class="w-32 h-32 sm:w-44 sm:h-44 object-contain" ' +
      'style="image-rendering:pixelated;filter:drop-shadow(0 8px 12px rgba(0,0,0,0.8));">';

    mobBattle.frameIdx = (mobBattle.frameIdx + 1) % frames.length;
  }

  function removeMobVisual() {
    var view = document.getElementById('mobPatchStageView');
    if (view && view.parentElement) {
      view.parentElement.removeChild(view);
    }
  }

  function runMobAutoTurn() {
    if (!mobBattle.active) return;

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第' + mobBattle.turn + 'ターン（' + mobBattle.mobName + '戦）';
    }

    var party = (typeof state !== 'undefined' && Array.isArray(state.party) && state.party.length > 0)
      ? state.party
      : [{ name: '1号艇', atk: 65, hp: 400, maxHp: 400 }];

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
      }, 950);
      return;
    }

    mobBattle.battleTimer = setTimeout(function () {
      if (!mobBattle.active) return;
      var target = alive[Math.floor(Math.random() * alive.length)];
      var enemyDmg = Math.max(8, Math.round(mobBattle.atk * (0.65 + Math.random() * 0.35)));
      if (typeof target.hp === 'number') {
        target.hp = Math.max(1, target.hp - enemyDmg);
      }
      if (typeof SoundFX !== 'undefined' && SoundFX.damageTaken) {
        try { SoundFX.damageTaken(); } catch (e) {}
      }
      appendBattleLog('＊ ' + mobBattle.mobName + 'の こうげき！ ' + (target.name || 'なかま') + 'は ' + enemyDmg + ' のダメージ！', 'text-rose-300');

      mobBattle.turn++;
      mobBattle.battleTimer = setTimeout(runMobAutoTurn, 850);
    }, 750);
  }

  window.initMobBattleInPhase3 = function (mobTemplate, onCleared) {
    clearMobTimers();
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

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      logEl.innerHTML = '<div class="text-yellow-300 font-bold">＊ ' + mobBattle.mobName + 'が あらわれた！</div>';
    }

    updateMobVisual();
    mobBattle.animTimer = setInterval(updateMobVisual, 190);
    mobBattle.battleTimer = setTimeout(runMobAutoTurn, 650);
  };

  var origInitBattle = window.initBattle;
  window.initBattle = function () {
    clearMobTimers();
    mobBattle.active = false;
    removeMobVisual();
    setBossWrapsHidden(false);
    if (typeof origInitBattle === 'function') {
      return origInitBattle.apply(this, arguments);
    }
  };
})();
