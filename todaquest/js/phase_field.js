// ============================================================================
// Phase Field: 広大なフィールド隊列行進 ＆ 道中2～3戦の雑魚戦
// ============================================================================
var fieldState = {
  rafId: null,
  running: false,
  inBattle: false,
  arrived: false,
  progress: 0, // 0.0 ～ 1.0
  stepCount: 0,
  frameTick: 0,
  sprites: {},
  pathPoints: [],
  trail: [],
  encounters: [],
  clearedEncounters: 0,
  mobTimer: null
};

var MOB_ENEMIES = [
  { name: '荒川スライム', hp: 220, atk: 24, gold: 80, color: '#38bdf8', eye: '#ffffff', shape: 'slime' },
  { name: '引き波ゴーレム', hp: 310, atk: 32, gold: 110, color: '#94a3b8', eye: '#facc15', shape: 'golem' },
  { name: 'フライングこうもり', hp: 260, atk: 28, gold: 95, color: '#a855f7', eye: '#ef4444', shape: 'bat' },
  { name: 'ペラ魔道士', hp: 290, atk: 35, gold: 120, color: '#ef4444', eye: '#fef08a', shape: 'mage' }
];

function initFieldPhase() {
  stopFieldLoop();
  if (typeof buildPartyStats === 'function' && state.party.length === 0) buildPartyStats();

  // 広大なワールド（2400 x 1000）を蛇行しながら戸田競艇場（魔王城）へ向かうルート
  fieldState.pathPoints = [
    { x: 140,  y: 780, label: '戸田公園駅・出発地点' },
    { x: 460,  y: 740, label: '荒川河川敷の草原' },
    { x: 760,  y: 520, label: 'さざなみの森' },
    { x: 1120, y: 640, label: '荒川大橋（渡河ポイント）' },
    { x: 1480, y: 380, label: '強風の土手道' },
    { x: 1860, y: 460, label: 'ピット前・魔界の門' },
    { x: 2200, y: 260, label: '魔王城・ボートレース戸田' }
  ];

  // 道中 2～3戦のエンカウント位置を設定
  var encCount = Math.random() < 0.5 ? 2 : 3;
  fieldState.encounters = [];
  for (var i = 0; i < encCount; i++) {
    var pos = (i + 1) / (encCount + 1) + (Math.random() * 0.06 - 0.03);
    fieldState.encounters.push({ progress: clamp(pos, 0.18, 0.85), triggered: false });
  }

  fieldState.progress = 0;
  fieldState.stepCount = 0;
  fieldState.frameTick = 0;
  fieldState.inBattle = false;
  fieldState.arrived = false;
  fieldState.clearedEncounters = 0;
  fieldState.running = true;

  // 隊列の初期座標（全員スタート地点に整列）
  var startPt = fieldState.pathPoints[0];
  fieldState.trail = [];
  for (var t = 0; t < 160; t++) {
    fieldState.trail.push({ x: startPt.x - t * 0.4, y: startPt.y });
  }

  // 6選手分の2コマPNGをプリロード
  fieldState.sprites = {};
  state.party.forEach(function(p) {
    var img1 = new Image();
    img1.src = getSpritePath(p.jobKey, p.gender, 1);
    var img2 = new Image();
    img2.src = getSpritePath(p.jobKey, p.gender, 2);
    fieldState.sprites[p.teiban] = [img1, img2];
  });

  if ($('#mobBattleOverlay')) $('#mobBattleOverlay').classList.add('hidden');
  updateFieldHud();
  setFieldMessage('＊ 6人のレーサーは 隊列を組んで 魔王の住む戸田競艇場へ 出発した！');

  // ボタンイベント（重複登録防止のため onclick 使用）
  var toggleBtn = $('#fieldToggleMoveBtn');
  if (toggleBtn) {
    toggleBtn.disabled = false;
    toggleBtn.innerHTML = '<span class="cursor-blink">■</span> いちじていし';
    toggleBtn.onclick = function() {
      if (fieldState.inBattle || fieldState.arrived) return;
      SoundFX.cursor();
      fieldState.running = !fieldState.running;
      toggleBtn.innerHTML = fieldState.running
        ? '<span class="cursor-blink">■</span> いちじていし'
        : '<span class="cursor-blink">▶</span> すすむ';
    };
  }

  var skipBtn = $('#fieldSkipToBossBtn');
  if (skipBtn) {
    skipBtn.onclick = function() {
      SoundFX.confirm();
      enterBossCastle();
    };
  }

  fieldLoop();
}

function stopFieldLoop() {
  if (fieldState.rafId) {
    cancelAnimationFrame(fieldState.rafId);
    fieldState.rafId = null;
  }
  if (fieldState.mobTimer) {
    clearInterval(fieldState.mobTimer);
    fieldState.mobTimer = null;
  }
}

function setFieldMessage(msg) {
  var el = $('#fieldMessage');
  if (el) el.textContent = msg;
}

