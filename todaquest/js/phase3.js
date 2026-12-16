// ============================================================================
// Phase 3: 戦闘（道中雑魚戦 ＆ 魔王戦共通アニメーション対応）
// ============================================================================
var battleState = {
  currentMob: null,
  mobHp: 0,
  mobMaxHp: 0,
  mobAtk: 0,
  turn: 1,
  onClearedCallback: null,
  isBoss: false,
  bossHp: 0,
  bossMaxHp: 2800,
  bossAtk: 48,
  logLines: [],
  animFrame: 0,
  animTimer: 0,
  animId: null,
  isAttacking: false,
  lastTime: 0
};

// モンスターの4モーション画像マッピング
var MONSTER_ANIMATION_MAP = {
  'bat': [
    'pic/bat_1.png',
    'pic/bat_2.png',
    'pic/bat_3.png',
    'pic/bat_4.png'
  ],
  'slime': [
    'pic/slime_1.png',
    'pic/slime_2.png',
    'pic/slime_3.png',
    'pic/slime_4.png'
  ],
  'golem': [
    'pic/golem_1.png',
    'pic/golem_2.png',
    'pic/golem_3.png',
    'pic/golem_4.png'
  ],
  'demon': [
    'pic/demon_1.png',
    'pic/demon_2.png',
    'pic/demon_3.png',
    'pic/demon_4.png'
  ]
};

// ============================================================================
// アニメーションループ処理
// ============================================================================
function startBattleAnimLoop() {
  if (battleState.animId) {
    cancelAnimationFrame(battleState.animId);
  }
  battleState.lastTime = performance.now();
  battleState.animFrame = 0;
  battleState.animTimer = 0;

  function loop(now) {
    var dt = (now - battleState.lastTime) / 1000;
    battleState.lastTime = now;

    battleState.animTimer += dt;
    // 約200msごとに次のコマへ（0 -> 1 -> 2 -> 3 -> 0）
    if (battleState.animTimer >= 0.20) {
      battleState.animTimer = 0;
      battleState.animFrame = (battleState.animFrame + 1) % 4;
      updateMonsterGraphic();
    }

    battleState.animId = requestAnimationFrame(loop);
  }
  battleState.animId = requestAnimationFrame(loop);
}

function stopBattleAnimLoop() {
  if (battleState.animId) {
    cancelAnimationFrame(battleState.animId);
    battleState.animId = null;
  }
}

// モンスターグラフィックの更新（4モーションの画像差し替え）
function updateMonsterGraphic() {
  var mobImg = document.getElementById('battleMobImage');
  var bossImg = document.getElementById('battleBossImage');
  var mobSvgWrap = document.getElementById('battleMobSvg');

  var key = battleState.isBoss ? 'demon' : (battleState.currentMob ? battleState.currentMob.id : 'bat');
  var frames = MONSTER_ANIMATION_MAP[key];

  if (battleState.isBoss) {
    if (mobImg) mobImg.classList.add('hidden');
    if (mobSvgWrap) mobSvgWrap.classList.add('hidden');
    if (bossImg) {
      bossImg.classList.remove('hidden');
      if (frames && frames[battleState.animFrame]) {
        bossImg.src = frames[battleState.animFrame];
      }
    }
  } else {
    if (bossImg) bossImg.classList.add('hidden');
    if (mobSvgWrap) mobSvgWrap.classList.add('hidden');
    if (mobImg) {
      mobImg.classList.remove('hidden');
      if (frames && frames[battleState.animFrame]) {
        mobImg.src = frames[battleState.animFrame];
        mobImg.style.imageRendering = 'pixelated';
        mobImg.classList.add('w-32', 'h-32', 'sm:w-44', 'sm:h-44', 'object-contain');
      } else {
        // 万が一画像がない場合のフォールバック（SVG）
        mobImg.classList.add('hidden');
        if (mobSvgWrap) {
          mobSvgWrap.classList.remove('hidden');
          if (typeof renderMobSvg === 'function') {
            mobSvgWrap.innerHTML = renderMobSvg(battleState.currentMob);
          }
        }
      }
    }
  }
}

