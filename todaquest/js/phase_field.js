// ============================================================================
// Phase Field: 広大なフィールド移動（左からスクロール進行・お城の池と橋・完全オート）
// ============================================================================
var fieldState = {
  cols: 46,
  rows: 14,
  tileSize: 32,
  grid: [],
  waypoints: [],
  wpIndex: 0,
  x: 1.5,
  y: 6.5,
  cameraX: 0,
  trail: [],
  clearedEncounters: 0,
  maxEncounters: 3,
  encounterTriggered: {},
  running: false,
  paused: false,
  finished: false,
  rafId: null,
  lastTime: 0,
  animTick: 0,
  spriteFrames: {} // { teiban: [Image1, Image2] }
};

var FIELD_MOB_TEMPLATES = [
  { id: 'bat',   name: 'フライングこうもり', hp: 260, atk: 24, gold: 120 },
  { id: 'slime', name: '引き波スライム',     hp: 290, atk: 26, gold: 140 },
  { id: 'golem', name: '荒川リバーゴーレム', hp: 340, atk: 30, gold: 180 }
];

// タイル定義:
// 0:草原, 1:木(2本), 2:岩山(双耳峰), 3:水(川・お城の池), 4:横橋, 5:縦橋(お城の橋), 6:道標, 9:魔王城(池上の石垣島)
function createFieldGrid() {
  var cols = 46;
  var rows = 14;
  var g = [];
  for (var r = 0; r < rows; r++) {
    var row = [];
    for (var c = 0; c < cols; c++) row.push(0);
    g.push(row);
  }

  // 外周の上下壁（木と岩山）
  for (var c = 0; c < cols; c++) {
    g[0][c] = (c % 3 === 1) ? 2 : 1;
    g[12][c] = (c % 3 === 2) ? 2 : 1;
    g[13][c] = (c % 3 === 0) ? 2 : 1;
  }
  // 左端・右端の岩山壁
  for (var r = 0; r < rows; r++) {
    g[r][0] = 2;
    g[r][43] = 2;
    g[r][44] = 2;
    g[r][45] = 2;
  }

  // 左側エリア（出発地点〜荒川の川と横橋）
  g[2][3] = 1; g[3][6] = 2; g[2][10] = 1; g[4][12] = 1;
  g[9][4] = 1; g[10][7] = 2; g[9][11] = 1;
  g[9][8] = 6; // 道標1

  // 途中の大河（c = 15..16）と横橋（r = 6）
  for (var r = 1; r <= 11; r++) {
    g[r][15] = 3;
    g[r][16] = 3;
  }
  g[6][15] = 4;
  g[6][16] = 4;

  // 中央エリアの点在する木・岩山
  g[2][19] = 1; g[4][21] = 2; g[3][25] = 1; g[2][28] = 1;
  g[9][19] = 1; g[10][23] = 2; g[8][26] = 1; g[10][29] = 1;
  g[9][27] = 6; // 道標2

  // 右側エリア：魔王城とその周囲をぐるっと囲む池（お堀）
  // 池の範囲: c = 33..40, r = 0..5
  for (var r = 0; r <= 5; r++) {
    for (var c = 33; c <= 40; c++) {
      g[r][c] = 3;
    }
  }
  // 魔王城本体（2x2: c = 36..37, r = 1..2）
  g[1][36] = 9; g[1][37] = 9;
  g[2][36] = 9; g[2][37] = 9;

  // お城の正面入り口から南の岸へ架かる縦橋（c = 36..37, r = 3..5）
  g[3][36] = 5; g[3][37] = 5;
  g[4][36] = 5; g[4][37] = 5;
  g[5][36] = 5; g[5][37] = 5;

  // お城周辺の装飾（木と岩山）
  g[8][32] = 1; g[10][34] = 2; g[7][41] = 1; g[10][40] = 2; g[11][38] = 1;

  return g;
}

function hideLegacyFieldUI() {
  var ids = [
    'fieldLocationBadge',
    'fieldEncounterBadge',
    'fieldMessage',
    'fieldToggleMoveBtn',
    'fieldSkipToBossBtn'
  ];
  for (var i = 0; i < ids.length; i++) {
    var el = document.getElementById(ids[i]);
    if (el) el.classList.add('hidden');
  }
  var msgEl = document.getElementById('fieldMessage');
  if (msgEl && msgEl.parentElement && msgEl.parentElement.parentElement) {
    var row = msgEl.parentElement.parentElement;
    if (row.id !== 'phaseField') row.classList.add('hidden');
  }
}

