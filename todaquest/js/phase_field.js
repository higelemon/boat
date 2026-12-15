// ============================================================================
// Phase Field: FC版RPG風 16x16タイルマップ・隊列行進 ＆ 道中2～3戦の雑魚戦
// ============================================================================
var fieldState = {
  rafId: null,
  running: false,
  inBattle: false,
  arrived: false,
  frameTick: 0,
  flashTimer: 0,
  tileSize: 32, // 16x16ドットを整数2倍表示
  mapCols: 54,
  mapRows: 30,
  mapGrid: [],
  tiles: {},
  route: [],
  stepIndex: 0,
  stepProgress: 0, // 0.0 ～ 1.0 (1マス間の補間)
  sprites: {},
  encounters: [],
  clearedEncounters: 0,
  mobTimer: null
};

var MOB_ENEMIES = [
  { name: '荒川スライム', hp: 220, atk: 24, gold: 80, color: '#38bdf8', eye: '#ffffff' },
  { name: '引き波ゴーレム', hp: 310, atk: 32, gold: 110, color: '#94a3b8', eye: '#facc15' },
  { name: 'フライングこうもり', hp: 260, atk: 28, gold: 95, color: '#a855f7', eye: '#ef4444' },
  { name: 'ペラ魔道士', hp: 290, atk: 35, gold: 120, color: '#ef4444', eye: '#fef08a' }
];

