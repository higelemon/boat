// ============================================================================
// Phase Field: FC風 16x16タイルマップ・直角隊列行進 ＆ 道中2～3戦の雑魚戦
// ============================================================================
var fieldState = {
  rafId: null, running: false, inBattle: false, arrived: false,
  frameTick: 0, flashTimer: 0, tileSize: 32, mapCols: 54, mapRows: 30,
  mapGrid: [], tiles: {}, route: [], stepIndex: 0, stepProgress: 0,
  sprites: {}, encounters: [], clearedEncounters: 0, mobTimer: null,
  castlePos: { x: 43, y: 10 }
};

var MOB_ENEMIES = [
  { name: '荒川スライム', hp: 220, atk: 24, gold: 80, color: '#38bdf8', eye: '#ffffff' },
  { name: '引き波ゴーレム', hp: 310, atk: 32, gold: 110, color: '#94a3b8', eye: '#facc15' },
  { name: 'フライングこうもり', hp: 260, atk: 28, gold: 95, color: '#a855f7', eye: '#ef4444' },
  { name: 'ペラ魔道士', hp: 290, atk: 35, gold: 120, color: '#ef4444', eye: '#fef08a' }
];

function createOffscreenTile(w, h, drawFn) {
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  drawFn(c.getContext('2d'));
  return c;
}

function buildFcTileset() {
  if (fieldState.tiles.grass) return;

  fieldState.tiles.grass = createOffscreenTile(16, 16, function(c) {
    c.fillStyle = '#18c838'; c.fillRect(0, 0, 16, 16);
    c.fillStyle = '#046c18';
    var dots = [[2,1],[11,1],[6,3],[13,3],[1,5],[10,5],[5,7],[14,7],[2,9],[10,9],[7,11],[13,11],[1,13],[11,13],[5,15],[14,15]];
    for (var i = 0; i < dots.length; i++) c.fillRect(dots[i][0], dots[i][1], 1, 1);
  });

  function makeWater(shift) {
    return createOffscreenTile(16, 16, function(c) {
      c.fillStyle = '#0048b8'; c.fillRect(0, 0, 16, 16);
      c.fillStyle = '#2890f0';
      for (var y = 0; y < 16; y += 4) {
        for (var x = 0; x < 16; x += 8) {
          var ox = (x + shift + (y % 8 === 0 ? 0 : 4)) % 16;
          c.fillRect(ox, y, 4, 1);
          c.fillRect((ox + 1) % 16, y + 1, 2, 1);
          c.fillRect((ox + 4) % 16, y + 2, 3, 1);
        }
      }
    });
  }
  fieldState.tiles.water1 = makeWater(0);
  fieldState.tiles.water2 = makeWater(2);

  fieldState.tiles.forest = createOffscreenTile(16, 16, function(c) {
    c.drawImage(fieldState.tiles.grass, 0, 0);
    [1, 9].forEach(function(ox) {
      c.fillStyle = '#080808'; c.fillRect(ox + 1, 0, 4, 9); c.fillRect(ox, 1, 6, 7); c.fillRect(ox + 1, 9, 4, 4);
      c.fillStyle = '#0a8a24'; c.fillRect(ox + 1, 1, 4, 7);
      c.fillStyle = '#046c18'; c.fillRect(ox + 2, 2, 1, 1); c.fillRect(ox + 4, 4, 1, 1); c.fillRect(ox + 2, 6, 2, 1);
      c.fillStyle = '#a85010'; c.fillRect(ox + 2, 9, 2, 3);
      c.fillStyle = '#f0a850'; c.fillRect(ox + 2, 10, 1, 1);
    });
  });

  fieldState.tiles.mountain = createOffscreenTile(16, 16, function(c) {
    c.drawImage(fieldState.tiles.grass, 0, 0);
    c.fillStyle = '#080808'; c.fillRect(3, 2, 4, 12); c.fillRect(1, 5, 8, 9); c.fillRect(8, 1, 4, 13); c.fillRect(6, 4, 9, 10);
    c.fillStyle = '#787878'; c.fillRect(3, 4, 4, 9); c.fillRect(2, 6, 6, 7); c.fillRect(8, 3, 4, 10); c.fillRect(7, 5, 7, 8);
    c.fillStyle = '#c8c8c8'; c.fillRect(4, 3, 2, 2); c.fillRect(3, 5, 2, 2); c.fillRect(9, 2, 2, 3); c.fillRect(8, 4, 2, 2);
    c.fillStyle = '#484848'; c.fillRect(5, 7, 2, 6); c.fillRect(11, 6, 3, 7);
  });

  fieldState.tiles.bridge = createOffscreenTile(16, 16, function(c) {
    c.fillStyle = '#0048b8'; c.fillRect(0, 0, 16, 16);
    c.fillStyle = '#080808'; c.fillRect(0, 1, 16, 14);
    c.fillStyle = '#c07020'; c.fillRect(0, 2, 16, 11);
    c.fillStyle = '#703808';
    for (var x = 3; x < 16; x += 4) c.fillRect(x, 2, 1, 11);
    c.fillRect(0, 12, 16, 2);
    c.fillStyle = '#f0a850';
    for (var x2 = 1; x2 < 16; x2 += 4) c.fillRect(x2, 3, 1, 2);
  });

  fieldState.tiles.tower = createOffscreenTile(16, 16, function(c) {
    c.drawImage(fieldState.tiles.grass, 0, 0);
    c.fillStyle = '#080808'; c.fillRect(3, 0, 10, 15);
    c.fillStyle = '#a85010'; c.fillRect(4, 1, 8, 13);
    c.fillStyle = '#f0a850'; c.fillRect(5, 1, 2, 1); c.fillRect(9, 1, 2, 1); c.fillRect(5, 4, 2, 1); c.fillRect(5, 8, 2, 1);
    c.fillStyle = '#080808'; c.fillRect(7, 5, 2, 3); c.fillRect(7, 10, 2, 4);
  });

  fieldState.tiles.castle = createOffscreenTile(32, 32, function(c) {
    c.drawImage(fieldState.tiles.grass, 0, 0); c.drawImage(fieldState.tiles.grass, 16, 0);
    c.drawImage(fieldState.tiles.grass, 0, 16); c.drawImage(fieldState.tiles.grass, 16, 16);
    c.fillStyle = '#080808'; c.fillRect(11, 1, 10, 14); c.fillRect(2, 5, 8, 25); c.fillRect(22, 5, 8, 25); c.fillRect(6, 10, 20, 20);
    c.fillStyle = '#787878'; c.fillRect(12, 3, 8, 12); c.fillRect(3, 7, 6, 22); c.fillRect(23, 7, 6, 22); c.fillRect(7, 12, 18, 17);
    c.fillStyle = '#c8c8c8'; c.fillRect(13, 2, 6, 3); c.fillRect(4, 6, 4, 3); c.fillRect(24, 6, 4, 3); c.fillRect(8, 12, 16, 2);
    c.fillStyle = '#080808'; c.fillRect(15, 6, 2, 3); c.fillRect(5, 11, 2, 3); c.fillRect(25, 11, 2, 3); c.fillRect(12, 20, 8, 10);
    c.fillStyle = '#484848'; c.fillRect(13, 21, 6, 9);
    c.fillStyle = '#080808'; c.fillRect(15, 23, 2, 7);
  });
}