// ============================================================================
// 雑魚・中ボス戦の初期化（Phase Fieldから呼び出し）
// ============================================================================
function initMobBattleInPhase3(mobTemplate, onCleared) {
  battleState.isBoss = false;
  battleState.currentMob = mobTemplate;
  battleState.mobHp = mobTemplate.hp;
  battleState.mobMaxHp = mobTemplate.hp;
  battleState.mobAtk = mobTemplate.atk;
  battleState.onClearedCallback = onCleared;
  battleState.turn = 1;
  battleState.isAttacking = false;

  var title = document.getElementById('battleTitle');
  if (title) {
    title.innerText = mobTemplate.id === 'golem' ? '【中ボス戦】 Arakawa Golem' : '【通常戦闘】 魔物遭遇！';
  }

  // 画面要素切り替え
  var mobWrap = document.getElementById('mobStageWrap');
  var bossWrap = document.getElementById('bossStageWrap');
  if (mobWrap) mobWrap.classList.remove('hidden');
  if (bossWrap) bossWrap.classList.add('hidden');

  var nameEl = document.getElementById('mobName');
  var hpBar = document.getElementById('mobHpBar');
  var hpText = document.getElementById('mobHpText');

  if (nameEl) nameEl.innerText = mobTemplate.name;
  updateMobHpBar(hpBar, hpText);

  battleState.logLines = [mobTemplate.name + 'が現れた！'];
  renderBattleLog();

  var cmdBox = document.getElementById('battleCommandBox');
  if (cmdBox) cmdBox.classList.remove('hidden');

  // アニメーションループ開始
  startBattleAnimLoop();
}
window.initMobBattleInPhase3 = initMobBattleInPhase3;

function updateMobHpBar(bar, text) {
  if (!bar || !text) return;
  var pct = Math.max(0, Math.min(100, (battleState.mobHp / battleState.mobMaxHp) * 100));
  bar.style.width = pct + '%';
  text.innerText = 'HP: ' + battleState.mobHp + ' / ' + battleState.mobMaxHp;

  if (pct > 50) bar.className = 'h-full bg-green-500 rounded-full transition-all duration-200';
  else if (pct > 20) bar.className = 'h-full bg-yellow-500 rounded-full transition-all duration-200';
  else bar.className = 'h-full bg-red-500 rounded-full transition-all duration-200';
}

// ============================================================================
// 魔王戦の初期化
// ============================================================================
function initBattle() {
  battleState.isBoss = true;
  battleState.bossHp = battleState.bossMaxHp;
  battleState.turn = 1;
  battleState.isAttacking = false;

  var title = document.getElementById('battleTitle');
  if (title) title.innerText = '【最終決戦】 魔王 TODA';

  var mobWrap = document.getElementById('mobStageWrap');
  var bossWrap = document.getElementById('bossStageWrap');
  if (mobWrap) mobWrap.classList.add('hidden');
  if (bossWrap) bossWrap.classList.remove('hidden');

  var hpBar = document.getElementById('bossHpBar');
  var hpText = document.getElementById('bossHpText');
  updateBossHpBar(hpBar, hpText);

  battleState.logLines = ['魔王 TODAが立ちふさがった！'];
  renderBattleLog();

  var cmdBox = document.getElementById('battleCommandBox');
  if (cmdBox) cmdBox.classList.remove('hidden');

  startBattleAnimLoop();
}
window.initBattle = initBattle;

function updateBossHpBar(bar, text) {
  if (!bar || !text) return;
  var pct = Math.max(0, Math.min(100, (battleState.bossHp / battleState.bossMaxHp) * 100));
  bar.style.width = pct + '%';
  text.innerText = 'HP: ' + battleState.bossHp + ' / ' + battleState.bossMaxHp;

  if (pct > 50) bar.className = 'h-full bg-purple-500 rounded-full transition-all duration-200';
  else if (pct > 20) bar.className = 'h-full bg-orange-500 rounded-full transition-all duration-200';
  else bar.className = 'h-full bg-red-600 rounded-full transition-all duration-200';
}

