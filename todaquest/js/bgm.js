// ============================================================================
// TODAQUEST BGM管理（シーン自動切替・ON/OFF連動・スマホ対応）
// ============================================================================
(function () {
  var BGM_CONFIG = {
    volume: 0.20, // 音量（0.0 〜 1.0：SEが聞こえやすいよう控えめに設定）
    tracks: {
      intermezzo: 'bgm/intermezzo.mp3',
      field:      'bgm/field.mp3',
      mob:        'bgm/mob.mp3',
      boss:       'bgm/boss.mp3'
    }
  };

  var audioMap = {};
  var currentKey = null;
  var desiredKey = 'intermezzo';
  var battleTrackKey = 'mob';
  var unlocked = false;

  // Audioオブジェクトを事前準備
  Object.keys(BGM_CONFIG.tracks).forEach(function (key) {
    var a = new Audio(BGM_CONFIG.tracks[key]);
    a.loop = true;
    a.preload = 'auto';
    a.volume = BGM_CONFIG.volume;
    audioMap[key] = a;
  });

  function isSoundOn() {
    if (typeof state !== 'undefined' && state.soundEnabled === false) return false;
    return true;
  }

  function stopAll(resetTime) {
    Object.keys(audioMap).forEach(function (key) {
      var a = audioMap[key];
      if (!a.paused) a.pause();
      if (resetTime) {
        try { a.currentTime = 0; } catch (e) {}
      }
    });
    currentKey = null;
  }

  function playTrack(key, restart) {
    desiredKey = key;
    if (!key || !audioMap[key]) {
      stopAll(true);
      return;
    }
    if (!isSoundOn()) {
      stopAll(false);
      return;
    }
    if (currentKey === key && !restart && !audioMap[key].paused) {
      return;
    }

    stopAll(true);
    var target = audioMap[key];
    target.volume = BGM_CONFIG.volume;
    currentKey = key;

    var promise = target.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(function () {
        // ブラウザの自動再生ブロック時は次のタップで再試行
        currentKey = null;
      });
    }
  }

  // 現在表示中のフェーズから流すべきBGMを判定
  function detectTrackFromDOM() {
    var p1 = document.getElementById('phase1');
    var pf = document.getElementById('phaseField');
    var p3 = document.getElementById('phase3');
    var p4 = document.getElementById('phase4');

    if (p3 && !p3.classList.contains('hidden')) return battleTrackKey;
    if (pf && !pf.classList.contains('hidden')) return 'field';
    if (p4 && !p4.classList.contains('hidden')) return 'intermezzo';
    if (p1 && !p1.classList.contains('hidden')) return 'intermezzo';
    return 'intermezzo';
  }

  function syncTrackToCurrentPhase() {
    var nextKey = detectTrackFromDOM();
    if (nextKey !== desiredKey || !currentKey) {
      playTrack(nextKey, false);
    }
  }

  // 初回の画面タップ・クリックでスマホの再生ロックを解除
  function unlockAudio() {
    if (unlocked) return;
    unlocked = true;
    syncTrackToCurrentPhase();
  }
  document.addEventListener('pointerdown', unlockAudio, { passive: true });
  document.addEventListener('click', unlockAudio, { passive: true });
  document.addEventListener('keydown', unlockAudio, { passive: true });

  // 雑魚戦・ボス戦・エンカウント演出を自動フック
  function hookGameFunctions() {
    if (typeof window.initMobBattleInPhase3 === 'function' && !window.initMobBattleInPhase3._bgmHooked) {
      var origMob = window.initMobBattleInPhase3;
      window.initMobBattleInPhase3 = function () {
        battleTrackKey = 'mob';
        var ret = origMob.apply(this, arguments);
        playTrack('mob', true);
        return ret;
      };
      window.initMobBattleInPhase3._bgmHooked = true;
    }

    if (typeof window.initBattle === 'function' && !window.initBattle._bgmHooked) {
      var origBoss = window.initBattle;
      window.initBattle = function () {
        battleTrackKey = 'boss';
        var ret = origBoss.apply(this, arguments);
        playTrack('boss', true);
        return ret;
      };
      window.initBattle._bgmHooked = true;
    }

    // エンカウント演出開始時にフィールドBGMを一時停止（SEを際立たせる）
    if (typeof window.startDQEncounterTransition === 'function' && !window.startDQEncounterTransition._bgmHooked) {
      var origEnc = window.startDQEncounterTransition;
      window.startDQEncounterTransition = function () {
        stopAll(false);
        return origEnc.apply(this, arguments);
      };
      window.startDQEncounterTransition._bgmHooked = true;
    }
  }

  // 画面切り替え監視＆既存ON/OFFボタン連動
  function setupObservers() {
    hookGameFunctions();

    var panels = document.querySelectorAll('.phase-panel');
    if (typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function () {
        syncTrackToCurrentPhase();
      });
      for (var i = 0; i < panels.length; i++) {
        obs.observe(panels[i], { attributes: true, attributeFilter: ['class'] });
      }
    }

    var toggleBtn = document.getElementById('soundToggleBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        setTimeout(function () {
          if (isSoundOn()) {
            playTrack(detectTrackFromDOM(), false);
          } else {
            stopAll(false);
          }
        }, 30);
      });
    }

    // スマホでタブを閉じたりスリープしたときにBGMを自動停止
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopAll(false);
      } else if (isSoundOn() && unlocked) {
        playTrack(detectTrackFromDOM(), false);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupObservers);
  } else {
    setupObservers();
  }

  // 手動操作用（デバッグや個別呼び出し用）
  window.BgmManager = {
    play: playTrack,
    stop: function () { stopAll(true); }
  };
})();
