// ============================================================================
// Phase 3: 雑魚・中ボス戦 4コマPNGモーション表示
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

  var mobAnimState = {
    active: false,
    mobId: 'bat',
    mobName: '',
    frameIdx: 0,
    timerId: null
  };

  function stopMobAnimation() {
    mobAnimState.active = false;
    if (mobAnimState.timerId) {
      clearInterval(mobAnimState.timerId);
      mobAnimState.timerId = null;
    }
  }

  function setBossSpritesVisible(visible) {
    var bossWrap = document.getElementById('bossSpriteWrap');
    var queenWrap = document.getElementById('queenSpriteWrap');
    if (bossWrap) bossWrap.classList.toggle('hidden', !visible);
    if (queenWrap) queenWrap.classList.toggle('hidden', !visible);
  }

  function renderMobFrame() {
    if (!mobAnimState.active) return;
    var mobWrap = document.getElementById('mobStageWrap');
    var img = document.getElementById('mobAnimImg');
    var label = document.getElementById('mobNameLabel');
    if (!mobWrap || !img) return;

    var frames = MOB_FRAMES[mobAnimState.mobId] || MOB_FRAMES.bat;
    img.src = frames[mobAnimState.frameIdx % frames.length];
    img.alt = mobAnimState.mobName;
    if (label) label.textContent = mobAnimState.mobName;

    mobAnimState.frameIdx = (mobAnimState.frameIdx + 1) % frames.length;
  }

  function showMobStage(mobTemplate) {
    var tpl = mobTemplate || {};
    mobAnimState.active = true;
    mobAnimState.mobId = tpl.id || 'bat';
    mobAnimState.mobName = tpl.name || 'フライングこうもり';
    mobAnimState.frameIdx = 0;

    setBossSpritesVisible(false);

    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap) {
      mobWrap.classList.remove('hidden');
      mobWrap.classList.add('flex');
    }

    renderMobFrame();
    if (mobAnimState.timerId) clearInterval(mobAnimState.timerId);
    mobAnimState.timerId = setInterval(renderMobFrame, 190);
  }

  function hideMobStage() {
    stopMobAnimation();
    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap) {
      mobWrap.classList.add('hidden');
      mobWrap.classList.remove('flex');
    }
    setBossSpritesVisible(true);
  }

  window.initMobBattleInPhase3 = function (mobTemplate, onCleared) {
    showMobStage(mobTemplate);

    var logEl = document.getElementById('battleLog');
    if (logEl) {
      var name = (mobTemplate && mobTemplate.name) || '魔物';
      logEl.innerHTML = '<div class="text-yellow-300">＊ ' + name + 'が あらわれた！</div>';
    }

    if (typeof onCleared === 'function') {
      window.__finishMobBattleInPhase3 = function () {
        hideMobStage();
        onCleared();
      };
    }
  };

  var prevInitBattle = window.initBattle;
  window.initBattle = function () {
    hideMobStage();
    if (typeof prevInitBattle === 'function') {
      return prevInitBattle.apply(this, arguments);
    }
  };
})();
