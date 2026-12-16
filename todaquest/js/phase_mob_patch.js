// ============================================================================
// Phase 3 雑魚・中ボス戦 4コマPNGモーション＆雑魚戦オート進行パッチ
// ※魔王戦（initBattle）および元の戦闘ロジックには手を加えません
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

  function clearMobTimers() {
    if (mobState.animTimer) {
      clearInterval(mobState.animTimer);
      mobState.animTimer = null;
    }
    if (mobState.stepTimer) {
      clearTimeout(mobState.stepTimer);
      mobState.stepTimer = null;
    }
  }

  function appendMobLog(text, colorClass) {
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

  function renderBattlePartyStatus() {
    var bar = document.getElementById('battlePartyBar');
    if (!bar || typeof state === 'undefined' || !Array.isArray(state.party) || state.party.length === 0) {
      return;
    }

    bar.innerHTML = state.party.map(function (p) {
      var hp = (typeof p.hp === 'number') ? p.hp : (p.maxHp || 350);
      var maxHp = Math.max(1, p.maxHp || hp || 350);
      var mp = (typeof p.mp === 'number') ? p.mp : (p.maxMp || 80);
      var maxMp = Math.max(1, p.maxMp || mp || 80);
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
          '<div class="mt-1 flex items-center justify-between gap-2 text-[10px] font-mono">' +
            '<span class="text-emerald-300">HP ' + Math.max(0, hp) + '/' + maxHp + '</span>' +
            '<span class="text-cyan-300">MP ' + Math.max(0, mp) + '/' + maxMp + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function updateMobFrame() {
    if (!mobState.active) return;
    var stage = getStageBox();
    if (!stage) return;

    setBossWrapsHidden(true);

    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap) mobWrap.classList.remove('hidden');

    var frames = MOB_FRAMES[mobState.mobId] || MOB_FRAMES.bat;
    var src = frames[mobState.frameIdx % frames.length];

    var view = document.getElementById('mobPatchStageView');
    if (!view) {
      view = document.createElement('div');
      view.id = 'mobPatchStageView';
      view.className = 'relative z-20 flex flex-col items-center justify-center shrink-0 select-none pointer-events-none';
      stage.appendChild(view);
    }

    view.innerHTML =
      '<div class="relative w-36 h-36 sm:w-60 sm:h-60 flex items-center justify-center">' +
        '<img src="' + src + '" alt="' + mobState.mobName + '" ' +
        'class="w-full h-full object-contain select-none pointer-events-none" ' +
        'style="image-rendering:pixelated;">' +
      '</div>' +
      '<span class="text-xs sm:text-sm font-bold text-yellow-300 mt-0.5">' + mobState.mobName + '</span>';

    mobState.frameIdx = (mobState.frameIdx + 1) % frames.length;
  }

  function removeMobView() {
    var view = document.getElementById('mobPatchStageView');
    if (view && view.parentElement) {
      view.parentElement.removeChild(view);
    }
  }

  function runMobTurn() {
    if (!mobState.active) return;

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第' + mobState.turn + 'ターン（' + mobState.mobName + '戦）';
    }

    var party = (typeof state !== 'undefined' && Array.isArray(state.party) && state.party.length > 0)
      ? state.party
      : [{ name: '1号艇', atk: 70, hp: 400, maxHp: 400 }];

    var alive = party.filter(function (p) { return (p.hp == null ? 1 : p.hp) > 0; });
    if (alive.length === 0) alive = party;

    var attacker = alive[(mobState.turn - 1) % alive.length];
    var baseAtk = Number(attacker.atk) || 70;
    var partyScale = Math.max(1, Math.min(3.2, alive.length * 0.55));
    var dmg = Math.max(30, Math.round((baseAtk * 0.8 + Math.random() * 25) * partyScale));

    mobState.hp = Math.max(0, mobState.hp - dmg);
    if (typeof SoundFX !== 'undefined' && SoundFX.attack) {
      try { SoundFX.attack(); } catch (e) {}
    }
    appendMobLog('＊ ' + (attacker.name || 'パーティー') + 'の こうげき！ ' + mobState.mobName + 'に ' + dmg + ' のダメージ！', 'text-cyan-200');

    if (mobState.hp <= 0) {
      clearMobTimers();
      mobState.active = false;
      if (typeof SoundFX !== 'undefined' && SoundFX.confirm) {
        try { SoundFX.confirm(); } catch (e) {}
      }
      appendMobLog('★ ' + mobState.mobName + 'を たおした！', 'text-yellow-300 font-bold');

      mobState.stepTimer = setTimeout(function () {
        removeMobView();
        setBossWrapsHidden(false);
        var cb = mobState.onCleared;
        mobState.onCleared = null;
        if (typeof cb === 'function') {
          cb();
        } else if (typeof goToPhase === 'function') {
          goToPhase('field');
        }
      }, 900);
      return;
    }

    mobState.stepTimer = setTimeout(function () {
      if (!mobState.active) return;
      var target = alive[Math.floor(Math.random() * alive.length)];
      var enemyDmg = Math.max(8, Math.round(mobState.atk * (0.65 + Math.random() * 0.35)));
      if (typeof target.hp === 'number') {
        target.hp = Math.max(1, target.hp - enemyDmg);
      }
      renderBattlePartyStatus();

      if (typeof SoundFX !== 'undefined' && SoundFX.damageTaken) {
        try { SoundFX.damageTaken(); } catch (e) {}
      }
      appendMobLog('＊ ' + mobState.mobName + 'の こうげき！ ' + (target.name || 'なかま') + 'は ' + enemyDmg + ' のダメージ！', 'text-rose-300');

      mobState.turn++;
      mobState.stepTimer = setTimeout(runMobTurn, 800);
    }, 700);
  }

  var origInitMobBattle = window.initMobBattleInPhase3;
  window.initMobBattleInPhase3 = function (mobTemplate, onCleared) {
    clearMobTimers();
    removeMobView();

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

    setBossWrapsHidden(true);
    renderBattlePartyStatus();

    if (typeof origInitMobBattle === 'function') {
      try {
        origInitMobBattle(tpl, function () {
          clearMobTimers();
          mobState.active = false;
          removeMobView();
          setBossWrapsHidden(false);
          if (typeof onCleared === 'function') onCleared();
        });
      } catch (e) {}
    }

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      logEl.innerHTML = '<div class="text-yellow-300 font-bold">＊ ' + mobState.mobName + 'が あらわれた！</div>';
    }

    updateMobFrame();
    mobState.animTimer = setInterval(updateMobFrame, 190);
    mobState.stepTimer = setTimeout(runMobTurn, 650);
  };

  var origInitBattle = window.initBattle;
  window.initBattle = function () {
    clearMobTimers();
    mobState.active = false;
    removeMobView();
    setBossWrapsHidden(false);
    renderBattlePartyStatus();
    if (typeof origInitBattle === 'function') {
      return origInitBattle.apply(this, arguments);
    }
  };
})();
