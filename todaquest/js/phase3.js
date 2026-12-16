// ============================================================================
// Phase 3: 雑魚・中ボス戦（4コマPNGモーション）＆ 魔王戦 オート進行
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

  var bossState = {
    active: false,
    hp: 2400,
    maxHp: 2400,
    turn: 1,
    stepTimer: null
  };

  function clearAllTimers() {
    if (mobState.animTimer) {
      clearInterval(mobState.animTimer);
      mobState.animTimer = null;
    }
    if (mobState.stepTimer) {
      clearTimeout(mobState.stepTimer);
      mobState.stepTimer = null;
    }
    if (bossState.stepTimer) {
      clearTimeout(bossState.stepTimer);
      bossState.stepTimer = null;
    }
  }

  function setBossSpritesVisible(visible) {
    var bossWrap = document.getElementById('bossSpriteWrap');
    var queenWrap = document.getElementById('queenSpriteWrap');
    if (bossWrap) bossWrap.classList.toggle('hidden', !visible);
    if (queenWrap) queenWrap.classList.toggle('hidden', !visible);
  }

  function appendLog(text, colorClass) {
    var logEl = document.getElementById('battleLog');
    if (!logEl) return;
    var div = document.createElement('div');
    div.className = colorClass || 'text-slate-100';
    div.textContent = text;
    logEl.appendChild(div);
    while (logEl.children.length > 8) {
      logEl.removeChild(logEl.firstChild);
    }
    logEl.scrollTop = logEl.scrollHeight;
  }

  function getPartyList() {
    if (typeof state !== 'undefined' && Array.isArray(state.party) && state.party.length > 0) {
      return state.party;
    }
    return [
      { name: '1号艇', atk: 75, hp: 450, maxHp: 450, mp: 80, maxMp: 80, goldEarned: 0, damageDealt: 0, critCount: 0, teiban: 1, jobShort: 'ゆうしゃ', gender: 'M' }
    ];
  }

  function renderBattlePartyStatus() {
    var bar = document.getElementById('battlePartyBar');
    if (!bar) return;

    var party = getPartyList();
    bar.innerHTML = party.map(function (p) {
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

  function finishMobBattle() {
    var cb = mobState.onCleared;
    mobState.onCleared = null;
    hideMobStage();
    if (typeof cb === 'function') {
      cb();
    } else if (typeof goToPhase === 'function') {
      goToPhase('field');
    }
  }

  function runMobTurn() {
    if (!mobState.active) return;

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第' + mobState.turn + 'ターン（' + mobState.mobName + '戦）';
    }

    renderBattlePartyStatus();

    var party = getPartyList();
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
    appendLog('＊ ' + (attacker.name || 'パーティー') + 'の こうげき！ ' + mobState.mobName + 'に ' + dmg + ' のダメージ！', 'text-cyan-200');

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
      appendLog('★ ' + mobState.mobName + 'を たおした！', 'text-yellow-300 font-bold');

      mobState.stepTimer = setTimeout(finishMobBattle, 850);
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
      appendLog('＊ ' + mobState.mobName + 'の こうげき！ ' + (target.name || 'なかま') + 'は ' + enemyDmg + ' のダメージ！', 'text-rose-300');

      mobState.turn++;
      mobState.stepTimer = setTimeout(runMobTurn, 750);
    }, 650);
  }

  function runBossTurn() {
    if (!bossState.active) return;

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第' + bossState.turn + 'ターン（魔王城決戦）';
    }

    renderBattlePartyStatus();

    var party = getPartyList();
    var attacker = party[(bossState.turn - 1) % party.length];
    var baseAtk = Number(attacker.atk) || 75;
    var dmg = Math.max(150, Math.round(baseAtk * 2.8 + Math.random() * 140));

    if (typeof attacker.damageDealt === 'number') attacker.damageDealt += dmg;
    if (typeof attacker.goldEarned === 'number') attacker.goldEarned += dmg * 3;
    if (Math.random() < 0.25 && typeof attacker.critCount === 'number') attacker.critCount++;

    bossState.hp = Math.max(0, bossState.hp - dmg);
    if (typeof state !== 'undefined' && state.battle) {
      state.battle.turn = bossState.turn;
      state.battle.bossHp = bossState.hp;
      state.battle.queenHp = 0;
    }

    if (typeof SoundFX !== 'undefined' && SoundFX.attack) {
      try { SoundFX.attack(); } catch (e) {}
    }
    appendLog('＊ ' + (attacker.name || 'パーティー') + 'の こうげき！ 魔王ウインビー＆魔女王ウインクに ' + dmg + ' のダメージ！', 'text-yellow-200');

    if (bossState.hp <= 0 || bossState.turn >= 8) {
      bossState.active = false;
      if (bossState.stepTimer) {
        clearTimeout(bossState.stepTimer);
        bossState.stepTimer = null;
      }
      if (typeof state !== 'undefined' && state.battle) {
        state.battle.turn = bossState.turn;
        state.battle.bossHp = 0;
        state.battle.queenHp = 0;
        state.battle.finished = true;
      }
      if (typeof SoundFX !== 'undefined' && SoundFX.victory) {
        try { SoundFX.victory(); } catch (e) {}
      }
      appendLog('★ 魔王ウインビーと 魔女王ウインクを うちたおした！', 'text-yellow-300 font-bold');

      bossState.stepTimer = setTimeout(function () {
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
      }, 1000);
      return;
    }

    bossState.turn++;
    bossState.stepTimer = setTimeout(runBossTurn, 700);
  }

  window.initMobBattleInPhase3 = function (mobTemplate, onCleared) {
    clearAllTimers();
    bossState.active = false;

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
    renderBattlePartyStatus();

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      logEl.innerHTML = '<div class="text-yellow-300">＊ ' + mobState.mobName + 'が あらわれた！</div>';
    }

    mobState.animTimer = setInterval(renderMobFrame, 190);
    mobState.stepTimer = setTimeout(runMobTurn, 600);
  };

  window.initBattle = function () {
    clearAllTimers();
    mobState.active = false;
    hideMobStage();
    renderBattlePartyStatus();

    var party = getPartyList();
    var totalAtk = party.reduce(function (sum, p) {
      return sum + (Number(p.atk) || 75);
    }, 0);

    bossState.active = true;
    bossState.maxHp = Math.max(1400, totalAtk * 3);
    bossState.hp = bossState.maxHp;
    bossState.turn = 1;

    if (typeof state !== 'undefined' && state.battle) {
      state.battle.turn = 1;
      state.battle.bossMaxHp = bossState.maxHp;
      state.battle.bossHp = bossState.maxHp;
      state.battle.queenHp = bossState.maxHp;
      state.battle.finished = false;
    }

    var titleEl = document.getElementById('battleTurnTitle');
    if (titleEl) {
      titleEl.textContent = '第1ターン（魔王城決戦）';
    }

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      logEl.innerHTML = '<div class="text-yellow-300">＊ 魔王ウインビーと 魔女王ウインクが あらわれた！</div>';
    }

    bossState.stepTimer = setTimeout(runBossTurn, 650);
  };
})();