function updateFieldHud() {
  var badge = $('#fieldEncounterBadge');
  if (badge) {
    badge.textContent = '雑魚戦: ' + fieldState.clearedEncounters + ' / ' + fieldState.encounters.length;
  }
  var loc = $('#fieldLocationBadge');
  if (loc) {
    var idx = Math.min(fieldState.pathPoints.length - 1, Math.floor(fieldState.progress * fieldState.pathPoints.length));
    loc.textContent = fieldState.pathPoints[idx].label;
  }
}

function getPointOnPath(progress) {
  var pts = fieldState.pathPoints;
  var totalSeg = pts.length - 1;
  var scaled = clamp(progress, 0, 1) * totalSeg;
  var idx = Math.min(totalSeg - 1, Math.floor(scaled));
  var localT = scaled - idx;
  var p1 = pts[idx];
  var p2 = pts[idx + 1];
  return {
    x: p1.x + (p2.x - p1.x) * localT,
    y: p1.y + (p2.y - p1.y) * localT
  };
}

function fieldLoop() {
  fieldState.frameTick++;

  if (fieldState.running && !fieldState.inBattle && !fieldState.arrived) {
    fieldState.progress = Math.min(1, fieldState.progress + 0.0014);
    var head = getPointOnPath(fieldState.progress);
    fieldState.trail.unshift({ x: head.x, y: head.y });
    if (fieldState.trail.length > 200) fieldState.trail.pop();
    updateFieldHud();

    // エンカウント判定
    for (var i = 0; i < fieldState.encounters.length; i++) {
      var enc = fieldState.encounters[i];
      if (!enc.triggered && fieldState.progress >= enc.progress) {
        enc.triggered = true;
        startMobBattle();
        break;
      }
    }

    // 戸田競艇場（魔王城）到着判定
    if (fieldState.progress >= 1 && !fieldState.inBattle) {
      fieldState.arrived = true;
      fieldState.running = false;
      SoundFX.confirm();
      setFieldMessage('★ 魔王の住む「ボートレース戸田」に到着した！ まもなく魔王戦へ突入します…');
      setTimeout(function() {
        enterBossCastle();
      }, 1500);
    }
  }

  drawFieldCanvas();
  fieldState.rafId = requestAnimationFrame(fieldLoop);
}

function drawFieldCanvas() {
  var canvas = $('#fieldCanvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var W = canvas.width;
  var H = canvas.height;
  var head = fieldState.trail[0] || fieldState.pathPoints[0];

  // カメラは先頭選手（1号艇）を追従
  var camX = clamp(head.x - W * 0.45, 0, 2400 - W);
  var camY = clamp(head.y - H * 0.5, 0, 1000 - H);

  // 1. 草原ベース
  ctx.fillStyle = '#14532d';
  ctx.fillRect(0, 0, W, H);

  // タイル模様（広大なフィールド感）
  var tileSize = 40;
  var startCol = Math.floor(camX / tileSize);
  var startRow = Math.floor(camY / tileSize);
  for (var r = startRow; r < startRow + Math.ceil(H / tileSize) + 2; r++) {
    for (var c = startCol; c < startCol + Math.ceil(W / tileSize) + 2; c++) {
      var tx = c * tileSize - camX;
      var ty = r * tileSize - camY;
      if ((c + r) % 2 === 0) {
        ctx.fillStyle = '#166534';
        ctx.fillRect(tx, ty, tileSize, tileSize);
      }
      // 荒川（川エリア）
      if (c >= 25 && c <= 31) {
        ctx.fillStyle = (c + r + Math.floor(fieldState.frameTick / 20)) % 2 === 0 ? '#0369a1' : '#0284c7';
        ctx.fillRect(tx, ty, tileSize, tileSize);
      }
      // 森のドット木（装飾）
      if (((c * 17 + r * 31) % 13 === 0) && (c < 24 || c > 32) && c < 50) {
        ctx.fillStyle = '#052e16';
        ctx.fillRect(tx + 10, ty + 8, 20, 20);
        ctx.fillStyle = '#15803d';
        ctx.fillRect(tx + 13, ty + 6, 14, 14);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(tx + 17, ty + 26, 6, 10);
      }
    }
  }

  // 2. 街道（道）と橋
  ctx.save();
  ctx.translate(-camX, -camY);
  ctx.strokeStyle = '#d6b47c';
  ctx.lineWidth = 34;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  fieldState.pathPoints.forEach(function(pt, i) {
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();

  ctx.strokeStyle = '#a16207';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 10]);
  ctx.stroke();
  ctx.setLineDash([]);

  // 3. ゴール地点：魔王城・ボートレース戸田
  var goal = fieldState.pathPoints[fieldState.pathPoints.length - 1];
  // 水面
  ctx.fillStyle = '#0ea5e9';
  ctx.fillRect(goal.x - 90, goal.y - 70, 190, 120);
  // 魔王城（スタンド＆屋根）
  ctx.fillStyle = '#312e81';
  ctx.fillRect(goal.x - 60, goal.y - 110, 120, 65);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(goal.x - 70, goal.y - 125, 140, 20);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(goal.x - 16, goal.y - 75, 32, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px DotGothic16, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('魔王城・戸田競艇場', goal.x, goal.y - 135);

  // 4. 6選手の隊列描画（後ろの艇から順に描いて重なりを自然にする）
  var frameIdx = Math.floor(fieldState.frameTick / 16) % 2;
  var spacing = 18;
  for (var idx = state.party.length - 1; idx >= 0; idx--) {
    var p = state.party[idx];
    var trailIdx = Math.min(fieldState.trail.length - 1, idx * spacing);
    var pos = fieldState.trail[trailIdx] || head;
    var imgs = fieldState.sprites[p.teiban];
    var bob = (fieldState.running && !fieldState.inBattle && frameIdx === 1) ? -2 : 0;

    // 足元の影
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 16, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // スプライト描画
    if (imgs && imgs[frameIdx] && imgs[frameIdx].complete && imgs[frameIdx].naturalWidth > 0) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(imgs[frameIdx], pos.x - 20, pos.y - 24 + bob, 40, 40);
    } else {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(pos.x - 12, pos.y - 16 + bob, 24, 24);
    }

    // 枠番バッジ
    ctx.fillStyle = '#000000';
    ctx.fillRect(pos.x - 18, pos.y - 28 + bob, 14, 14);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(p.teiban), pos.x - 11, pos.y - 17 + bob);
  }
  ctx.restore();
}

