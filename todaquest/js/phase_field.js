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
  var ctx = c.getContext('2d');
  drawFn(ctx);
  return c;
}

function buildFcTileset() {
  if (fieldState.tiles.grass) return;

  // 1. 草原（FC風の鮮やかな緑＋濃い緑ドット）
  fieldState.tiles.grass = createOffscreenTile(16, 16, function(c) {
    c.fillStyle = '#18c838'; c.fillRect(0, 0, 16, 16);
    c.fillStyle = '#046c18';
    var dots = [[2,1],[11,1],[6,3],[13,3],[1,5],[10,5],[5,7],[14,7],[2,9],[10,9],[7,11],[13,11],[1,13],[11,13],[5,15],[14,15]];
    for (var i = 0; i < dots.length; i++) c.fillRect(dots[i][0], dots[i][1], 1, 1);
  });

  // 2. 水（波模様2パターン）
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

  // 3. 森（黒フチの木2本）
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

  // 4. 山脈（黒フチ＋グレー＋白ハイライト）
  fieldState.tiles.mountain = createOffscreenTile(16, 16, function(c) {
    c.drawImage(fieldState.tiles.grass, 0, 0);
    c.fillStyle = '#080808';
    c.fillRect(3, 2, 4, 12); c.fillRect(1, 5, 8, 9); c.fillRect(8, 1, 4, 13); c.fillRect(6, 4, 9, 10);
    c.fillStyle = '#787878';
    c.fillRect(3, 4, 4, 9); c.fillRect(2, 6, 6, 7); c.fillRect(8, 3, 4, 10); c.fillRect(7, 5, 7, 8);
    c.fillStyle = '#c8c8c8';
    c.fillRect(4, 3, 2, 2); c.fillRect(3, 5, 2, 2); c.fillRect(9, 2, 2, 3); c.fillRect(8, 4, 2, 2);
    c.fillStyle = '#484848';
    c.fillRect(5, 7, 2, 6); c.fillRect(11, 6, 3, 7);
  });

  // 5. 橋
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

  // 6. 塔
  fieldState.tiles.tower = createOffscreenTile(16, 16, function(c) {
    c.drawImage(fieldState.tiles.grass, 0, 0);
    c.fillStyle = '#080808'; c.fillRect(3, 0, 10, 15);
    c.fillStyle = '#a85010'; c.fillRect(4, 1, 8, 13);
    c.fillStyle = '#f0a850'; c.fillRect(5, 1, 2, 1); c.fillRect(9, 1, 2, 1); c.fillRect(5, 4, 2, 1); c.fillRect(5, 8, 2, 1);
    c.fillStyle = '#080808'; c.fillRect(7, 5, 2, 3); c.fillRect(7, 10, 2, 4);
  });

  // 7. 魔王城・戸田競艇場（32x32 ＝ 2x2タイル）
  fieldState.tiles.castle = createOffscreenTile(32, 32, function(c) {
    c.drawImage(fieldState.tiles.grass, 0, 0);
    c.drawImage(fieldState.tiles.grass, 16, 0);
    c.drawImage(fieldState.tiles.grass, 0, 16);
    c.drawImage(fieldState.tiles.grass, 16, 16);
    // 外枠
    c.fillStyle = '#080808';
    c.fillRect(11, 1, 10, 14); c.fillRect(2, 5, 8, 25); c.fillRect(22, 5, 8, 25); c.fillRect(6, 10, 20, 20);
    // 城壁グレー
    c.fillStyle = '#787878';
    c.fillRect(12, 3, 8, 12); c.fillRect(3, 7, 6, 22); c.fillRect(23, 7, 6, 22); c.fillRect(7, 12, 18, 17);
    // ハイライト
    c.fillStyle = '#c8c8c8';
    c.fillRect(13, 2, 6, 3); c.fillRect(4, 6, 4, 3); c.fillRect(24, 6, 4, 3); c.fillRect(8, 12, 16, 2);
    // 窓＆城門
    c.fillStyle = '#080808';
    c.fillRect(15, 6, 2, 3); c.fillRect(5, 11, 2, 3); c.fillRect(25, 11, 2, 3);
    c.fillRect(12, 20, 8, 10);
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
  for (var y = 0