function showFieldPanel() {
  var panels = document.querySelectorAll('.phase-panel');
  for (var i = 0; i < panels.length; i++) {
    panels[i].classList.add('hidden');
  }
  var pf = document.getElementById('phaseField');
  if (pf) pf.classList.remove('hidden');
  hideLegacyFieldUI();
}

// パーティ6人のSVGスプライト（1コマ目・2コマ目）を確実にImage化してキャッシュ
function buildPartySpriteCache() {
  fieldState.spriteFrames = {};
  if (typeof state === 'undefined' || !state.party || state.party.length === 0) return;

  var tempBox = document.createElement('div');
  tempBox.style.cssText = 'position:fixed;left:-9999px;top:-9999px;visibility:hidden;pointer-events:none;';
  document.body.appendChild(tempBox);

  var serializer = new XMLSerializer();

  for (var i = 0; i < state.party.length; i++) {
    var p = state.party[i];
    if (typeof renderRacerSpriteSvg !== 'function') continue;

    tempBox.innerHTML = renderRacerSpriteSvg(p, p.gender, '');
    var svgs = tempBox.querySelectorAll('svg');
    if (svgs.length > 0) {
      var frames = [];
      for (var s = 0; s < svgs.length; s++) {
        var svgEl = svgs[s];
        svgEl.classList.remove('hidden', 'dq-frame-1', 'dq-frame-2');
        svgEl.style.display = 'block';
        svgEl.style.opacity = '1';
        svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svgEl.setAttribute('width', '32');
        svgEl.setAttribute('height', '32');
        var svgStr = serializer.serializeToString(svgEl);
        var img = new Image();
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
        frames.push(img);
      }
      fieldState.spriteFrames[p.teiban] = frames;
    }
  }

  document.body.removeChild(tempBox);
}

function initField() {
  if (fieldState.rafId) {
    cancelAnimationFrame(fieldState.rafId);
    fieldState.rafId = null;
  }

  hideLegacyFieldUI();

  if (typeof state !== 'undefined' && state.party.length === 0 && typeof buildPartyStats === 'function') {
    buildPartyStats();
  }

  fieldState.grid = createFieldGrid();
  fieldState.clearedEncounters = 0;
  fieldState.encounterTriggered = {};
  fieldState.running = true;
  fieldState.paused = false;
  fieldState.finished = false;
  fieldState.animTick = 0;

  // 左端の出発地点から右へ進み、川橋を渡り、道中戦3回を経て池の橋からお城へ入るルート
  fieldState.waypoints = [
    { x: 2.0,  y: 6.5 },
    { x: 9.0,  y: 6.5, encounterIdx: 0 }, // 1戦目（川の手前）
    { x: 15.5, y: 6.5 },                  // 川の横橋を渡る
    { x: 21.5, y: 6.5, encounterIdx: 1 }, // 2戦目（草原中央）
    { x: 29.5, y: 6.5, encounterIdx: 2 }, // 3戦目（お城エリア手前）
    { x: 37.0, y: 6.5 },                  // 池の正面（橋のたもと）へ移動
    { x: 37.0, y: 4.5 },                  // 池に架かる木の橋を渡る
    { x: 37.0, y: 2.6 }                   // 魔王城の入り口へ進入
  ];

  fieldState.wpIndex = 1;
  fieldState.x = fieldState.waypoints[0].x;
  fieldState.y = fieldState.waypoints[0].y;
  fieldState.cameraX = 0;
  fieldState.trail = [];
  for (var i = 0; i < 120; i++) {
    fieldState.trail.push({ x: Math.max(1.2, fieldState.x - i * 0.03), y: fieldState.y });
  }

  buildPartySpriteCache();
  renderFieldCanvas();

  fieldState.lastTime = performance.now();
  fieldState.rafId = requestAnimationFrame(loopField);
}

// 他のスクリプトからの呼び出し名ゆれをすべて吸収
window.initField = initField;
window.initPhaseField = initField;
window.startField = initField;
window.startFieldPhase = initField;
window.initFieldPhase = initField;
window.enterPhaseField = initField;
window.renderField = initField;

