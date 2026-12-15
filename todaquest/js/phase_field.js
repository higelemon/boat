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
  spriteCache: {}
};

var FIELD_MOB_TEMPLATES = [
  { id: 'bat',   name: 'フライングこうもり', hp: 260, atk: 24, gold: 120 },
  { id: 'slime', name: '引き波スライム',     hp: 290, atk: 26, gold: 140 },
  { id: 'golem', name: '荒川リバーゴーレム', hp: 340, atk: 30, gold: 180 }
];

// タイル定義:
// 0:草原, 1:木(2本), 2:岩山, 3:水(川・お城の池), 4:横橋, 5:縦橋(お城の橋), 6:道標, 9:魔王城(2x2)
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

function buildPartySpriteCache() {
  fieldState.spriteCache = {};
  if (typeof state === 'undefined' || !state.party) return;

  for (var i = 0; i < state.party.length; i++) {
    (function(p) {
      if (typeof renderRacerSpriteSvg !== 'function') return;
      var rawHtml = renderRacerSpriteSvg(p, p.gender, 'w-10 h-10');
      var match = rawHtml.match(/<svg[\s\S]*?<\/svg>/i);
      if (!match) return;
      var svgStr = match[0];
      if (svgStr.indexOf('xmlns=') === -1) {
        svgStr = svgStr.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      var img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
      fieldState.spriteCache[p.teiban] = img;
    })(state.party[i]);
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
    { x: 13.0, y: 4.8 }, // 池の手前（橋の正面）
    { x: 13.0, y: 3.5 }, // 池に架かる縦橋を渡る
    { x: 13.0, y: 2.4 }  // 魔王城の入り口へ進入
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

// 呼び出し関数名のゆれをすべて吸収
window.initField = initField;
window.initPhaseField = initField;
window.startField = initField;
window.startFieldPhase = initField;
window.initFieldPhase = initField;
window.enterPhaseField = initField;

// #phaseField が表示された瞬間に自動スタートする監視処理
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
  var speed = 3.2; // 移動スピード（マス/秒）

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
// Canvas 描画（お城の池・橋・パーティ6名の行進）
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

      if (t === 3) {
        drawWaterTile(ctx, grid, c, r, px, py, ts, waveShift);
      } else if (t === 4) {
        drawHorizontalBridgeTile(ctx, px, py, ts);
      } else if (t === 5) {
        drawVerticalBridgeTile(ctx, px, py, ts);
      } else {
        drawGrassTile(ctx, c, r, px, py, ts);
        if (t === 1) drawTwinTrees(ctx, px, py, ts);
        else if (t === 2) drawRockMountain(ctx, px, py, ts);
        else if (t === 6) drawSignpost(ctx, px, py, ts);
      }
    }
  }

  // 魔王城（2x2タイル: cols 12..13, rows 1..2）
  drawDemonCastle(ctx, 12 * ts, 1 * ts, ts * 2);

  // パーティ6名の行進描画
  var party = (typeof state !== 'undefined' && state.party) ? state.party : [];
  var count = Math.min(6, party.length);
  var bob = Math.floor(fieldState.animTick * 6) % 2 === 0 ? 0 : -2;

  for (var idx = count - 1; idx >= 0; idx--) {
    var trailIndex = Math.min(fieldState.trail.length - 1, idx * 14);
    var pos = fieldState.trail[trailIndex] || { x: fieldState.x - idx * 0.7, y: fieldState.y };
    var sx = Math.round(pos.x * ts - ts * 0.45);
    var sy = Math.round(pos.y * ts - ts * 0.55) + (idx % 2 === 0 ? bob : -bob);

    var p = party[idx];
    var cachedImg = p ? fieldState.spriteCache[p.teiban] : null;
    if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
      ctx.drawImage(cachedImg, sx, sy, ts * 0.92, ts * 0.92);
    } else {
      drawFallbackPixelHero(ctx, sx + 4, sy + 4, ts - 8, idx);
    }
  }
}

function drawGrassTile(ctx, c, r, px, py, ts) {
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(px, py, ts, ts);

  ctx.fillStyle = '#052e16';
  var seed = (c * 31 + r * 17) % 5;
  ctx.fillRect(px + 6 + seed * 2, py + 8, 2, 2);
  ctx.fillRect(px + 22 - seed, py + 18, 2, 2);
  ctx.fillRect(px + 12 + seed, py + 30, 2, 2);
  ctx.fillRect(px + 30 - seed * 2, py + 10, 2, 2);
  ctx.fillRect(px + 26, py + 32, 2, 2);
}