// ============================================================================
// 1. 16x16 FC風ドット絵タイル生成（オフスクリーンCanvasキャッシュ）
// ============================================================================
function makePixelTile(w, h, palette, rows) {
  var c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  var ctx = c.getContext('2d');
  for (var y = 0; y < h; y++) {
    var row = rows[y] || '';
    for (var x = 0; x < w; x++) {
      var ch = row[x];
      var col = palette[ch];
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return c;
}

function buildFcTileset() {
  if (fieldState.tiles.grass) return;

  var P = {
    'g': '#18c838', // 明るい草原緑
    'd': '#046c18', // 濃い草ドット緑
    'f': '#0a8a24', // 森の葉
    'k': '#080808', // 黒輪郭
    'b': '#a85010', // 木の幹・レンガ
    'y': '#f0a850', // 明るい茶・ハイライト
    'w': '#0048b8', // 深い海・川青
    'c': '#2890f0', // 波模様の水色
    'l': '#88d8ff', // 海岸線の明るい水色
    'm': '#787878', // 山・城グレー
    's': '#c8c8c8', // 山・城ハイライト
    'r': '#484848', // 濃いグレー影
    'o': '#c07020', // 橋の板
    'p': '#703808'  // 橋の影
  };

  // 草原（点々ドット模様）
  fieldState.tiles.grass = makePixelTile(16, 16, P, [
    'gggggggggggggggg',
    'ggdggggggggdgggg',
    'gggggggggggggggg',
    'ggggggdggggggdgg',
    'gggggggggggggggg',
    'gdggggggggdggggg',
    'gggggggggggggggg',
    'gggggdggggggggdg',
    'gggggggggggggggg',
    'ggdgggggggdggggg',
    'gggggggggggggggg',
    'gggggggdgggggdgg',
    'gggggggggggggggg',
    'gdgggggggggdgggg',
    'gggggggggggggggg',
    'gggggdggggggggdg'
  ]);

  // 水（波模様2フレーム）
  fieldState.tiles.water1 = makePixelTile(16, 16, P, [
    'wwccwwwwwwccwwww',
    'wccccwwwwccccwww',
    'ccwwccwwccwwccww',
    'wwwwwwccwwwwwwcc',
    'wwwwccccccwwwwcc',
    'wwwccwwwwccwwwww',
    'wwccwwwwwwccwwww',
    'wwwwwwccwwwwwwcc',
    'ccwwwwccwwccwwww',
    'wccwwccccwwccwww',
    'wwccccwwccccwwww',
    'wwwwwwwwwwwwccww',
    'wwccwwwwwwccwwww',
    'wccccwwwwccccwww',
    'ccwwccwwccwwccww',
    'wwwwwwccwwwwwwcc'
  ]);
  fieldState.tiles.water2 = makePixelTile(16, 16, P, [
    'wwwwccwwwwwwccww',
    'wwwccccwwwwccccw',
    'wwccwwccwwccwwcc',
    'ccwwwwwwccwwwwww',
    'ccwwwwccccccwwww',
    'wwwwwccwwwwccwww',
    'wwwwccwwwwwwccww',
    'ccwwwwwwccwwwwww',
    'wwwwccwwwwccwwcc',
    'wwwccwwccccwwccw',
    'wwwwccccwwccccww',
    'ccwwwwwwwwwwwwww',
    'wwwwccwwwwwwccww',
    'wwwccccwwwwccccw',
    'wwccwwccwwccwwcc',
    'ccwwwwwwccwwwwww'
  ]);

  // 森（木2本並び・黒輪郭）
  fieldState.tiles.forest = makePixelTile(16, 16, P, [
    'ggkkkkggggkkkkgg',
    'gkffffkggkffffkg',
    'kfdfdfkggkfdfdfk',
    'kfdfffkggkfdfffk',
    'kffddfkggkffddfk',
    'kfdfdfkggkfdfdfk',
    'kfffffkggkfffffk',
    'gkddddkggkddddkg',
    'ggkkkkggggkkkkgg',
    'gggkbbkggggkbbkg',
    'gggkbykggggkbykg',
    'ggkbbbkgggkbbbkg',
    'ggkkkkkgggkkkkkg',
    'gggggggggggggggg',
    'gdggggggggdggggg',
    'gggggggggggggggg'
  ]);

  // 山脈（黒輪郭＋グレー＋白ハイライト）
  fieldState.tiles.mountain = makePixelTile(16, 16, P, [
    'ggggggggggkkgggg',
    'gggkkggggksskggg',
    'ggksskggkssmmkgg',
    'gkssmmkgksmrmkgg',
    'gksmrmkksmmrmkgg',
    'ksmmrmkksmrrmkgg',
    'ksmrrmksmmrrmkgg',
    'kmmrrmkmmrrrmkgg',
    'kmrrrmkmrrrrmkgg',
    'kmmrrmkmmrrrmkgg',
    'kmrrrmkmrrrrrmkg',
    'krrrrmkrrrrrrmkg',
    'krrrrrrrrrrrrkgg',
    'kkkkkkkkkkkkkkgg',
    'gggggggggggggggg',
    'ggdggggggggdgggg'
  ]);

  // 橋（横向き）
  fieldState.tiles.bridge = makePixelTile(16, 16, P, [
    'wwwwwwwwwwwwwwww',
    'kkkkkkkkkkkkkkkk',
    'ooypooypooypooyp',
    'ooopooopooopooop',
    'ooopooopooopooop',
    'ooypooypooypooyp',
    'ooopooopooopooop',
    'ooopooopooopooop',
    'ooypooypooypooyp',
    'ooopooopooopooop',
    'ooopooopooopooop',
    'ooypooypooypooyp',
    'ooopooopooopooop',
    'pppppppppppppppp',
    'kkkkkkkkkkkkkkkk',
    'wwwwwwwwwwwwwwww'
  ]);

  // 塔（ランドマーク）
  fieldState.tiles.tower = makePixelTile(16, 16, P, [
    'ggggkkkkkkkkgggg',
    'gggkbykbykbykggg',
    'gggkbbbbbbbbkggg',
    'ggggkbbbbbbkgggg',
    'ggggkbybbybkgggg',
    'ggggkbbkbbbkgggg',
    'ggggkbbkbbbkgggg',
    'ggggkbybbybkgggg',
    'ggggkbbbbbbkgggg',
    'ggggkbybbybkgggg',
    'ggggkbbkbbbkgggg',
    'ggggkbbkbbbkgggg',
    'gggkbbbbbbbbkggg',
    'gggkbybkkbybkggg',
    'gggkkkkyykkkkggg',
    'gggggggggggggggg'
  ]);

  // 魔王城・戸田競艇場（32x32 ＝ 2x2タイル）
  fieldState.tiles.castle = makePixelTile(32, 32, P, [
    'ggggggggggggggkkkkgggggggggggggg',
    'gggggggggggggksssskggggggggggggg',
    'ggggggggggggkssmmsskgggggggggggg',
    'ggggkkggggggksmkkmskggggggkkgggg',
    'gggksskgggggksmkkmskgggggksskggg',
    'ggksmsskggggksmmmmskggggksmsskgg',
    'ggksmmmkgggkksmmmmskkgggksmmmkgg',
    'ggksmrmkkkksmmmmmmmmskkkksmrmkgg',
    'ggksmrmksmsmmkmmmmkmsmsmksmrmkgg',
    'ggksmrmksmsmmkmmmmkmsmsmksmrmkgg',
    'ggksmmmkmmmmmmmmmmmmmmmmksmmmkgg',
    'ggksmmmkmmssmmmmmmmmssmmksmmmkgg',
    'ggksmrmkmmskmkmmmmkmksmmksmrmkgg',
    'ggksmrmkmmskmkmmmmkmksmmksmrmkgg',
    'ggksmmmkmmmmmmmmmmmmmmmmksmmmkgg',
    'ggksmmmkkkkkkkkkkkkkkkkkksmmmkgg',
    'ggksmrmmsmsmsmsmsmsmsmsmmrmrmkgg',
    'ggksmrmmmmmmmmmmmmmmmmmmmrmrmkgg',
    'ggksmrmmmkmmkmmmmmmkmmkmmrmrmkgg',
    'ggksmrmmmkmmkmmmmmm