// #phaseField が表示された瞬間に自動スタート
document.addEventListener('DOMContentLoaded', function() {
  hideLegacyFieldUI();
  var pf = document.getElementById('phaseField');
  if (!pf || typeof MutationObserver === 'undefined') return;
  var obs = new MutationObserver(function() {
    if (!pf.classList.contains('hidden') && !fieldState.running && !fieldState.finished) {
      initField();
    }
  });
  obs.observe(pf, { attributes: true, attributeFilter: ['class'] });
});

function loopField(now) {
  if (fieldState.finished) return;
  var dt = Math.min(0.05, (now - fieldState.lastTime) / 1000);
  fieldState.lastTime = now;

  if (!fieldState.paused) {
    fieldState.animTick += dt;
    updateFieldWalk(dt);
    renderFieldCanvas();
  }

  fieldState.rafId = requestAnimationFrame(loopField);
}

function updateFieldWalk(dt) {
  if (fieldState.wpIndex >= fieldState.waypoints.length) {
    enterDemonCastle();
    return;
  }

  var target = fieldState.waypoints[fieldState.wpIndex];
  var dx = target.x - fieldState.x;
  var dy = target.y - fieldState.y;
  var dist = Math.hypot(dx, dy);
  var speed = 4.2; // 移動速度（マス/秒）

  if (dist <= speed * dt) {
    fieldState.x = target.x;
    fieldState.y = target.y;
    recordTrailPoint(fieldState.x, fieldState.y);

    if (typeof target.encounterIdx === 'number' && !fieldState.encounterTriggered[target.encounterIdx]) {
      fieldState.encounterTriggered[target.encounterIdx] = true;
      fieldState.wpIndex++;
      triggerFieldMobEncounter(target.encounterIdx);
      return;
    }

    fieldState.wpIndex++;
    if (fieldState.wpIndex >= fieldState.waypoints.length) {
      enterDemonCastle();
    }
  } else {
    fieldState.x += (dx / dist) * speed * dt;
    fieldState.y += (dy / dist) * speed * dt;
    recordTrailPoint(fieldState.x, fieldState.y);
  }
}

function recordTrailPoint(nx, ny) {
  var head = fieldState.trail[0];
  if (!head || Math.hypot(nx - head.x, ny - head.y) >= 0.05) {
    fieldState.trail.unshift({ x: nx, y: ny });
    if (fieldState.trail.length > 180) fieldState.trail.pop();
  }
}

function triggerFieldMobEncounter(idx) {
  fieldState.paused = true;
  var tpl = FIELD_MOB_TEMPLATES[idx % FIELD_MOB_TEMPLATES.length];

  if (typeof SoundFX !== 'undefined' && SoundFX.attack) {
    SoundFX.attack();
  }

  setTimeout(function() {
    if (typeof initMobBattleInPhase3 === 'function') {
      initMobBattleInPhase3(tpl, function onMobCleared() {
        fieldState.clearedEncounters++;
        showFieldPanel();
        fieldState.lastTime = performance.now();
        fieldState.paused = false;
      });
      if (typeof goToPhase === 'function') {
        goToPhase(3);
      } else {
        var panels = document.querySelectorAll('.phase-panel');
        for (var i = 0; i < panels.length; i++) panels[i].classList.add('hidden');
        var p3 = document.getElementById('phase3');
        if (p3) p3.classList.remove('hidden');
      }
    } else {
      fieldState.clearedEncounters++;
      fieldState.lastTime = performance.now();
      fieldState.paused = false;
    }
  }, 260);
}

function enterDemonCastle() {
  if (fieldState.finished) return;
  fieldState.finished = true;
  fieldState.running = false;
  fieldState.paused = true;
  if (fieldState.rafId) {
    cancelAnimationFrame(fieldState.rafId);
    fieldState.rafId = null;
  }

  if (typeof SoundFX !== 'undefined' && SoundFX.confirm) {
    SoundFX.confirm();
  }

  setTimeout(function() {
    if (typeof initBattle === 'function') initBattle();
    if (typeof goToPhase === 'function') {
      goToPhase(3);
    } else {
      var panels = document.querySelectorAll('.phase-panel');
      for (var i = 0; i < panels.length; i++) panels[i].classList.add('hidden');
      var p3 = document.getElementById('phase3');
      if (p3) p3.classList.remove('hidden');
    }
  }, 300);
}

