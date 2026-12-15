// ============================================================================
// Phase Field: フィールド移動（お城の池と橋・完全オート進行）
// ============================================================================
var fieldState = {
  cols: 20,
  rows: 12,
  tileSize: 40,
  grid: [],
  waypoints: [],
  wpIndex: 0,
  x: 0.8,
  y: 3.5,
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
  spriteFrames: {} // { teiban: [canvasFrame1, canvasFrame2] }
};

var FIELD_MOB_TEMPLATES = [
  { id: 'bat',   name: 'フライングこうもり', hp: 260, atk: 24, gold: 120 },
  { id: 'slime', name: '引き波スライム',     hp: 290, atk: 26, gold: 140 },
  { id: 'golem', name: '荒川リバーゴーレム', hp: 340, atk: 30, gold: 180 }
];

// タイル定義:
// 0:草原, 1:木(2本), 2:岩山, 3:水(川・お城の池), 4:横橋, 5:縦橋(お城の橋), 6:道標, 9:魔王城(池上の石垣島)
function createFieldGrid() {
  return [
    [3, 3, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 3, 3, 3, 2, 2, 2, 0],
    [3, 3, 1, 0, 0, 0, 0, 0, 0, 0, 3, 3, 9, 9, 3, 3, 2, 2, 2, 0],
    [3, 3, 0, 0, 0, 0, 0, 0, 1, 0, 3, 3, 9, 9, 3, 3, 2, 2, 2, 0],
    [4, 4, 0, 0, 2, 0, 0, 0, 0, 0, 3, 3, 5, 5, 3, 3, 2, 2, 2, 0],
    [3, 3, 0, 0, 0, 1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 3, 2, 2, 2, 0],
    [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 2, 2, 0],
    [3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 0],
    [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 2, 2, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2, 0, 1, 2, 2, 2, 0],
    [0, 0, 1, 1, 2, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1, 1, 2, 2, 2, 0],
    [3, 0, 1, 1, 2, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1, 1, 2, 2, 2, 0]
  ];
}

function showFieldPanel() {
  var panels = document.querySelectorAll('.phase-panel');
  for (var i = 0; i < panels.length; i++) {
    panels[i].classList.add('hidden');
  }
  var pf = document.getElementById('phaseField');
  if (pf) pf.classList.remove('hidden');
}

// SVGの<rect>群を同期的に16x16ドット絵Canvasへ変換（非同期Image読み込み失敗を完全回避）
function rasterizeSvgElementToCanvas(svgEl) {
  var vb = (svgEl.getAttribute('viewBox') || '0 0 16 16').trim().split(/[\s,]+/);
  var w = parseInt(vb[2], 10) || 16;
  var h = parseInt(vb[3], 10) || 16;

  var off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  var octx = off.getContext('2d');
  octx.imageSmoothingEnabled = false;

  var rects = svgEl.querySelectorAll('rect');
  for (var i = 0; i < rects.length; i++) {
    var r = rects[i];
    var fill = r.getAttribute('fill');
    if (!fill || fill === 'none' || fill === 'transparent') continue;
    var x = parseFloat(r.getAttribute('x') || '0');
    var y = parseFloat(r.getAttribute('y') || '0');
    var rw = parseFloat(r.getAttribute('width') || '1');
    var rh = parseFloat(r.getAttribute('height') || '1');
    var op = r.getAttribute('opacity') || r.getAttribute('fill-opacity');
    octx.globalAlpha = op !== null ? parseFloat(op) : 1;
    octx.fillStyle = fill;
    octx.fillRect(x, y, rw, rh);
  }
  octx.globalAlpha = 1;
  return off;
}

function buildPartySpriteCache() {
  fieldState.spriteFrames = {};
  if (typeof state === 'undefined' || !state.party) return;

  var parser = new DOMParser();
  for (var i = 0; i < state.party.length; i++) {
    var p = state.party[i];
    if (typeof renderRacerSpriteSvg !== 'function') continue;
    var rawHtml = renderRacerSpriteSvg(p, p.gender, 'w-10 h-10');
    var doc = parser.parseFromString(rawHtml, 'text/html');
    var svgs = doc.querySelectorAll('svg');
    if (svgs.length > 0) {
      var frames = [];
      for (var s = 0; s < svgs.length; s++) {
        frames.push(rasterizeSvgElementToCanvas(svgs[s]));
      }
      fieldState.spriteFrames[p.teiban] = frames;
    }
  }
}

