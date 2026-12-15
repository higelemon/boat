// ============================================================================
// Phase Field: 広大なフィールド移動（本物のキャラグラフィック・池と橋・完全オート）
// ============================================================================
var fieldState = {
  cols: 46,
  rows: 14,
  tileSize: 32,
  grid: [],
  waypoints: [],
  wpIndex: 0,
  x: 0.6,
  y: 5.5,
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
  partyNodes: []
};

var FIELD_MOB_TEMPLATES = [
  { id: 'bat',   name: 'フライングこうもり', hp: 260, atk: 24, gold: 120 },
  { id: 'slime', name: '引き波スライム',     hp: 290, atk: 26, gold: 140 },
  { id: 'golem', name: '荒川リバーゴーレム', hp: 340, atk: 30, gold: 180 }
];

// タイル定義:
// 0:草原, 1:木(2本), 2:岩山, 3:水(川・お城の池), 4:横橋, 5:縦橋(お城の橋), 6:道標, 9:魔王城(池上の石垣島)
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
  for (var c = 2; c < cols; c++) {
    g[0][c] = (c % 3 === 1) ? 2 : 1;
    g[12][c] = (c % 3 === 2) ? 2 : 1;
    g[13][c] = (c % 3 === 0) ? 2 : 1;
  }
  // 右端の岩山壁
  for (var r = 0; r < rows; r++) {
    g[r][43] = 2;
    g[r][44] = 2;
    g[r][45] = 2;
  }

  // 左端の川（c = 0..1）と横橋（r = 5）
  for (var r = 0; r < rows; r++) {
    g[r][0] = 3;
    g[r][1] = 3;
  }
  g[5][0] = 4;
  g[5][1] = 4;
  g[6][1] = 0;
  g[7][1] = 0;

  // 草原エリアの木・岩山・道標
  g[2][3] = 1; g[3][6] = 2; g[2][11] = 1; g[4][8] = 1;
  g[8][3] = 1; g[9][10] = 6; g[10][10] = 1; g[9][16] = 2;
  g[2][18] = 1; g[4][22] = 2; g[3][26] = 1; g[2][30] = 1;
  g[8][20] = 1; g[9][24] = 6; g[10][27] = 2; g[8][31] = 1;

  // 右側エリア：魔王城とその周囲をぐるっと囲む池（お堀）
  for (var r = 0; r <= 6; r++) {
    for (var c = 34; c <= 41; c++) {
      g[r][c] = 3;
    }
  }
  // 魔王城本体（2x2: c = 37..38, r = 1..2）
  g[1][37] = 9; g[1][38] = 9;
  g[2][37] = 9; g[2][38] = 9;

  // お城の正面入り口から南の岸へ架かる縦橋（c = 37..38, r = 3..6）
  g[3][37] = 5; g[3][38] = 5;
  g[4][37] = 5; g[4][38] = 5;
  g[5][37] = 5; g[5][38] = 5;
  g[6][37] = 5; g[6][38] = 5;

  // お城周辺の装飾
  g[9][34] = 2; g[8][42] = 1; g[10][41] = 2; g[11][39] = 1;

  return g;
}

function showFieldPanel() {
  var panels = document.querySelectorAll('.phase-panel');
  for (var i = 0; i < panels.length; i++) {
    panels[i].classList.add('hidden');
  }
  var pf = document.getElementById('phaseField');
  if (pf) {
    pf.classList.remove('hidden');
    var win = pf.querySelector('.dq-window');
    if (win) win.classList.remove('hidden');
  }
}

// ============================================================================
// 本物のキャラクタースプライト（renderRacerSpriteSvg）をマップ上に配置
// ============================================================================
function ensureFieldPartyLayer() {
  var canvas = document.getElementById('fieldCanvas');
  if (!canvas || !canvas.parentElement) return null;

  var parent = canvas.parentElement;
  if (getComputedStyle(parent).position === 'static') {
    parent.style.position = 'relative';
  }

  var layer = document.getElementById('fieldPartyLayer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'fieldPartyLayer';
    layer.className = 'absolute inset-0 pointer-events-none overflow-hidden';
    layer.style.zIndex = '10';
    parent.appendChild(layer);
  }
  return layer;
}

