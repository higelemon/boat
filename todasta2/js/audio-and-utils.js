// =========================================================================
// 1. 効果音エンジン (Web Audio API) & 決定論的乱数生成
// =========================================================================
const sfx = {
  enabled: true,
  ctx: null,
  crowdPlayedThisRun: false,
  _getCtx() {
    if (!this.enabled) return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch (e) {
      return null;
    }
  },
  toggle() {
    this.enabled = !this.enabled;
    return this.enabled;
  },
  _tone(freq, dur, type = 'sine', vol = 0.08, delay = 0) {
    const ctx = this._getCtx();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
      gain.gain.setValueAtTime(vol, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + dur);
    } catch (e) {}
  },
  playClick() {
    this._tone(680, 0.06, 'triangle', 0.07);
  },
  playFanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone(f, 0.22, 'triangle', 0.08, i * 0.14);
    });
  },
  playGateOpen() {
    this._tone(180, 0.14, 'sawtooth', 0.09, 0);
    this._tone(420, 0.18, 'square', 0.06, 0.05);
  },
  playHoofBeat() {
    this._tone(110, 0.04, 'triangle', 0.04, 0);
  },
  playCrowdCheer() {
    if (this.crowdPlayedThisRun) return;
    this.crowdPlayedThisRun = true;
    this._tone(320, 0.35, 'sine', 0.05, 0);
  },
  playGoalFanfare() {
    [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
      this._tone(f, 0.28, 'triangle', 0.09, i * 0.12);
    });
  }
};