// ============================================================================
// Canvas 描画（スクロールカメラ・元のFC風ドット絵・お城の池と橋・6人隊列）
// ============================================================================
function renderFieldCanvas() {
  var canvas = document.getElementById('fieldCanvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  var ts = fieldState.tileSize;
  var cols = fieldState.cols;
  var rows = fieldState.rows;
  var grid = fieldState.grid;
  var worldW = cols * ts;

  // カメラ追従（左端から右のお城エリアまで滑らかにスクロール）
  var targetCamX = fieldState.x * ts - canvas.width * 0.42;
  var maxCamX = Math.max(0, worldW - canvas.width);
  targetCamX = Math.max(0, Math.min(maxCamX, targetCamX));
  fieldState.cameraX += (targetCamX - fieldState.cameraX) * 0.18;
  var camX = Math.round(fieldState.cameraX);

  var startCol = Math.max(0, Math.floor(camX / ts));
  var endCol = Math.min(cols - 1, Math.ceil((camX + canvas.width) / ts));
  var waveShift = Math.floor(fieldState.animTick * 2.5) % 2;

  ctx.save();
  ctx.translate(-camX, 0);

  // 1. 地形タイル描画
  for (var r = 0; r < rows; r++) {
    for (var c = startCol; c <= endCol; c++) {
      var t = grid[r][c];
      var px = c * ts;
      var py = r * ts;

      if (t === 3 || t === 9) {
        drawWaterTile(ctx, grid, c, r, px, py, ts, waveShift);
      } else if (t === 4) {
        drawHorizontalBridgeTile(ctx, px, py, ts);
      } else if (t === 5) {
        drawVerticalBridgeTile(ctx, c === 36, px, py, ts);
      } else {
        drawGrassTile(ctx, c, r, px, py, ts);
        if (t === 1) drawTwinTrees(ctx, px, py, ts);
        else if (t === 2) drawTwinPeakMountain(ctx, px, py, ts);
        else if (t === 6) drawSignpost(ctx, px, py, ts);
      }
    }
  }

  // 2. 魔王城（池の中央の石垣島 + 3塔の石造城: c = 36..37, r = 1..2）
  drawDemonCastle(ctx, 36 * ts, 1 * ts, ts * 2);

  // 3. パーティ6名の行進描画
  var party = (typeof state !== 'undefined' && state.party) ? state.party : [];
  if (party.length > 0 && Object.keys(fieldState.spriteFrames).length === 0) {
    buildPartySpriteCache();
  }

  var count = Math.min(6, party.length || 6);
  var walkFrame = Math.floor(fieldState.animTick * 6) % 2;

  for (var idx = count - 1; idx >= 0; idx--) {
    var trailIndex = Math.min(fieldState.trail.length - 1, idx * 14);
    var pos = fieldState.trail[trailIndex] || { x: fieldState.x - idx * 0.75, y: fieldState.y };
    var p = party[idx];
    var fIdx = (walkFrame + (idx % 2)) % 2;
    var bob = fIdx === 1 ? -2 : 0;

    var size = ts;
    var sx = Math.round(pos.x * ts - size * 0.5);
    var sy = Math.round(pos.y * ts - size * 0.65) + bob;

    var frames = p ? fieldState.spriteFrames[p.teiban] : null;
    var img = (frames && frames.length > 0) ? frames[fIdx % frames.length] : null;

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, sx, sy, size, size);
    } else {
      drawFallbackDQHero(ctx, sx, sy, size, idx, p ? p.gender : 'M', fIdx);
    }
  }

  ctx.restore();
}

// 元の画面と同じFC風草原タイル
function drawGrassTile(ctx, c, r, px, py, ts) {
  ctx.fillStyle = '#00b400';
  ctx.fillRect(px, py, ts, ts);

  ctx.fillStyle = '#003800';
  for (var y = 2; y < ts; y += 5) {
    for (var x = 2; x < ts; x += 5) {
      var hash = ((c * 19 + x * 3) ^ (r * 31 + y * 7)) & 7;
      if (hash === 1 || hash === 5) {
        ctx.fillRect(px + x, py + y, 2, 1);
      } else if (hash === 3) {
        ctx.fillRect(px + x + 1, py + y + 1, 1, 2);
      }
    }
  }
}