function buildFieldMapAndRoute() {
  var C = fieldState.mapCols, R = fieldState.mapRows, grid = [];
  for (var y = 0; y < R; y++) {
    var row = [];
    for (var x = 0; x < C; x++) row.push('grass');
    grid.push(row);
  }
  for (var x = 0; x < C; x++) { grid[0][x] = grid[1][x] = grid[R - 1][x] = grid[R - 2][x] = 'water'; }
  for (var y = 0; y < R; y++) { grid[y][0] = grid[y][1] = 'water'; grid[y][C - 1] = grid[y][C - 2] = 'mountain'; }
  for (var y = 2; y < R - 2; y++) {
    var w = 5 + Math.round(Math.sin(y * 0.35) * 2);
    for (var x = 2; x < w; x++) grid[y][x] = 'water';
  }
  for (var y = 10; y <= 14; y++) for (var x = 2; x <= 6; x++) grid[y][x] = 'grass';
  grid[11][3] = grid[11][4] = grid[12][3] = grid[12][4] = grid[13][3] = grid[13][4] = grid[13][5] = 'forest';
  grid[12][5] = 'tower';

  for (var y = 2; y < R - 2; y++) {
    var rx = 27 + Math.round(Math.sin(y * 0.25) * 2);
    grid[y][rx] = grid[y][rx + 1] = grid[y][rx + 2] = 'water';
  }
  for (var y = 3; y < R - 3; y++) {
    for (var x = 8; x < C - 3; x++) {
      if (grid[y][x] !== 'grass') continue;
      if (y > 20 && x > 30) grid[y][x] = (x + y) % 3 === 0 ? 'mountain' : 'forest';
      else if (y < 6 && x > 14 && x < 24) grid[y][x] = 'forest';
      else if (y > 22 && x < 22) grid[y][x] = 'forest';
      else if (x > 47 && y > 4) grid[y][x] = 'mountain';
      else if ((x * 13 + y * 29) % 19 === 0) grid[y][x] = 'forest';
      else if ((x * 23 + y * 11) % 37 === 0) grid[y][x] = 'mountain';
    }
  }
  grid[9][18] = 'tower'; grid[18][38] = 'tower';

  var waypoints = [
    { x: 11, y: 20, label: '戸田公園駅・出発地点' },
    { x: 11, y: 14, label: '荒川河川敷の草原' },
    { x: 20, y: 14, label: 'さざなみの森' },
    { x: 20, y: 12, label: '荒川大橋へ' },
    { x: 32, y: 12, label: '荒川大橋（渡河）' },
    { x: 32, y: 16, label: '強風の土手道' },
    { x: 42, y: 16, label: 'ピット前・魔界の門' },
    { x: 42, y: 11, label: '魔王城・ボートレース戸田' }
  ];
  var route = [];
  for (var i = 0; i < waypoints.length - 1; i++) {
    var a = waypoints[i], b = waypoints[i + 1], cx = a.x, cy = a.y;
    while (cx !== b.x || cy !== b.y) {
      route.push({ x: cx, y: cy, label: a.label });
      if (cx < b.x) cx++; else if (cx > b.x) cx--;
      else if (cy < b.y) cy++; else if (cy > b.y) cy--;
    }
  }
  route.push(waypoints[waypoints.length - 1]);
  for (var k = 0; k < route.length; k++) {
    var pt = route[k];
    grid[pt.y][pt.x] = grid[pt.y][pt.x] === 'water' ? 'bridge' : 'grass';
  }
  var castleX = 43, castleY = 10;
  for (var cy2 = castleY - 1; cy2 <= castleY + 2; cy2++) {
    for (var cx2 = castleX - 1; cx2 <= castleX + 2; cx2++) {
      if (grid[cy2] && grid[cy2][cx2]) grid[cy2][cx2] = 'grass';
    }
  }
  fieldState.castlePos = { x: castleX, y: castleY };
  fieldState.mapGrid = grid;
  fieldState.route = route;
}
function initFieldPhase() {
  stopFieldLoop();
  buildFcTileset();
  if (typeof buildPartyStats === 'function' && state.party.length === 0) buildPartyStats();
  buildFieldMapAndRoute();

  var encCount = Math.random() < 0.5 ? 2 : 3;
  fieldState.encounters = [];
  var totalSteps = fieldState.route.length - 1;
  for (var i = 0; i < encCount; i++) {
    var step = clamp(Math.round(((i + 1) / (encCount + 1)) * totalSteps + (Math.random() * 4 - 2)), 8, totalSteps - 6);
    fieldState.encounters.push({ step: step, triggered: false });
  }

  fieldState.stepIndex = 0; fieldState.stepProgress = 0;
  fieldState.frameTick = 0; fieldState.flashTimer = 0;
  fieldState.inBattle = false; fieldState.arrived = false;
  fieldState.clearedEncounters = 0; fieldState.running = true;

  fieldState.sprites = {};
  state.party.forEach(function(p) {
    var img1 = new Image(); img1.src = getSpritePath(p.jobKey, p.gender, 1);
    var img2 = new Image(); img2.src = getSpritePath(p.jobKey, p.gender, 2);
    fieldState.sprites[p.teiban] = [img1, img2];
  });

  if ($('#mobBattleOverlay')) $('#mobBattleOverlay').classList.add('hidden');
  updateFieldHud();
  setFieldMessage('＊ 6人のレーサーは 隊列を組んで 魔王の住む戸田競艇場へ 出発した！');

  var toggleBtn = $('#fieldToggleMoveBtn');
  if (toggleBtn) {
    toggleBtn.disabled = false;
    toggleBtn.innerHTML = '<span class="cursor-blink">■</span> いちじていし';
    toggleBtn.onclick = function() {
      if (fieldState.inBattle || fieldState.arrived) return;
      SoundFX.cursor();
      fieldState.running = !fieldState.running;
      toggleBtn.innerHTML = fieldState.running ? '<span class="cursor-blink">■</span> いちじていし' : '<span class="cursor-blink">▶</span> すすむ';
    };
  }
  var skipBtn = $('#fieldSkipToBossBtn');
  if (skipBtn) skipBtn.onclick = function() { SoundFX.confirm(); enterBossCastle(); };

  fieldLoop();
}

