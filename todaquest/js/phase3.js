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
    str += '|' + p.teiban + ':' + p.name + ':' + p.maxHp + ':' + p.maxMp + ':' + p.atk + ':' + p.spd + ':' + p.dex + ':' + p.int + ':' + p.luk;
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

function clearBattleFinishTimer() {
  if (battleFinishTimer) {
    clearTimeout(battleFinishTimer);
    battleFinishTimer = null;
  }
}

function initBattle() {
  stopAutoBattle();
  clearBattleFinishTimer();
  stopBattleSpriteAnim();

  if (state.party.length === 0 && typeof buildPartyStats === 'function') {
    buildPartyStats();
  } else {
    state.party.forEach(function(p) {
      p.hp = p.maxHp;
      p.mp = p.maxMp;
      p.koPenaltyApplied = false;
    });
  }

  var sumPower = 0;
  for (var i = 0; i < state.party.length; i++) sumPower += state.party[i].totalPower;
  var totalEnemyHp = Math.round(sumPower * 2.15);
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
  addBattleLog('＊ 魔王ウインビーと 魔女王ウインクが 戸田水面にあらわれた！', 'text-red-400 font-bold');

  var bestIsshuRacer = state.party.slice().filter(function(p) { return p.isshu != null; }).sort(function(a, b) { return a.isshu - b.isshu; })[0];
  if (bestIsshuRacer) {
    addBattleLog('＊ オリ展一番時計：' + bestIsshuRacer.name + 'が水面気配でリード！', 'text-cyan-300');
  }
  addBattleLog('＊ 「全12ターンの死闘を生き延び、われらの荒川水面を制してみよ！」', 'text-yellow-300');

  prepareTurnQueue();
  renderBattleUI();
  startBattleSpriteAnim();
  startAutoBattle();
}

function initMobBattleInPhase3(template, onWinCallback) {
  stopAutoBattle();
  clearBattleFinishTimer();
  stopBattleSpriteAnim();

  if (state.party.length === 0 && typeof buildPartyStats === 'function') buildPartyStats();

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
    rngState: (Date.now() >>> 0)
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
  addBattleLog('＊ ' + template.name + ' が あらわれた！', 'text-yellow-300 font-bold');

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
  addBattleLog('━━ 魔王ウインビーが 第二形態「しん・ウインビー」へ覚醒！ ━━', 'text-yellow-300 font-bold');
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
  addBattleLog('━━ ウインビーが最終第三形態「覇王・究極ウインビー」へ超覚醒！！ ━━', 'text-cyan-300 font-bold');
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
  addBattleLog('━━ 魔女王ウインクが 妖艶な魔力を解き放ち「しん・ウインク」へ覚醒！ ━━', 'text-pink-300 font-bold');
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
    addBattleLog('★ ' + mName + ' を たおした！', 'text-yellow-300 font-bold');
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
    addBattleLog('★ 魔王ウインビーを たおした！', 'text-yellow-300 font-bold');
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
    addBattleLog('★ 魔女王ウインクを たおした！', 'text-pink-300 font-bold');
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
  var turnTitleEl = $('#battleTurnTitle');    if (state.battle.mode === 'mob') { var mName = state.battle.mobTemplate ? state.battle.mobTemplate.name : '魔物'; if (turnTitleEl) turnTitleEl.textContent = '道中エンカウント戦（' + mName + '・第' + t + 'ターン）'; } else { var stageInfo = getRaceStageInfo(t); if (turnTitleEl) turnTitleEl.textContent = '第' + t + 'ターン（' + stageInfo.title + '）'; var pills = $$('.stage-pill');
    for (var i = 0; i < pills.length; i++) {
      var s = Number(pills[i].getAttribute('data-stage'));
      pills[i].className = (s === stageInfo.stage)
        ? 'stage-pill px-1 py-0.5 sm:px-1.5 sm:py-1 rounded border border-yellow-400 bg-yellow-950/60 text-yellow-300 font-bold truncate'
        : 'stage-pill px-1 py-0.5 sm:px-1.5 sm:py-1 rounded border border-slate-700 bg-slate-950 text-slate-400 truncate';
    }
  }

  var aliveRacers = state.party.filter(function(p) { return p.hp > 0; });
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
  state.battle.autoTimer = setInterval(executeNextBattleAction, 520);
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
    if (p && p.hp > 0) {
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

  var anyAlive = state.party.some(function(p) { return p.hp > 0; });
  var allBossesDead = state.battle.bossHp <= 0 && state.battle.queenHp <= 0;
  if (allBossesDead || !anyAlive || (state.battle.turn >= state.battle.maxTurns && state.battle.queue.length === 0)) {
    finishBattle();
  }
}

function performRacerAction(p) {
  var stageInfo = getRaceStageInfo(state.battle.turn);
  var tierScale = p.kyu === 'A1' ? 1.08 : (p.kyu === 'A2' ? 1.04 : 1.00);
  var underdogBoost = (p.kyu === 'B1' || p.kyu === 'B2') ? 1.06 : 1.00;
  var ultCost = p.mpCost + 12;
  var healCost = 28;

  if (p.role === 'magic_heal' && p.mp >= healCost) {
    var fallen = state.party.find(function(x) { return x.hp <= 0; });
    var injured = state.party.filter(function(x) { return x.hp > 0 && x.hp < x.maxHp * 0.5; });
    var reviveSpell = p.kyu === 'A1' ? 'ゼオリク' : 'ゼオラル';
    var healSpell = (p.kyu === 'B1' || p.kyu === 'B2') ? 'ベホイマ陣' : 'ベホマロー';
    if (fallen && nextBattleRng() < 0.55) {
      p.mp = Math.max(0, p.mp - healCost);
      p.spellCount++;
      fallen.hp = Math.round(fallen.maxHp * (p.kyu === 'A1' ? 0.85 : 0.55));
      state.battle.popups.push({ targetType: 'racer', teiban
