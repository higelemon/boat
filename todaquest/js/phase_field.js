// ============================================================================
// Phase Field: ボートレース戸田モデルマップ（フラッシュ＋渦巻き暗転演出・完全オート）
// ============================================================================
var fieldState = {
  cols: 46,
  rows: 18,
  tileSize: 32,
  grid: [],
  waypoints: [],
  wpIndex: 0,
  x: 1.5,
  y: 7.5,
  cameraX: 0,
  cameraY: 0,
  zoom: 1,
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
  partyNodes: [],
  encounterEffect: {
    active: false,
    progress: 0,
    duration: 0.90,
    isBoss: false,
    order: []
  }
};

var FIELD_MOB_TEMPLATES = [
  { id: 'bat',   name: 'フライングこうもり', hp: 460, atk: 24, gold: 120, bg: 'pic/bgnormal.png' },
  { id: 'slime', name: '引き波スライム',     hp: 490, atk: 26, gold: 140, bg: 'pic/bgnormal.png' },
  { id: 'golem', name: '荒川リバーゴーレム', hp: 840, atk: 30, gold: 180, bg: 'pic/bgbridge.png' }
];

// 戦闘ステージの背景画像切り替えヘルパー
function setBattleStageBackground(bgPath) {
  var box = document.getElementById('battleStageBox');
  if (!box) {
    var mobWrap = document.getElementById('mobStageWrap');
    if (mobWrap && mobWrap.parentElement) {
      box = mobWrap.parentElement;
      box.id = 'battleStageBox';
    }
  }
  if (!box) return;
  box.style.backgroundImage = bgPath ? "url('" + bgPath + "')" : 'none';
  box.style.backgroundSize = 'cover';
  box.style.backgroundPosition = 'center';
  box.style.backgroundRepeat = 'no-repeat';
}
window.setBattleStageBackground = setBattleStageBackground;

// スマホ・PC共通のズーム倍率とキャンバス解像度（縦拡張版）
function getFieldViewportConfig() {
  return { width: 520, height: 680, zoom: 1.48 };
}

// ============================================================================
// ドラクエ風8bitエンカウント効果音（Web Audio API）
// ============================================================================
function playDQEncounterSound(isBoss) {
  try {
    if (typeof state !== 'undefined' && state.soundEnabled === false) return;
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    var ctx = (typeof SoundFX !== 'undefined' && SoundFX.ctx) ? SoundFX.ctx : new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();

    var now = ctx.currentTime;
    var notes = isBoss
      ? [987.77, 880.00, 783.99, 698.46, 659.25, 587.33, 523.25, 440.00, 146.83]
      : [1046.50, 932.33, 830.61, 739.99, 659.25, 587.33, 523.25, 196.00];

    for (var i = 0; i < notes.length; i++) {
      var isLast = (i === notes.length - 1);
      var start = now + i * 0.055;
      var dur = isLast ? 0.36 : 0.065;

      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = isLast ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(notes[i], start);
      if (isLast) {
        osc.frequency.exponentialRampToValueAtTime(notes[i] * 0.55, start + dur);
      }

      gain.gain.setValueAtTime(isLast ? 0.16 : 0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.01);
    }
  } catch (e) {
    if (typeof SoundFX !== 'undefined' && SoundFX.attack) SoundFX.attack();
  }
}

// ============================================================================
// 渦巻き暗転ワイプ用のブロック順序計算（外周から中心へスパイラル状に暗転）
// ============================================================================
function buildSpiralWipeOrder(cols, rows) {
  var visited = [];
  for (var r = 0; r < rows; r++) {
    visited.push(new Array(cols).fill(false));
  }
  var dr = [0, 1, 0, -1];
  var dc = [1, 0, -1, 0];
  var r = 0, c = 0, dir = 0;
  var order = [];

  for (var i = 0; i < cols * rows; i++) {
    order.push({ c: c, r: r });
    visited[r][c] = true;
    var nr = r + dr[dir];
    var nc = c + dc[dir];
    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || visited[nr][nc]) {
      dir = (dir + 1) % 4;
      nr = r + dr[dir];
      nc = c + dc[dir];
    }
    r = nr;
    c = nc;
  }
  return order;
}