function stopFieldLoop() {
  if (fieldState.rafId) { cancelAnimationFrame(fieldState.rafId); fieldState.rafId = null; }
  if (fieldState.mobTimer) { clearInterval(fieldState.mobTimer); fieldState.mobTimer = null; }
}

function setFieldMessage(msg) {
  var el = $('#fieldMessage');
  if (el) el.textContent = msg;
}

function updateFieldHud() {
  var badge = $('#fieldEncounterBadge');
  if (badge) badge.textContent = '雑魚戦: ' + fieldState.clearedEncounters + ' / ' + fieldState.encounters.length;
  var loc = $('#fieldLocationBadge');
  if (loc && fieldState.route.length > 0) loc.textContent = fieldState.route[Math.min(fieldState.stepIndex, fieldState.route.length - 1)].label;
}

function getMemberWorldPos(memberIdx) {
  var route = fieldState.route, T = fieldState.tileSize, rawIdx = fieldState.stepIndex - memberIdx;
  if (rawIdx < 0) return { x: route[0].x * T, y: (route[0].y - rawIdx) * T };
  var a = route[Math.min(rawIdx, route.length - 1)];
  var b = route[Math.min(rawIdx + 1, route.length - 1)];
  return { x: (a.x + (b.x - a.x) * fieldState.stepProgress) * T, y: (a.y + (b.y - a.y) * fieldState.stepProgress) * T };
}