// 元の画面と同じ水タイル＋岸辺の水色縁取り
function drawWaterTile(ctx, grid, c, r, px, py, ts, waveShift) {
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(px, py, ts, ts);

  var wx = waveShift * 3;
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(px + 3 + wx, py + 6, 9, 2);
  ctx.fillRect(px + 17 - wx, py + 13, 10, 2);
  ctx.fillRect(px + 5 + wx, py + 21, 10, 2);
  ctx.fillRect(px + 18 - wx, py + 28, 9, 2);

  var isWaterLike = function(cc, rr) {
    if (rr < 0 || rr >= grid.length || cc < 0 || cc >= grid[0].length) return true;
    var v = grid[rr][cc];
    return v === 3 || v === 4 || v === 5 || v === 9;
  };
  ctx.fillStyle = '#7dd3fc';
  if (!isWaterLike(c, r - 1)) ctx.fillRect(px, py, ts, 3);
  if (!isWaterLike(c, r + 1)) ctx.fillRect(px, py + ts - 3, ts, 3);
  if (!isWaterLike(c - 1, r)) ctx.fillRect(px, py, 3, ts);
  if (!isWaterLike(c + 1, r)) ctx.fillRect(px + ts - 3, py, 3, ts);
}

// 元の画面と同じ横橋
function drawHorizontalBridgeTile(ctx, px, py, ts) {
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(px, py, ts, ts);

  ctx.fillStyle = '#000000';
  ctx.fillRect(px, py + 3, ts, ts - 6);

  ctx.fillStyle = '#92400e';
  ctx.fillRect(px, py + 5, ts, ts - 10);

  ctx.fillStyle = '#d97706';
  ctx.fillRect(px, py + 4, ts, 2);
  ctx.fillRect(px, py + ts - 6, ts, 2);

  ctx.fillStyle = '#000000';
  for (var x = 3; x < ts; x += 6) {
    ctx.fillRect(px + x, py + 6, 2, ts - 12);
  }
}

// お城の池に架かる縦橋（2マス幅で1本の木の橋）
function drawVerticalBridgeTile(ctx, isLeftHalf, px, py, ts) {
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(px, py, ts, ts);

  var bx = isLeftHalf ? px + 3 : px;
  var bw = ts - 3;

  ctx.fillStyle = '#92400e';
  ctx.fillRect(bx, py, bw, ts);

  for (var y = 0; y < ts; y += 6) {
    ctx.fillStyle = '#b45309';
    ctx.fillRect(bx, py + y + 1, bw, 4);
    ctx.fillStyle = '#000000';
    ctx.fillRect(bx, py + y + 5, bw, 1);
  }

  if (isLeftHalf) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(px + 2, py, 2, ts);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(px + 4, py, 3, ts);
  } else {
    ctx.fillStyle = '#d97706';
    ctx.fillRect(px + ts - 7, py, 3, ts);
    ctx.fillStyle = '#000000';
    ctx.fillRect(px + ts - 4, py, 2, ts);
  }
}

// 元の画面と同じ2本木タイル
function drawTwinTrees(ctx, px, py, ts) {
  var offsets = [3, 18];
  for (var i = 0; i < 2; i++) {
    var tx = px + offsets[i];
    var ty = py + 3;

    // 黒輪郭
    ctx.fillStyle = '#000000';
    ctx.fillRect(tx + 2, ty, 7, 19);
    ctx.fillRect(tx + 1, ty + 2, 9, 15);
    ctx.fillRect(tx + 3, ty + 19, 5, 7);

    // 葉（濃緑＋ハイライト緑）
    ctx.fillStyle = '#15803d';
    ctx.fillRect(tx + 2, ty + 2, 7, 15);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(tx + 3, ty + 2, 4, 11);

    // 幹
    ctx.fillStyle = '#92400e';
    ctx.fillRect(tx + 4, ty + 19, 3, 6);
  }
}

// 元の画面と同じ「双耳峰（左の低い峰＋右の高い峰・岩の割れ目・明暗差）」の岩山
function drawTwinPeakMountain(ctx, px, py, ts) {
  // 黒アウトライン（左峰＋右峰のギザギザシルエット）
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 5, py + 7, 9, 21);   // 左峰外枠
  ctx.fillRect(px + 3, py + 11, 26, 17); // 山裾外枠
  ctx.fillRect(px + 14, py + 4, 12, 24); // 右峰（高い方）外枠

  // ベース岩肌（ミディアムグレー）
  ctx.fillStyle = '#6b7280';
  ctx.fillRect(px + 6, py + 9, 8, 17);
  ctx.fillRect(px + 5, py + 12, 22, 14);
  ctx.fillRect(px + 15, py + 6, 10, 20);

  // 左側斜面のハイライト（ライトグレー）
  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(px + 6, py + 9, 4, 14);
  ctx.fillRect(px + 5, py + 13, 3, 11);
  ctx.fillRect(px + 15, py + 6, 4, 15);

  // 右側斜面の影（ダークグレー）
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(px + 22, py + 8, 3, 18);
  ctx.fillRect(px + 24, py + 12, 3, 14);

  // 2つの峰の間の黒い岩割れ目ライン
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 13, py + 8, 2, 15);
  ctx.fillRect(px + 11, py + 15, 2, 7);
}

