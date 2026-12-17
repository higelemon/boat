// ============================================================================
// Phase 3: バトルシステム（魔王戦 ＆ 道中雑魚戦 共通・4コマPNGモーション対応）
// ============================================================================
var MOB_PNG_MAP = {
  bat:   ['pic/bat_1.png',   'pic/bat_2.png',   'pic/bat_3.png',   'pic/bat_4.png'],
  slime: ['pic/slime_1.png', 'pic/slime_2.png', 'pic/slime_3.png', 'pic/slime_4.png'],
  golem: ['pic/golem_1.png', 'pic/golem_2.png', 'pic/golem_3.png', 'pic/golem_4.png']
};

var battleSpriteAnimTimer = null;
var battleSpriteFrame = 0;
var battleFinishTimer = null;
var needsNewGameReset = false;

function resetPartyForNewGame() {
  if (typeof state === 'undefined') return;
  if (state.party.length === 0 && typeof buildPartyStats === 'function') {
    buildPartyStats();
  } else {
    state.party.forEach(function(p) {
      if (p.isAbsent) {
        p.hp = 0;
        p.mp = 0;
      } else {
        p.hp = p.maxHp;
        p.mp = p.maxMp;
      }
      p.damageDealt = 0;
      p.goldEarned = 0;
      p.critCount = 0;
      p.spellCount = 0;
      p.koPenaltyApplied = false;
    });
  }
  needsNewGameReset = false;
}

function startBattleSpriteAnim() {
  stopBattleSpriteAnim();
  battleSpriteFrame = 0;
  updateBattleSpriteFrames();
  battleSpriteAnimTimer = setInterval(function() {
    battleSpriteFrame = (battleSpriteFrame + 1) % 4;
    updateBattleSpriteFrames();
  }, 200);
}

function stopBattleSpriteAnim() {
  if (battleSpriteAnimTimer) {
    clearInterval(battleSpriteAnimTimer);
    battleSpriteAnimTimer = null;
  }
}

function updateBattleSpriteFrames() {
  var b = state.battle;
  if (!b) return;

  if (b.mode === 'mob') {
    if (b.bossHp > 0) {
      var mobFrames = document.querySelectorAll('#mobStageWrap .mob-frame');
      for (var i = 0; i < mobFrames.length; i++) {
        mobFrames[i].classList.toggle('hidden', i !== battleSpriteFrame);
      }
    }
  } else {
    if (b.bossHp > 0) {
      var winbeeFrames = document.querySelectorAll('#maouWinbySvg .winbee-frame');
      for (var j = 0; j < winbeeFrames.length; j++) {
        winbeeFrames[j].classList.toggle('hidden', j !== battleSpriteFrame);
      }
    }
    if (b.queenHp > 0) {
      var winkFrames = document.querySelectorAll('#majooWinkSvg .wink-frame');
      for (var k = 0; k < winkFrames.length; k++) {
        winkFrames[k].classList.toggle('hidden', k !== battleSpriteFrame);
      }
    }
  }
}