// ============================================================================
// ターン処理：たたかう（プレイヤー攻撃 → 敵反撃）
// ============================================================================
function chooseAttack() {
  if (battleState.isAttacking) return;
  battleState.isAttacking = true;

  var cmdBox = document.getElementById('battleCommandBox');
  if (cmdBox) cmdBox.classList.add('hidden');

  if (typeof SoundFX !== 'undefined' && SoundFX.attack) {
    SoundFX.attack();
  }

  // 1. 味方パーティーの総攻撃
  var party = (typeof state !== 'undefined' && state.party) ? state.party : [];
  var totalDmg = 0;
  var attackers = [];
  party.forEach(function(p) {
    if (p.hp > 0) {
      var baseAtk = p.atk || 15;
      var dmg = baseAtk + Math.floor(Math.random() * 8) - 3;
      totalDmg += Math.max(1, dmg);
      attackers.push(p.name);
    }
  });

  var attackerName = attackers.length > 0 ? attackers.join('たち') : 'パーティー';
  battleState.logLines.push(attackerName + 'の総攻撃！');

  if (battleState.isBoss) {
    battleState.bossHp = Math.max(0, battleState.bossHp - totalDmg);
    battleState.logLines.push('魔王 TODAに ' + totalDmg + ' のダメージ！');
    updateBossHpBar(document.getElementById('bossHpBar'), document.getElementById('bossHpText'));
    triggerDamageFlash(document.getElementById('battleBossImage'));
  } else {
    battleState.mobHp = Math.max(0, battleState.mobHp - totalDmg);
    battleState.logLines.push(battleState.currentMob.name + 'に ' + totalDmg + ' のダメージ！');
    updateMobHpBar(document.getElementById('mobHpBar'), document.getElementById('mobHpText'));
    triggerDamageFlash(document.getElementById('battleMobImage'));
  }
  renderBattleLog();

  // 撃破チェック
  var isDead = battleState.isBoss ? (battleState.bossHp <= 0) : (battleState.mobHp <= 0);
  if (isDead) {
    setTimeout(handleVictory, 1000);
    return;
  }

  // 2. 敵の反撃
  setTimeout(function() {
    if (typeof SoundFX !== 'undefined' && SoundFX.damage) {
      SoundFX.damage();
    }

    var enemyAtk = battleState.isBoss ? battleState.bossAtk : battleState.mobAtk;
    var baseDmg = enemyAtk + Math.floor(Math.random() * 10) - 4;
    var livingMembers = party.filter(function(p) { return p.hp > 0; });

    if (livingMembers.length > 0) {
      var target = livingMembers[Math.floor(Math.random() * livingMembers.length)];
      var dmg = Math.max(1, baseDmg);
      target.hp = Math.max(0, target.hp - dmg);
      if (typeof updatePartyDisplay === 'function') updatePartyDisplay();

      var enemyName = battleState.isBoss ? '魔王 TODA' : battleState.currentMob.name;
      battleState.logLines.push(enemyName + 'の攻撃！');
      battleState.logLines.push(target.name + 'は ' + dmg + ' のダメージを受けた！');
    }
    renderBattleLog();

    // 全滅チェック
    var allDead = party.every(function(p) { return p.hp <= 0; });
    if (allDead) {
      setTimeout(handleDefeat, 1000);
      return;
    }

    // ターン終了、コマンド復活
    setTimeout(function() {
      battleState.turn++;
      battleState.isAttacking = false;
      if (cmdBox) cmdBox.classList.remove('hidden');
    }, 800);
  }, 1000);
}
window.chooseAttack = chooseAttack;

// ダメージフラッシュ＆振動エフェクト
function triggerDamageFlash(el) {
  if (!el) return;
  var count = 0;
  var interval = setInterval(function() {
    count++;
    if (count % 2 === 1) {
      el.style.filter = 'invert(30%) sepia(100%) saturate(500%) hue-rotate(0deg) brightness(85%)';
      el.style.transform = 'translate(' + (Math.random() * 8 - 4) + 'px, ' + (Math.random() * 8 - 4) + 'px)';
    } else {
      el.style.filter = 'none';
      el.style.transform = 'none';
    }
    if (count >= 6) {
      clearInterval(interval);
      el.style.filter = 'none';
      el.style.transform = 'none';
    }
  }, 70);
}

// ============================================================================
// 勝利 ＆ 敗北 処理
// ============================================================================
function handleVictory() {
  stopBattleAnimLoop();
  if (typeof SoundFX !== 'undefined' && SoundFX.victory) {
    SoundFX.victory();
  }

  var enemyName = battleState.isBoss ? '魔王 TODA' : battleState.currentMob.name;
  battleState.logLines.push(enemyName + 'を倒した！');
  renderBattleLog();

  setTimeout(function() {
    if (battleState.isBoss) {
      // 魔王戦勝利 -> エンディングへ
      if (typeof goToPhase === 'function') {
        goToPhase(4);
      } else {
        var panels = document.querySelectorAll('.phase-panel');
        for (var i = 0; i < panels.length; i++) panels[i].classList.add('hidden');
        var p4 = document.getElementById('phase4');
        if (p4) p4.classList.remove('hidden');
      }
    } else {
      // 雑魚戦勝利 -> フィールドへ戻る
      if (typeof battleState.onClearedCallback === 'function') {
        battleState.onClearedCallback();
      }
    }
  }, 1500);
}

function handleDefeat() {
  stopBattleAnimLoop();
  if (typeof SoundFX !== 'undefined' && SoundFX.gameover) {
    SoundFX.gameover();
  }
  battleState.logLines.push('パーティーは全滅した……');
  renderBattleLog();

  setTimeout(function() {
    alert('全滅してしまった！最初からやり直そう！');
    location.reload();
  }, 2000);
}

function renderBattleLog() {
  var logBox = document.getElementById('battleLog');
  if (!logBox) return;

  var recent = battleState.logLines.slice(-3);
  logBox.innerHTML = '';
  recent.forEach(function(line) {
    var div = document.createElement('div');
    div.className = 'text-white font-mono text-sm sm:text-base leading-relaxed';
    div.innerText = line;
    logBox.appendChild(div);
  });
  logBox.scrollTop = logBox.scrollHeight;
}