function fieldLoop() {
  fieldState.frameTick++;
  if (fieldState.flashTimer > 0) fieldState.flashTimer--;

  if (fieldState.running && !fieldState.inBattle && !fieldState.arrived) {
    fieldState.stepProgress += 0.085;
    if (fieldState.stepProgress >= 1) {
      fieldState.stepProgress -= 1;
      fieldState.stepIndex++;
      updateFieldHud();

      for (var i = 0; i < fieldState.encounters.length; i++) {
        var enc = fieldState.encounters[i];
        if (!enc.triggered && fieldState.stepIndex >= enc.step) {
          enc.triggered = true;
          triggerMobEncounter();
          break;
        }
      }
      if (fieldState.stepIndex >= fieldState.route.length - 1 && !fieldState.inBattle) {
        fieldState.stepIndex = fieldState.route.length - 1;
        fieldState.stepProgress = 0;
        fieldState.arrived = true;
        fieldState.running = false;
        SoundFX.confirm();
        setFieldMessage('★ 魔王の住む「ボートレース戸田」に到着した！ まもなく魔王戦へ突入します…');
        setTimeout(enterBossCastle, 1500);
      }
    }
  }
  drawFieldCanvas();
  fieldState.rafId = requestAnimationFrame(fieldLoop);
}