function computeBattleSeed() {
  var str = String(state.raceTitle || '');
  for (var i = 0; i < state.party.length; i++) {
    var p = state.party[i];
    str += '|' + p.teiban + ':' + p.name + ':' + (p.isAbsent ? 'ABS' : 'OK') + ':' + p.maxHp + ':' + p.maxMp + ':' + p.atk + ':' + p.spd + ':' + p.dex + ':' + p.int + ':' + p.luk;
  }
  var h = 2166136261 >>> 0;
  for (var j = 0; j < str.length; j++) {
    h ^= str.charCodeAt(j);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 123456789;
}

function nextBattleRng() {
  var t = (state.battle.rngState += 0x6D2B79F5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

clearBattleFinishTimer();
  if (state.battle.mode === 'mob') {
    playDQVictoryJingle(false); // ← 雑魚戦の勝利ジングル
    var cb = state.battle.onMobWin;
    state.battle.onMobWin = null;
    battleFinishTimer = setTimeout(function() {
      if (typeof cb === 'function') {
        cb();
      } else if (typeof goToPhase === 'function') {
        goToPhase('field');
      }
    }, 1200); // ジングルが綺麗に鳴り終わるよう少し調整
  } else {
    playDQVictoryJingle(true);  // ← 魔王戦の勝利ジングル
    battleFinishTimer = setTimeout(function() {
      if (typeof renderPhase4 === 'function') renderPhase4();
      if (typeof goToPhase === 'function') goToPhase(4);
    }, 1600);
  }

function initBattle() {
  stopAutoBattle();
  clearBattleFinishTimer();
  stopBattleSpriteAnim();

  if (state.party.length === 0 && typeof buildPartyStats === 'function') {
    buildPartyStats();
  } else if (needsNewGameReset) {
    resetPartyForNewGame();
  }

  var sumPower = 0;
  for (var i = 0; i < state.party.length; i++) {
    if (!state.party[i].isAbsent) sumPower += state.party[i].totalPower;
  }
  var totalEnemyHp = Math.max(1200, Math.round(sumPower * 2.15));
  var bossMaxHp = Math.round(totalEnemyHp * 0.53);
  var queenMaxHp = Math.max(800, totalEnemyHp - bossMaxHp);

  state.battle = {
    mode: 'boss',
    mobTemplate: null,
    onMobWin: null,
    turn: 1,
    maxTurns: 12,
    bossMaxHp: bossMaxHp,
    bossHp: bossMaxHp,
    queenMaxHp: queenMaxHp,
    queenHp: queenMaxHp,
    bossForm: 1,
    bossAwakened: false,
    bossFinalForm: false,
    queenAwakened: false,
    lastActorTeiban: null,
    lastHitEnemy: null,
    popups: [],
    queue: [],
    finished: false,
    autoTimer: null,
    speedMode: (state.battle && state.battle.speedMode) || 2,
    rngState: computeBattleSeed()
  };

  if ($('#bossSpriteWrap')) $('#bossSpriteWrap').classList.remove('hidden');
  if ($('#queenSpriteWrap')) $('#queenSpriteWrap').classList.remove('hidden');
  if ($('#mobStageWrap')) $('#mobStageWrap').classList.add('hidden');
  if ($('#raceStageIndicator')) $('#raceStageIndicator').classList.remove('hidden');

  resetBossVisualForm();
  if ($('#toPhase4Btn')) {
    $('#toPhase4Btn').disabled = true;
    $('#toPhase4Btn').classList.remove('animate-pulse');
    $('#toPhase4Btn').innerHTML = '<span>★</span> けっか';
  }
  if ($('#autoBattleBtn')) {
    $('#autoBattleBtn').disabled = false;
    $('#autoBattleBtn').innerHTML = '<span class="cursor-blink">▶</span> オート';
  }
  if ($('#stepBattleBtn')) $('#stepBattleBtn').disabled = false;
  if ($('#turnStepBtn')) $('#turnStepBtn').disabled = false;

  if ($('#battleLog')) $('#battleLog').innerHTML = '';
  addBattleLog('魔王ウインビーと魔女王ウインクがあらわれた！', 'text-red-400 font-bold');

  var absentRacers = state.party.filter(function(p) { return p.isAbsent; });
  if (absentRacers.length > 0) {
    var absentLabels = absentRacers.map(function(p) { return p.teiban + '号艇 ' + p.name; }).join('、');
    addBattleLog('※ ' + absentLabels + ' は欠場のため不参加', 'text-slate-400');
  }

  prepareTurnQueue();
  renderBattleUI();
  startBattleSpriteAnim();
  startAutoBattle();
}

function initMobBattleInPhase3(template, onWinCallback) {
  stopAutoBattle();
  clearBattleFinishTimer();
  stopBattleSpriteAnim();

  if (state.party.length === 0 && typeof buildPartyStats === 'function') {
    buildPartyStats();
  } else if (needsNewGameReset) {
    resetPartyForNewGame();
  }

  var cleared = (typeof fieldState !== 'undefined' && fieldState.clearedEncounters) ? fieldState.clearedEncounters : 0;
  var mobMaxHp = template.hp + cleared * 60;

  state.battle = {
    mode: 'mob',
    mobTemplate: template,
    onMobWin: onWinCallback,
    turn: 1,
    maxTurns: 8,
    bossMaxHp: mobMaxHp,
    bossHp: mobMaxHp,
    queenMaxHp: 0,
    queenHp: 0,
    bossForm: 1,
    bossAwakened: true,
    bossFinalForm: true,
    queenAwakened: true,
    lastActorTeiban: null,
    lastHitEnemy: null,
    popups: [],
    queue: [],
    finished: false,
    autoTimer: null,
    speedMode: 2,
    rngState: (computeBattleSeed() ^ Math.imul((cleared + 1), 2654435761)) >>> 0
  };

  if ($('#bossSpriteWrap')) $('#bossSpriteWrap').classList.add('hidden');
  if ($('#queenSpriteWrap')) $('#queenSpriteWrap').classList.add('hidden');
  if ($('#raceStageIndicator')) $('#raceStageIndicator').classList.add('hidden');

  var mobWrap = $('#mobStageWrap');
  if (mobWrap) {
    var frames = MOB_PNG_MAP[template.id] || MOB_PNG_MAP.bat;
    var imgsHtml = frames.map(function(src, idx) {
      return '<img src="' + esc(src) + '" alt="' + (idx === 0 ? esc(template.name) : '') + '" class="mob-frame ' + (idx === 0 ? '' : 'hidden ') + 'w-full h-full object-contain select-none pointer-events-none" style="image-rendering: pixelated;">';
    }).join('');

    mobWrap.classList.remove('hidden');
    mobWrap.classList.add('flex');
    mobWrap.innerHTML =
      '<div id="mobSpriteBox" class="relative w-36 h-40 sm:w-64 sm:h-64 flex flex-col items-center justify-center shrink-0">' +
        '<div id="mobSpriteVisual" class="relative w-36 h-36 sm:w-60 sm:h-60 flex items-center justify-center">' +
          imgsHtml +
        '</div>' +
        '<span id="mobNameLabel" class="text-xs sm:text-sm font-bold text-yellow-300 mt-0.5">' + esc(template.name) + '</span>' +
      '</div>';
  }

  if ($('#toPhase4Btn')) {
    $('#toPhase4Btn').disabled = true;
    $('#toPhase4Btn').classList.remove('animate-pulse');
    $('#toPhase4Btn').innerHTML = '<span>▶</span> すすむ';
  }
  if ($('#autoBattleBtn')) {
    $('#autoBattleBtn').disabled = false;
    $('#autoBattleBtn').innerHTML = '<span class="cursor-blink">▶</span> オート';
  }
  if ($('#stepBattleBtn')) $('#stepBattleBtn').disabled = false;
  if ($('#turnStepBtn')) $('#turnStepBtn').disabled = false;

  if ($('#battleLog')) $('#battleLog').innerHTML = '';
  addBattleLog('' + template.name + 'があらわれた！', 'text-yellow-300 font-bold');

  prepareTurnQueue();
  renderBattleUI();
  startBattleSpriteAnim();
  startAutoBattle();
}

function resetBossVisualForm() {
  var bWrap = $('#bossSpriteWrap');
  if (bWrap) {
    bWrap.classList.remove('boss-awakened', 'boss-final-form', 'opacity-25', 'grayscale');
  }
  var qWrap = $('#queenSpriteWrap');
  if (qWrap) {
    qWrap.classList.remove('boss-awakened', 'opacity-25', 'grayscale');
  }
  if ($('#bossNameLabel')) {
    $('#bossNameLabel').textContent = '魔王ウインビー';
    $('#bossNameLabel').className = 'text-xs sm:text-sm font-bold text-yellow-300 mt-0.5';
  }
  if ($('#queenNameLabel')) {
    $('#queenNameLabel').textContent = '魔女王ウインク';
    $('#queenNameLabel').className = 'text-xs sm:text-sm font-bold text-pink-300 mt-0.5';
  }
  if ($('#bossAwakenedWings')) $('#bossAwakenedWings').classList.add('hidden');
  if ($('#bossFinalHalo')) $('#bossFinalHalo').classList.add('hidden');
  if ($('#queenAwakenedWings')) $('#queenAwakenedWings').classList.add('hidden');
  if ($('#bossCloakOuter')) $('#bossCloakOuter').setAttribute('fill', '#4c1d95');
  if ($('#bossCloakInner')) $('#bossCloakInner').setAttribute('fill', '#7f1d1d');
  if ($('#bossFaceBase')) $('#bossFaceBase').setAttribute('fill', '#92400e');
  if ($('#bossFaceSide')) $('#bossFaceSide').setAttribute('fill', '#92400e');
  if ($('#bossFaceInner')) $('#bossFaceInner').setAttribute('fill', '#b45309');
  if ($('#queenCloakOuter')) $('#queenCloakOuter').setAttribute('fill', '#831843');
  if ($('#queenCloakInner')) $('#queenCloakInner').setAttribute('fill', '#be185d');
}

function awakenBossForm() {
  if (state.battle.bossAwakened || state.battle.bossHp <= 0) return;
  state.battle.bossAwakened = true;
  state.battle.bossForm = 2;
  if ($('#bossSpriteWrap')) $('#bossSpriteWrap').classList.add('boss-awakened');
  if ($('#bossNameLabel')) {
    $('#bossNameLabel').textContent = 'しん・ウインビー';
    $('#bossNameLabel').className = 'text-xs sm:text-sm font-bold text-orange-400 mt-0.5';
  }
  if ($('#bossAwakenedWings')) $('#bossAwakenedWings').classList.remove('hidden');
  if ($('#bossCloakOuter')) $('#bossCloakOuter').setAttribute('fill', '#991b1b');
  if ($('#bossCloakInner')) $('#bossCloakInner').setAttribute('fill', '#1e1b4b');
  addBattleLog('魔王ウインビーが しん・ウインビーへ覚醒！', 'text-yellow-300 font-bold');
}

function awakenBossFinalForm() {
  if (state.battle.bossFinalForm || state.battle.bossHp <= 0) return;
  if (!state.battle.bossAwakened) {
    state.battle.bossAwakened = true;
    if ($('#bossAwakenedWings')) $('#bossAwakenedWings').classList.remove('hidden');
  }
  state.battle.bossFinalForm = true;
  state.battle.bossForm = 3;
  var bWrap = $('#bossSpriteWrap');
  if (bWrap) {
    bWrap.classList.remove('boss-awakened');
    bWrap.classList.add('boss-final-form');
  }
  if ($('#bossNameLabel')) {
    $('#bossNameLabel').textContent = '覇王・究極ウインビー';
    $('#bossNameLabel').className = 'text-xs sm:text-sm font-bold text-cyan-300 mt-0.5';
  }
  if ($('#bossFinalHalo')) $('#bossFinalHalo').classList.remove('hidden');
  if ($('#bossCloakOuter')) $('#bossCloakOuter').setAttribute('fill', '#eab308');
  if ($('#bossCloakInner')) $('#bossCloakInner').setAttribute('fill', '#0284c7');
  if ($('#bossFaceBase')) $('#bossFaceBase').setAttribute('fill', '#1e3a8a');
  if ($('#bossFaceSide')) $('#bossFaceSide').setAttribute('fill', '#1e3a8a');
  if ($('#bossFaceInner')) $('#bossFaceInner').setAttribute('fill', '#0284c7');
  SoundFX.crit();
  addBattleLog('ウインビーが覇王・究極ウインビーへ超覚醒！！', 'text-cyan-300 font-bold');
}

function awakenQueenForm() {
  if (state.battle.queenAwakened || state.battle.queenHp <= 0) return;
  state.battle.queenAwakened = true;
  if ($('#queenSpriteWrap')) $('#queenSpriteWrap').classList.add('boss-awakened');
  if ($('#queenNameLabel')) {
    $('#queenNameLabel').textContent = 'しん・ウインク';
    $('#queenNameLabel').className = 'text-xs sm:text-sm font-bold text-rose-400 mt-0.5';
  }
  if ($('#queenAwakenedWings')) $('#queenAwakenedWings').classList.remove('hidden');
  if ($('#queenCloakOuter')) $('#queenCloakOuter').setAttribute('fill', '#701a75');
  if ($('#queenCloakInner')) $('#queenCloakInner').setAttribute('fill', '#3b0764');
  addBattleLog('魔女王ウインクがしん・ウインクへ覚醒！', 'text-pink-300 font-bold');
}

function markEnemyDefeated(which) {
  if (state.battle.mode === 'mob') {
    var mBox = $('#mobSpriteBox');
    if (mBox) {
      mBox.classList.remove('boss-float');
      mBox.classList.add('opacity-25', 'grayscale');
    }
    var mName = state.battle.mobTemplate ? state.battle.mobTemplate.name : '魔物';
    if ($('#mobNameLabel')) {
      $('#mobNameLabel').textContent = mName + ' [撃破]';
      $('#mobNameLabel').className = 'text-xs sm:text-sm font-bold text-slate-500 mt-0.5 line-through';
    }
    addBattleLog('' + mName + ' を たおした！', 'text-yellow-300 font-bold');
    return;
  }

  if (which === 'boss') {
    var bWrap = $('#bossSpriteWrap');
    if (bWrap) {
      bWrap.classList.remove('boss-float', 'boss-awakened', 'boss-final-form');
      bWrap.classList.add('opacity-25', 'grayscale');
    }
    if ($('#bossNameLabel')) {
      $('#bossNameLabel').textContent = '魔王ウインビー [撃破]';
      $('#bossNameLabel').className = 'text-xs sm:text-sm font-bold text-slate-500 mt-0.5 line-through';
    }
    addBattleLog('魔王ウインビーをたおした！', 'text-yellow-300 font-bold');
  } else {
    var qWrap = $('#queenSpriteWrap');
    if (qWrap) {
      qWrap.classList.remove('boss-float', 'boss-awakened');
      qWrap.classList.add('opacity-25', 'grayscale');
    }
    if ($('#queenNameLabel')) {
      $('#queenNameLabel').textContent = '魔女王ウインク [撃破]';
      $('#queenNameLabel').className = 'text-xs sm:text-sm font-bold text-slate-500 mt-0.5 line-through';
    }
    addBattleLog('魔女王ウインクをたおした！', 'text-pink-300 font-bold');
  }
}

function getRaceStageInfo(t) {
  if (t <= 2) return { stage: 1, title: 'ピット離れ・コース取り' };
  if (t <= 4) return { stage: 2, title: 'スリット全速スタート攻防' };
  if (t <= 7) return { stage: 3, title: '第1ターンマーク旋回攻防' };
  if (t <= 10) return { stage: 4, title: 'バックストレッチ〜2M死闘' };
  return { stage: 5, title: '最終周回・ゴール前直線' };
}

function prepareTurnQueue() {
  var t = state.battle.turn;
  var turnTitleEl = $('#battleTurnTitle');

  if (state.battle.mode === 'mob') {
    var mName = state.battle.mobTemplate ? state.battle.mobTemplate.name : '魔物';
    if (turnTitleEl) turnTitleEl.textContent = mName;
  } else {
    var stageInfo = getRaceStageInfo(t);
    if (turnTitleEl) turnTitleEl.textContent = '魔王ウインビー＆魔女王ウインク';
    var pills = $$('.stage-pill');
    for (var i = 0; i < pills.length; i++) {
      var s = Number(pills[i].getAttribute('data-stage'));
      pills[i].className = (s === stageInfo.stage)
        ? 'stage-pill px-1 py-0.5 sm:px-1.5 sm:py-1 rounded border border-yellow-400 bg-yellow-950/60 text-yellow-300 font-bold truncate'
        : 'stage-pill px-1 py-0.5 sm:px-1.5 sm:py-1 rounded border border-slate-700 bg-slate-950 text-slate-400 truncate';
    }
  }

  var aliveRacers = state.party.filter(function(p) { return p.hp > 0 && !p.isAbsent; });
  aliveRacers.sort(function(a, b) {
    return (b.spd + nextBattleRng() * 14) - (a.spd + nextBattleRng() * 14);
  });

  var q = [];
  for (var j = 0; j < aliveRacers.length; j++) q.push({ type: 'racer', teiban: aliveRacers[j].teiban });
  q.push({ type: 'boss' });
  state.battle.queue = q;
}

function startAutoBattle() {
  if (state.battle.finished) return;
  stopAutoBattle();
  var btn = $('#autoBattleBtn');
  if (btn) btn.innerHTML = '<span class="cursor-blink">■</span> ていし';
  state.battle.autoTimer = setInterval(executeNextBattleAction, 1000);
}

function toggleAutoBattle() {
  if (state.battle.finished) return;
  if (state.battle.autoTimer) {
    stopAutoBattle();
  } else {
    startAutoBattle();
  }
}

function stopAutoBattle() {
  if (state.battle && state.battle.autoTimer) {
    clearInterval(state.battle.autoTimer);
    state.battle.autoTimer = null;
  }
  var btn = $('#autoBattleBtn');
  if (btn && (!state.battle || !state.battle.finished)) {
    btn.innerHTML = '<span class="cursor-blink">▶</span> オート';
  }
}

function executeOneFullTurn() {
  if (state.battle.finished) return;
  var currentTurn = state.battle.turn;
  var guard = 0;
  while (!state.battle.finished && state.battle.turn === currentTurn && guard < 20) {
    executeNextBattleAction();
    guard++;
  }
}

function executeNextBattleAction() {
  if (state.battle.finished) return;

  if (!state.battle.queue || state.battle.queue.length === 0) {
    if (state.battle.turn >= state.battle.maxTurns) {
      finishBattle();
      return;
    }
    state.battle.turn++;
    prepareTurnQueue();
  }

  var act = state.battle.queue.shift();
  if (!act) return;

  state.battle.lastActorTeiban = null;
  state.battle.lastHitEnemy = null;
  state.battle.popups = [];

  if (act.type === 'racer') {
    var p = state.party.find(function(x) { return x.teiban === act.teiban; });
    if (p && p.hp > 0 && !p.isAbsent) {
      state.battle.lastActorTeiban = p.teiban;
      performRacerAction(p);
    }
  } else if (act.type === 'boss') {
    performBossAction();
  }

  if (state.battle.mode !== 'mob') {
    if (!state.battle.bossAwakened && state.battle.bossHp > 0 && state.battle.bossHp <= state.battle.bossMaxHp * 0.6) {
      awakenBossForm();
    }
    if (!state.battle.bossFinalForm && state.battle.bossHp > 0 && (state.battle.bossHp <= state.battle.bossMaxHp * 0.28 || state.battle.queenHp <= 0)) {
      awakenBossFinalForm();
    }
    if (!state.battle.queenAwakened && state.battle.queenHp > 0 && state.battle.queenHp <= state.battle.queenMaxHp * 0.5) {
      awakenQueenForm();
    }
  }

  renderBattleUI();

  var anyAlive = state.party.some(function(p) { return p.hp > 0 && !p.isAbsent; });
  var allBossesDead = state.battle.bossHp <= 0 && state.battle.queenHp <= 0;
  if (allBossesDead || !anyAlive || (state.battle.turn >= state.battle.maxTurns && state.battle.queue.length === 0)) {
    finishBattle();
  }
}

function performRacerAction(p) {
  if (!p || p.isAbsent || p.hp <= 0) return;

  var stageInfo = getRaceStageInfo(state.battle.turn);
  var tierScale = p.kyu === 'A1' ? 1.08 : (p.kyu === 'A2' ? 1.04 : 1.00);
  var underdogBoost = (p.kyu === 'B1' || p.kyu === 'B2') ? 1.06 : 1.00;
  var ultCost = p.mpCost + 12;
  var healCost = 28;

  if (p.role === 'magic_heal' && p.mp >= healCost) {
    var fallen = state.party.find(function(x) { return x.hp <= 0 && !x.isAbsent; });
    var injured = state.party.filter(function(x) { return !x.isAbsent && x.hp > 0 && x.hp < x.maxHp * 0.5; });
    var reviveSpell = p.kyu === 'A1' ? 'ゼオリク' : 'ゼオラル';
    var healSpell = (p.kyu === 'B1' || p.kyu === 'B2') ? 'ベホマズー' : 'ベホマロー';
    if (fallen && nextBattleRng() < 0.55) {
      p.mp = Math.max(0, p.mp - healCost);
      p.spellCount++;
      fallen.hp = Math.round(fallen.maxHp * (p.kyu === 'A1' ? 0.85 : 0.55));
      state.battle.popups.push({ targetType: 'racer', teiban: fallen.teiban, value: String(fallen.hp), style: 'heal' });
      SoundFX.spell();
      addBattleLog('▶ ' + p.name + 'は「' + reviveSpell + '」をとなえた！ ' + fallen.name + 'が復活！', 'text-emerald-300 font-bold');
      p.goldEarned += 175;
      return;
    } else if (injured.length >= 2 && nextBattleRng() < 0.45) {
      p.mp = Math.max(0, p.mp - healCost);
      p.spellCount++;
      SoundFX.spell();
      addBattleLog('▶ ' + p.name + 'の「' + healSpell + '」！ パーティの体力が回復した！', 'text-emerald-300');
      for (var i = 0; i < state.party.length; i++) {
        if (!state.party[i].isAbsent && state.party[i].hp > 0) {
          var prevHp = state.party[i].hp;
          state.party[i].hp = Math.min(state.party[i].maxHp, state.party[i].hp + 68);
          var healed = state.party[i].hp - prevHp;
          if (healed > 0) state.battle.popups.push({ targetType: 'racer', teiban: state.party[i].teiban, value: String(healed), style: 'heal' });
        }
      }
      p.goldEarned += 145;
      return;
    }
  }

  var enemyTargets = [];
  if (state.battle.bossHp > 0) {
    var bName = state.battle.mode === 'mob' && state.battle.mobTemplate ? state.battle.mobTemplate.name : 'ウインビー';
    enemyTargets.push({ id: 'boss', name: bName });
  }
  if (state.battle.queenHp > 0) enemyTargets.push({ id: 'queen', name: 'ウインク' });
  if (enemyTargets.length === 0) return;
  var targetEnemy = enemyTargets[Math.floor(nextBattleRng() * enemyTargets.length)];

  var canUseSpell = p.mp >= p.mpCost;
  var canUseUlt = p.mp >= ultCost;
  var isUlt = state.battle.mode !== 'mob' && canUseUlt && (stageInfo.stage === 5 || state.battle.bossAwakened || state.battle.queenAwakened) && nextBattleRng() < 0.48;
  var useSpell = !isUlt && canUseSpell && (nextBattleRng() < (state.battle.mode === 'mob' ? 0.35 : 0.72));

  var baseStatPower = p.atk;
  var critChance = clamp(0.04 + p.luk / 750 + ((p.kyu === 'B1' || p.kyu === 'B2') ? 0.02 : 0), 0.04, 0.22);

  if (p.role === 'phys_heavy') baseStatPower = p.atk * 1.15 + p.dex * 0.35;
  else if (p.role === 'speed_crit') { baseStatPower = p.spd * 1.12 + p.atk * 0.4; critChance = clamp(critChance + 0.07, 0.09, 0.28); }
  else if (p.role === 'tech_combo') baseStatPower = p.dex * 1.14 + p.spd * 0.42;
  else if (p.role === 'magic_heal') baseStatPower = p.int * 1.18 + p.dex * 0.35;
  else if (p.role === 'gamble_wild') { baseStatPower = (p.luk * 1.05 + p.spd * 0.45) * (0.75 + nextBattleRng() * 0.65); critChance = clamp(critChance + 0.06, 0.08, 0.26); }

  var isCrit = nextBattleRng() < critChance;
  var dmg = 0, goldGain = 0;

  if (isUlt) {
    p.mp = Math.max(0, p.mp - ultCost);
    p.spellCount++;
    dmg = Math.round(baseStatPower * 1.52 * tierScale * underdogBoost * (0.92 + nextBattleRng() * 0.24));
    if (isCrit) { p.critCount++; dmg = Math.round(dmg * 1.35); }
    SoundFX.crit();
    addBattleLog('▶ ' + p.name + 'の奥義「' + p.ultName + '」が' + targetEnemy.name + 'に炸裂！！', 'text-yellow-300 font-bold');
    goldGain = Math.round(dmg * 1.35);
  } else if (useSpell) {
    p.mp = Math.max(0, p.mp - p.mpCost);
    p.spellCount++;
    dmg = Math.round(baseStatPower * 1.24 * tierScale * underdogBoost * (0.90 + nextBattleRng() * 0.24));
    if (isCrit) {
      p.critCount++; dmg = Math.round(dmg * 1.42); SoundFX.crit();
      addBattleLog('▶ ' + p.name + 'の「' + p.spellName + '」！ ' + targetEnemy.name + 'に会心の一撃！', 'text-yellow-300 font-bold');
    } else {
      SoundFX.spell();
      addBattleLog('▶ ' + p.name + 'は' + targetEnemy.name + 'へ「' + p.spellName + '」をくりだした！', 'text-cyan-300');
    }
    goldGain = Math.round(dmg * 1.18);
  } else {
    dmg = Math.round(baseStatPower * 0.92 * tierScale * underdogBoost * (0.88 + nextBattleRng() * 0.26));
    if (isCrit) {
      p.critCount++; dmg = Math.round(dmg * 1.55); SoundFX.crit();
      addBattleLog('▶ ' + p.name + 'の会心の一撃！「' + p.normalAttack + '」が' + targetEnemy.name + 'に炸裂！', 'text-yellow-300 font-bold');
      goldGain = Math.round(dmg * 1.25);
    } else {
      SoundFX.attack();
      addBattleLog('▶ ' + p.name + 'の「' + p.normalAttack + '」が' + targetEnemy.name + 'をおそう！', 'text-white');
      goldGain = Math.round(dmg * 1.0);
    }
  }

  state.battle.lastHitEnemy = targetEnemy.id;
  state.battle.popups.push({ targetType: 'enemy', enemyId: targetEnemy.id, value: String(dmg), style: (isCrit || isUlt) ? 'crit' : 'damage' });

  if (targetEnemy.id === 'boss') {
    var prevBossHp = state.battle.bossHp;
    state.battle.bossHp = Math.max(0, state.battle.bossHp - dmg);
    if (prevBossHp > 0 && state.battle.bossHp <= 0) markEnemyDefeated('boss');
  } else {
    var prevQueenHp = state.battle.queenHp;
    state.battle.queenHp = Math.max(0, state.battle.queenHp - dmg);
    if (prevQueenHp > 0 && state.battle.queenHp <= 0) markEnemyDefeated('queen');
  }

  if (state.battle.mode === 'mob') {
    p.goldEarned += Math.round(goldGain * 0.25);
  } else {
    p.damageDealt += dmg;
    p.goldEarned += goldGain;
  }
}

function applyKnockoutGoldPenalty(target) {
  if (!target || target.isAbsent || target.hp > 0) return;
  if (state.battle.mode !== 'mob') {
    target.goldEarned = Math.floor(target.goldEarned * 0.5);
    target.koPenaltyApplied = true;
    addBattleLog('💀 ' + target.name + 'は チカラつきた！ 獲得ゴールドが 半分になった！', 'text-red-400 font-bold');
  } else {
    addBattleLog('💀 ' + target.name + 'は チカラつきた！', 'text-red-400 font-bold');
  }
}

function performBossAction() {
  if (state.battle.bossHp <= 0 && state.battle.queenHp <= 0) return;
  var alive = state.party.filter(function(p) { return p.hp > 0 && !p.isAbsent; });
  if (alive.length === 0) return;

  if (state.battle.mode === 'mob' && state.battle.mobTemplate) {
    var mob = state.battle.mobTemplate;
    var mobTarget = alive[Math.floor(nextBattleRng() * alive.length)];
    var mobDmg = Math.max(8, Math.round((mob.atk || 25) * (0.85 + nextBattleRng() * 0.35)));
    mobTarget.hp = Math.max(0, mobTarget.hp - mobDmg);
    state.battle.popups.push({ targetType: 'racer', teiban: mobTarget.teiban, value: String(mobDmg), style: 'damage' });
    SoundFX.damageTaken();
    addBattleLog('' + mob.name + ' のこうげき！ ' + mobTarget.name + ' に ' + mobDmg + ' のダメージ！', 'text-red-300');
    if (mobTarget.hp <= 0) applyKnockoutGoldPenalty(mobTarget);
    return;
  }

  var bossNeedsHeal = state.battle.bossHp > 0 && state.battle.bossHp < state.battle.bossMaxHp * 0.82;
  var queenNeedsHeal = state.battle.queenHp > 0 && state.battle.queenHp < state.battle.queenMaxHp * 0.82;
  if (state.battle.queenHp > 0 && (bossNeedsHeal || queenNeedsHeal) && nextBattleRng() < 0.36) {
    var healSpellName = state.battle.queenAwakened ? '愛のベホマズー' : '荒川湧水のベホマロー';
    var baseHeal = state.battle.queenAwakened ? 210 : 140;
    SoundFX.spell();
    addBattleLog('魔女王ウインクは「' + healSpellName + '」をとなえた！', 'text-emerald-300 font-bold');

    if (state.battle.bossHp > 0 && state.battle.bossHp < state.battle.bossMaxHp) {
      var bHeal = Math.min(state.battle.bossMaxHp - state.battle.bossHp, Math.round(baseHeal * (0.9 + nextBattleRng() * 0.25)));
      if (bHeal > 0) {
        state.battle.bossHp += bHeal;
        state.battle.popups.push({ targetType: 'enemy', enemyId: 'boss', value: String(bHeal), style: 'heal' });
      }
    }
    if (state.battle.queenHp > 0 && state.battle.queenHp < state.battle.queenMaxHp) {
      var qHeal = Math.min(state.battle.queenMaxHp - state.battle.queenHp, Math.round(baseHeal * (0.85 + nextBattleRng() * 0.25)));
      if (qHeal > 0) {
        state.battle.queenHp += qHeal;
        state.battle.popups.push({ targetType: 'enemy', enemyId: 'queen', value: String(qHeal), style: 'heal' });
      }
    }
    return;
  }

  var moves = [];
  if (state.battle.bossHp > 0) {
    if (state.battle.bossFinalForm) {
      moves.push({ actor: '覇王・究極ウインビー', name: '荒川メイルストロム', type: 'all', base: 64 });
      moves.push({ actor: '覇王・究極ウインビー', name: '戸田神拳アルティメットまくり', type: 'single', base: 138 });
    } else if (state.battle.bossAwakened) {
      moves.push({ actor: 'しん・ウインビー', name: 'しん荒川大激流', type: 'all', base: 48 });
      moves.push({ actor: 'しん・ウインビー', name: '破壊神のいちげき', type: 'single', base: 110 });
    } else {
      moves.push({ actor: '魔王ウインビー', name: '荒川濁流', type: 'all', base: 32 });
      moves.push({ actor: '魔王ウインビー', name: '引き波スマッシュ', type: 'single', base: 65 });
    }
  }
  if (state.battle.queenHp > 0) {
    var qActor = state.battle.queenAwakened ? 'しん・ウインク' : '魔女王ウインク';
    if (state.battle.queenAwakened) {
      moves.push({ actor: qActor, name: '荒川ピンク鉄砲水', type: 'all', base: 48 });
      moves.push({ actor: qActor, name: 'ウインク・ハートブレイク', type: 'single', base: 110 });
    } else {
      moves.push({ actor: qActor, name: '引き波トラップ', type: 'all', base: 32 });
      moves.push({ actor: qActor, name: 'ラブリー・キャビテーション', type: 'single', base: 65 });
    }
  }

  var m = moves[Math.floor(nextBattleRng() * moves.length)];
  SoundFX.damageTaken();

  if (m.type === 'all') {
    addBattleLog('' + m.actor + 'の「' + m.name + '」！ 荒川の激流がパーティを襲う！', 'text-red-400 font-bold');
    for (var i = 0; i < alive.length; i++) {
      var taken = Math.max(8, Math.round(m.base * (0.8 + nextBattleRng() * 0.4)));
      alive[i].hp = Math.max(0, alive[i].hp - taken);
      state.battle.popups.push({ targetType: 'racer', teiban: alive[i].teiban, value: String(taken), style: 'damage' });
      if (alive[i].hp <= 0) applyKnockoutGoldPenalty(alive[i]);
    }
  } else {
    var target = alive[Math.floor(nextBattleRng() * alive.length)];
    var taken2 = Math.max(14, Math.round(m.base * (0.85 + nextBattleRng() * 0.4)));
    target.hp = Math.max(0, target.hp - taken2);
    state.battle.popups.push({ targetType: 'racer', teiban: target.teiban, value: String(taken2), style: 'damage' });
    addBattleLog('' + m.actor + 'の「' + m.name + '」が ' + target.name + 'をおそう！', 'text-red-300');
    if (target.hp <= 0) applyKnockoutGoldPenalty(target);
  }
}

function finishBattle() {
  if (state.battle.finished) return;
  stopAutoBattle();
  stopBattleSpriteAnim();
  state.battle.finished = true;

  if (state.battle.mode === 'mob') {
    var bonus = state.battle.mobTemplate ? Math.round((state.battle.mobTemplate.gold || 90) / 6) : 15;
    state.party.forEach(function(p) { if (!p.isAbsent) p.goldEarned += bonus; });
    SoundFX.confirm();
  } else {
    needsNewGameReset = true;
    for (var i = 0; i < state.party.length; i++) {
      var p = state.party[i];
      if (p.isAbsent) continue;
      if (p.hp > 0) {
        p.goldEarned += Math.round(150 + (p.hp / p.maxHp) * 200);
      } else if (!p.koPenaltyApplied) {
        p.goldEarned = Math.floor(p.goldEarned * 0.5);
        p.koPenaltyApplied = true;
      }
    }
    var win = state.battle.bossHp <= 0 && state.battle.queenHp <= 0;
    if (win) {
      SoundFX.victory();
      addBattleLog('魔王ウインビーと魔女王ウインクを討伐した！！', 'text-yellow-300 font-bold');
    } else {
      SoundFX.confirm();
      addBattleLog('獲得ゴールドを集計します。', 'text-cyan-300 font-bold');
    }
  }

  if ($('#autoBattleBtn')) $('#autoBattleBtn').disabled = true;
  if ($('#stepBattleBtn')) $('#stepBattleBtn').disabled = true;
  if ($('#turnStepBtn')) $('#turnStepBtn').disabled = true;
  if ($('#toPhase4Btn')) {
    $('#toPhase4Btn').disabled = false;
    $('#toPhase4Btn').classList.add('animate-pulse');
  }
  renderBattleUI();

  clearBattleFinishTimer();
  if (state.battle.mode === 'mob') {
    var cb = state.battle.onMobWin;
    state.battle.onMobWin = null;
    battleFinishTimer = setTimeout(function() {
      if (typeof cb === 'function') {
        cb();
      } else if (typeof goToPhase === 'function') {
        goToPhase('field');
      }
    }, 3000);
  } else {
    battleFinishTimer = setTimeout(function() {
      if (typeof renderPhase4 === 'function') renderPhase4();
      if (typeof goToPhase === 'function') goToPhase(4);
    }, 5000);
  }
}

function spawnFloatingPopup(container, text, styleType) {
  if (!container) return;
  var old = container.querySelectorAll('.ff-dmg-popup');
  for (var i = 0; i < old.length; i++) old[i].remove();
  var pop = document.createElement('div');
  var cls = styleType === 'crit' ? 'ff-dmg-crit' : (styleType === 'heal' ? 'ff-dmg-heal' : 'ff-dmg-damage');
  pop.className = 'ff-dmg-popup ' + cls;
  pop.textContent = text;
  container.appendChild(pop);
  setTimeout(function() { if (pop && pop.parentNode) pop.parentNode.removeChild(pop); }, 900);
}

function renderBattleUI() {
  var bar = $('#battlePartyBar');
  if (!bar) return;

  if (state.battle.lastHitEnemy) {
    var hitEl = state.battle.mode === 'mob'
      ? $('#mobSpriteVisual')
      : (state.battle.lastHitEnemy === 'boss' ? $('#maouWinbySvg') : $('#majooWinkSvg'));
    if (hitEl) {
      hitEl.classList.remove('dq-hit-shake');
      void hitEl.offsetWidth;
      hitEl.classList.add('dq-hit-shake');
    }
  }

  bar.innerHTML = state.party.map(function(p) {
    var isAbsent = Boolean(p.isAbsent);
    var r = (!isAbsent && p.maxHp > 0) ? (p.hp / p.maxHp) : 0;
    var dead = !isAbsent && p.hp <= 0;
    var mpOut = !isAbsent && p.mp < p.mpCost;
    var isActing = !isAbsent && !dead && state.battle.lastActorTeiban === p.teiban;
    var borderCls = isAbsent
      ? 'border-slate-600 bg-slate-900/60 text-slate-400 opacity-65'
      : (dead ? 'border-red-500 bg-red-950/50 text-red-400' : (r < 0.35 ? 'border-yellow-400 bg-yellow-950/35 text-yellow-300' : 'border-white bg-slate-950 text-white'));
    var hpColor = isAbsent ? 'text-slate-400' : (dead ? 'text-red-400' : (r < 0.35 ? 'text-yellow-300' : 'text-emerald-400'));
    var mpColor = isAbsent ? 'text-slate-400' : (mpOut ? 'text-rose-400' : 'text-cyan-300');
    var statusTag = isAbsent
      ? ' <span class="text-[9px] text-slate-400 font-bold">[欠場]</span>'
      : (dead ? ' <span class="text-[9px] text-red-400 font-bold">[不能]</span>' : '');
    var spriteWrapCls = isAbsent ? 'relative shrink-0 grayscale opacity-60' : 'relative shrink-0';

    return '<div id="racerCard-' + p.teiban + '" class="relative p-1.5 sm:p-2.5 rounded-lg border-2 ' + borderCls + (isActing ? ' dq-acting-card' : '') + ' text-xs flex items-center justify-between gap-1.5 sm:gap-2.5">' +
      '<div class="flex items-center gap-1.5 sm:gap-2 font-bold min-w-0">' +
        '<div class="' + spriteWrapCls + '">' + renderRacerSpriteSvg(p, p.gender, 'w-7 h-7 sm:w-10 sm:h-10') + '<span class="boat-badge boat-' + p.teiban + ' !w-3.5 !h-3.5 !text-[9px] sm:!w-4 sm:!h-4 sm:!text-[10px] absolute -top-1 -left-1">' + p.teiban + '</span></div>' +
        '<div class="min-w-0"><div class="truncate text-xs sm:text-base leading-tight">' + esc(p.name) + statusTag + '</div><div class="text-[10px] sm:text-[11px] text-cyan-300 truncate leading-tight">' + (p.gender === 'F' ? '♀' : '♂') + ' ' + esc(p.jobShort) + (mpOut && !dead ? ' <span class="text-rose-400">[MP切]</span>' : '') + '</div></div>' +
      '</div>' +
      '<div class="shrink-0 text-right font-mono leading-tight space-y-0.5">' +
        '<div class="flex items-baseline justify-end gap-1"><span class="text-[10px] text-slate-400 font-bold">H</span><span class="text-xs sm:text-base font-bold ' + hpColor + '">' + (isAbsent ? '-' : p.hp) + '</span>' + (isAbsent ? '' : '<span class="hidden sm:inline text-[11px] text-slate-500">/' + p.maxHp + '</span>') + '</div>' +
        '<div class="flex items-baseline justify-end gap-1"><span class="text-[10px] text-slate-400 font-bold">M</span><span class="text-xs sm:text-base font-bold ' + mpColor + '">' + (isAbsent ? '-' : p.mp) + '</span>' + (isAbsent ? '' : '<span class="hidden sm:inline text-[11px] text-slate-500">/' + p.maxMp + '</span>') + '</div>' +
      '</div>' +
    '</div>';
  }).join('');

  if (state.battle.popups && state.battle.popups.length > 0) {
    for (var i = 0; i < state.battle.popups.length; i++) {
      var popInfo = state.battle.popups[i];
      if (popInfo.targetType === 'enemy') {
        var enemyWrap = state.battle.mode === 'mob'
          ? $('#mobSpriteBox')
          : (popInfo.enemyId === 'boss' ? $('#bossSpriteWrap') : $('#queenSpriteWrap'));
        spawnFloatingPopup(enemyWrap, popInfo.value, popInfo.style);
      } else if (popInfo.targetType === 'racer') {
        spawnFloatingPopup($('#racerCard-' + popInfo.teiban), popInfo.value, popInfo.style);
      }
    }
    state.battle.popups = [];
  }
}

function addBattleLog(msg, cls) {
  cls = cls || 'text-slate-100';
  var log = $('#battleLog');
  if (!log) return;
  var d = document.createElement('div');
  d.className = cls + ' break-words whitespace-normal';
  d.textContent = msg;
  log.appendChild(d);
  while (log.children.length > 7) log.removeChild(log.firstElementChild);
  log.scrollTop = log.scrollHeight;
}

// ニューゲーム（フィールド開始）時にパーティを全回復・戦績リセットするフック
(function hookFieldReset() {
  if (typeof window.initField === 'function') {
    var origInitField = window.initField;
    var wrappedInitField = function() {
      resetPartyForNewGame();
      return origInitField.apply(this, arguments);
    };
    window.initField = wrappedInitField;
    window.initPhaseField = wrappedInitField;
    window.startField = wrappedInitField;
    window.startFieldPhase = wrappedInitField;
    window.initFieldPhase = wrappedInitField;
    window.enterPhaseField = wrappedInitField;
    window.renderField = wrappedInitField;
    window.openField = wrappedInitField;
    window.showField = wrappedInitField;
  }
})();
// ドラクエ風 8bit 戦闘勝利ジングル（ﾀﾗﾗﾗﾗ〜♪）
function playDQVictoryJingle(isBoss) {
  try {
    if (typeof state !== 'undefined' && state.soundEnabled === false) return;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    var ctx = (typeof SoundFX !== 'undefined' && SoundFX.ctx) ? SoundFX.ctx : new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();

    // BGMが鳴っていれば一旦止める
    if (window.BgmManager && typeof window.BgmManager.stop === 'function') {
      window.BgmManager.stop();
    }

    var now = ctx.currentTime + 0.03;

    // 主旋律（周波数Hz, 開始秒, 長さ秒）
    // 軽快に駆け上がって最後に明るく伸びるフレーズ
    var melody = isBoss
      ? [
          [523.25, 0.00, 0.09], // ド
          [587.33, 0.09, 0.09], // レ
          [659.25, 0.18, 0.09], // ミ
          [783.99, 0.27, 0.18], // ソ
          [659.25, 0.46, 0.11], // ミ
          [783.99, 0.58, 0.11], // ソ
          [1046.50, 0.70, 0.65] // ド〜♪
        ]
      : [
          [523.25, 0.00, 0.08], // ド
          [659.25, 0.08, 0.08], // ミ
          [783.99, 0.16, 0.08], // ソ
          [659.25, 0.25, 0.09], // ミ
          [783.99, 0.35, 0.09], // ソ
          [1046.50, 0.45, 0.50] // ド〜♪
        ];

    // ベース（三角波で厚みをつける）
    var bass = isBoss
      ? [
          [261.63, 0.00, 0.26], // ド
          [196.00, 0.27, 0.18], // ソ
          [220.00, 0.46, 0.22], // ラ
          [261.63, 0.70, 0.65]  // ド〜
        ]
      : [
          [261.63, 0.00, 0.23], // ド
          [196.00, 0.25, 0.18], // ソ
          [261.63, 0.45, 0.50]  // ド〜
        ];

    // 主旋律を再生（矩形波）
    melody.forEach(function (n) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(n[0], now + n[1]);
      gain.gain.setValueAtTime(0.11, now + n[1]);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n[1] + n[2]);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n[1]);
      osc.stop(now + n[1] + n[2] + 0.02);
    });

    // ベースを再生（三角波）
    bass.forEach(function (n) {
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n[0], now + n[1]);
      gain.gain.setValueAtTime(0.16, now + n[1]);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n[1] + n[2]);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n[1]);
      osc.stop(now + n[1] + n[2] + 0.02);
    });
  } catch (e) {}
}
window.initBattle = initBattle;
window.initMobBattleInPhase3 = initMobBattleInPhase3;