function buildFieldPartySprites() {
  var layer = ensureFieldPartyLayer();
  if (!layer) return;

  var party = (typeof state !== 'undefined' && state.party) ? state.party : [];
  if (party.length === 0 || typeof renderRacerSpriteSvg !== 'function') return;

  layer.innerHTML = '';
  fieldState.partyNodes = [];

  var count = Math.min(6, party.length);
  for (var idx = count - 1; idx >= 0; idx--) {
    var p = party[idx];
    var holder = document.createElement('div');
    holder.style.position = 'absolute';
    holder.style.width = '4.5%';
    holder.style.height = '8.0357%';
    holder.style.imageRendering = 'pixelated';
    holder.innerHTML = renderRacerSpriteSvg(p, p.gender, 'w-full h-full');
    layer.appendChild(holder);
    fieldState.partyNodes[idx] = holder;
  }
}

function updateFieldPartySpritePositions(camX) {
  var party = (typeof state !== 'undefined' && state.party) ? state.party : [];
  if (party.length > 0 && fieldState.partyNodes.length !== Math.min(6, party.length)) {
    buildFieldPartySprites();
  }

  var canvas = document.getElementById('fieldCanvas');
  var cw = canvas ? canvas.width : 800;
  var ch = canvas ? canvas.height : 448;
  var ts = fieldState.tileSize;
  var size = 36;

  for (var idx = 0; idx < fieldState.partyNodes.length; idx++) {
    var node = fieldState.partyNodes[idx];
    if (!node) continue;

    var trailIndex = Math.min(fieldState.trail.length - 1, idx * 14);
    var pos = fieldState.trail[trailIndex] || { x: fieldState.x - idx * 0.75, y: fieldState.y };

    var screenX = pos.x * ts - size * 0.5 - camX;
    var screenY = pos.y * ts - size * 0.65;

    node.style.left = (screenX / cw * 100).toFixed(3) + '%';
    node.style.top = (screenY / ch * 100).toFixed(3) + '%';
  }
}

function initField() {
  if (fieldState.rafId) {
    cancelAnimationFrame(fieldState.rafId);
    fieldState.rafId = null;
  }

  var pf = document.getElementById('phaseField');
  if (pf) {
    var win = pf.querySelector('.dq-window');
    if (win) win.classList.remove('hidden');
  }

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

  // 左端の川橋を渡って出発 → 草原を右へ進み道中戦3回 → 池の橋を渡って魔王城へ入るルート
  fieldState.waypoints = [
    { x: 0.6,  y: 5.5 },
    { x: 2.8,  y: 5.5 },
    { x: 9.5,  y: 5.8, encounterIdx: 0 },
    { x: 19.5, y: 6.2, encounterIdx: 1 },
    { x: 29.5, y: 6.5, encounterIdx: 2 },
    { x: 38.0, y: 7.2 },
    { x: 38.0, y: 4.8 },
    { x: 38.0, y: 2.7 }
  ];

  fieldState.wpIndex = 1;
  fieldState.x = fieldState.waypoints[0].x;
  fieldState.y = fieldState.waypoints[0].y;
  fieldState.cameraX = 0;
  fieldState.trail = [];
  for (var i = 0; i < 120; i++) {
    fieldState.trail.push({ x: fieldState.x - i * 0.035, y: fieldState.y });
  }

  buildFieldPartySprites();
  renderFieldCanvas();

  fieldState.lastTime = performance.now();
  fieldState.rafId = requestAnimationFrame(loopField);
}

window.initField = initField;
window.initPhaseField = initField;
window.startField = initField;
window.startFieldPhase = initField;
window.initFieldPhase = initField;
window.enterPhaseField = initField;
window.renderField = initField;
window.openField = initField;
window.showField = initField;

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
  var speed = 4.2;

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
      var p3 = document.getElementById('phase3');
      if (p3 && p3.classList.contains('hidden')) {
        if (typeof goToPhase === 'function') {
          goToPhase(3);
        } else {
          var panels = document.querySelectorAll('.phase-panel');
          for (var i = 0; i < panels.length; i++) panels[i].classList.add('hidden');
          p3.classList.remove('hidden');
        }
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
// Canvas 描画（スクロールカメラ・FC風ドット絵・お城の池と橋）
// ============================================================================
function renderFieldCanvas() {
  var canvas = document.getElementById('fieldCanvas');
  if (!canvas) return;
  if (canvas.width !== 800) canvas.width = 800;
  if (canvas.height !== 448) canvas.height = 448;

  var ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  if (!fieldState.grid || fieldState.grid.length === 0) {
    fieldState.grid = createFieldGrid();
  }

  var ts = fieldState.tileSize;
  var cols = fieldState.cols;
  var rows = fieldState.rows;
  var grid = fieldState.grid;
  var worldW = cols * ts;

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
        drawVerticalBridgeTile(ctx, c === 37, px, py, ts);
      } else {
        drawGrassTile(ctx, c, r, px, py, ts);
        if (t === 1) drawTwinTrees(ctx, px, py, ts);
        else if (t === 2) drawTwinPeakMountain(ctx, px, py, ts);
        else if (t === 6) drawSignpost(ctx, px, py, ts);
      }
    }
  }

  drawDemonCastle(ctx, 37 * ts, 1 * ts, ts * 2);

  ctx.restore();

  updateFieldPartySpritePositions(camX);
}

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