// ============================================================================
// 道中の雑魚戦（オート高速バトル）
// ============================================================================
function startMobBattle() {
  fieldState.inBattle = true;
  SoundFX.damageTaken();

  var template = MOB_ENEMIES[Math.floor(Math.random() * MOB_ENEMIES.length)];
  var mobMaxHp = template.hp + fieldState.clearedEncounters * 45;
  var mobHp = mobMaxHp;

  var overlay = $('#mobBattleOverlay');
  var logEl = $('#mobBattleLog');
  if (overlay) overlay.classList.remove('hidden');
  if ($('#mobEnemyName')) $('#mobEnemyName').textContent = template.name + ' があらわれた！';
  if ($('#mobEnemyHpBar')) $('#mobEnemyHpBar').style.width = '100%';
  if ($('#mobEnemyVisual')) $('#mobEnemyVisual').innerHTML = renderMobSvg(template);
  if (logEl) logEl.innerHTML = '<div class="text-yellow-300">＊ ' + template.name + ' が 行く手をふさいだ！</div>';
  setFieldMessage('◆ 魔物「' + template.name + '」と遭遇！ パーティ全員で迎撃します！');

  var turnIdx = 0;
  fieldState.mobTimer = setInterval(function() {
    if (mobHp <= 0) {
      clearInterval(fieldState.mobTimer);
      fieldState.mobTimer = null;
      fieldState.clearedEncounters++;
      SoundFX.confirm();
      state.party.forEach(function(p) { p.goldEarned += Math.round(template.gold / 6); });
      if (logEl) {
        logEl.innerHTML += '<div class="text-emerald-300 font-bold">★ ' + template.name + ' をたおした！ ゴールド獲得！</div>';
      }
      updateFieldHud();
      setTimeout(function() {
        if (overlay) overlay.classList.add('hidden');
        fieldState.inBattle = false;
        setFieldMessage('＊ 魔物を撃破！ 再び戸田競艇場を目指して進みます！');
      }, 900);
      return;
    }

    var attacker = state.party[turnIdx % state.party.length];
    var dmg = Math.round((attacker.atk * 0.55 + attacker.spd * 0.35) * (0.85 + Math.random() * 0.3));
    mobHp = Math.max(0, mobHp - dmg);
    SoundFX.attack();

    if ($('#mobEnemyHpBar')) {
      $('#mobEnemyHpBar').style.width = Math.round((mobHp / mobMaxHp) * 100) + '%';
    }
    if (logEl) {
      var line = document.createElement('div');
      line.className = 'text-white';
      line.textContent = '▶ ' + attacker.name + 'の攻撃！ ' + dmg + 'のダメージ！';
      logEl.appendChild(line);
      while (logEl.children.length > 3) logEl.removeChild(logEl.firstElementChild);
    }
    turnIdx++;
  }, 420);
}

function renderMobSvg(m) {
  return '<svg viewBox="0 0 32 32" class="w-16 h-16 boss-float" shape-rendering="crispEdges">' +
    '<rect x="6" y="10" width="20" height="16" fill="' + m.color + '"/>' +
    '<rect x="10" y="6" width="12" height="6" fill="' + m.color + '"/>' +
    '<rect x="14" y="3" width="4" height="4" fill="' + m.color + '"/>' +
    '<rect x="9" y="14" width="4" height="4" fill="' + m.eye + '"/>' +
    '<rect x="19" y="14" width="4" height="4" fill="' + m.eye + '"/>' +
    '<rect x="11" y="15" width="2" height="2" fill="#000"/>' +
    '<rect x="20" y="15" width="2" height="2" fill="#000"/>' +
    '<rect x="11" y="21" width="10" height="2" fill="#000"/>' +
  '</svg>';
}

function enterBossCastle() {
  stopFieldLoop();
  if (typeof initBattle === 'function') initBattle();
  goToPhase(3);
}