// エンカウント演出を開始し、完了後にコールバックを実行
function startDQEncounterTransition(isBoss, onComplete) {
  fieldState.paused = true;
  fieldState.encounterEffect.active = true;
  fieldState.encounterEffect.progress = 0;
  fieldState.encounterEffect.duration = isBoss ? 1.10 : 0.85;
  fieldState.encounterEffect.isBoss = !!isBoss;
  fieldState.encounterEffect.order = buildSpiralWipeOrder(16, 12);

  playDQEncounterSound(isBoss);

  var startTime = performance.now();
  function stepTransition(now) {
    var elapsed = (now - startTime) / 1000;
    var p = Math.min(1, elapsed / fieldState.encounterEffect.duration);
    fieldState.encounterEffect.progress = p;
    renderFieldCanvas();

    if (p < 1) {
      requestAnimationFrame(stepTransition);
    } else {
      setTimeout(function() {
        fieldState.encounterEffect.active = false;
        fieldState.encounterEffect.progress = 0;
        if (typeof onComplete === 'function') onComplete();
      }, 80);
    }
  }
  requestAnimationFrame(stepTransition);
}

// タイル定義:
// 0:草原, 1:木(2本), 2:山(岩山), 3:川(水面), 4:橋(斜張橋の橋桁), 5:道(砂利道), 6:道標, 9:城
function createFieldGrid() {
  var cols = 46;
  var rows = 18;
  var g = [];
  for (var r = 0; r < rows; r++) {
    var row = [];
    for (var c = 0; c < cols; c++) row.push(0);
    g.push(row);
  }

  // 上側エリア（2マス拡張分＋既存）
  g[0][3] = 1; g[0][8] = 1; g[0][14] = 1; g[0][18] = 1;
  g[1][6] = 1; g[1][12] = 1; g[1][20] = 1;
  g[2][1] = 1; g[2][5] = 1; g[2][10] = 1; g[2][15] = 1; g[2][19] = 1;
  g[4][3] = 1; g[5][8] = 1; g[4][13] = 1; g[5][18] = 1;

  // 下側エリア（既存＋2マス拡張分）
  g[9][1] = 1; g[11][3] = 1; g[13][2] = 1; g[10][9] = 1;
  g[14][5] = 1; g[15][1] = 1; g[15][7] = 1; g[15][11] = 1;
  g[16][3] = 1; g[16][9] = 1; g[17][6] = 1; g[17][12] = 1;
  g[9][6] = 6;

  // 岩山
  for (var r = 9; r <= 13; r++) {
    for (var c = 14; c <= 20; c++) {
      g[r][c] = 2;
    }
  }
  g[14][15] = 2; g[14][16] = 2; g[14][17] = 2; g[14][18] = 2; g[14][19] = 2;
  g[15][13] = 1; g[15][20] = 1;
  g[16][15] = 1; g[16][18] = 1; g[17][14] = 1; g[17][20] = 1;

  // 道
  for (var c = 0; c <= 13; c++) {
    g[7][c] = 5;
  }
  for (var c = 13; c <= 21; c++) {
    g[8][c] = 5;
  }

  // 川（荒川）
  for (var r = 0; r < rows; r++) {
    for (var c = 22; c <= 37; c++) {
      g[r][c] = 3;
    }
  }

  // 橋（斜張橋）
  for (var c = 22; c <= 37; c++) {
    g[8][c] = 4;
  }

  // 魔王城エリア
  g[8][38] = 5;
  for (var r = 6; r <= 8; r++) {
    for (var c = 39; c <= 41; c++) {
      g[r][c] = 9;
    }
  }
  g[1][41] = 1; g[2][39] = 1; g[3][43] = 2; g[4][44] = 1;
  g[11][40] = 1; g[12][43] = 2; g[14][39] = 1; g[14][44] = 1;
  g[16][41] = 1; g[17][43] = 2;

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
// 本物のキャラクタースプライト（renderRacerSpriteSvg）をズーム倍率連動で配置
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

function getActiveFieldParty() {
  var party = (typeof state !== 'undefined' && state.party) ? state.party : [];
  return party.filter(function(p) { return !p.isAbsent; });
}

function buildFieldPartySprites() {
  var layer = ensureFieldPartyLayer();
  if (!layer) return;

  var activeParty = getActiveFieldParty();
  if (activeParty.length === 0 || typeof renderRacerSpriteSvg !== 'function') return;

  layer.innerHTML = '';
  fieldState.partyNodes = [];

  var count = Math.min(6, activeParty.length);
  for (var idx = count - 1; idx >= 0; idx--) {
    var p = activeParty[idx];
    var holder = document.createElement('div');
    holder.style.position = 'absolute';
    holder.style.imageRendering = 'pixelated';
    holder.innerHTML = renderRacerSpriteSvg(p, p.gender, 'w-full h-full');
    layer.appendChild(holder);
    fieldState.partyNodes[idx] = holder;
  }
}

function updateFieldPartySpritePositions(camX, camY, zoom) {
  var activeParty = getActiveFieldParty();
  if (activeParty.length > 0 && fieldState.partyNodes.length !== Math.min(6, activeParty.length)) {
    buildFieldPartySprites();
  }

  var canvas = document.getElementById('fieldCanvas');
  var cw = canvas ? canvas.width : 520;
  var ch = canvas ? canvas.height : 680;
  var ts = fieldState.tileSize;
  var spriteWorldSize = 36;
  var spriteScreenSize = spriteWorldSize * zoom;

  var wPct = (spriteScreenSize / cw * 100).toFixed(3) + '%';
  var hPct = (spriteScreenSize / ch * 100).toFixed(3) + '%';

  for (var idx = 0; idx < fieldState.partyNodes.length; idx++) {
    var node = fieldState.partyNodes[idx];
    if (!node) continue;

    var trailIndex = Math.min(fieldState.trail.length - 1, idx * 14);
    var pos = fieldState.trail[trailIndex] || { x: fieldState.x - idx * 0.75, y: fieldState.y };

    var screenX = (pos.x * ts - spriteWorldSize * 0.5) * zoom - camX;
    var screenY = (pos.y * ts - spriteWorldSize * 0.68) * zoom - camY;

    node.style.width = wPct;
    node.style.height = hPct;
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
  fieldState.encounterEffect.active = false;
  fieldState.encounterEffect.progress = 0;

  fieldState.waypoints = [
    { x: 1.5,  y: 7.5 },
    { x: 7.5,  y: 7.5, encounterIdx: 0 },
    { x: 13.5, y: 7.5 },
    { x: 13.5, y: 8.5 },
    { x: 18.5, y: 8.5, encounterIdx: 1 },
    { x: 30.0, y: 8.5, encounterIdx: 2 },
    { x: 38.5, y: 8.5 },
    { x: 40.3, y: 8.5 }
  ];

  fieldState.wpIndex = 1;
  fieldState.x = fieldState.waypoints[0].x;
  fieldState.y = fieldState.waypoints[0].y;
  fieldState.cameraX = 0;
  fieldState.cameraY = 0;
  fieldState.trail = [];
  for (var i = 0; i < 120; i++) {
    fieldState.trail.push({ x: Math.max(0.5, fieldState.x - i * 0.035), y: fieldState.y });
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
  var speed = 4.4;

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
  var tpl = FIELD_MOB_TEMPLATES[idx % FIELD_MOB_TEMPLATES.length];
  setBattleStageBackground(tpl.bg || 'pic/bgnormal.png');

  startDQEncounterTransition(false, function() {
    if (typeof initMobBattleInPhase3 === 'function') {
      initMobBattleInPhase3(tpl, function onMobCleared() {
        fieldState.clearedEncounters++;
        showFieldPanel();
        renderFieldCanvas();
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
  });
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

  setBattleStageBackground('pic/bgboss.png');

  startDQEncounterTransition(true, function() {
    if (typeof initBattle === 'function') initBattle();
    setBattleStageBackground('pic/bgboss.png');
    if (typeof goToPhase === 'function') {
      goToPhase(3);
    } else {
      var panels = document.querySelectorAll('.phase-panel');
      for (var i = 0; i < panels.length; i++) panels[i].classList.add('hidden');
      var p3 = document.getElementById('phase3');
      if (p3) p3.classList.remove('hidden');
    }
  });
}

// ============================================================================
// Canvas 描画（スマホ拡大ズーム・フラッシュ＆渦巻き暗転オーバーレイ）
// ============================================================================
function renderFieldCanvas() {
  var canvas = document.getElementById('fieldCanvas');
  if (!canvas) return;

  var vp = getFieldViewportConfig();
  if (canvas.width !== vp.width) canvas.width = vp.width;
  if (canvas.height !== vp.height) canvas.height = vp.height;
  var zoom = vp.zoom;
  fieldState.zoom = zoom;

  var ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  if (!fieldState.grid || fieldState.grid.length === 0) {
    fieldState.grid = createFieldGrid();
  }

  var ts = fieldState.tileSize;
  var cols = fieldState.cols;
  var rows = fieldState.rows;
  var grid = fieldState.grid;
  var worldW = cols * ts * zoom;
  var worldH = rows * ts * zoom;

  var targetCamX = fieldState.x * ts * zoom - canvas.width * 0.48;
  var maxCamX = Math.max(0, worldW - canvas.width);
  targetCamX = Math.max(0, Math.min(maxCamX, targetCamX));
  fieldState.cameraX += (targetCamX - fieldState.cameraX) * 0.18;
  var camX = Math.round(fieldState.cameraX);

  var targetCamY = fieldState.y * ts * zoom - canvas.height * 0.56;
  var maxCamY = Math.max(0, worldH - canvas.height);
  targetCamY = Math.max(0, Math.min(maxCamY, targetCamY));
  fieldState.cameraY += (targetCamY - fieldState.cameraY) * 0.18;
  var camY = Math.round(fieldState.cameraY);

  var effTs = ts * zoom;
  var startCol = Math.max(0, Math.floor(camX / effTs));
  var endCol = Math.min(cols - 1, Math.ceil((camX + canvas.width) / effTs));
  var waveShift = Math.floor(fieldState.animTick * 2.5) % 2;

  ctx.save();
  ctx.translate(-camX, -camY);
  ctx.scale(zoom, zoom);

  for (var r = 0; r < rows; r++) {
    for (var c = startCol; c <= endCol; c++) {
      var t = grid[r][c];
      var px = c * ts;
      var py = r * ts;

      if (t === 3) {
        drawWaterTile(ctx, grid, c, r, px, py, ts, waveShift);
      } else if (t === 4) {
        drawHorizontalBridgeTile(ctx, px, py, ts);
      } else if (t === 5) {
        drawRoadTile(ctx, grid, c, r, px, py, ts);
      } else {
        drawGrassTile(ctx, c, r, px, py, ts);
        if (t === 1) drawTwinTrees(ctx, px, py, ts);
        else if (t === 2) drawTwinPeakMountain(ctx, px, py, ts);
        else if (t === 6) drawSignpost(ctx, px, py, ts);
      }
    }
  }

  drawDemonCastle(ctx, 39 * ts, 6 * ts, ts * 3);
  drawCableStayedBridgeTower(ctx, ts);

  ctx.restore();

  updateFieldPartySpritePositions(camX, camY, zoom);

  if (fieldState.encounterEffect && fieldState.encounterEffect.active) {
    drawDQEncounterOverlay(ctx, canvas.width, canvas.height);
  }
}

function drawDQEncounterOverlay(ctx, cw, ch) {
  var ef = fieldState.encounterEffect;
  var p = ef.progress;

  // 1. 遭遇直後の2連白フラッシュ（0.00 〜 0.28）
  if (p < 0.28) {
    var flashPhase = Math.floor(p / 0.07);
    if (flashPhase % 2 === 0) {
      ctx.fillStyle = ef.isBoss ? 'rgba(254, 202, 202, 0.72)' : 'rgba(255, 255, 255, 0.78)';
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  // 2. SFC版ドラクエ風・外周から中心への渦巻き黒ブロック暗転（0.24 〜 1.00）
  if (p >= 0.24) {
    var wipeP = Math.min(1, (p - 0.24) / 0.76);
    var cols = 16;
    var rows = 12;
    var order = ef.order;
    var fillCount = Math.ceil(order.length * wipeP);
    var cellW = Math.ceil(cw / cols);
    var cellH = Math.ceil(ch / rows);

    ctx.fillStyle = '#000000';
    for (var i = 0; i < fillCount; i++) {
      var cell = order[i];
      ctx.fillRect(cell.c * cellW, cell.r * cellH, cellW + 1, cellH + 1);
    }
  }
}

function drawPixelLine(ctx, x0, y0, x1, y1, color) {
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  var dx = Math.abs(x1 - x0);
  var dy = Math.abs(y1 - y0);
  var sx = (x0 < x1) ? 1 : -1;
  var sy = (y0 < y1) ? 1 : -1;
  var err = dx - dy;

  ctx.fillStyle = color;
  while (true) {
    ctx.fillRect(x0, y0, 1, 1);
    if (x0 === x1 && y0 === y1) break;
    var e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
}

function drawCableStayedBridgeTower(ctx, ts) {
  var bridgeTopY = 8 * ts + 4;
  var bridgeBottomY = 8 * ts + 25;
  var towerCenterX = Math.round(23.5 * ts);
  var towerTopY = Math.round(3.05 * ts);
  var crossBeamY = Math.round(5.1 * ts);

  var lampCols = [26.2, 29.5, 32.8, 36.1];
  for (var i = 0; i < lampCols.length; i++) {
    var lx = Math.round(lampCols[i] * ts);
    ctx.fillStyle = '#334155';
    ctx.fillRect(lx, bridgeTopY - 12, 2, 12);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(lx - 1, bridgeTopY - 13, 4, 2);
  }

  var rightTargets = [37.4, 35.4, 33.4, 31.4, 29.4, 27.4, 25.4];
  for (var rIdx = 0; rIdx < rightTargets.length; rIdx++) {
    var startY = towerTopY + 18 + rIdx * 8;
    var endX = Math.round(rightTargets[rIdx] * ts);
    drawPixelLine(ctx, towerCenterX + 7, startY, endX, bridgeTopY, '#1e293b');
    drawPixelLine(ctx, towerCenterX + 7, startY + 1, endX, bridgeTopY + 1, '#64748b');
  }

  var leftTargets = [20.4, 21.2, 22.0, 22.7];
  for (var lIdx = 0; lIdx < leftTargets.length; lIdx++) {
    var lStartY = towerTopY + 22 + lIdx * 10;
    var lEndX = Math.round(leftTargets[lIdx] * ts);
    drawPixelLine(ctx, towerCenterX - 7, lStartY, lEndX, bridgeTopY, '#1e293b');
    drawPixelLine(ctx, towerCenterX - 7, lStartY + 1, lEndX, bridgeTopY + 1, '#64748b');
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(towerCenterX - 15, bridgeBottomY, 30, 12);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(towerCenterX - 13, bridgeBottomY, 26, 10);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(towerCenterX + 3, bridgeBottomY, 10, 10);

  for (var y = towerTopY; y <= bridgeBottomY; y++) {
    var progress = (y - towerTopY) / (bridgeBottomY - towerTopY);
    var spread = Math.round(progress * 4);
    var legW = 5 + Math.round(progress * 2);

    var leftOuterX = towerCenterX - 7 - spread;
    var rightOuterX = towerCenterX + 7 + spread;

    if (y >= towerTopY + 10) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(leftOuterX - 1, y, legW + 2, 1);
      ctx.fillStyle = '#fefce8';
      ctx.fillRect(leftOuterX, y, legW - 2, 1);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(leftOuterX + legW - 2, y, 2, 1);
    }

    var topTaper = Math.max(0, 6 - (y - towerTopY));
    var rX = rightOuterX - legW + Math.floor(topTaper * 0.5);
    var rW = Math.max(2, legW - Math.floor(topTaper * 0.5));
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(rX - 1, y, rW + 2, 1);
    ctx.fillStyle = '#fefce8';
    ctx.fillRect(rX, y, Math.max(1, rW - 2), 1);
    if (rW > 2) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(rX + rW - 2, y, 2, 1);
    }
  }

  var beamH = 22;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(towerCenterX - 6, crossBeamY - 1, 12, beamH + 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(towerCenterX - 5, crossBeamY, 10, beamH - 3);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(towerCenterX - 5, crossBeamY + beamH - 3, 10, 3);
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

function drawRoadTile(ctx, grid, c, r, px, py, ts) {
  ctx.fillStyle = '#d97706';
  ctx.fillRect(px, py, ts, ts);

  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);

  ctx.fillStyle = '#92400e';
  var seed = (c * 17 + r * 23) % 4;
  ctx.fillRect(px + 5 + seed, py + 6, 3, 2);
  ctx.fillRect(px + 18 - seed, py + 11, 3, 2);
  ctx.fillRect(px + 9 + seed, py + 21, 3, 2);
  ctx.fillRect(px + 22 - seed, py + 24, 3, 2);

  var isRoadLike = function(cc, rr) {
    if (rr < 0 || rr >= grid.length || cc < 0 || cc >= grid[0].length) return true;
    var v = grid[rr][cc];
    return v === 5 || v === 4 || v === 9;
  };
  ctx.fillStyle = '#78350f';
  if (!isRoadLike(c, r - 1)) ctx.fillRect(px, py, ts, 2);
  if (!isRoadLike(c, r + 1)) ctx.fillRect(px, py + ts - 2, ts, 2);
  if (!isRoadLike(c - 1, r)) ctx.fillRect(px, py, 2, ts);
  if (!isRoadLike(c + 1, r)) ctx.fillRect(px + ts - 2, py, 2, ts);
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
    return v === 3 || v === 4;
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

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(px, py + 3, ts, ts - 8);

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(px, py + 5, ts, ts - 15);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(px, py + 4, ts, 2);
  ctx.fillRect(px, py + ts - 11, ts, 2);

  ctx.fillStyle = '#fefce8';
  ctx.fillRect(px, py + ts - 9, ts, 3);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(px, py + ts - 6, ts, 2);

  ctx.fillStyle = '#64748b';
  for (var x = 2; x < ts; x += 8) {
    ctx.fillRect(px + x, py + 4, 1, 2);
    ctx.fillRect(px + x, py + ts - 11, 1, 2);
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
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 8, py + 24, size - 16, size - 26);
  ctx.fillRect(px + 8, py + 12, 18, 16);
  ctx.fillRect(px + size - 26, py + 12, 18, 16);
  ctx.fillRect(px + size / 2 - 14, py + 4, 28, 24);

  ctx.fillStyle = '#737373';
  ctx.fillRect(px + 11, py + 26, size - 22, size - 30);
  ctx.fillRect(px + 11, py + 14, 12, 14);
  ctx.fillRect(px + size - 23, py + 14, 12, 14);
  ctx.fillRect(px + size / 2 - 11, py + 7, 22, 21);

  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(px + 13, py + 28, 14, size - 34);
  ctx.fillRect(px + size / 2 - 9, py + 9, 8, 17);

  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 15, py + 17, 4, 7);
  ctx.fillRect(px + size - 19, py + 17, 4, 7);
  ctx.fillRect(px + size / 2 - 2, py + 12, 4, 8);

  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 6, py + size - 30, 22, 26);
  ctx.fillStyle = '#374151';
  ctx.fillRect(px + 8, py + size - 28, 18, 24);
  ctx.fillStyle = '#000000';
  ctx.fillRect(px + 11, py + size - 24, 12, 20);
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