function drawTwinTrees(ctx, px, py, ts) {
  var offsets = [3, 18];
  for (var i = 0; i < 2; i++) {
    var tx = px + offsets[i];
    var ty = py + 3;

    ctx.fillStyle = '#000000';
    ctx.fillRect(tx + 2, ty, 7, 19);
    ctx.fillRect(tx + 1, ty + 2, 9, 15);
    ctx.fillRect(tx + 3, ty + 19, 5, 7);

    ctx.fillStyle = '#15803d';
    ctx.fillRect(tx + 2, ty + 2, 7, 15);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(tx + 3, ty + 2, 4, 11);

    ctx.fillStyle = '#92400e';
    ctx.fillRect(tx + 4, ty + 19, 3, 6);
  }
}

function drawTwinPeakMountain(ctx, px, py, ts) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 5, py + 7, 9, 21);
  ctx.fillRect(px + 3, py + 11, 26, 17);
  ctx.fillRect(px + 14, py + 4, 12, 24);

  ctx.fillStyle = '#6b7280';
  ctx.fillRect(px + 6, py + 9, 8, 17);
  ctx.fillRect(px + 5, py + 12, 22, 14);
  ctx.fillRect(px + 15, py + 6, 10, 20);

  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(px + 6, py + 9, 4, 14);
  ctx.fillRect(px + 5, py + 13, 3, 11);
  ctx.fillRect(px + 15, py + 6, 4, 15);

  ctx.fillStyle = '#4b5563';
  ctx.fillRect(px + 22, py + 8, 3, 18);
  ctx.fillRect(px + 24, py + 12, 3, 14);

  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 13, py + 8, 2, 15);
  ctx.fillRect(px + 11, py + 15, 2, 7);
}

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

function drawDemonCastle(ctx, px, py, size) {
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(px + 1, py + size - 10, size - 2, 10);
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 3, py + size - 8, size - 6, 8);
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(px + 5, py + size - 7, size - 10, 6);

  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 6, py + 16, size - 12, size - 20);
  ctx.fillRect(px + 6, py + 8, 14, 12);
  ctx.fillRect(px + size - 20, py + 8, 14, 12);
  ctx.fillRect(px + size / 2 - 10, py + 3, 20, 16);

  ctx.fillStyle = '#737373';
  ctx.fillRect(px + 8, py + 18, size - 16, size - 24);
  ctx.fillRect(px + 8, py + 10, 10, 10);
  ctx.fillRect(px + size - 18, py + 10, 10, 10);
  ctx.fillRect(px + size / 2 - 8, py + 5, 16, 15);

  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(px + 9, py + 19, 10, size - 26);
  ctx.fillRect(px + size / 2 - 7, py + 6, 6, 12);

  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 11, py + 12, 3, 5);
  ctx.fillRect(px + size - 14, py + 12, 3, 5);
  ctx.fillRect(px + size / 2 - 2, py + 8, 4, 6);

  ctx.fillStyle = '#000000';
  ctx.fillRect(px + size / 2 - 7, py + size - 22, 14, 18);
  ctx.fillStyle = '#374151';
  ctx.fillRect(px + size / 2 - 5, py + size - 20, 10, 16);
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + size / 2 - 3, py + size - 18, 6, 14);
}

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

// ============================================================================
// 即時初期化・画面表示監視
// ============================================================================
(function bootstrapField() {
  fieldState.grid = createFieldGrid();
  renderFieldCanvas();

  function watchAndStart() {
    renderFieldCanvas();
    var pf = document.getElementById('phaseField');
    if (pf && typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function() {
        if (!pf.classList.contains('hidden')) {
          if (!fieldState.running && !fieldState.finished) initField();
        } else if (!fieldState.paused) {
          fieldState.finished = false;
        }
      });
      obs.observe(pf, { attributes: true, attributeFilter: ['class'] });
    }
    setInterval(function() {
      var el = document.getElementById('phaseField');
      if (el && !el.classList.contains('hidden') && !fieldState.running && !fieldState.finished) {
        initField();
      }
    }, 150);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', watchAndStart);
  } else {
    watchAndStart();
  }
})();