// 元の画面と同じ立て札
function drawSignpost(ctx, px, py, ts) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 8, py + 4, 16, 15);
  ctx.fillRect(px + 14, py + 19, 4, 10);

  ctx.fillStyle = '#b45309';
  ctx.fillRect(px + 10, py + 6, 12, 11);
  ctx.fillRect(px + 15, py + 19, 2, 9);

  ctx.fillStyle = '#fef08a';
  ctx.fillRect(px + 12, py + 9, 8, 2);
  ctx.fillRect(px + 12, py + 13, 6, 2);
}

// 元の画面と同じ魔王城（池に浮かぶ石垣島の上の3塔の石造城）
function drawDemonCastle(ctx, px, py, size) {
  // 池に浮かぶ石垣の島
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(px + 1, py + size - 10, size - 2, 10);
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 3, py + size - 8, size - 6, 8);
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(px + 5, py + size - 7, size - 10, 6);

  // 城の外枠（黒アウトライン）
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 6, py + 16, size - 12, size - 20);
  ctx.fillRect(px + 6, py + 8, 14, 12);
  ctx.fillRect(px + size - 20, py + 8, 14, 12);
  ctx.fillRect(px + size / 2 - 10, py + 3, 20, 16);

  // 石壁ベース（グレー）
  ctx.fillStyle = '#737373';
  ctx.fillRect(px + 8, py + 18, size - 16, size - 24);
  ctx.fillRect(px + 8, py + 10, 10, 10);
  ctx.fillRect(px + size - 18, py + 10, 10, 10);
  ctx.fillRect(px + size / 2 - 8, py + 5, 16, 15);

  // ハイライト
  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(px + 9, py + 19, 10, size - 26);
  ctx.fillRect(px + size / 2 - 7, py + 6, 6, 12);

  // 窓・狭間
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 11, py + 12, 3, 5);
  ctx.fillRect(px + size - 14, py + 12, 3, 5);
  ctx.fillRect(px + size / 2 - 2, py + 8, 4, 6);

  // 正面城門入り口（橋と直結）
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + size / 2 - 7, py + size - 22, 14, 18);
  ctx.fillStyle = '#374151';
  ctx.fillRect(px + size / 2 - 5, py + size - 20, 10, 16);
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + size / 2 - 3, py + size - 18, 6, 14);
}

// SVG読み込み前の瞬間にも元の6人と同じデザインで描画するフォールバック
function drawFallbackDQHero(ctx, x, y, size, idx, gender, frame) {
  var u = Math.max(2, Math.floor(size / 16));
  var ox = x + Math.floor((size - u * 16) / 2);
  var oy = y + Math.floor((size - u * 16) / 2);
  var px = function(gx, gy, gw, gh, col) {
    ctx.fillStyle = col;
    ctx.fillRect(ox + gx * u, oy + gy * u, gw * u, gh * u);
  };

  // 黒輪郭ベース
  px(4, 1, 8, 12, '#000000');
  px(3, 3, 10, 9, '#000000');

  if (idx === 0) {
    // 1番手：赤道着＋赤ハチマキの格闘家
    px(4, 2, 8, 2, '#ef4444');
    px(5, 4, 6, 4, '#fed7aa');
    px(6, 5, 1, 2, '#000000'); px(9, 5, 1, 2, '#000000');
    px(4, 8, 8, 4, '#f97316');
  } else if (idx === 1) {
    // 2番手：青チャイナ服
    px(4, 2, 8, 3, '#451a03');
    px(5, 4, 6, 4, '#fed7aa');
    px(6, 5, 1, 2, '#000000'); px(9, 5, 1, 2, '#000000');
    px(4, 8, 8, 4, '#2563eb');
  } else if (idx === 2) {
    // 3番手：角付き兜の戦士
    px(3, 1, 2, 3, '#f8fafc'); px(11, 1, 2, 3, '#f8fafc');
    px(4, 2, 8, 4, '#94a3b8');
    px(5, 5, 6, 3, '#fed7aa');
    px(4, 8, 8, 4, '#64748b');
  } else if (idx === 3) {
    // 4番手：カラフルなピエロ
    px(4, 1, 4, 3, '#ef4444'); px(8, 1, 4, 3, '#3b82f6');
    px(5, 4, 6, 4, '#ffffff');
    px(4, 8, 4, 4, '#facc15'); px(8, 8, 4, 4, '#ec4899');
  } else {
    // 5・6番手：緑バンダナ＋茶ベスト
    px(4, 2, 8, 3, '#16a34a');
    px(5, 4, 6, 4, '#fed7aa');
    px(6, 5, 1, 2, '#000000'); px(9, 5, 1, 2, '#000000');
    px(4, 8, 8, 4, '#92400e');
  }

  // 足（2コマ歩行）
  if (frame === 0) {
    px(4, 12, 3, 2, '#000000');
    px(9, 12, 3, 3, '#000000');
  } else {
    px(4, 12, 3, 3, '#000000');
    px(9, 12, 3, 2, '#000000');
  }
}