function createDeterministicRng(seedStr) {
  let h = 2166136261 >>> 0;
  const str = String(seedStr || 'todasta2');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return function () {
    h += 0x6D2B79F5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// =========================================================================
// 2. 定数・馬デザイン・カタカナ馬名生成・コンディション変換
// =========================================================================
const GATE_MENKO_COLORS = {
  1: { bg: '#ffffff', text: '#0f172a', border: '#94a3b8' },
  2: { bg: '#1e293b', text: '#ffffff', border: '#0f172a' },
  3: { bg: '#dc2626', text: '#ffffff', border: '#991b1b' },
  4: { bg: '#2563eb', text: '#ffffff', border: '#1e40af' },
  5: { bg: '#facc15', text: '#0f172a', border: '#ca8a04' },
  6: { bg: '#16a34a', text: '#ffffff', border: '#15803d' }
};

const COAT_PALETTE = [
  { name: '鹿毛', body: '#8b4513', mane: '#2b1408' },
  { name: '黒鹿毛', body: '#4a2511', mane: '#1a0c05' },
  { name: '栗毛', body: '#b45309', mane: '#78350f' },
  { name: '芦毛', body: '#cbd5e1', mane: '#64748b' },
  { name: '青鹿毛', body: '#27272a', mane: '#09090b' },
  { name: '白毛', body: '#f8fafc', mane: '#cbd5e1' }
];

const HORSE_PREFIXES = ['トダノ', 'サイタマ', 'ウラワノ', 'サクラ', 'メジロ', 'ダイワ', 'トウカイ', 'ナリタ', 'ゴールド', 'ミドリノ', 'カゼノ', 'ハヤテノ'];
const HORSE_SUFFIXES_MALE = ['オー', 'キング', 'エース', 'テイオー', 'インパクト', 'フラッシュ', 'ストーム', 'サンダー', 'ターボ', 'ボルト', 'アロー', 'ウイング', 'ダービー', 'ソニック', 'スペシャル'];
const HORSE_SUFFIXES_FEMALE = ['クイーン', 'ヴィーナス', 'プリンセス', 'ティアラ', 'ローズ', 'ルビー', 'ダイヤ', 'リリー', 'レディ', 'フェアリー', 'スター', 'エンジェル', 'ミラージュ', 'ドリーム', 'ウイング'];
const HORSE_SUFFIXES_COMMON = ['ノキセキ', 'ノカゼ', 'ノホシ', 'スター', 'ドリーム', 'ダッシュ', 'マリン', 'ブリーズ'];

const SURNAME_KANA_FALLBACK = {
  '佐藤': 'サトウ', '鈴木': 'スズキ', '高橋': 'タカハシ', '田中': 'タナカ', '伊藤': 'イトウ',
  '渡辺': 'ワタナベ', '山本': 'ヤマモト', '中村': 'ナカムラ', '小林': 'コバヤシ', '加藤': 'カトウ',
  '吉田': 'ヨシダ', '山田': 'ヤマダ', '佐々木': 'ササキ', '山口': 'ヤマグチ', '松本': 'マツモト',
  '井上': 'イノウエ', '木村': 'キムラ', '林': 'ハヤシ', '斎藤': 'サイトウ', '斉藤': 'サイトウ',
  '清水': 'シミズ', '山崎': 'ヤマザキ', '森': 'モリ', '池田': 'イケダ', '橋本': 'ハシモト',
  '阿部': 'アベ', '石川': 'イシカワ', '山下': 'ヤマシタ', '中島': 'ナカジマ', '石井': 'イシイ',
  '小川': 'オガワ', '前田': 'マエダ', '岡田': 'オカダ', '長谷川': 'ハセガワ', '藤田': 'フジタ',
  '後藤': 'ゴトウ', '近藤': 'コンドウ', '村上': 'ムラカミ', '遠藤': 'エンドウ', '青木': 'アオキ',
  '坂本': 'サカモト', '福田': 'フクダ', '太田': 'オオタ', '西村': 'ニシムラ', '藤井': 'フジイ',
  '金子': 'カネコ', '岡本': 'オカモト', '藤本': 'フジモト', '中野': 'ナカノ', '原田': 'ハラダ',
  '小野': 'オノ', '田村': 'タムラ', '竹内': 'タケウチ', '金田': 'カネダ', '和田': 'ワダ',
  '中川': 'ナカガワ', '石田': 'イシダ', '上田': 'ウエダ', '森田': 'モリタ', '原': 'ハラ',
  '柴田': 'シバタ', '酒井': 'サカイ', '工藤': 'クドウ', '横山': 'ヨコヤマ', '宮崎': 'ミヤザキ',
  '宮本': 'ミヤモト', '内田': 'ウチダ', '高木': 'タカギ', '安藤': 'アンドウ', '島田': 'シマダ',
  '谷口': 'タニグチ', '大野': 'オオノ', '高田': 'タカダ', '丸山': 'マルヤマ', '今井': 'イマイ',
  '河野': 'コウノ', '藤原': 'フジワラ', '小島': 'コジマ', '武田': 'タケダ', '上野': 'ウエノ',
  '杉山': 'スギヤマ', '増田': 'マスダ', '小山': 'コヤマ', '大塚': 'オオツカ', '平野': 'ヒラノ',
  '菅原': 'スガワラ', '久保': 'クボ', '松井': 'マツイ', '千葉': 'チバ', '岩崎': 'イワサキ',
  '木下': 'キノシタ', '野口': 'ノグチ', '松尾': 'マツオ', '菊地': 'キクチ', '野村': 'ノムラ',
  '新井': 'アライ', '渡部': 'ワタベ', '佐野': 'サノ', '杉本': 'スギモト', '大西': 'オオニシ',
  '桜井': 'サクライ', '古川': 'フルカワ', '市川': 'イチカワ', '島村': 'シマムラ', '土屋': 'ツチヤ',
  '峰': 'ミネ', '毒島': 'ブスジマ', '桐生': 'キリュウ', '瓜生': 'ウリュウ', '馬場': 'ババ',
  '白井': 'シライ', '平本': 'ヒラモト', '茅原': 'カヤハラ', '磯部': 'イソベ', '羽野': 'ハノ',
  '関': 'セキ', '定松': 'サダマツ', '末永': 'スエナガ', '西山': 'ニシヤマ', '寺田': 'テラダ',
  '守屋': 'モリヤ', '平高': 'ヒラタカ', '田口': 'タグチ', '長嶋': 'ナガシマ', '浜田': 'ハマダ',
  '渡邉': 'ワタナベ', '三浦': 'ミウラ', '中田': 'ナカタ', '秋山': 'アキヤマ', '須藤': 'スドウ',
  '黒井': 'クロイ', '尾嶋': 'オジマ', '砂長': 'スナガ', '畑田': 'ハタダ', '石野': 'イシノ',
  '深谷': 'フカヤ', '河合': 'カワイ', '吉川': 'ヨシカワ', '新田': 'ニッタ', '井口': 'イグチ',
  '坪井': 'ツボイ', '篠崎': 'シノザキ', '前本': 'マエモト', '今垣': 'イマガキ', '魚谷': 'ウオタニ',
  '丸野': 'マルノ', '上條': 'カミジョウ', '宮地': 'ミヤチ', '片岡': 'カタオカ', '椎名': 'シイナ',
  '仲谷': 'ナカタニ', '高憧': 'タカハタ', '實森': 'サネモリ', '川井': 'カワイ', '清埜': 'セイノ',
  '大豆生田': 'オオマメウダ', '倉持': 'クラモチ', '西橋': 'ニシハシ', '篠田': 'シノダ', '前原': 'マエハラ'
};

function toFullWidthKatakana(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFKC')
    .replace(/[ぁ-ゖ]/g, ch => String.fromCharCode(ch.charCodeAt(0) + 0x60))
    .replace(/[^ァ-ヶー\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function toKatakanaOnly(str) {
  return toFullWidthKatakana(str).replace(/\s+/g, '');
}

function trimHorseName(str, maxLen = 9) {
  let s = toKatakanaOnly(str);
  if (s.length <= maxLen) return s;
  s = s.slice(0, maxLen);
  s = s.replace(/[ッァィゥェォャュョ]$/, '');
  return s;
}

function generateHorseNameFromRacer(r, boat, usedNames) {
  const seed = `hname-${r.regNo || r.name || boat}`;
  const rng = createDeterministicRng(seed);
  const isFemale = r.gender === '♀';
  const suffixes = isFemale
    ? [...HORSE_SUFFIXES_FEMALE, ...HORSE_SUFFIXES_COMMON]
    : [...HORSE_SUFFIXES_MALE, ...HORSE_SUFFIXES_COMMON];

  const rawKana = toFullWidthKatakana(r.kana || '');
  let sei = '';
  let mei = '';

  if (rawKana) {
    const parts = rawKana.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      sei = parts[0];
      mei = parts.slice(1).join('');
    } else {
      const single = parts[0] || '';
      if (single.length >= 5) {
        const cut = Math.ceil(single.length * 0.5);
        sei = single.slice(0, cut);
        mei = single.slice(cut);
      } else if (single.length === 4) {
        sei = single.slice(0, 2);
        mei = single.slice(2);
      } else {
        sei = single;
      }
    }
  } else {
    const cleanName = String(r.name || '').replace(/ /g, ' ').trim();
    if (cleanName && !/^選手\d+$/.test(cleanName)) {
      const nameParts = cleanName.split(/\s+/).filter(Boolean);
      const rawSei = nameParts[0] || cleanName.slice(0, 2);
      const rawMei = nameParts.length >= 2 ? nameParts.slice(1).join('') : cleanName.slice(2);
      sei = toKatakanaOnly(SURNAME_KANA_FALLBACK[rawSei] || rawSei);
      mei = toKatakanaOnly(rawMei);
    }
  }

  if (!sei && !mei) {
    for (let i = 0; i < 12; i++) {
      const pre = HORSE_PREFIXES[Math.floor(rng() * HORSE_PREFIXES.length)];
      const suf = suffixes[Math.floor(rng() * suffixes.length)];
      const cand = trimHorseName(`${pre}${suf}`, 9);
      if (cand && !usedNames.has(cand)) {
        usedNames.add(cand);
        return cand;
      }
    }
    const numKana = ['イチ', 'ニ', 'サン', 'ヨン', 'ゴ', 'ロク'][boat - 1] || 'エース';
    return `トダスター${numKana}`;
  }

  const fullBase = `${sei}${mei}`;
  const seiShort = sei.length > 4 ? sei.slice(0, 4) : sei;
  const meiShort = mei.length > 4 ? mei.slice(0, 4) : mei;
  const seiHead = sei.length >= 2 ? sei.slice(0, 2) : sei;
  const meiHead = mei.length >= 2 ? mei.slice(0, 2) : mei;

  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const candidates = [];

  for (let attempt = 0; attempt < 18; attempt++) {
    const pre = pick(HORSE_PREFIXES);
    const suf = pick(suffixes);
    const shortSuf = isFemale
      ? pick(['クイーン', 'スター', 'ローズ', 'ルビー', 'ダイヤ', 'リリー', 'レディ'])
      : pick(['オー', 'キング', 'エース', 'スター', 'ターボ', 'ボルト', 'アロー']);
    const mode = (attempt + Math.floor(rng() * 5)) % 5;

    let cand = '';
    if (mode === 0 && seiShort) {
      cand = (seiShort.length + suf.length <= 9) ? `${seiShort}${suf}` : `${seiShort}${shortSuf}`;
    } else if (mode === 1 && meiShort) {
      cand = (meiShort.length + suf.length <= 9) ? `${meiShort}${suf}` : `${meiShort}${shortSuf}`;
    } else if (mode === 2 && (meiShort || seiShort)) {
      const target = (meiShort && meiShort.length >= 2 && rng() < 0.6) ? meiShort : seiShort;
      cand = `${pre}${target}`;
    } else if (mode === 3 && fullBase.length >= 3 && fullBase.length <= 7) {
      cand = `${fullBase}${shortSuf}`;
    } else if (seiHead && meiHead) {
      cand = `${seiHead}${meiHead}${shortSuf}`;
    } else {
      cand = `${seiShort || meiShort}${shortSuf}`;
    }

    cand = trimHorseName(cand, 9);
    if (cand && cand.length >= 3) {
      candidates.push(cand);
    }
  }

  for (const cand of candidates) {
    if (!usedNames.has(cand)) {
      usedNames.add(cand);
      return cand;
    }
  }

  const boatKana = ['ワン', 'ツー', 'スリー', 'フォー', 'ファイブ', 'シックス'][boat - 1] || 'エース';
  const fallback = trimHorseName(`${seiShort || 'トダ'}${boatKana}`, 9);
  usedNames.add(fallback);
  return fallback;
}

function getConditionLabels() {
  const { weather, surface, trackState } = state.conditions;
  const surfaceLabel = surface === 'dirt' ? 'ダート' : '芝';
  const trackLabel = trackState === 'bad' ? '不良' : trackState === 'heavy' ? '重' : '良';
  const weatherLabel = weather === 'rain' ? '🌧️ 雨' : '☀️ 晴れ';
  return {
    courseWithSurface: `戸田競馬場 1800m ${surfaceLabel}・${trackLabel}（左回り・3周）`,
    weatherWithTrack: `${weatherLabel}・馬場：${trackLabel}`,
    summary: `${surfaceLabel}・${trackLabel}（左回り・3周）｜${weather === 'rain' ? '雨' : '晴れ'}・馬場：${trackLabel}`
  };
}

function getRunningStyleBadge(style) {
  if (style === '逃げ') return 'bg-rose-100 text-rose-800 border border-rose-300';
  if (style === '先行') return 'bg-amber-100 text-amber-800 border border-amber-300';
  if (style === '差し') return 'bg-sky-100 text-sky-800 border border-sky-300';
  return 'bg-purple-100 text-purple-800 border border-purple-300';
}

function buildCuteHorseSvg(horse, opts = {}) {
  const mode = opts.mode || 'card';
  const frame = Number(opts.frame || 0) % 4;
  const isSpurting = Boolean(opts.isSpurting);
  const isRace = mode === 'race';

  const gate = GATE_MENKO_COLORS[horse.boat] || GATE_MENKO_COLORS[1];
  const coat = horse.coat || COAT_PALETTE[0];
  const bodyColor = coat.body;
  const maneColor = coat.mane;
  const farLegFilter = 'brightness(0.82)';

  const sizeClass = mode === 'race'
    ? 'w-20 h-14 sm:w-24 sm:h-[68px]'
    : mode === 'sm'
      ? 'w-16 h-12'
      : 'w-24 h-[70px] mx-auto';

  const gallopPoses = [
    { fl: [-36, 18], fr: [-20, 32], bl: [34, -22], br: [22, -10], tail: 16, head: 6 },
    { fl: [-8, 10],  fr: [16, 26],  bl: [8, -28],  br: [-14, -18], tail: 8,  head: 2 },
    { fl: [26, 38],  fr: [34, 24],  bl: [-32, 16], br: [-22, 6],  tail: 12, head: -2 },
    { fl: [10, 42],  fr: [-18, 22], bl: [-8, -6],  br: [18, -24], tail: 20, head: 4 }
  ];
  const gp = gallopPoses[frame];

  const renderLeg = (tx, ty, upperCls, lowerCls, upperDeg, lowerDeg, isFar, isFront) => {
    const upperAttr = isRace
      ? `transform="rotate(${upperDeg})"`
      : `class="${upperCls}"`;
    const lowerAttr = isRace
      ? `transform="rotate(${lowerDeg} 0 10)"`
      : `class="${lowerCls}"`;
    const styleAttr = isFar ? `style="filter:${farLegFilter};"` : '';
    const upperPath = isFront
      ? 'M-2.6 0 Q-3 5 -2.2 10.5 L2.2 10.5 Q3 5 2.6 0 Z'
      : 'M-3.6 0 Q-4.2 6 -2.4 10.8 L2.4 10.8 Q3.8 5 3.0 0 Z';
    const lowerPath = isFront
      ? 'M-2.0 10 L-1.6 19.5 L1.6 19.5 L2.0 10 Z'
      : 'M-2.2 10 L-2.4 14.5 L-1.5 19.5 L1.6 19.5 L1.2 14.2 L2.1 10 Z';
    const hoofX = isFront ? -1.8 : -1.9;
    return `
      <g transform="translate(${tx}, ${ty})" ${styleAttr}>
        <g ${upperAttr}>
          <path d="${upperPath}" fill="${bodyColor}" stroke="#1e293b" stroke-width="1.15" stroke-linejoin="round"/>
          <g ${lowerAttr}>
            <path d="${lowerPath}" fill="${bodyColor}" stroke="#1e293b" stroke-width="1.15" stroke-linejoin="round"/>
            <rect x="${hoofX}" y="18.8" width="4.0" height="3.0" rx="1" fill="#1e293b"/>
          </g>
        </g>
      </g>
    `;
  };

  const bodyGroupAttr = isRace ? '' : 'class="walk-body-anim"';
  const headGroupAttr = isRace
    ? `transform="rotate(${gp.head} 68 34)"`
    : 'class="walk-head-anim"';
  const tailGroupAttr = isRace
    ? `transform="rotate(${gp.tail} 20 40)"`
    : 'class="walk-tail-anim"';

  const jockeyHtml = isRace ? `
    <g transform="translate(0, 1)">
      <path d="M51 34 L56 41 L52 44" fill="none" stroke="#f8fafc" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M51 34 L56 41 L52 44" fill="none" stroke="#1e293b" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M46 31 Q52 21 63 23 L65 29 Q55 31 48 35 Z" fill="${gate.bg}" stroke="${gate.border}" stroke-width="1.2"/>
      <path d="M60 26 L71 29" stroke="${gate.bg}" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M71 29 L86 30" stroke="#1e293b" stroke-width="1.0" stroke-linecap="round"/>
      <circle cx="66" cy="21" r="4.6" fill="#fde68a" stroke="#1e293b" stroke-width="1"/>
      <path d="M61.2 21 A4.8 4.8 0 0 1 70.8 20.5 L72.5 21.5 L61.2 21.5 Z" fill="${gate.bg}" stroke="${gate.border}" stroke-width="1.1"/>
      <rect x="67.5" y="19.8" width="3.2" height="1.8" rx="0.8" fill="#38bdf8" stroke="#0f172a" stroke-width="0.6"/>
    </g>
  ` : `
    <g>
      <path d="M49 34 L53 42 L50 45" fill="none" stroke="#f8fafc" stroke-width="3.0" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M49 34 L53 42 L50 45" fill="none" stroke="#1e293b" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M45 32 Q48 20 56 21 L58 31 Q52 34 46 34 Z" fill="${gate.bg}" stroke="${gate.border}" stroke-width="1.2"/>
      <path d="M55 25 L66 29" stroke="${gate.bg}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M66 29 L84 31" stroke="#1e293b" stroke-width="0.9" stroke-linecap="round"/>
      <circle cx="54" cy="16" r="4.5" fill="#fde68a" stroke="#1e293b" stroke-width="1"/>
      <path d="M49.4 15.8 A4.7 4.7 0 0 1 58.8 15.5 L60.6 16.5 L49.4 16.3 Z" fill="${gate.bg}" stroke="${gate.border}" stroke-width="1.1"/>
      <rect x="55.6" y="14.6" width="3.0" height="1.7" rx="0.7" fill="#38bdf8" stroke="#0f172a" stroke-width="0.6"/>
    </g>
  `;

  const spurtFx = (isRace && isSpurting) ? `
    <g opacity="0.85">
      <line x1="2" y1="30" x2="14" y2="30" stroke="#fef08a" stroke-width="2.2" stroke-linecap="round"/>
      <line x1="-2" y1="42" x2="11" y2="42" stroke="#bef264" stroke-width="2.0" stroke-linecap="round"/>
      <line x1="4" y1="54" x2="15" y2="54" stroke="#fef08a" stroke-width="1.8" stroke-linecap="round"/>
    </g>
  ` : '';

  return `
    <svg viewBox="0 0 110 80" class="${sizeClass} drop-shadow-sm overflow-visible" aria-label="${horse.boat}番 ${horse.horseName}">
      ${spurtFx}
      <g ${bodyGroupAttr}>
        <g ${tailGroupAttr}>
          <path d="M21 40 Q10 41 6 53 Q11 55 15 49 Q13 56 17 57 Q21 51 23 44 Z" fill="${maneColor}" stroke="#1e293b" stroke-width="1"/>
        </g>

        ${renderLeg(29, 50, 'walk-leg-bl', 'walk-hock-bl', gp.bl[0], gp.bl[1], true, false)}
        ${renderLeg(65, 50, 'walk-leg-fl', 'walk-knee-fl', gp.fl[0], gp.fl[1], true, true)}

        <path d="M22 44 C22 35, 33 34, 48 35 C62 35, 73 35, 75 43 C77 51, 69 55, 54 55 C38 55, 22 54, 22 44 Z"
              fill="${bodyColor}" stroke="#1e293b" stroke-width="1.5" stroke-linejoin="round"/>

        <rect x="40" y="34.5" width="21" height="15" rx="3.5" fill="${gate.bg}" stroke="${gate.border}" stroke-width="1.4"/>
        <text x="50.5" y="45.5" font-size="10.5" font-weight="900" fill="${gate.text}" text-anchor="middle">${horse.boat}</text>

        ${jockeyHtml}

        ${renderLeg(35, 51, 'walk-leg-br', 'walk-hock-br', gp.br[0], gp.br[1], false, false)}
        ${renderLeg(70, 51, 'walk-leg-fr', 'walk-knee-fr', gp.fr[0], gp.fr[1], false, true)}

        <g ${headGroupAttr}>
          <path d="M64 41 L74 22 L84 25 L75 45 Z" fill="${bodyColor}" stroke="#1e293b" stroke-width="1.4" stroke-linejoin="round"/>
          <path d="M66 36 Q67 28 73 21 L76 23 Q72 29 70 36 Z" fill="${maneColor}"/>
          <path d="M74 22 L87 21 L101 28 L99 35 L86 35 L77 32 Z" fill="${bodyColor}" stroke="#1e293b" stroke-width="1.4" stroke-linejoin="round"/>
          <path d="M74 22 L88 21 L95 25.5 L92 33.5 L81 33 L75 29 Z" fill="${gate.bg}" stroke="${gate.border}" stroke-width="1.2" stroke-linejoin="round"/>
          <path d="M76 22 L78 13 L83 21 Z" fill="${gate.bg}" stroke="${gate.border}" stroke-width="1.1" stroke-linejoin="round"/>
          <path d="M81 21 L85 13 L88 21 Z" fill="${gate.bg}" stroke="${gate.border}" stroke-width="1.1" stroke-linejoin="round"/>
          <circle cx="87.5" cy="26.2" r="2.2" fill="#ffffff"/>
          <circle cx="88.1" cy="26.2" r="1.35" fill="#0f172a"/>
          <circle cx="88.5" cy="25.6" r="0.45" fill="#ffffff"/>
          <circle cx="97.5" cy="30.2" r="0.9" fill="#1e293b"/>
          <path d="M96 33.2 Q98 33.8 99.5 32.8" fill="none" stroke="#1e293b" stroke-width="0.9" stroke-linecap="round"/>
        </g>
      </g>
    </svg>
  `;
}