function initField() {
  if (fieldState.rafId) {
    cancelAnimationFrame(fieldState.rafId);
    fieldState.rafId = null;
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

  // 左の橋から出発 → 草原（道中戦3回） → 池の前の橋を渡る → 魔王城に入るルート
  fieldState.waypoints = [
    { x: 0.8,  y: 3.5 },
    { x: 2.5,  y: 3.5 },
    { x: 3.8,  y: 6.5, encounterIdx: 0 },
    { x: 7.5,  y: 6.5, encounterIdx: 1 },
    { x: 11.2, y: 6.5, encounterIdx: 2 },
    { x: 13.0, y: 4.6 }, // 池の手前（橋の正面）
    { x: 13.0, y: 3.5 }, // 池に架かる橋を渡る
    { x: 13.0, y: 2.45 } // 魔王城の入り口へ進入
  ];

  fieldState.wpIndex = 1;
  fieldState.x = fieldState.waypoints[0].x;
  fieldState.y = fieldState.waypoints[0].y;
  fieldState.trail = [];
  for (var i = 0; i < 90; i++) {
    fieldState.trail.push({ x: fieldState.x - i * 0.04, y: fieldState.y });
  }

  buildPartySpriteCache();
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

document.addEventListener('DOMContentLoaded', function() {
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
  var speed = 3.2;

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
    if (fieldState.trail.length > 140) fieldState.trail.pop();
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
// Canvas 描画（DQ風ドットマップ・お城の池と橋・2コマ歩行パーティ）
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
  var waveShift = Math.floor(fieldState.animTick * 2.5) % 2;

  for (var r = 0; r < rows; r++) {
    for (var c = 0; c < cols; c++) {
      var t = grid[r][c];
      var px = c * ts;
      var py = r * ts;

      if (t === 3 || t === 9) {
        // 池タイル（お城の土台下も水面にして緑の四角が浮かないようにする）
        drawWaterTile(ctx, grid, c, r, px, py, ts, waveShift);
      } else if (t === 4) {
        drawHorizontalBridgeTile(ctx, px, py, ts);
      } else if (t === 5) {
        drawVerticalBridgeTile(ctx, c === 12, px, py, ts);
      } else {
        drawGrassTile(ctx, c, r, px, py, ts);
        if (t === 1) drawTwinTrees(ctx, px, py, ts);
        else if (t === 2) drawRockMountain(ctx, px, py, ts);
        else if (t === 6) drawSignpost(ctx, px, py, ts);
      }
    }
  }

  // 魔王城（池の中央の石垣島 + 城本体: cols 12..13, rows 1..2）
  drawDemonCastle(ctx, 12 * ts, 1 * ts, ts * 2);

  // パーティ6名の行進描画（2コマ歩行アニメーション）
  var party = (typeof state !== 'undefined' && state.party) ? state.party : [];
  var count = Math.min(6, party.length);
  var walkFrame = Math.floor(fieldState.animTick * 5) % 2;

  for (var idx = count - 1; idx >= 0; idx--) {
    var trailIndex = Math.min(fieldState.trail.length - 1, idx * 12);
    var pos = fieldState.trail[trailIndex] || { x: fieldState.x - idx * 0.65, y: fieldState.y };
    var p = party[idx];
    var fIdx = (walkFrame + (idx % 2)) % 2;
    var bob = fIdx === 1 ? -2 : 0;

    var size = Math.round(ts * 0.9);
    var sx = Math.round(pos.x * ts - size * 0.5);
    var sy = Math.round(pos.y * ts - size * 0.6) + bob;

    var frames = p ? fieldState.spriteFrames[p.teiban] : null;
    if (frames && frames.length > 0) {
      var spriteCanvas = frames[fIdx % frames.length];
      ctx.drawImage(spriteCanvas, sx, sy, size, size);
    }
  }
}

function drawGrassTile(ctx, c, r, px, py, ts) {
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(px, py, ts, ts);

  // ファミコンDQ風の細かい1pxドット草模様
  ctx.fillStyle = '#052e16';
  for (var y = 3; y < ts; y += 6) {
    for (var x = 3; x < ts; x += 6) {
      var h = ((c * 13 + x) ^ (r * 29 + y)) & 7;
      if (h === 1 || h === 4) {
        ctx.fillRect(px + x, py + y, 1, 1);
      } else if (h === 2) {
        ctx.fillRect(px + x + 1, py + y + 1, 1, 1);
      }
    }
  }
}

function drawWaterTile(ctx, grid, c, r, px, py, ts, waveShift) {
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(px, py, ts, ts);

  // 水平ドット波紋
  var wx = waveShift * 3;
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(px + 4 + wx, py + 8, 10, 2);
  ctx.fillRect(px + 20 - wx, py + 16, 12, 2);
  ctx.fillRect(px + 6 + wx, py + 26, 12, 2);
  ctx.fillRect(px + 22 - wx, py + 34, 10, 2);

  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(px + 7 + wx, py + 8, 4, 2);
  ctx.fillRect(px + 23 - wx, py + 26, 4, 2);

  // 陸地と接する岸辺の白水色ライン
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

  ctx.fillStyle = '#92400e';
  ctx.fillRect(px, py + 4, ts, ts - 8);
  ctx.fillStyle = '#d97706';
  ctx.fillRect(px, py + 4, ts, 3);
  ctx.fillRect(px, py + ts - 7, ts, 3);

  ctx.fillStyle = '#451a03';
  for (var x = 4; x < ts; x += 8) {
    ctx.fillRect(px + x, py + 7, 2, ts - 14);
  }
}

function drawVerticalBridgeTile(ctx, isLeftHalf, px, py, ts) {
  // 下地の池
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(px, py, ts, ts);

  // 2マス幅で1本の大きな木の橋になるように描画
  var bx = isLeftHalf ? px + 4 : px;
  var bw = ts - 4;

  ctx.fillStyle = '#92400e';
  ctx.fillRect(bx, py, bw, ts);

  // 横板の木目と影
  for (var y = 0; y < ts; y += 8) {
    ctx.fillStyle = '#b45309';
    ctx.fillRect(bx, py + y + 1, bw, 5);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(bx, py + y + 6, bw, 2);
  }

  // 外側の手すり（左端と右端のみ）
  if (isLeftHalf) {
    ctx.fillStyle = '#020617';
    ctx.fillRect(px + 2, py, 2, ts);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(px + 4, py, 4, ts);
  } else {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(px + ts - 8, py, 4, ts);
    ctx.fillStyle = '#020617';
    ctx.fillRect(px + ts - 4, py, 2, ts);
  }
}

function drawTwinTrees(ctx, px, py, ts) {
  var offsets = [5, 22];
  for (var i = 0; i < 2; i++) {
    var tx = px + offsets[i];
    var ty = py + 5;
    // 丸みのあるドット木シルエット
    ctx.fillStyle = '#020617';
    ctx.fillRect(tx + 3, ty, 7, 22);
    ctx.fillRect(tx + 1, ty + 2, 11, 18);
    ctx.fillRect(tx + 4, ty + 22, 5, 7);

    ctx.fillStyle = '#15803d';
    ctx.fillRect(tx + 3, ty + 1, 7, 20);
    ctx.fillRect(tx + 2, ty + 3, 9, 16);

    ctx.fillStyle = '#22c55e';
    ctx.fillRect(tx + 3, ty + 2, 5, 11);

    ctx.fillStyle = '#92400e';
    ctx.fillRect(tx + 5, ty + 22, 3, 6);
  }
}

function drawRockMountain(ctx, px, py, ts) {
  ctx.fillStyle = '#020617';
  ctx.fillRect(px + 4, py + 10, ts - 8, ts - 14);
  ctx.fillRect(px + 8, py + 4, ts - 16, 8);

  ctx.fillStyle = '#64748b';
  ctx.fillRect(px + 6, py + 11, ts - 12, ts - 17);
  ctx.fillRect(px + 10, py + 6, ts - 20, 7);

  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(px + 8, py + 12, 10, 12);
  ctx.fillRect(px + 12, py + 7, 8, 6);

  ctx.fillStyle = '#334155';
  ctx.fillRect(px + 22, py + 14, 10, 16);
}

function drawSignpost(ctx, px, py, ts) {
  ctx.fillStyle = '#020617';
  ctx.fillRect(px + 10, py + 6, 20, 18);
  ctx.fillRect(px + 17, py + 24, 6, 12);
  ctx.fillStyle = '#b45309';
  ctx.fillRect(px + 12, py + 8, 16, 14);
  ctx.fillRect(px + 18, py + 24, 4, 11);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(px + 14, py + 12, 12, 2);
  ctx.fillRect(px + 14, py + 16, 8, 2);
}

function drawDemonCastle(ctx, px, py, size) {
  // 池に浮かぶ石垣の小島（城の土台）
  ctx.fillStyle = '#7dd3fc';
  ctx.fillRect(px + 2, py + size - 12, size - 4, 12);
  ctx.fillStyle = '#020617';
  ctx.fillRect(px + 4, py + size - 10, size - 8, 10);
  ctx.fillStyle = '#475569';
  ctx.fillRect(px + 6, py + size - 8, size - 12, 8);

  // 城の外枠（黒アウトライン）
  ctx.fillStyle = '#020617';
  ctx.fillRect(px + 8, py + 20, size - 16, size - 24);
  ctx.fillRect(px + 8, py + 10, 16, 14);
  ctx.fillRect(px + size - 24, py + 10, 16, 14);
  ctx.fillRect(px + size / 2 - 12, py + 4, 24, 20);

  // 石壁ベース
  ctx.fillStyle = '#64748b';
  ctx.fillRect(px + 10, py + 22, size - 20, size - 28);
  ctx.fillRect(px + 10, py + 12, 12, 12);
  ctx.fillRect(px + size - 22, py + 12, 12, 12);
  ctx.fillRect(px + size / 2 - 10, py + 6, 20, 18);

  // ハイライト
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(px + 12, py + 24, 14, size - 32);
  ctx.fillRect(px + size / 2 - 8, py + 8, 8, 14);

  // 狭間（窓）
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(px + 14, py + 15, 4, 6);
  ctx.fillRect(px + size - 18, py + 15, 4, 6);
  ctx.fillRect(px + size / 2 - 2, py + 10, 4, 7);

  // 正面入り口ゲート（橋と直結）
  ctx.fillStyle = '#090d16';
  ctx.fillRect(px + size / 2 - 9, py + size - 26, 18, 22);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(px + size / 2 - 9, py + size - 28, 18, 2);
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
