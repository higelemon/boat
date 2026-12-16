// ============================================================================
// Phase 3 雑魚・中ボス戦 4コマアニメーション差し込みパッチ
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
    mobId: null,
    mobName: '',
    frameIdx: 0,
    timerId: null,
    onCleared: null
  };

  function stopMobAnim() {
    mobAnimState.active = false;
    if (mobAnimState.timerId) {
      clearInterval(mobAnimState.timerId);
      mobAnimState.timerId = null;
    }
  }

  function findMobContainer() {
    var phase3 = document.getElementById('phase3');
    if (!phase3) return null;

    var candidates = [
      document.getElementById('mobStageWrap'),
      document.getElementById('battleStageBox'),
      document.getElementById('enemyStage'),
      document.getElementById('bossStageWrap')
    ];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i]) return candidates[i];
    }

    var imgs = phase3.querySelectorAll('img');
    for (var j = 0; j < imgs.length; j++) {
      var rect = imgs[j].getBoundingClientRect();
      if (rect.width >= 60 && rect.height >= 60) {
        return imgs[j].parentElement || phase3;
      }
    }
    return phase3;
  }

  function renderMobFrame() {
    if (!mobAnimState.active) return;
    var frames = MOB_FRAMES[mobAnimState.mobId] || MOB_FRAMES.bat;
    var src = frames[mobAnimState.frameIdx % frames.length];

    var container = findMobContainer();
    if (!container) return;

    container.classList.remove('hidden');

    var overlayId = 'patchMobAnimOverlay';
    var overlay = document.getElementById(overlayId);
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = overlayId;
      overlay.style.position = 'absolute';
      overlay.style.inset = '0';
      overlay.style.display = 'flex';
      overlay.style.flexDirection = 'column';
      overlay.style.alignItems = 'center';
      overlay.style.justifyContent = 'center';
      overlay.style.zIndex = '30';
      overlay.style.pointerEvents = 'none';

      if (getComputedStyle(container).position === 'static') {
        container.style.position = 'relative';
      }
      container.appendChild(overlay);
    }

    overlay.innerHTML =
      '<img src="' + src + '" alt="' + mobAnimState.mobName + '" ' +
      'style="max-height:180px;width:auto;image-rendering:pixelated;filter:drop-shadow(0 6px 10px rgba(0,0,0,0.75));">' +
      '<div style="margin-top:6px;padding:2px 10px;background:rgba(15,23,42,0.85);border:1px solid #94a3b8;border-radius:4px;color:#fff;font-size:12px;font-weight:bold;">' +
      mobAnimState.mobName +
      '</div>';

    mobAnimState.frameIdx = (mobAnimState.frameIdx + 1) % frames.length;
  }

  function removeMobOverlay() {
    var overlay = document.getElementById('patchMobAnimOverlay');
    if (overlay && overlay.parentElement) {
      overlay.parentElement.removeChild(overlay);
    }
  }

  var origInitMobBattle = window.initMobBattleInPhase3;
  window.initMobBattleInPhase3 = function (mobTemplate, onCleared) {
    stopMobAnim();
    removeMobOverlay();

    mobAnimState.active = true;
    mobAnimState.mobId = (mobTemplate && mobTemplate.id) || 'bat';
    mobAnimState.mobName = (mobTemplate && mobTemplate.name) || 'フライングこうもり';
    mobAnimState.frameIdx = 0;
    mobAnimState.onCleared = onCleared;

    if (typeof origInitMobBattle === 'function') {
      try {
        origInitMobBattle(mobTemplate, function () {
          stopMobAnim();
          removeMobOverlay();
          if (typeof onCleared === 'function') onCleared();
        });
      } catch (e) {
        console.warn('origInitMobBattle fallback:', e);
      }
    }

    renderMobFrame();
    mobAnimState.timerId = setInterval(renderMobFrame, 200);
  };

  var origInitBattle = window.initBattle;
  if (typeof origInitBattle === 'function') {
    window.initBattle = function () {
      stopMobAnim();
      removeMobOverlay();
      return origInitBattle.apply(this, arguments);
    };
  }
})();