function drawFieldCanvas() {
  var canvas = $('#fieldCanvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  var W = canvas.width, H = canvas.height, T = fieldState.tileSize, grid = fieldState.mapGrid;
  var headPos = getMemberWorldPos(0);
  var camX = Math.round(clamp(headPos.x - W * 0.5 + T * 0.5, 0, Math.max(0, fieldState.mapCols * T - W)));
  var camY = Math.round(clamp(headPos.y - H * 0.5 + T * 0.5, 0, Math.max(0, fieldState.mapRows * T - H)));
  var startCol = Math.max(0, Math.floor(camX / T)), endCol = Math.min(fieldState.mapCols - 1, Math.ceil((camX + W) / T));
  var startRow = Math.max(0, Math.floor(camY / T)), endRow = Math.min(fieldState.mapRows - 1, Math.ceil((camY + H) / T));
  var waterTile = (Math.floor(fieldState.frameTick / 26) % 2 === 0) ? fieldState.tiles.water1 : fieldState.tiles.water2;

  for (var y = startRow; y <= endRow; y++) {
    for (var x = startCol; x <= endCol; x++) {
      var type = grid[y][x], dx = x * T - camX, dy = y * T - camY;
      if (type === 'water') {
        ctx.drawImage(waterTile, dx, dy, T, T);
        ctx.fillStyle = '#88d8ff';
        if (y > 0 && grid[y - 1][x] !== 'water') ctx.fillRect(dx, dy, T, 4);
        if (y < fieldState.mapRows - 1 && grid[y + 1][x] !== 'water') ctx.fillRect(dx, dy + T - 4, T, 4);
        if (x > 0 && grid[y][x - 1] !== 'water') ctx.fillRect(dx, dy, 4, T);
        if (x < fieldState.mapCols - 1 && grid[y][x + 1] !== 'water') ctx.fillRect(dx + T - 4, dy, 4, T);
      } else {
        ctx.drawImage(fieldState.tiles[type] || fieldState.tiles.grass, dx, dy, T, T);
      }
    }
  }

  var cp = fieldState.castlePos;
  if (cp && fieldState.tiles.castle) {
    var cdx = cp.x * T - camX, cdy = cp.y * T - camY;
    ctx.drawImage(fieldState.tiles.castle, cdx, cdy, T * 2, T * 2);
    ctx.fillStyle = '#000000'; ctx.fillRect(cdx - 16, cdy - 20, T * 2 + 32, 16);
    ctx.fillStyle = '#ffd447'; ctx.font = 'bold 11px DotGothic16, monospace'; ctx.textAlign = 'center';
    ctx.fillText('魔王城・戸田競艇場', cdx + T, cdy - 8);
  }

  var frameIdx = Math.floor(fieldState.frameTick / 14) % 2;
  for (var idx = state.party.length - 1; idx >= 0; idx--) {
    var p = state.party[idx], pos = getMemberWorldPos(idx);
    var sx = Math.round(pos.x - camX), sy = Math.round(pos.y - camY);
    var imgs = fieldState.sprites[p.teiban];
    if (imgs && imgs[frameIdx] && imgs[frameIdx].complete && imgs[frameIdx].naturalWidth > 0) {
      ctx.drawImage(imgs[frameIdx], sx, sy, T, T);
    } else {
      ctx.fillStyle = '#ffd447'; ctx.fillRect(sx + 4, sy + 4, T - 8, T - 8);
    }
  }

  if (fieldState.flashTimer > 0 && fieldState.flashTimer % 4 < 2) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fillRect(0, 0, W, H);
  }
}

function triggerMobEncounter() {
  fieldState.inBattle = true;
  fieldState.flashTimer = 18;
  SoundFX.damageTaken();
  setTimeout(startMobBattle, 320);
}

function startMobBattle() {
  var template = MOB_ENEMIES[Math.floor(Math.random() * MOB_ENEMIES.length)];
  var mobMaxHp = template.hp + fieldState.clearedEncounters * 45, mobHp = mobMaxHp;
  var overlay = $('#mobBattleOverlay'), logEl = $('#mobBattleLog');
  if (overlay) overlay.classList.remove('hidden');
  if ($('#mobEnemyName')) $('#mobEnemyName').textContent = template.name + ' があらわれた！';
  if ($('#mobEnemyHpBar')) $('#mobEnemyHpBar').style.width = '100%';
  if ($('#mobEnemyVisual')) $('#mobEnemyVisual').innerHTML = renderMobSvg(template);
  if (logEl) logEl.innerHTML = '<div class="text-yellow-300">＊ ' + template.name + ' が 行く手をふさいだ！</div>';
  setFieldMessage('◆ 魔物「' + template.name + '」と遭遇！ パーティ全員で迎撃します！');

  var turnIdx = 0;
  fieldState.mobTimer = setInterval(function() {
    if (mobHp <= 0) {
      clearInterval(fieldState.mobTimer); fieldState.mobTimer = null;
      fieldState.clearedEncounters++;
      SoundFX.confirm();
      state.party.forEach(function(p) { p.goldEarned += Math.round(template.gold / 6); });
      if (logEl) logEl.innerHTML += '<div class="text-emerald-300 font-bold">★ ' + template.name + ' をたおした！ ゴールド獲得！</div>';
      updateFieldHud();
      setTimeout(function() {
        if (overlay) overlay.classList.add('hidden');
        fieldState.inBattle = false;
        setFieldMessage('＊ 魔物を撃破！ 再び戸田競艇場を目指して進みます！');
      }, 850);
      return;
    }
    var attacker = state.party[turnIdx % state.party.length];
    var dmg = Math.round((attacker.atk * 0.55 + attacker.spd * 0.35) * (0.85 + Math.random() * 0.3));
    mobHp = Math.max(0, mobHp - dmg);
    SoundFX.attack();
    if ($('#mobEnemyHpBar')) $('#mobEnemyHpBar').style.width = Math.round((mobHp / mobMaxHp) * 100) + '%';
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
    '<rect x="11" y="21" width="10" height="2" fill="#000"/></svg>';
}

function enterBossCastle() {
  stopFieldLoop();
  if (typeof initBattle === 'function') initBattle();
  goToPhase(3);
}