// ============================================================================
// Phase 3（道中雑魚戦）から呼ばれるモンスタードット絵SVG
// ============================================================================
function renderMobSvg(template) {
  var id = template && template.id ? template.id : 'bat';
  if (id === 'slime') {
    return '<svg viewBox="0 0 16 16" class="w-16 h-16" shape-rendering="crispEdges">' +
      '<rect x="6" y="2" width="4" height="2" fill="#38bdf8"/>' +
      '<rect x="4" y="4" width="8" height="2" fill="#0284c7"/>' +
      '<rect x="2" y="6" width="12" height="6" fill="#0ea5e9"/>' +
      '<rect x="3" y="12" width="10" height="2" fill="#0369a1"/>' +
      '<rect x="5" y="7" width="2" height="2" fill="#ffffff"/>' +
      '<rect x="9" y="7" width="2" height="2" fill="#ffffff"/>' +
      '<rect x="6" y="7" width="1" height="2" fill="#000000"/>' +
      '<rect x="10" y="7" width="1" height="2" fill="#000000"/>' +
      '<rect x="6" y="10" width="4" height="1" fill="#ef4444"/>' +
    '</svg>';
  }
  if (id === 'golem') {
    return '<svg viewBox="0 0 16 16" class="w-16 h-16" shape-rendering="crispEdges">' +
      '<rect x="4" y="2" width="8" height="4" fill="#94a3b8"/>' +
      '<rect x="6" y="4" width="1" height="1" fill="#ef4444"/>' +
      '<rect x="9" y="4" width="1" height="1" fill="#ef4444"/>' +
      '<rect x="2" y="6" width="12" height="6" fill="#64748b"/>' +
      '<rect x="1" y="7" width="2" height="6" fill="#475569"/>' +
      '<rect x="13" y="7" width="2" height="6" fill="#475569"/>' +
      '<rect x="4" y="12" width="3" height="3" fill="#475569"/>' +
      '<rect x="9" y="12" width="3" height="3" fill="#475569"/>' +
    '</svg>';
  }
  return '<svg viewBox="0 0 16 16" class="w-16 h-16" shape-rendering="crispEdges">' +
    '<rect x="1" y="4" width="4" height="3" fill="#7e22ce"/>' +
    '<rect x="11" y="4" width="4" height="3" fill="#7e22ce"/>' +
    '<rect x="2" y="7" width="3" height="2" fill="#581c87"/>' +
    '<rect x="11" y="7" width="3" height="2" fill="#581c87"/>' +
    '<rect x="5" y="5" width="6" height="6" fill="#3b0764"/>' +
    '<rect x="6" y="3" width="1" height="2" fill="#3b0764"/>' +
    '<rect x="9" y="3" width="1" height="2" fill="#3b0764"/>' +
    '<rect x="6" y="7" width="1" height="1" fill="#facc15"/>' +
    '<rect x="9" y="7" width="1" height="1" fill="#facc15"/>' +
    '<rect x="7" y="9" width="2" height="1" fill="#ffffff"/>' +
  '</svg>';
}