function drawWaterTile(ctx, grid, c, r, px, py, ts, waveShift) {
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(px, py, ts, ts);

  ctx.fillStyle = '#60a5fa';
  var wx = waveShift * 4;
  ctx.fillRect(px + 6 + wx, py + 10, 8, 2);
  ctx.fillRect(px + 20 - wx, py + 22, 10, 2);
  ctx.fillRect(px + 10 + wx, py + 32, 8, 2);

  var isWaterLike = function(cc, rr) {
    if (rr < 0 || rr >= grid.length || cc < 0 || cc >= grid[0].length) return true;
    var v = grid[rr][cc];
    return v === 3 || v === 4 || v === 5 || v === 9;
  };
  ctx.fillStyle = '#bae6fd';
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

function drawVerticalBridgeTile(ctx, px, py, ts) {
  // 下地の池
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(px, py, ts, ts);

  // 縦向きの木の橋（池を渡ってお城へ入る橋）
  ctx.fillStyle = '#92400e';
  ctx.fillRect(px + 2, py, ts - 4, ts);

  // 左右の手すり
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(px + 2, py, 3, ts);
  ctx.fillRect(px + ts - 5, py, 3, ts);

  // 横板の踏み板ライン
  ctx.fillStyle = '#451a03';
  for (var y = 3; y < ts; y += 7) {
    ctx.fillRect(px + 5, py + y, ts - 10, 2);
  }
  ctx.fillStyle = '#b45309';
  for (var y2 = 5; y2 < ts; y2 += 7) {
    ctx.fillRect(px + 6, py + y2, ts - 12, 3);
  }
}

function drawTwinTrees(ctx, px, py, ts) {
  var offsets = [5, 22];
  for (var i = 0; i < 2; i++) {
    var tx = px + offsets[i];
    var ty = py + 6;
    ctx.fillStyle = '#020617';
    ctx.fillRect(tx + 1, ty, 11, 20);
    ctx.fillRect(tx + 4, ty + 20, 5, 8);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(tx + 2, ty + 1, 9, 18);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(tx + 3, ty + 2, 5, 10);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(tx + 5, ty + 20, 3, 7);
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
  // 城の土台（池に浮かぶ石垣）
  ctx.fillStyle = '#334155';
  ctx.fillRect(px + 2, py + size - 6, size - 4, 6);

  // 城の外枠（黒アウトライン）
  ctx.fillStyle = '#020617';
  ctx.fillRect(px + 6, py + 18, size - 12, size - 20);
  ctx.fillRect(px + 6, py + 8, 16, 14);
  ctx.fillRect(px + size - 22, py + 8, 16, 14);
  ctx.fillRect(px + size / 2 - 12, py + 2, 24, 20);

  // 石壁ベース
  ctx.fillStyle = '#64748b';
  ctx.fillRect(px + 8, py + 20, size - 16, size - 24);
  ctx.fillRect(px + 8, py + 10, 12, 12);
  ctx.fillRect(px + size - 20, py + 10, 12, 12);
  ctx.fillRect(px + size / 2 - 10, py + 4, 20, 18);

  // ハイライト
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(px + 10, py + 22, 14, size - 28);
  ctx.fillRect(px + size / 2 - 8, py + 6, 8, 14);

  // 狭間（窓）
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(px + 12, py + 14, 4, 6);
  ctx.fillRect(px + size - 16, py + 14, 4, 6);
  ctx.fillRect(px + size / 2 - 2, py + 9, 4, 7);

  // 正面入り口ゲート（橋と直結）
  ctx.fillStyle = '#090d16';
  ctx.fillRect(px + size / 2 - 9, py + size - 24, 18, 20);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(px + size / 2 - 9, py + size - 26, 18, 2);
}

function drawFallbackPixelHero(ctx, x, y, s, idx) {
  var colors = ['#f8fafc', '#38bdf8', '#ef4444', '#3b82f6', '#facc15', '#22c55e'];
  ctx.fillStyle = '#000';
  ctx.fillRect(x, y, s, s);
  ctx.fillStyle = colors[idx % colors.length];
  ctx.fillRect(x + 3, y + 3, s - 6, s - 6);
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
