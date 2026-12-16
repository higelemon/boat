// ============================================================================
// Phase 3 雑魚・中ボス戦 4コマPNGモーション表示パッチ（戦闘ロジック非改変）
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

  var mobAnim = {
    active: false,
    mobId: 'bat',
    mobName: 'フライングこうもり',
    frameIdx: 0,
    timerId: null
  };

  function stopMobAnim() {
    mobAnim.active = false;
    if (mobAnim.timerId) {
      clearInterval(mobAnim.timerId);
      mobAnim.timerId = null;
    }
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
    if (!mobAnim.active) return;
    var stage = getStageBox();
    if (!stage) return;

    setBossWrapsHidden(true);

    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap) mobWrap.classList.remove('hidden');

    var frames = MOB_FRAMES[mobAnim.mobId] || MOB_FRAMES.bat;
    var src = frames[mobAnim.frameIdx % frames.length];

    var view = document.getElementById('mobPatchStageView');
    if (!view) {
      view = document.createElement('div');
      view.id = 'mobPatchStageView';
      view.className = 'relative z-20 flex flex-col items-center justify-center shrink-0 select-none pointer-events-none';
      stage.appendChild(view);
    }

    view.innerHTML =
      '<div class="relative w-36 h-36 sm:w-60 sm:h-60 flex items-center justify-center">' +
        '<img src="' + src + '" alt="' + mobAnim.mobName + '" ' +
        'class="w-full h-full object-contain select-none pointer-events-none" ' +
        'style="image-rendering:pixelated;">' +
      '</div>' +
      '<span class="text-xs sm:text-sm font-bold text-yellow-300 mt-0.5">' + mobAnim.mobName + '</span>';

    mobAnim.frameIdx = (mobAnim.frameIdx + 1) % frames.length;
  }

  function removeMobView() {
    var view = document.getElementById('mobPatchStageView');
    if (view && view.parentElement) {
      view.parentElement.removeChild(view);
    }
  }

  var origInitMobBattle = window.initMobBattleInPhase3;
  window.initMobBattleInPhase3 = function (mobTemplate, onCleared) {
    stopMobAnim();
    removeMobView();

    var tpl = mobTemplate || {};
    mobAnim.active = true;
    mobAnim.mobId = tpl.id || 'bat';
    mobAnim.mobName = tpl.name || 'フライングこうもり';
    mobAnim.frameIdx = 0;

    setBossWrapsHidden(true);
    renderBattlePartyStatus();

    if (typeof origInitMobBattle === 'function') {
      origInitMobBattle(tpl, function () {
        stopMobAnim();
        removeMobView();
        setBossWrapsHidden(false);
        if (typeof onCleared === 'function') onCleared();
      });
    }

    updateMobFrame();
    mobAnim.timerId = setInterval(updateMobFrame, 190);
  };

  var origInitBattle = window.initBattle;
  window.initBattle = function () {
    stopMobAnim();
    removeMobView();
    setBossWrapsHidden(false);
    renderBattlePartyStatus();
    if (typeof origInitBattle === 'function') {
      return origInitBattle.apply(this, arguments);
    }
  };
})();
