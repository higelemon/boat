// ============================================================================
// 1. 8bit Sound Engine (Web Audio API)
// ============================================================================
var SoundFX = (function() {
  var ctx = null;
  var enabled = true;

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function playTone(freq, duration, type, delay, vol) {
    duration = duration || 0.08;
    type = type || 'square';
    delay = delay || 0;
    vol = vol || 0.06;
    try {
      var ac = ensureCtx();
      if (!ac) return;
      var now = ac.currentTime + delay;
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch (e) {}
  }

  return {
    toggle: function() {
      enabled = !enabled;
      return enabled;
    },
    isEnabled: function() { return enabled; },
    cursor: function() { playTone(880, 0.05, 'square', 0, 0.04); },
    confirm: function() { playTone(587.33, 0.06, 'square', 0, 0.05); playTone(880, 0.12, 'square', 0.06, 0.05); },
    attack: function() { playTone(220, 0.06, 'sawtooth', 0, 0.06); playTone(130, 0.11, 'square', 0.05, 0.06); },
    spell: function() {
      var notes = [523, 659, 784, 1046, 1318];
      for (var i = 0; i < notes.length; i++) {
        playTone(notes[i], 0.06, 'triangle', i * 0.035, 0.05);
      }
    },
    crit: function() { playTone(987.77, 0.07, 'square', 0, 0.07); playTone(1318.51, 0.07, 'square', 0.06, 0.07); playTone(1567.98, 0.18, 'square', 0.12, 0.07); },
    damageTaken: function() { playTone(150, 0.09, 'sawtooth', 0, 0.07); playTone(95, 0.16, 'sawtooth', 0.08, 0.07); },
    victory: function() {
      var lead = [
        [392.00, 0.09, 0.00],
        [523.25, 0.09, 0.10],
        [659.25, 0.09, 0.20],
        [783.99, 0.20, 0.30],
        [659.25, 0.10, 0.52],
        [880.00, 0.22, 0.64],
        [783.99, 0.12, 0.88],
        [698.46, 0.10, 1.02],
        [783.99, 0.10, 1.14],
        [880.00, 0.10, 1.26],
        [987.77, 0.14, 1.38],
        [1046.50, 0.55, 1.54]
      ];
      var harmony = [
        [261.63, 0.18, 0.30],
        [349.23, 0.20, 0.64],
        [392.00, 0.35, 1.02],
        [523.25, 0.55, 1.54]
      ];
      for (var i = 0; i < lead.length; i++) {
        playTone(lead[i][0], lead[i][1], 'square', lead[i][2], 0.06);
      }
      for (var j = 0; j < harmony.length; j++) {
        playTone(harmony[j][0], harmony[j][1], 'triangle', harmony[j][2], 0.05);
      }
    }
  };
})();

// ============================================================================
// 2. Gender Detection & 9 RPG Jobs + PNG Sprite Loader (pic/{job}_{sex}_{frame}.png)
// ============================================================================
function detectRacerGender(name, rawSex) {
  rawSex = String(rawSex || '').trim();
  if (rawSex === '2' || rawSex === '女' || rawSex === '女性' || /^F/i.test(rawSex)) return 'F';
  if (rawSex === '1' || rawSex === '男' || rawSex === '男性' || /^M/i.test(rawSex)) return 'M';
  var clean = String(name || '').replace(/[\s ]+/g, '');
  var parts = String(name || '').trim().split(/[\s ]+/);
  var given = parts[1] || clean.slice(-2);
  var femaleExact = ['守屋美穂', '遠藤エミ', '平高奈菜', '大山千広', '浜田亜理沙', '田口節子', '長嶋万記', '細川裕子', '寺田千恵', '日高逸子', '三浦永理', '渡邉優美', '高田ひかる', '西橋奈未', '清埜翔子', '中田夕貴', '平山智加', '香川素子', '鎌倉涼', '宇野弥生', '落合直子', '實森美祐', '川井萌', '土屋南', '大瀧明日香'];
  if (femaleExact.indexOf(clean) !== -1) return 'F';
  if (/子$|美$|香$|奈$|菜$|花$|華$|恵$|絵$|江$|枝$|乃$|音$|愛$|舞$|衣$|里$|梨$|理$|彩$|沙$|紗$|織$|希$|姫$|凛$|桜$|楓$|葵$|茜$|杏$|実$|帆$|穂$|ミホ|リカ|ユカ|マキ|サヤ|カナ|ナナ|モモ|アイ|レイ|メイ/.test(given)) {
    if (!/(樹|輔|介|太|郎|男|夫|雄|彦|宏|広|博|勝|正|光|幸|明|司|史|志|士|人|斗|翔|大|貴|也|浩|竜|翼|哲|之)/.test(given)) {
      return 'F';
    }
  }
  return 'M';
}

var JOB_DEFS = {
  yuusha: {
    key: 'yuusha',
    label: 'ゆうしゃ',
    a1Only: true,
    role: 'phys_heavy',
    normal: 'こんしん斬り',
    spell: 'ギガスラッシュ',
    ult: '全身全霊まくり斬り',
    mpCost: 26
  },
  kenja: {
    key: 'kenja',
    label: 'けんじゃ',
    a1Only: true,
    role: 'magic_heal',
    normal: '叡智のルーン杖',
    spell: 'イオナズー',
    ult: '神聖マダンナ・改',
    mpCost: 28
  },
  senshi: {
    key: 'senshi',
    label: 'せんし',
    a1Only: false,
    role: 'phys_heavy',
    normal: 'こんしん斬り',
    spell: 'やいばくだき',
    ult: '剛拳イン粉砕斬り',
    mpCost: 24
  },
  souryo: {
    key: 'souryo',
    label: 'そうりょ',
    a1Only: false,
    role: 'magic_heal',
    normal: '聖なるホーリー杖',
    spell: 'ベホマロー',
    ult: '天地浄化・ゴッドブレス',
    mpCost: 24
  },
  mahoutsukai: {
    key: 'mahoutsukai',
    label: 'まほうつかい',
    a1Only: false,
    role: 'magic_heal',
    normal: '魔力のプロペラ杖',
    spell: 'モラミ',
    ult: '覚醒モラゾーマ',
    mpCost: 26
  },
  butouka: {
    key: 'butouka',
    label: 'ぶとうか',
    a1Only: false,
    role: 'speed_crit',
    normal: 'スリット正拳突き',
    spell: 'せいけんづき',
    ult: '電光石火・連撃蹴り',
    mpCost: 22
  },
  shounin: {
    key: 'shounin',
    label: 'しょうにん',
    a1Only: false,
    role: 'gamble_wild',
    normal: '重量調整・大盤振る舞い',
    spell: 'ゴールドシャワー',
    ult: '一攫千金・大商戦',
    mpCost: 22
  },
  asobinin: {
    key: 'asobinin',
    label: 'あそびにん',
    a1Only: false,
    role: 'gamble_wild',
    normal: '気まぐれダイス投げ',
    spell: 'ぽふぽふ・かくらん',
    ult: '奇跡のポルプンテ',
    mpCost: 22
  },
  touzoku: {
    key: 'touzoku',
    label: 'とうぞく',
    a1Only: false,
    role: 'tech_combo',
    normal: '鋭角サシの短剣',
    spell: 'デュアルカッター',
    ult: '引き波すり抜け斬り',
    mpCost: 24
  }
};

function determineJobByStats(stats, kyu, r) {
  var isA1 = String(kyu || '').trim() === 'A1';
  var chosenKey = 'senshi';

  if (isA1) {
    chosenKey = stats.int > stats.atk + 4 ? 'kenja' : 'yuusha';
  } else {
    var m2ren = Number(r && r.m2ren) || 30;
    var ctaiju = Number(r && r.ctaiju) || 0;
    var zsyo = Number(r && r.zsyo) || 4.5;

    var candidates = [
      { key: 'senshi', score: stats.atk * 1.04 },
      { key: 'butouka', score: stats.spd * 1.04 },
      { key: 'touzoku', score: stats.dex * 1.05 },
      { key: 'mahoutsukai', score: stats.int * 1.02 },
      { key: 'souryo', score: stats.int * 0.96 + stats.hp * 0.14 + zsyo * 2.5 },
      { key: 'asobinin', score: stats.luk * 1.03 },
      { key: 'shounin', score: stats.luk * 0.85 + Math.max(0, m2ren - 32) * 0.9 + Math.max(0, ctaiju) * 3.5 }
    ];

    candidates.sort(function(a, b) { return b.score - a.score; });
    chosenKey = candidates[0].key;
  }

  var def = JOB_DEFS[chosenKey] || JOB_DEFS.senshi;
  return {
    jobKey: def.key,
    jobName: def.label,
    role: def.role,
    normalAttack: def.normal,
    spellName: def.spell,
    ultName: def.ult,
    mpCost: def.mpCost,
    isA1: isA1
  };
}

function getSpritePath(jobKey, gender, frameNum) {
  var sexSlug = gender === 'F' ? 'female' : 'male';
  var f = frameNum === 2 ? 2 : 1;
  return 'pic/' + (jobKey || 'senshi') + '_' + sexSlug + '_' + f + '.png';
}

function renderRacerSpriteSvg(teibanOrRacer, genderArg, sizeClass, jobKeyOpt) {
  sizeClass = sizeClass || 'w-14 h-14';
  var gender = genderArg === 'F' ? 'F' : 'M';
  var jobKey = jobKeyOpt || 'senshi';
  var teiban = typeof teibanOrRacer === 'number' ? teibanOrRacer : 1;
  var isDead = false;

  if (typeof teibanOrRacer === 'object' && teibanOrRacer !== null) {
    var obj = teibanOrRacer;
    gender = obj.gender === 'F' ? 'F' : 'M';
    jobKey = obj.jobKey || 'senshi';
    teiban = obj.teiban || 1;
    isDead = obj.hp != null && obj.hp <= 0;
  }

  var src1 = getSpritePath(jobKey, gender, 1);
  var src2 = getSpritePath(jobKey, gender, 2);
  var delaySec = ((teiban % 6) * -0.11).toFixed(2);
  var animCls = isDead ? 'dq-sprite-dead' : 'dq-sprite-anim';

  return '<span class="inline-block ' + sizeClass + ' ' + animCls + ' shrink-0 select-none overflow-hidden" style="animation-delay:' + delaySec + 's">' +
    '<img src="' + esc(src1) + '" alt="" class="dq-frame-1 w-full h-full object-contain pointer-events-none" style="animation-delay:' + delaySec + 's">' +
    '<img src="' + esc(src2) + '" alt="" class="dq-frame-2 w-full h-full object-contain pointer-events-none absolute inset-0" style="animation-delay:' + delaySec + 's">' +
  '</span>';
}

// ============================================================================
// 3. Equipment Resolution
// ============================================================================
function resolveRacerEquipment(r, exStats) {
  exStats = exStats || {};
  var tilt = Number(r.tiltc);
  if (isNaN(tilt)) tilt = -0.5;
  var parts = String(r.parts || '').trim();
  var ctaiju = Number(r.ctaiju) || 0;
  var m2ren = Number(r.m2ren) || 30;

  var isBestIsshu = exStats.minIsshu != null && r.isshu != null && r.isshu <= exStats.minIsshu + 0.01;
  var isBestMawari = exStats.minMawari != null && r.mawari != null && r.mawari <= exStats.minMawari + 0.01;
  var isBestChokusen = exStats.minChokusen != null && r.chokusen != null && r.chokusen <= exStats.minChokusen + 0.01;
  var isBestTtime = exStats.avgTtime != null && r.ttime != null && r.ttime <= exStats.avgTtime - 0.04;

  var item = null;

  if (isBestIsshu && isBestMawari && isBestChokusen) {
    item = {
      name: 'オリ展三冠・ルトの聖剣',
      reason: 'オリジナル展示 一周・まわり足・直線すべて1番時計',
      mod: { atk: 16, dex: 16, spd: 14, mp: 15 }
    };
  } else if (isBestIsshu && isBestMawari) {
    item = {
      name: 'オリ展二冠・覇王の竜神剣',
      reason: 'オリジナル展示 一周（' + Number(r.isshu).toFixed(2) + 's）＆まわり足（' + Number(r.mawari).toFixed(2) + 's）トップ時計',
      mod: { atk: 14, dex: 14, spd: 8, mp: 12 }
    };
  } else if (isBestIsshu && isBestChokusen) {
    item = {
      name: 'オリ展二冠・疾風迅雷の槍',
      reason: 'オリジナル展示 一周＆直線トップ時計',
      mod: { atk: 14, spd: 14, int: 6, mp: 10 }
    };
  } else if (isBestMawari && isBestChokusen) {
    item = {
      name: 'オリ展二冠・幻影の双剣',
      reason: 'オリジナル展示 まわり足＆直線トップ時計',
      mod: { dex: 14, spd: 14, atk: 6 }
    };
  } else if (tilt >= 0.5) {
    item = {
      name: '戸田限界チルト+0.5の魔槍',
      reason: 'チルト+0.5°（戸田最大角度・まくり一撃仕様）',
      mod: { atk: 14, spd: 10, luk: 14, mp: 10 }
    };
  } else if (/リング|ピストン|シリンダ|クランク/.test(parts)) {
    item = {
      name: '機力覚醒・交換リングの鎧',
      reason: '部品交換（' + parts + '）でパワー底上げ',
      mod: { atk: 14, hp: 25, luk: 8 }
    };
  } else if (/ギヤ|キャリア|シャフト|電気|キャブ/.test(parts)) {
    item = {
      name: '整備巧者のミスリルメイル',
      reason: '部品交換（' + parts + '）で回転・回り足調整',
      mod: { dex: 12, int: 10, mp: 15 }
    };
  } else if (parts && parts !== '-' && parts !== 'なし') {
    item = {
      name: '直前整備のバトルギア',
      reason: '部品交換（' + parts + '）',
      mod: { atk: 10, dex: 10, hp: 15 }
    };
  } else if (isBestIsshu) {
    item = {
      name: '一周一番時計・疾風の聖剣',
      reason: 'オリジナル展示 一周タイム1位（' + Number(r.isshu).toFixed(2) + '秒）',
      mod: { atk: 12, dex: 8, int: 8, mp: 10 }
    };
  } else if (isBestMawari) {
    item = {
      name: '超抜まわり足・旋風の短剣',
      reason: 'オリジナル展示 まわり足タイム1位（' + Number(r.mawari).toFixed(2) + '秒）',
      mod: { dex: 15, atk: 6, int: 6 }
    };
  } else if (isBestChokusen) {
    item = {
      name: '直線一番時計・韋駄天のブーツ',
      reason: 'オリジナル展示 直線タイム1位（' + Number(r.chokusen).toFixed(2) + '秒）',
      mod: { spd: 15, atk: 8 }
    };
  } else if (m2ren >= 42) {
    item = {
      name: '超抜モーターの黄金鎧',
      reason: 'モーター2連対率 ' + m2ren.toFixed(1) + '% の超抜機',
      mod: { hp: 25, mp: 15, atk: 12 }
    };
  } else if (isBestTtime) {
    item = {
      name: '一番時計のほしふるバングル',
      reason: '展示好時計（' + Number(r.ttime).toFixed(2) + '秒）',
      mod: { spd: 14, int: 6 }
    };
  } else if (ctaiju > 0) {
    item = {
      name: '重量調整のパワーベルト',
      reason: '調整重量 +' + ctaiju.toFixed(1) + 'kg',
      mod: { hp: 20, atk: 6 }
    };
  }

  var totalMod = { hp: 0, mp: 0, atk: 0, spd: 0, dex: 0, int: 0, luk: 0 };
  if (item && item.mod) {
    for (var k in item.mod) {
      if (Object.prototype.hasOwnProperty.call(item.mod, k)) {
        totalMod[k] = item.mod[k];
      }
    }
  }

  return {
    hasItem: !!item,
    name: item ? item.name : 'そうびなし',
    reason: item ? item.reason : '標準セッティング（部品交換なし）',
    mod: totalMod
  };
}

// ============================================================================
// 4. Global State & Utility Helpers
// ============================================================================
var state = {
  phase: 1,
  dataLoaded: false,
  raceTitle: 'データ未取得',
  wind: { label: '北 · 向かい風', speed: 3 },
  oddsMap: {},
  racers: [],
  party: [],
  battle: {
    turn: 1,
    maxTurns: 12,
    bossMaxHp: 2200,
    bossHp: 2200,
    queenMaxHp: 2000,
    queenHp: 2000,
    bossForm: 1,
    bossAwakened: false,
    bossFinalForm: false,
    queenAwakened: false,
    queue: [],
    finished: false,
    autoTimer: null,
    speedMode: 2
  }
};

function $(s) { return document.querySelector(s); }
function $$(s) { return document.querySelectorAll(s); }
function pad2(n) { return String(n).padStart(2, '0'); }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
    return { '&': '&', '<': '<', '>': '>', '"': '"', "'": ''' }[c];
  });
}

function parseCleanFloat(raw) {
  if (raw == null) return NaN;
  var str = String(raw)
    .replace(/[０-９．－]/g, function(ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    })
    .replace(/[^0-9.-]+/g, '');
  if (!str || str === '-' || str === '.') return NaN;
  return parseFloat(str);
}

function computeBattleSeed() {
  var str = String(state.raceTitle || '');
  for (var i = 0; i < state.party.length; i++) {
    var p = state.party[i];
    str += '|' + p.teiban + ':' + p.name + ':' + p.maxHp + ':' + p.maxMp + ':' + p.atk + ':' + p.spd + ':' + p.dex + ':' + p.int + ':' + p.luk;
  }
  var h = 2166136261 >>> 0;
  for (var j = 0; j < str.length; j++) {
    h ^= str.charCodeAt(j);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 123456789;
}

function nextBattleRng() {
  var t = (state.battle.rngState += 0x6D2B79F5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function fetchWithTimeout(url, timeoutMs) {
  timeoutMs = timeoutMs || 2500;
  return new Promise(function(resolve, reject) {
    var done = false;
    var timer = setTimeout(function() {
      if (!done) {
        done = true;
        reject(new Error('Timeout'));
      }
    }, timeoutMs);

    fetch(url, { cache: 'no-store' })
      .then(function(res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function(text) {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(text);
        }
      })
      .catch(function(err) {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });
}

function fetchXmlWithFallback(url) {
  return fetchWithTimeout(url, 2400).catch(function() {
    var proxyUrl = 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url);
    return fetchWithTimeout(proxyUrl, 2800);
  });
}

// ============================================================================
// 5. Initialization & Event Listeners
// ============================================================================
function init() {
  var now = new Date();
  var dateEl = $('#dateInput');
  if (dateEl) {
    dateEl.value = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
  }

  var raceSelectEl = $('#raceSelect');
  if (raceSelectEl) {
    var raceOpts = '';
    for (var i = 1; i <= 12; i++) {
      raceOpts += '<option value="' + i + '">' + i + 'R</option>';
    }
    raceSelectEl.innerHTML = raceOpts;
  }

  $('#soundToggleBtn').addEventListener('click', function() {
    var on = SoundFX.toggle();
    $('#soundToggleBtn').textContent = on ? '🔊 BGM/SE: ON' : '🔇 BGM/SE: OFF';
    if (on) SoundFX.cursor();
  });

  $('#fetchOfficialBtn').addEventListener('click', function() {
    SoundFX.confirm();
    loadOfficialData();
  });

  $('#toPhase2Btn').addEventListener('click', function() {
    SoundFX.confirm();
    buildPartyStats();
    goToPhase(2);
  });

  $('#backToPhase1Btn').addEventListener('click', function() {
    SoundFX.cursor();
    goToPhase(1);
  });

  $('#toPhase3Btn').addEventListener('click', function() {
    SoundFX.confirm();
    initBattle();
    goToPhase(3);
  });

  $('#autoBattleBtn').addEventListener('click', function() {
    SoundFX.confirm();
    toggleAutoBattle();
  });

  $('#stepBattleBtn').addEventListener('click', function() {
    SoundFX.cursor();
    stopAutoBattle();
    executeNextBattleAction();
  });

  $('#turnStepBtn').addEventListener('click', function() {
    SoundFX.confirm();
    stopAutoBattle();
    executeOneFullTurn();
  });

  $('#toPhase4Btn').addEventListener('click', function() {
    SoundFX.confirm();
    renderPhase4();
    goToPhase(4);
  });

  $('#backToStartBtn').addEventListener('click', function() {
    SoundFX.cursor();
    goToPhase(1);
  });

  state.dataLoaded = false;
  state.racers = [];
  renderPhase1Table();
  goToPhase(1);
}

function goToPhase(p) {
  state.phase = p;
  for (var n = 1; n <= 4; n++) {
    var el = $('#phase' + n);
    if (el) el.classList.toggle('hidden', n !== p);
  }

  if (p === 2) renderPhase2();
  if (p === 3 && state.party.length === 0) {
    buildPartyStats();
    initBattle();
  }
}

// ============================================================================
// 6. Phase 1: Data Loading, XML Parsing & Original Exhibition Time Extraction
// ============================================================================
function extractOritenFromXmlNode(bn) {
  var out = { isshu: null, mawari: null, chokusen: null };
  if (!bn) return out;

  var pickTagVal = function(tags, minV, maxV) {
    for (var i = 0; i < tags.length; i++) {
      var nd = bn.querySelector(tags[i]);
      if (nd && nd.textContent) {
        var v = parseCleanFloat(nd.textContent);
        if (!isNaN(v) && v >= minV && v <= maxV) return v;
      }
      if (bn.hasAttribute && bn.hasAttribute(tags[i])) {
        var av = parseCleanFloat(bn.getAttribute(tags[i]));
        if (!isNaN(av) && av >= minV && av <= maxV) return av;
      }
    }
    return null;
  };

  out.isshu = pickTagVal(['rnd', 'isshu', 'isshutime', 'isshu_time', 'issyu', 'issyutime', 'issyu_time', 'laptime', 'around_time', 't_isshu', 'otime1'], 30.0, 45.0);
  out.mawari = pickTagVal(['cnr', 'mawari', 'mawaritime', 'mawari_time', 'mawariashi', 'turn', 'turntime', 'turn_time', 't_mawari', 'otime2'], 4.0, 7.5);
  out.chokusen = pickTagVal(['str', 'chokusen', 'chokusentime', 'chokusen_time', 'cyokusen', 'tyokusen', 'straight', 'straight_time', 't_chokusen', 'otime3'], 5.8, 8.8);

  return out;
}

function applyOriginalXmlString(oRaw) {
  if (!oRaw || !state.racers || state.racers.length === 0) return false;
  var oXml = new DOMParser().parseFromString(oRaw, 'application/xml');
  if (oXml.querySelector('parsererror')) return false;

  var oRecords = oXml.querySelectorAll('record');
  var foundCount = 0;

  for (var j = 0; j < oRecords.length; j++) {
    var on = oRecords[j];
    var tbNode = on.querySelector('teiban, waku');
    var tbAttr = on.getAttribute('teiban') || on.getAttribute('waku');
    var tb = parseInt(tbAttr || (tbNode ? tbNode.textContent.trim() : ''), 10);
    if (isNaN(tb) && oRecords.length === 6) tb = j + 1;

    var t = state.racers.find(function(r) { return r.teiban === tb; });
    if (!t) continue;

    var ttNode = on.querySelector('ttime');
    var tlNode = on.querySelector('tiltc');
    var ctNode = on.querySelector('ctaiju');

    var tt = parseCleanFloat(ttNode ? ttNode.textContent : '');
    var tl = parseCleanFloat(tlNode ? tlNode.textContent : '');
    var ct = parseCleanFloat(ctNode ? ctNode.textContent : '');

    if (!isNaN(tt) && tt > 0 && t.ttime == null) t.ttime = tt;
    if (!isNaN(tl)) t.tiltc = tl;
    if (!isNaN(ct)) t.ctaiju = ct;

    var ori = extractOritenFromXmlNode(on);
    var hasAny = false;
    if (ori.isshu != null) { t.isshu = ori.isshu; hasAny = true; }
    if (ori.mawari != null) { t.mawari = ori.mawari; hasAny = true; }
    if (ori.chokusen != null) { t.chokusen = ori.chokusen; hasAny = true; }
    if (hasAny) foundCount++;
  }
  return foundCount > 0;
}

function applyBeforeXmlString(bRaw) {
  if (!bRaw || !state.racers || state.racers.length === 0) return false;
  var bXml = new DOMParser().parseFromString(bRaw, 'application/xml');
  if (bXml.querySelector('parsererror')) return false;

  var bRecords = bXml.querySelectorAll('record');
  var foundBefore = false;

  for (var j = 0; j < bRecords.length; j++) {
    var bn = bRecords[j];
    var tbNode = bn.querySelector('teiban, waku');
    var tbAttr = bn.getAttribute('teiban') || bn.getAttribute('waku');
    var tb = parseInt(tbAttr || (tbNode ? tbNode.textContent.trim() : ''), 10);
    if (isNaN(tb) && bRecords.length === 6) tb = j + 1;

    var t = state.racers.find(function(r) { return r.teiban === tb; });
    if (!t) continue;

    var ttNode = bn.querySelector('ttime');
    var stNode = bn.querySelector('sst');
    var tlNode = bn.querySelector('tiltc');
    var ctNode = bn.querySelector('ctaiju');

    var tt = parseCleanFloat(ttNode ? ttNode.textContent : '');
    var st = parseCleanFloat(stNode ? stNode.textContent : '');
    var tl = parseCleanFloat(tlNode ? tlNode.textContent : '');
    var ct = parseCleanFloat(ctNode ? ctNode.textContent : '');

    if (!isNaN(tt) && tt > 0) { t.ttime = tt; foundBefore = true; }
    if (!isNaN(st)) { t.sst = st; foundBefore = true; }
    if (!isNaN(tl)) t.tiltc = tl;
    if (!isNaN(ct)) t.ctaiju = ct;

    var ori = extractOritenFromXmlNode(bn);
    if (ori.isshu != null) t.isshu = ori.isshu;
    if (ori.mawari != null) t.mawari = ori.mawari;
    if (ori.chokusen != null) t.chokusen = ori.chokusen;

    var partsNodes = bn.querySelectorAll('parts, buhin, koukan, parts_name');
    var partsArr = [];
    for (var pIdx = 0; pIdx < partsNodes.length; pIdx++) {
      var pTxt = partsNodes[pIdx].textContent.trim();
      if (pTxt && pTxt !== '-') partsArr.push(pTxt);
    }
    if (partsArr.length > 0) t.parts = partsArr.join('・');
  }
  return foundBefore;
}

function loadOfficialData() {
  var date = $('#dateInput').value.replace(/-/g, '');
  var race = pad2($('#raceSelect').value);
  var fetchBtn = $('#fetchOfficialBtn');
  if (fetchBtn) fetchBtn.disabled = true;

  var baseUrl = 'https://www.boatrace-toda.jp/xml/kaisai/' + date + '/';

  fetchXmlWithFallback(baseUrl + 'race_table_' + race + '.xml')
    .then(function(raw) {
      var xml = new DOMParser().parseFromString(raw, 'application/xml');
      if (xml.querySelector('parsererror')) throw new Error('XMLパースエラー');

      var recNodes = xml.querySelectorAll('record');
      var records = [];
      for (var i = 0; i < recNodes.length; i++) {
        var n = recNodes[i];
        var nameNode = n.querySelector('name');
        var name = nameNode ? nameNode.textContent.trim() : '選手未定';
        var sexNode = n.querySelector('seibetu');
        var rawSex = sexNode ? sexNode.textContent.trim() : '';
        var tbNode = n.querySelector('teiban');
        var kyuNode = n.querySelector('kyu');
        var zsyoNode = n.querySelector('zsyo');
        var jsyoNode = n.querySelector('jsyo');
        var m2renNode = n.querySelector('m2ren');
        var pstNode = n.querySelector('p_st');

        var tb = parseInt(tbNode ? tbNode.textContent.trim() : '', 10);
        if (isNaN(tb) && recNodes.length === 6) tb = i + 1;

        records.push({
          teiban: tb || 0,
          name: name,
          gender: detectRacerGender(name, rawSex),
          kyu: kyuNode ? kyuNode.textContent.trim() : 'B1',
          zsyo: parseCleanFloat(zsyoNode ? zsyoNode.textContent : 4.5) || 4.5,
          jsyo: parseCleanFloat(jsyoNode ? jsyoNode.textContent : 4.5) || 4.5,
          m2ren: parseCleanFloat(m2renNode ? m2renNode.textContent : 30) || 30.0,
          p_st: parseCleanFloat(pstNode ? pstNode.textContent : 0.17) || 0.17,
          ttime: null,
          sst: null,
          isshu: null,
          mawari: null,
          chokusen: null,
          tiltc: -0.5,
          parts: '',
          ctaiju: 0,
          courseStats: null
        });
      }

      records = records.filter(function(x) { return x.teiban >= 1 && x.teiban <= 6; });
      records.sort(function(a, b) { return a.teiban - b.teiban; });

      if (records.length !== 6) throw new Error('6艇分の出走表が未公開です');

      state.dataLoaded = true;
      state.racers = records;
      state.raceTitle = '戸田 公式 ' + Number(race) + 'R';

      var beforePromise = fetchXmlWithFallback(baseUrl + 'race_table_before_' + race + '.xml').catch(function() { return null; });
      var originalPromise = fetchXmlWithFallback(baseUrl + 'race_table_original_' + race + '.xml').catch(function() { return null; });
      var coursePromise = fetchXmlWithFallback(baseUrl + 'racer_course_in_result_' + race + '.xml').catch(function() { return null; });
      loadOfficialOdds(date, race);

      return Promise.all([beforePromise, originalPromise, coursePromise]).then(function(results) {
        if (fetchBtn) fetchBtn.disabled = false;
        if (results[0]) applyBeforeXmlString(results[0]);
        if (results[1]) applyOriginalXmlString(results[1]);
        if (results[2]) applyCourseStatsXml(results[2]);

        if ($('#raceTitleDisplay')) $('#raceTitleDisplay').textContent = state.raceTitle;

        buildPartyStats();
        renderPhase1Table();
        if (state.phase === 2) renderPhase2();
      });
    })
    .catch(function() {
      if (fetchBtn) fetchBtn.disabled = false;
    });
}

function applyCourseStatsXml(raw) {
  var xml = new DOMParser().parseFromString(raw, 'application/xml');
  if (xml.querySelector('parsererror')) return;
  var byFrame = {};
  var recs = xml.querySelectorAll('record');
  for (var i = 0; i < recs.length; i++) {
    var n = recs[i];
    var frame = Number(n.getAttribute('waku') || (n.querySelector('waku') ? n.querySelector('waku').textContent : 0));
    var course = Number(n.getAttribute('cose'));
    if (!frame || !course) continue;
    byFrame[frame] = byFrame[frame] || {};
    byFrame[frame][course] = {
      avgST: parseCleanFloat(n.querySelector('p_sttiming') ? n.querySelector('p_sttiming').textContent : 0) || 0,
      first: parseCleanFloat(n.querySelector('chaku1') ? n.querySelector('chaku1').textContent : 0) || 0,
      second: parseCleanFloat(n.querySelector('chaku2') ? n.querySelector('chaku2').textContent : 0) || 0,
      third: parseCleanFloat(n.querySelector('chaku3') ? n.querySelector('chaku3').textContent : 0) || 0
    };
  }
  for (var k = 0; k < state.racers.length; k++) {
    var r = state.racers[k];
    if (byFrame[r.teiban] && byFrame[r.teiban][r.teiban]) {
      r.courseStats = byFrame[r.teiban][r.teiban];
    }
  }
}

function loadOfficialOdds(date, race) {
  state.oddsMap = {};
  fetchXmlWithFallback('https://www.boatrace-toda.jp/xml/kaisai/' + date + '/odds_' + race + '.xml')
    .then(function(raw) {
      if (!raw) return;
      var xml = new DOMParser().parseFromString(raw, 'application/xml');
      var table = xml.querySelector('odds_rt3');
      if (!table) return;
      var children = table.children;
      for (var i = 0; i < children.length; i++) {
        var node = children[i];
        var m = node.tagName.match(/^rt3_(\d)(\d)(\d)$/);
        var val = parseCleanFloat(node.textContent);
        if (m && !isNaN(val) && val > 0) {
          state.oddsMap[m[1] + m[2] + m[3]] = val.toFixed(1) + '倍';
        }
      }
    }).catch(function() {});
}

function computeRankMap(list, key) {
  var valid = [];
  for (var i = 0; i < list.length; i++) {
    var v = list[i][key];
    if (v != null && !isNaN(v) && v > 0) valid.push(Number(v));
  }
  valid.sort(function(a, b) { return a - b; });
  var map = {};
  for (var j = 0; j < list.length; j++) {
    var r = list[j];
    var val = r[key];
    if (val != null && !isNaN(val) && val > 0) {
      var rank = 1;
      for (var k = 0; k < valid.length; k++) {
        if (valid[k] < val - 0.0001) rank++;
      }
      map[r.teiban] = rank;
    } else {
      map[r.teiban] = null;
    }
  }
  return map;
}

function formatOritenBadge(val, rank) {
  if (val == null || isNaN(val) || Number(val) <= 0) return '<span class="text-slate-500">-</span>';
  var s = Number(val).toFixed(2);
  if (rank === 1) {
    return '<span class="text-yellow-300 font-bold">★' + s + '</span> <span class="px-1 py-0.5 rounded bg-yellow-400 text-slate-950 text-[10px] font-bold">1位</span>';
  }
  if (rank === 2) {
    return '<span class="text-cyan-200 font-bold">' + s + '</span> <span class="px-1 py-0.5 rounded bg-cyan-950 border border-cyan-400 text-cyan-300 text-[10px]">2位</span>';
  }
  return '<span class="text-slate-200">' + s + '</span>' + (rank ? ' <span class="text-[10px] text-slate-500">' + rank + '位</span>' : '');
}

function renderPhase1Table() {
  var hasData = state.dataLoaded && state.racers && state.racers.length === 6;
  var rosterSection = $('#rosterPreviewSection');
  var noDataNotice = $('#noDataNotice');
  var nextBtn = $('#toPhase2Btn');

  if (rosterSection) rosterSection.classList.toggle('hidden', !hasData);
  if (noDataNotice) noDataNotice.classList.toggle('hidden', hasData);
  if (nextBtn) nextBtn.disabled = !hasData;

  var tbody = $('#phase1TableBody');
  if (!tbody) return;
  if (!hasData) {
    tbody.innerHTML = '';
    return;
  }

  buildPartyStats();

  var isshuRank = computeRankMap(state.party, 'isshu');
  var mawariRank = computeRankMap(state.party, 'mawari');
  var chokusenRank = computeRankMap(state.party, 'chokusen');

  tbody.innerHTML = state.party.map(function(r) {
    var g = r.gender || detectRacerGender(r.name);
    var st = (r.courseStats && r.courseStats.avgST) || r.p_st;
    var exTime = (r.ttime != null && !isNaN(r.ttime) && Number(r.ttime) > 0) ? Number(r.ttime).toFixed(2) : '-';
    var exSt = (r.sst != null && !isNaN(r.sst)) ? Number(r.sst).toFixed(2) : '-';
    var genderBadge = g === 'F'
      ? '<span class="px-1.5 py-0.5 rounded bg-pink-950 border border-pink-400 text-pink-300 text-xs">♀</span>'
      : '<span class="px-1.5 py-0.5 rounded bg-sky-950 border border-sky-400 text-sky-300 text-xs">♂</span>';

    return '<tr class="bg-slate-950/90 hover:bg-slate-900/90 border-t-2 border-slate-700">' +
      '<td rowspan="2" class="p-2 text-center align-middle border-r border-slate-800"><span class="boat-badge boat-' + r.teiban + '">' + r.teiban + '</span></td>' +
      '<td rowspan="2" class="p-2.5 align-middle border-r border-slate-800 font-bold text-white whitespace-nowrap">' +
        '<div class="flex items-center gap-2">' +
          renderRacerSpriteSvg(r, g, 'w-9 h-9') +
          '<div><div>' + esc(r.name) + '</div><div class="text-[10px] text-cyan-300 font-normal">' + esc(r.job) + '</div></div>' +
        '</div>' +
      '</td>' +
      '<td rowspan="2" class="p-2 text-center align-middle border-r border-slate-800 whitespace-nowrap">' + genderBadge + '</td>' +
      '<td rowspan="2" class="p-2 text-center align-middle border-r border-slate-800 text-yellow-300 font-bold">' + esc(r.kyu) + '</td>' +
      '<td class="p-2 text-right font-mono">' + Number(r.zsyo).toFixed(2) + '</td>' +
      '<td class="p-2 text-right font-mono">' + Number(r.jsyo).toFixed(2) + '</td>' +
      '<td class="p-2 text-right font-mono ' + (Number(r.m2ren) >= 40 ? 'text-yellow-300 font-bold' : '') + '">' + Number(r.m2ren).toFixed(1) + '%</td>' +
      '<td class="p-2 text-right font-mono">' + Number(st).toFixed(2) + '</td>' +
      '<td class="p-2 text-right font-mono">' + (r.tiltc != null ? Number(r.tiltc).toFixed(1) + '°' : '-0.5°') + '</td>' +
    '</tr>' +
    '<tr class="bg-cyan-950/25 hover:bg-cyan-950/40 border-b border-slate-800 text-xs">' +
      '<td class="p-2 text-right font-mono text-slate-200 whitespace-nowrap border-t border-slate-800/80">' + exTime + ' / ' + exSt + '</td>' +
      '<td class="p-2 text-right font-mono whitespace-nowrap border-t border-slate-800/80">' + formatOritenBadge(r.isshu, isshuRank[r.teiban]) + '</td>' +
      '<td class="p-2 text-right font-mono whitespace-nowrap border-t border-slate-800/80">' + formatOritenBadge(r.mawari, mawariRank[r.teiban]) + '</td>' +
      '<td colspan="2" class="p-2 text-right font-mono whitespace-nowrap border-t border-slate-800/80">' + formatOritenBadge(r.chokusen, chokusenRank[r.teiban]) + '</td>' +
    '</tr>';
  }).join('');
}

// ============================================================================
// 7. Phase 2: RPG Stats Calculation & Party Setup
// ============================================================================
function buildPartyStats() {
  var calcMetricStats = function(key) {
    var vals = [];
    for (var idx = 0; idx < state.racers.length; idx++) {
      var v = state.racers[idx][key];
      if (v != null && !isNaN(v) && v > 0) vals.push(Number(v));
    }
    if (vals.length === 0) return { avg: null, min: null };
    var sum = 0;
    var minVal = vals[0];
    for (var m = 0; m < vals.length; m++) {
      sum += vals[m];
      if (vals[m] < minVal) minVal = vals[m];
    }
    return { avg: sum / vals.length, min: minVal };
  };

  var ttimeStat = calcMetricStats('ttime');
  var isshuStat = calcMetricStats('isshu');
  var mawariStat = calcMetricStats('mawari');
  var chokusenStat = calcMetricStats('chokusen');

  var exStats = {
    avgTtime: ttimeStat.avg, minTtime: ttimeStat.min,
    avgIsshu: isshuStat.avg, minIsshu: isshuStat.min,
    avgMawari: mawariStat.avg, minMawari: mawariStat.min,
    avgChokusen: chokusenStat.avg, minChokusen: chokusenStat.min
  };

  var courseAtk = [0, 12, 6, 9, 10, 5, 4];
  var courseDex = [0, 6, 12, 8, 10, 11, 7];
  var courseLuk = [0, 2, 3, 5, 7, 9, 11];

  state.party = state.racers.map(function(r) {
    var gender = r.gender || detectRacerGender(r.name);
    r.gender = gender;

    var kyuBonus = r.kyu === 'A1' ? 9 : (r.kyu === 'A2' ? 5 : (r.kyu === 'B1' ? 2 : 0));
    var zsyo = clamp(Number(r.zsyo) || 4.8, 3.2, 8.2);
    var jsyo = clamp(Number(r.jsyo) || zsyo, 3.2, 8.2);
    var m2ren = clamp(Number(r.m2ren) || 30, 15, 65);
    var histST = Number(r.courseStats && r.courseStats.avgST) || Number(r.p_st) || 0.17;
    var sst = (r.sst != null && !isNaN(r.sst)) ? Number(r.sst) : histST;
    var effST = histST * 0.6 + sst * 0.4;

    var ttimeEdge = (exStats.avgTtime != null && r.ttime != null) ? clamp((exStats.avgTtime - r.ttime) * 190, -14, 18) : 0;
    var isshuEdge = (exStats.avgIsshu != null && r.isshu != null) ? clamp((exStats.avgIsshu - r.isshu) * 48, -16, 22) : 0;
    var mawariEdge = (exStats.avgMawari != null && r.mawari != null) ? clamp((exStats.avgMawari - r.mawari) * 155, -16, 24) : 0;
    var chokusenEdge = (exStats.avgChokusen != null && r.chokusen != null) ? clamp((exStats.avgChokusen - r.chokusen) * 185, -16, 24) : 0;

    var oriMod = {
      hp: Math.round(isshuEdge * 0.9),
      mp: Math.round((isshuEdge + mawariEdge) * 0.5),
      atk: Math.round(isshuEdge * 0.7 + chokusenEdge * 0.5),
      spd: Math.round(chokusenEdge * 0.9 + isshuEdge * 0.4),
      dex: Math.round(mawariEdge * 1.0 + isshuEdge * 0.5),
      int: Math.round((isshuEdge + mawariEdge) * 0.48),
      luk: Math.round(Math.max(0, chokusenEdge) * 0.3)
    };
    oriMod.total = oriMod.hp + oriMod.mp + oriMod.atk + oriMod.spd + oriMod.dex + oriMod.int + oriMod.luk;

    var tilt = Number(r.tiltc) || 0;
    var c1 = (r.courseStats && r.courseStats.first != null) ? r.courseStats.first : (r.teiban === 1 ? 42 : 15);
    var c23 = ((r.courseStats && r.courseStats.second != null) ? r.courseStats.second : 18) + ((r.courseStats && r.courseStats.third != null) ? r.courseStats.third : 18);

    var maxHp = Math.round(310 + kyuBonus * 2.5 + zsyo * 14 + jsyo * 14 + oriMod.hp + (r.teiban <= 2 ? 18 : 0));
    var maxMp = Math.round(62 + m2ren * 1.25 + ttimeEdge * 0.8 + oriMod.mp + Math.max(0, tilt) * 12 + kyuBonus * 1.2);
    var atk = Math.round(48 + courseAtk[r.teiban] + jsyo * 3.8 + c1 * 0.35 + (m2ren - 30) * 0.55 + oriMod.atk + kyuBonus * 0.4);
    var spd = Math.round(52 + clamp((0.20 - effST) * 480, -12, 48) + ttimeEdge * 0.75 + oriMod.spd + kyuBonus * 0.3);
    var dex = Math.round(48 + courseDex[r.teiban] + c23 * 0.58 + Math.max(0, jsyo - zsyo) * 8 + (m2ren - 28) * 0.45 + oriMod.dex + kyuBonus * 0.4);
    var intStat = Math.round(48 + zsyo * 4.5 + (m2ren - 25) * 0.52 + Math.abs(tilt) * 10 + ttimeEdge * 0.4 + oriMod.int + kyuBonus * 0.45);
    var underdogBonus = (r.kyu === 'B1' || r.kyu === 'B2') ? 6 : (r.kyu === 'A2' ? 3 : 0);
    var luk = Math.round(40 + courseLuk[r.teiban] + underdogBonus + (state.wind.speed >= 3 ? 6 : 2) + Math.max(0, tilt) * 10 + oriMod.luk + (40 - Math.min(40, c1)) * 0.22);

    var gear = resolveRacerEquipment(r, exStats);
    maxHp += gear.mod.hp || 0;
    maxMp += gear.mod.mp || 0;
    atk += gear.mod.atk || 0;
    spd += gear.mod.spd || 0;
    dex += gear.mod.dex || 0;
    intStat += gear.mod.int || 0;
    luk += gear.mod.luk || 0;

    var jobInfo = determineJobByStats({ hp: maxHp, atk: atk, spd: spd, dex: dex, int: intStat, luk: luk }, r.kyu, r);

    var baseObj = {};
    for (var key in r) {
      if (Object.prototype.hasOwnProperty.call(r, key)) {
        baseObj[key] = r[key];
      }
    }

    baseObj.gender = gender;
    baseObj.gear = gear;
    baseObj.oriMod = oriMod;
    baseObj.jobKey = jobInfo.jobKey;
    baseObj.job = jobInfo.jobName;
    baseObj.jobShort = jobInfo.jobName;
    baseObj.role = jobInfo.role;
    baseObj.normalAttack = jobInfo.normalAttack;
    baseObj.spellName = jobInfo.spellName;
    baseObj.ultName = jobInfo.ultName;
    baseObj.mpCost = jobInfo.mpCost;
    baseObj.maxHp = maxHp;
    baseObj.hp = maxHp;
    baseObj.maxMp = maxMp;
    baseObj.mp = maxMp;
    baseObj.atk = atk;
    baseObj.spd = spd;
    baseObj.dex = dex;
    baseObj.int = intStat;
    baseObj.luk = luk;
    baseObj.totalPower = Math.round(maxHp * 0.18 + maxMp * 0.45 + atk + spd + dex + intStat + luk);
    baseObj.damageDealt = 0;
    baseObj.goldEarned = 0;
    baseObj.critCount = 0;
    baseObj.spellCount = 0;
    baseObj.koPenaltyApplied = false;

    return baseObj;
  });
}

function renderPhase2() {
  var grid = $('#partySetupGrid');
  if (!grid) return;

  grid.innerHTML = state.party.map(function(p) {
    var isF = p.gender === 'F';
    var g = p.gear;

    return '<div class="p-4 rounded-xl border-2 border-slate-500 bg-slate-950/95 flex flex-col justify-between space-y-3">' +
      '<div>' +
        '<div class="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-700">' +
          '<div class="flex items-center gap-2.5 min-w-0">' +
            '<div class="relative p-1 rounded-lg border border-slate-600 bg-slate-900 shrink-0">' +
              renderRacerSpriteSvg(p, p.gender, 'w-12 h-12') +
              '<span class="boat-badge boat-' + p.teiban + ' !w-5 !h-5 !text-xs absolute -top-2 -left-2">' + p.teiban + '</span>' +
            '</div>' +
            '<div class="min-w-0">' +
              '<div class="font-bold text-base text-white truncate">' + esc(p.name) + ' <span class="text-xs text-yellow-300">[' + esc(p.kyu) + ']</span></div>' +
              '<div class="flex flex-wrap items-center gap-1 mt-0.5">' +
                '<span class="text-xs text-cyan-300 font-bold truncate">' + esc(p.jobShort) + '</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<button type="button" data-teiban="' + p.teiban + '" class="gender-toggle-btn dq-btn text-xs py-1 px-2 shrink-0 ' + (isF ? 'border-pink-400 text-pink-300' : 'border-sky-400 text-sky-300') + '">' +
            (isF ? '♀' : '♂') +
          '</button>' +
        '</div>' +
        '<div class="grid grid-cols-2 gap-1.5 my-2.5 text-xs">' +
          '<div class="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 flex justify-between items-center font-bold text-emerald-400"><span>HP</span><span class="font-mono text-sm">' + p.maxHp + '</span></div>' +
          '<div class="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 flex justify-between items-center font-bold text-cyan-400"><span>MP</span><span class="font-mono text-sm">' + p.maxMp + '</span></div>' +
          '<div class="px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200">' + (p.jobKey === 'senshi' || p.jobKey === 'yuusha' ? '★ちから' : 'ちから') + '</span><span class="font-mono text-rose-300 font-bold text-sm">' + p.atk + '</span></div>' +
          '<div class="px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200">' + (p.jobKey === 'butouka' ? '★すばやさ' : 'すばやさ') + '</span><span class="font-mono text-yellow-300 font-bold text-sm">' + p.spd + '</span></div>' +
          '<div class="px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200">' + (p.jobKey === 'touzoku' ? '★きようさ' : 'きようさ') + '</span><span class="font-mono text-orange-300 font-bold text-sm">' + p.dex + '</span></div>' +
          '<div class="px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center"><span class="text-slate-200">' + (p.jobKey === 'kenja' || p.jobKey === 'mahoutsukai' || p.jobKey === 'souryo' ? '★かしこさ' : 'かしこさ') + '</span><span class="font-mono text-purple-300 font-bold text-sm">' + p.int + '</span></div>' +
          '<div class="px-2.5 py-1.5 rounded bg-slate-900/80 border border-slate-800 flex justify-between items-center col-span-2"><span class="text-slate-200">' + (p.jobKey === 'asobinin' || p.jobKey === 'shounin' ? '★うんのよさ' : 'うんのよさ') + '</span><span class="font-mono text-pink-300 font-bold text-sm">' + p.luk + '</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="pt-2 border-t border-slate-800 text-xs">' +
        '<div class="px-2.5 py-1.5 rounded bg-slate-900/90 border ' + (g.hasItem ? 'border-yellow-500/80' : 'border-slate-800') + ' flex items-center justify-between gap-2" title="' + esc(g.reason) + '">' +
          '<span class="' + (g.hasItem ? 'text-yellow-300' : 'text-slate-500') + ' font-bold shrink-0">E</span>' +
          '<span class="' + (g.hasItem ? 'text-white font-bold' : 'text-slate-500') + ' truncate">' + esc(g.name) + '</span>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');

  var genderBtns = $$('.gender-toggle-btn');
  for (var i = 0; i < genderBtns.length; i++) {
    genderBtns[i].addEventListener('click', function(e) {
      SoundFX.cursor();
      var tb = Number(e.currentTarget.getAttribute('data-teiban'));
      var r = state.racers.find(function(x) { return x.teiban === tb; });
      if (r) r.gender = r.gender === 'F' ? 'M' : 'F';
      buildPartyStats();
      renderPhase2();
      renderPhase1Table();
    });
  }
}

// ============================================================================
// 8. Phase 3: Battle Simulation (12 Turns & Boss Awakening)
// ============================================================================
function initBattle() {
  stopAutoBattle();
  buildPartyStats();

  var sumPower = 0;
  for (var i = 0; i < state.party.length; i++) sumPower += state.party[i].totalPower;
  var totalEnemyHp = Math.round(sumPower * 2.15);
  var bossMaxHp = Math.round(totalEnemyHp * 0.53);
  var queenMaxHp = Math.max(800, totalEnemyHp - bossMaxHp);

  state.battle = {
    turn: 1,
    maxTurns: 12,
    bossMaxHp: bossMaxHp,
    bossHp: bossMaxHp,
    queenMaxHp: queenMaxHp,
    queenHp: queenMaxHp,
    bossForm: 1,
    bossAwakened: false,
    bossFinalForm: false,
    queenAwakened: false,
    lastActorTeiban: null,
    lastHitEnemy: null,
    popups: [],
    queue: [],
    finished: false,
    autoTimer: null,
    speedMode: state.battle.speedMode || 2,
    rngState: computeBattleSeed()
  };

  resetBossVisualForm();
  $('#toPhase4Btn').disabled = true;
  $('#toPhase4Btn').classList.remove('animate-pulse');
  $('#autoBattleBtn').disabled = false;
  $('#autoBattleBtn').innerHTML = '<span class="cursor-blink">▶</span> オート';
  $('#stepBattleBtn').disabled = false;
  $('#turnStepBtn').disabled = false;

  $('#battleLog').innerHTML = '';
  addBattleLog('＊ 魔王ウインビーと 魔女王ウインクが 戸田水面にあらわれた！', 'text-red-400 font-bold');

  var bestIsshuRacer = state.party.slice().filter(function(p) { return p.isshu != null; }).sort(function(a, b) { return a.isshu - b.isshu; })[0];
  if (bestIsshuRacer) {
    addBattleLog('＊ オリ展一番時計：' + bestIsshuRacer.name + 'が水面気配でリード！', 'text-cyan-300');
  }
  addBattleLog('＊ 「全12ターンの死闘を生き延び、われらの荒川水面を制してみよ！」', 'text-yellow-300');

  prepareTurnQueue();
  renderBattleUI();
}

function resetBossVisualForm() {
  var bWrap = $('#bossSpriteWrap');
  if (bWrap) {
    bWrap.classList.remove('boss-awakened', 'boss-final-form', 'opacity-25', 'grayscale');
    bWrap.classList.add('boss-float');
  }
  var qWrap = $('#queenSpriteWrap');
  if (qWrap) {
    qWrap.classList.remove('boss-awakened', 'opacity-25', 'grayscale');
    qWrap.classList.add('boss-float');
  }
  if ($('#bossNameLabel')) {
    $('#bossNameLabel').textContent = '魔王ウインビー';
    $('#bossNameLabel').className = 'text-[11px] sm:text-sm font-bold text-yellow-300 mt-0.5';
  }
  if ($('#queenNameLabel')) {
    $('#queenNameLabel').textContent = '魔女王ウインク';
    $('#queenNameLabel').className = 'text-[11px] sm:text-sm font-bold text-pink-300 mt-0.5';
  }
  var wings = $('#bossAwakenedWings');
  if (wings) wings.classList.add('hidden');
  var halo = $('#bossFinalHalo');
  if (halo) halo.classList.add('hidden');
  var qWings = $('#queenAwakenedWings');
  if (qWings) qWings.classList.add('hidden');
  var cloakOuter = $('#bossCloakOuter');
  var cloakInner = $('#bossCloakInner');
  if (cloakOuter) cloakOuter.setAttribute('fill', '#4c1d95');
  if (cloakInner) cloakInner.setAttribute('fill', '#7f1d1d');
  var faceBase = $('#bossFaceBase');
  var faceSide = $('#bossFaceSide');
  var faceInner = $('#bossFaceInner');
  if (faceBase) faceBase.setAttribute('fill', '#92400e');
  if (faceSide) faceSide.setAttribute('fill', '#92400e');
  if (faceInner) faceInner.setAttribute('fill', '#b45309');
  var qCloakOuter = $('#queenCloakOuter');
  var qCloakInner = $('#queenCloakInner');
  if (qCloakOuter) qCloakOuter.setAttribute('fill', '#831843');
  if (qCloakInner) qCloakInner.setAttribute('fill', '#be185d');
}

function awakenBossForm() {
  if (state.battle.bossAwakened || state.battle.bossHp <= 0) return;
  state.battle.bossAwakened = true;
  state.battle.bossForm = 2;
  if ($('#bossSpriteWrap')) $('#bossSpriteWrap').classList.add('boss-awakened');
  if ($('#bossNameLabel')) {
    $('#bossNameLabel').textContent = 'しん・ウインビー';
    $('#bossNameLabel').className = 'text-[11px] sm:text-sm font-bold text-orange-400 mt-0.5';
  }
  var wings = $('#bossAwakenedWings');
  if (wings) wings.classList.remove('hidden');
  var cloakOuter = $('#bossCloakOuter');
  var cloakInner = $('#bossCloakInner');
  if (cloakOuter) cloakOuter.setAttribute('fill', '#991b1b');
  if (cloakInner) cloakInner.setAttribute('fill', '#1e1b4b');

  addBattleLog('━━ 魔王ウインビーが 第二形態「しん・ウインビー」へ覚醒！ ━━', 'text-yellow-300 font-bold');
}

function awakenBossFinalForm() {
  if (state.battle.bossFinalForm || state.battle.bossHp <= 0) return;
  if (!state.battle.bossAwakened) {
    state.battle.bossAwakened = true;
    var wings = $('#bossAwakenedWings');
    if (wings) wings.classList.remove('hidden');
  }
  state.battle.bossFinalForm = true;
  state.battle.bossForm = 3;

  var bWrap = $('#bossSpriteWrap');
  if (bWrap) {
    bWrap.classList.remove('boss-awakened');
    bWrap.classList.add('boss-final-form');
  }
  if ($('#bossNameLabel')) {
    $('#bossNameLabel').textContent = '覇王・究極ウインビー';
    $('#bossNameLabel').className = 'text-[11px] sm:text-sm font-bold text-cyan-300 mt-0.5';
  }
  var halo = $('#bossFinalHalo');
  if (halo) halo.classList.remove('hidden');
  var cloakOuter = $('#bossCloakOuter');
  var cloakInner = $('#bossCloakInner');
  if (cloakOuter) cloakOuter.setAttribute('fill', '#eab308');
  if (cloakInner) cloakInner.setAttribute('fill', '#0284c7');
  var faceBase = $('#bossFaceBase');
  var faceSide = $('#bossFaceSide');
  var faceInner = $('#bossFaceInner');
  if (faceBase) faceBase.setAttribute('fill', '#1e3a8a');
  if (faceSide) faceSide.setAttribute('fill', '#1e3a8a');
  if (faceInner) faceInner.setAttribute('fill', '#0284c7');

  SoundFX.crit();
  addBattleLog('━━ ウインビーが最終第三形態「覇王・究極ウインビー」へ超覚醒！！ ━━', 'text-cyan-300 font-bold');
}

function awakenQueenForm() {
  if (state.battle.queenAwakened || state.battle.queenHp <= 0) return;
  state.battle.queenAwakened = true;
  if ($('#queenSpriteWrap')) $('#queenSpriteWrap').classList.add('boss-awakened');
  if ($('#queenNameLabel')) {
    $('#queenNameLabel').textContent = 'しん・ウインク';
    $('#queenNameLabel').className = 'text-[11px] sm:text-sm font-bold text-rose-400 mt-0.5';
  }
  var qWings = $('#queenAwakenedWings');
  if (qWings) qWings.classList.remove('hidden');
  var qCloakOuter = $('#queenCloakOuter');
  var qCloakInner = $('#queenCloakInner');
  if (qCloakOuter) qCloakOuter.setAttribute('fill', '#701a75');
  if (qCloakInner) qCloakInner.setAttribute('fill', '#3b0764');

  addBattleLog('━━ 魔女王ウインクが 妖艶な魔力を解き放ち「しん・ウインク」へ覚醒！ ━━', 'text-pink-300 font-bold');
}

function markEnemyDefeated(which) {
  if (which === 'boss') {
    var bWrap = $('#bossSpriteWrap');
    if (bWrap) {
      bWrap.classList.remove('boss-float', 'boss-awakened', 'boss-final-form');
      bWrap.classList.add('opacity-25', 'grayscale');
    }
    if ($('#bossNameLabel')) {
      $('#bossNameLabel').textContent = '魔王ウインビー [撃破]';
      $('#bossNameLabel').className = 'text-[11px] sm:text-sm font-bold text-slate-500 mt-0.5 line-through';
    }
    addBattleLog('★ 魔王ウインビーを たおした！', 'text-yellow-300 font-bold');
  } else {
    var qWrap = $('#queenSpriteWrap');
    if (qWrap) {
      qWrap.classList.remove('boss-float', 'boss-awakened');
      qWrap.classList.add('opacity-25', 'grayscale');
    }
    if ($('#queenNameLabel')) {
      $('#queenNameLabel').textContent = '魔女王ウインク [撃破]';
      $('#queenNameLabel').className = 'text-xs sm:text-sm font-bold text-slate-500 mt-1 line-through';
    }
    addBattleLog('★ 魔女王ウインクを たおした！', 'text-pink-300 font-bold');
  }
}

function getRaceStageInfo(t) {
  if (t <= 2) return { stage: 1, title: 'ピット離れ・コース取り' };
  if (t <= 4) return { stage: 2, title: 'スリット全速スタート攻防' };
  if (t <= 7) return { stage: 3, title: '第1ターンマーク旋回攻防' };
  if (t <= 10) return { stage: 4, title: 'バックストレッチ〜2M死闘' };
  return { stage: 5, title: '最終周回・ゴール前直線' };
}

function prepareTurnQueue() {
  var t = state.battle.turn;
  var stageInfo = getRaceStageInfo(t);
  var turnTitleEl = $('#battleTurnTitle');
  if (turnTitleEl) {
    turnTitleEl.textContent = '第' + t + 'ターン（' + stageInfo.title + '）';
  }

  var pills = $$('.stage-pill');
  for (var i = 0; i < pills.length; i++) {
    var s = Number(pills[i].getAttribute('data-stage'));
    if (s === stageInfo.stage) {
      pills[i].className = 'stage-pill px-1.5 py-1 rounded border border-yellow-400 bg-yellow-950/60 text-yellow-300 font-bold';
    } else {
      pills[i].className = 'stage-pill px-1.5 py-1 rounded border border-slate-700 bg-slate-950 text-slate-400';
    }
  }

  var aliveRacers = state.party.filter(function(p) { return p.hp > 0; });
  aliveRacers.sort(function(a, b) {
    var scoreA = a.spd + nextBattleRng() * 14;
    var scoreB = b.spd + nextBattleRng() * 14;
    return scoreB - scoreA;
  });

  var q = [];
  for (var j = 0; j < aliveRacers.length; j++) {
    q.push({ type: 'racer', teiban: aliveRacers[j].teiban });
  }
  q.push({ type: 'boss' });
  state.battle.queue = q;
}

function toggleAutoBattle() {
  if (state.battle.finished) return;
  if (state.battle.autoTimer) {
    stopAutoBattle();
  } else {
    $('#autoBattleBtn').innerHTML = '<span class="cursor-blink">■</span> ていし';
    state.battle.autoTimer = setInterval(function() {
      executeNextBattleAction();
    }, 520);
  }
}

function stopAutoBattle() {
  if (state.battle.autoTimer) {
    clearInterval(state.battle.autoTimer);
    state.battle.autoTimer = null;
  }
  var btn = $('#autoBattleBtn');
  if (btn && !state.battle.finished) {
    btn.innerHTML = '<span class="cursor-blink">▶</span> オート';
  }
}

function executeOneFullTurn() {
  if (state.battle.finished) return;
  var currentTurn = state.battle.turn;
  var guard = 0;
  while (!state.battle.finished && state.battle.turn === currentTurn && guard < 20) {
    executeNextBattleAction();
    guard++;
  }
}

function executeNextBattleAction() {
  if (state.battle.finished) return;

  if (!state.battle.queue || state.battle.queue.length === 0) {
    if (state.battle.turn >= state.battle.maxTurns) {
      finishBattle();
      return;
    }
    state.battle.turn++;
    prepareTurnQueue();
  }

  var act = state.battle.queue.shift();
  if (!act) return;

  state.battle.lastActorTeiban = null;
  state.battle.lastHitEnemy = null;
  state.battle.popups = [];

  if (act.type === 'racer') {
    var p = state.party.find(function(x) { return x.teiban === act.teiban; });
    if (p && p.hp > 0) {
      state.battle.lastActorTeiban = p.teiban;
      performRacerAction(p);
    }
  } else if (act.type === 'boss') {
    performBossAction();
  }

  if (!state.battle.bossAwakened && state.battle.bossHp > 0 && state.battle.bossHp <= state.battle.bossMaxHp * 0.6) {
    awakenBossForm();
  }
  if (!state.battle.bossFinalForm && state.battle.bossHp > 0 && (state.battle.bossHp <= state.battle.bossMaxHp * 0.28 || state.battle.queenHp <= 0)) {
    awakenBossFinalForm();
  }
  if (!state.battle.queenAwakened && state.battle.queenHp > 0 && state.battle.queenHp <= state.battle.queenMaxHp * 0.5) {
    awakenQueenForm();
  }

  renderBattleUI();

  var anyAlive = state.party.some(function(p) { return p.hp > 0; });
  var allBossesDead = state.battle.bossHp <= 0 && state.battle.queenHp <= 0;
  if (allBossesDead || !anyAlive || (state.battle.turn >= state.battle.maxTurns && state.battle.queue.length === 0)) {
    finishBattle();
  }
}

function performRacerAction(p) {
  var stageInfo = getRaceStageInfo(state.battle.turn);
  var tierScale = p.kyu === 'A1' ? 1.08 : (p.kyu === 'A2' ? 1.04 : 1.00);
  var underdogBoost = (p.kyu === 'B1' || p.kyu === 'B2') ? 1.06 : 1.00;
  var ultCost = p.mpCost + 12;
  var healCost = 28;

  if (p.role === 'magic_heal' && p.mp >= healCost) {
    var fallen = state.party.find(function(x) { return x.hp <= 0; });
    var injured = state.party.filter(function(x) { return x.hp > 0 && x.hp < x.maxHp * 0.5; });
    var reviveSpell = p.kyu === 'A1' ? 'ゼオリク' : 'ゼオラル';
    var healSpell = (p.kyu === 'B1' || p.kyu === 'B2') ? 'ベホイマ陣' : 'ベホマロー';
    if (fallen && nextBattleRng() < 0.55) {
      p.mp = Math.max(0, p.mp - healCost);
      p.spellCount++;
      fallen.hp = Math.round(fallen.maxHp * (p.kyu === 'A1' ? 0.85 : 0.55));
      state.battle.popups.push({ targetType: 'racer', teiban: fallen.teiban, value: String(fallen.hp), style: 'heal' });
      SoundFX.spell();
      addBattleLog('▶ ' + p.name + 'は「' + reviveSpell + '」をとなえた！ ' + fallen.name + 'が復活！', 'text-emerald-300 font-bold');
      p.goldEarned += 175;
      return;
    } else if (injured.length >= 2 && nextBattleRng() < 0.45) {
      p.mp = Math.max(0, p.mp - healCost);
      p.spellCount++;
      SoundFX.spell();
      addBattleLog('▶ ' + p.name + 'の「' + healSpell + '」！ パーティの体力が回復した！', 'text-emerald-300');
      for (var i = 0; i < state.party.length; i++) {
        if (state.party[i].hp > 0) {
          var prevHp = state.party[i].hp;
          state.party[i].hp = Math.min(state.party[i].maxHp, state.party[i].hp + 68);
          var healed = state.party[i].hp - prevHp;
          if (healed > 0) {
            state.battle.popups.push({ targetType: 'racer', teiban: state.party[i].teiban, value: String(healed), style: 'heal' });
          }
        }
      }
      p.goldEarned += 145;
      return;
    }
  }

  var enemyTargets = [];
  if (state.battle.bossHp > 0) enemyTargets.push({ id: 'boss', name: 'ウインビー' });
  if (state.battle.queenHp > 0) enemyTargets.push({ id: 'queen', name: 'ウインク' });
  if (enemyTargets.length === 0) return;
  var targetEnemy = enemyTargets[Math.floor(nextBattleRng() * enemyTargets.length)];

  var canUseSpell = p.mp >= p.mpCost;
  var canUseUlt = p.mp >= ultCost;
  var isUlt = canUseUlt && (stageInfo.stage === 5 || state.battle.bossAwakened || state.battle.queenAwakened) && nextBattleRng() < 0.48;
  var useSpell = !isUlt && canUseSpell && (nextBattleRng() < 0.72);

  var baseStatPower = p.atk;
  var critChance = clamp(0.04 + p.luk / 750 + ((p.kyu === 'B1' || p.kyu === 'B2') ? 0.02 : 0), 0.04, 0.22);

  if (p.role === 'phys_heavy') {
    baseStatPower = p.atk * 1.15 + p.dex * 0.35;
  } else if (p.role === 'speed_crit') {
    baseStatPower = p.spd * 1.12 + p.atk * 0.4;
    critChance = clamp(critChance + 0.07, 0.09, 0.28);
  } else if (p.role === 'tech_combo') {
    baseStatPower = p.dex * 1.14 + p.spd * 0.42;
  } else if (p.role === 'magic_heal') {
    baseStatPower = p.int * 1.18 + p.dex * 0.35;
  } else if (p.role === 'gamble_wild') {
    baseStatPower = (p.luk * 1.05 + p.spd * 0.45) * (0.75 + nextBattleRng() * 0.65);
    critChance = clamp(critChance + 0.06, 0.08, 0.26);
  }

  var isCrit = nextBattleRng() < critChance;
  var dmg = 0;
  var goldGain = 0;

  if (isUlt) {
    p.mp = Math.max(0, p.mp - ultCost);
    p.spellCount++;
    dmg = Math.round(baseStatPower * 1.52 * tierScale * underdogBoost * (0.92 + nextBattleRng() * 0.24));
    if (isCrit) {
      p.critCount++;
      dmg = Math.round(dmg * 1.35);
    }
    SoundFX.crit();
    addBattleLog('▶ ' + p.name + 'の奥義「' + p.ultName + '」が' + targetEnemy.name + 'に炸裂！！', 'text-yellow-300 font-bold');
    goldGain = Math.round(dmg * 1.35);
  } else if (useSpell) {
    p.mp = Math.max(0, p.mp - p.mpCost);
    p.spellCount++;
    dmg = Math.round(baseStatPower * 1.24 * tierScale * underdogBoost * (0.90 + nextBattleRng() * 0.24));
    if (isCrit) {
      p.critCount++;
      dmg = Math.round(dmg * 1.42);
      SoundFX.crit();
      addBattleLog('▶ ' + p.name + 'の「' + p.spellName + '」！ ' + targetEnemy.name + 'に会心の一撃！', 'text-yellow-300 font-bold');
    } else {
      SoundFX.spell();
      addBattleLog('▶ ' + p.name + 'は' + targetEnemy.name + 'へ「' + p.spellName + '」をくりだした！', 'text-cyan-300');
    }
    goldGain = Math.round(dmg * 1.18);
  } else {
    dmg = Math.round(baseStatPower * 0.92 * tierScale * underdogBoost * (0.88 + nextBattleRng() * 0.26));
    if (isCrit) {
      p.critCount++;
      dmg = Math.round(dmg * 1.55);
      SoundFX.crit();
      addBattleLog('▶ ' + p.name + 'の会心の一撃！「' + p.normalAttack + '」が' + targetEnemy.name + 'に炸裂！', 'text-yellow-300 font-bold');
      goldGain = Math.round(dmg * 1.25);
    } else {
      SoundFX.attack();
      addBattleLog('▶ ' + p.name + 'の「' + p.normalAttack + '」が' + targetEnemy.name + 'をおそう！', 'text-white');
      goldGain = Math.round(dmg * 1.0);
    }
  }

  state.battle.lastHitEnemy = targetEnemy.id;
  state.battle.popups.push({
    targetType: 'enemy',
    enemyId: targetEnemy.id,
    value: String(dmg),
    style: (isCrit || isUlt) ? 'crit' : 'damage'
  });

  if (targetEnemy.id === 'boss') {
    var prevBossHp = state.battle.bossHp;
    state.battle.bossHp = Math.max(0, state.battle.bossHp - dmg);
    if (prevBossHp > 0 && state.battle.bossHp <= 0) {
      markEnemyDefeated('boss');
    }
  } else {
    var prevQueenHp = state.battle.queenHp;
    state.battle.queenHp = Math.max(0, state.battle.queenHp - dmg);
    if (prevQueenHp > 0 && state.battle.queenHp <= 0) {
      markEnemyDefeated('queen');
    }
  }

  p.damageDealt += dmg;
  p.goldEarned += goldGain;
}

function applyKnockoutGoldPenalty(target) {
  if (!target || target.hp > 0) return;
  target.goldEarned = Math.floor(target.goldEarned * 0.5);
  target.koPenaltyApplied = true;
  addBattleLog('💀 ' + target.name + 'は チカラつきた！ 獲得ゴールドが 半分になった！', 'text-red-400 font-bold');
}

function performBossAction() {
  if (state.battle.bossHp <= 0 && state.battle.queenHp <= 0) return;
  var alive = state.party.filter(function(p) { return p.hp > 0; });
  if (alive.length === 0) return;

  var bossNeedsHeal = state.battle.bossHp > 0 && state.battle.bossHp < state.battle.bossMaxHp * 0.82;
  var queenNeedsHeal = state.battle.queenHp > 0 && state.battle.queenHp < state.battle.queenMaxHp * 0.82;
  if (state.battle.queenHp > 0 && (bossNeedsHeal || queenNeedsHeal) && nextBattleRng() < 0.36) {
    var healSpellName = state.battle.queenAwakened ? 'しん・愛のベホマズー' : '荒川湧水のベホマロー';
    var baseHeal = state.battle.queenAwakened ? 210 : 140;
    SoundFX.spell();
    addBattleLog('◆ 魔女王ウインクは「' + healSpellName + '」をとなえた！', 'text-emerald-300 font-bold');

    if (state.battle.bossHp > 0 && state.battle.bossHp < state.battle.bossMaxHp) {
      var bHeal = Math.min(state.battle.bossMaxHp - state.battle.bossHp, Math.round(baseHeal * (0.9 + nextBattleRng() * 0.25)));
      if (bHeal > 0) {
        state.battle.bossHp += bHeal;
        state.battle.popups.push({ targetType: 'enemy', enemyId: 'boss', value: String(bHeal), style: 'heal' });
      }
    }
    if (state.battle.queenHp > 0 && state.battle.queenHp < state.battle.queenMaxHp) {
      var qHeal = Math.min(state.battle.queenMaxHp - state.battle.queenHp, Math.round(baseHeal * (0.85 + nextBattleRng() * 0.25)));
      if (qHeal > 0) {
        state.battle.queenHp += qHeal;
        state.battle.popups.push({ targetType: 'enemy', enemyId: 'queen', value: String(qHeal), style: 'heal' });
      }
    }
    return;
  }

  var moves = [];
  if (state.battle.bossHp > 0) {
    if (state.battle.bossFinalForm) {
      moves.push({ actor: '覇王・究極ウインビー', name: '荒川氾濫・覇王メイルストロム', type: 'all', base: 64 });
      moves.push({ actor: '覇王・究極ウインビー', name: '戸田神拳・アルティメットまくり', type: 'single', base: 138 });
    } else if (state.battle.bossAwakened) {
      moves.push({ actor: 'しん・ウインビー', name: 'しん・荒川大激流', type: 'all', base: 48 });
      moves.push({ actor: 'しん・ウインビー', name: '破壊神つうこんのいちげき', type: 'single', base: 110 });
    } else {
      moves.push({ actor: '魔王ウインビー', name: '戸田のせまい水面・荒川濁流', type: 'all', base: 32 });
      moves.push({ actor: '魔王ウインビー', name: '引き波スマッシュ', type: 'single', base: 65 });
    }
  }
  if (state.battle.queenHp > 0) {
    var qActor = state.battle.queenAwakened ? 'しん・ウインク' : '魔女王ウインク';
    if (state.battle.queenAwakened) {
      moves.push({ actor: qActor, name: '魅惑の荒川ピンク鉄砲水', type: 'all', base: 48 });
      moves.push({ actor: qActor, name: '冷酷ウインク・ハートブレイク', type: 'single', base: 110 });
    } else {
      moves.push({ actor: qActor, name: '小悪魔の川風・引き波トラップ', type: 'all', base: 32 });
      moves.push({ actor: qActor, name: 'ラブリー・キャビテーション', type: 'single', base: 65 });
    }
  }

  var m = moves[Math.floor(nextBattleRng() * moves.length)];
  SoundFX.damageTaken();

  if (m.type === 'all') {
    addBattleLog('◆ ' + m.actor + 'の「' + m.name + '」！ 荒川の激流がパーティを襲う！', 'text-red-400 font-bold');
    for (var i = 0; i < alive.length; i++) {
      var taken = Math.max(8, Math.round(m.base * (0.8 + nextBattleRng() * 0.4)));
      alive[i].hp = Math.max(0, alive[i].hp - taken);
      state.battle.popups.push({ targetType: 'racer', teiban: alive[i].teiban, value: String(taken), style: 'damage' });
      if (alive[i].hp <= 0) {
        applyKnockoutGoldPenalty(alive[i]);
      }
    }
  } else {
    var target = alive[Math.floor(nextBattleRng() * alive.length)];
    var taken = Math.max(14, Math.round(m.base * (0.85 + nextBattleRng() * 0.4)));
    target.hp = Math.max(0, target.hp - taken);
    state.battle.popups.push({ targetType: 'racer', teiban: target.teiban, value: String(taken), style: 'damage' });
    addBattleLog('◆ ' + m.actor + 'の「' + m.name + '」が ' + target.name + 'をおそう！', 'text-red-300');
    if (target.hp <= 0) {
      applyKnockoutGoldPenalty(target);
    }
  }
}

function finishBattle() {
  if (state.battle.finished) return;
  stopAutoBattle();
  state.battle.finished = true;

  for (var i = 0; i < state.party.length; i++) {
    var p = state.party[i];
    if (p.hp > 0) {
      p.goldEarned += Math.round(150 + (p.hp / p.maxHp) * 200);
    } else if (!p.koPenaltyApplied) {
      p.goldEarned = Math.floor(p.goldEarned * 0.5);
      p.koPenaltyApplied = true;
    }
  }

  var win = state.battle.bossHp <= 0 && state.battle.queenHp <= 0;
  if (win) {
    SoundFX.victory();
    addBattleLog('★ 魔王ウインビーと 魔女王ウインクを すべて討伐しました！！', 'text-yellow-300 font-bold');
  } else {
    SoundFX.confirm();
    addBattleLog('★ 全12ターン完走！ 獲得ゴールドを集計します。', 'text-cyan-300 font-bold');
  }

  if ($('#autoBattleBtn')) $('#autoBattleBtn').disabled = true;
  if ($('#stepBattleBtn')) $('#stepBattleBtn').disabled = true;
  if ($('#turnStepBtn')) $('#turnStepBtn').disabled = true;
  if ($('#toPhase4Btn')) {
    $('#toPhase4Btn').disabled = false;
    $('#toPhase4Btn').classList.add('animate-pulse');
  }
  renderBattleUI();
}

function spawnFloatingPopup(container, text, styleType) {
  if (!container) return;
  var old = container.querySelectorAll('.ff-dmg-popup');
  for (var i = 0; i < old.length; i++) {
    old[i].remove();
  }
  var pop = document.createElement('div');
  var cls = 'ff-dmg-damage';
  if (styleType === 'crit') cls = 'ff-dmg-crit';
  else if (styleType === 'heal') cls = 'ff-dmg-heal';
  pop.className = 'ff-dmg-popup ' + cls;
  pop.textContent = text;
  container.appendChild(pop);
  setTimeout(function() {
    if (pop && pop.parentNode) pop.parentNode.removeChild(pop);
  }, 900);
}

function renderBattleUI() {
  var bar = $('#battlePartyBar');
  if (!bar) return;

  if (state.battle.lastHitEnemy) {
    var hitEl = state.battle.lastHitEnemy === 'boss' ? $('#maouWinbySvg') : $('#majooWinkSvg');
    if (hitEl) {
      hitEl.classList.remove('dq-hit-shake');
      void hitEl.offsetWidth;
      hitEl.classList.add('dq-hit-shake');
    }
  }

  bar.innerHTML = state.party.map(function(p) {
    var r = p.hp / p.maxHp;
    var dead = p.hp <= 0;
    var mpOut = p.mp < p.mpCost;
    var isActing = !dead && state.battle.lastActorTeiban === p.teiban;
    var borderCls = dead ? 'border-red-500 bg-red-950/50 text-red-400' : (r < 0.35 ? 'border-yellow-400 bg-yellow-950/35 text-yellow-300' : 'border-white bg-slate-950 text-white');
    var hpColor = dead ? 'text-red-400' : (r < 0.35 ? 'text-yellow-300' : 'text-emerald-400');
    var mpColor = mpOut ? 'text-rose-400' : 'text-cyan-300';
    return '<div id="racerCard-' + p.teiban + '" class="relative p-1.5 sm:p-2.5 rounded-lg border-2 ' + borderCls + (isActing ? ' dq-acting-card' : '') + ' text-xs flex items-center justify-between gap-1.5 sm:gap-2.5">' +
      '<div class="flex items-center gap-1.5 sm:gap-2 font-bold min-w-0">' +
        '<div class="relative shrink-0">' + renderRacerSpriteSvg(p, p.gender, 'w-7 h-7 sm:w-10 sm:h-10') + '<span class="boat-badge boat-' + p.teiban + ' !w-3.5 !h-3.5 !text-[9px] sm:!w-4 sm:!h-4 sm:!text-[10px] absolute -top-1 -left-1">' + p.teiban + '</span></div>' +
        '<div class="min-w-0"><div class="truncate text-xs sm:text-base leading-tight">' + esc(p.name) + (dead ? ' <span class="text-[9px] text-red-400 font-bold">[不能]</span>' : '') + '</div><div class="text-[10px] sm:text-[11px] text-cyan-300 truncate leading-tight">' + (p.gender === 'F' ? '♀' : '♂') + ' ' + esc(p.jobShort) + (mpOut && !dead ? ' <span class="text-rose-400">[MP切]</span>' : '') + '</div></div>' +
      '</div>' +
      '<div class="shrink-0 text-right font-mono leading-tight space-y-0.5">' +
        '<div class="flex items-baseline justify-end gap-1"><span class="text-[10px] text-slate-400 font-bold">H</span><span class="text-xs sm:text-base font-bold ' + hpColor + '">' + p.hp + '</span><span class="hidden sm:inline text-[11px] text-slate-500">/' + p.maxHp + '</span></div>' +
        '<div class="flex items-baseline justify-end gap-1"><span class="text-[10px] text-slate-400 font-bold">M</span><span class="text-xs sm:text-base font-bold ' + mpColor + '">' + p.mp + '</span><span class="hidden sm:inline text-[11px] text-slate-500">/' + p.maxMp + '</span></div>' +
      '</div>' +
    '</div>';
  }).join('');

  if (state.battle.popups && state.battle.popups.length > 0) {
    for (var i = 0; i < state.battle.popups.length; i++) {
      var popInfo = state.battle.popups[i];
      if (popInfo.targetType === 'enemy') {
        var enemyWrap = popInfo.enemyId === 'boss' ? $('#bossSpriteWrap') : $('#queenSpriteWrap');
        spawnFloatingPopup(enemyWrap, popInfo.value, popInfo.style);
      } else if (popInfo.targetType === 'racer') {
        var cardEl = $('#racerCard-' + popInfo.teiban);
        spawnFloatingPopup(cardEl, popInfo.value, popInfo.style);
      }
    }
    state.battle.popups = [];
  }
}

function addBattleLog(msg, cls) {
  cls = cls || 'text-slate-100';
  var log = $('#battleLog');
  if (!log) return;
  var d = document.createElement('div');
  d.className = cls + ' break-words whitespace-normal';
  d.textContent = msg;
  log.appendChild(d);
  while (log.children.length > 7) {
    log.removeChild(log.firstElementChild);
  }
}

// ============================================================================
// 9. Phase 4: Prediction & Trifecta Formation (8 - 16 Tickets)
// ============================================================================
function buildFormationTickets(ranked) {
  var g1 = ranked[0].goldEarned;
  var g2 = ranked[1].goldEarned;
  var g3 = ranked[2].goldEarned;
  var gap12 = g1 - g2;
  var gap23 = g2 - g3;

  var first = [], second = [], third = [], strat = '';
  if (gap12 >= 300) {
    first = [ranked[0].teiban];
    if (gap23 >= 200) {
      second = [ranked[1].teiban, ranked[2].teiban];
      third = [ranked[1].teiban, ranked[2].teiban, ranked[3].teiban, ranked[4].teiban, ranked[5].teiban];
      strat = '1着鉄板・本線絞り型（8点）';
    } else {
      second = [ranked[1].teiban, ranked[2].teiban, ranked[3].teiban];
      third = [ranked[1].teiban, ranked[2].teiban, ranked[3].teiban, ranked[4].teiban, ranked[5].teiban];
      strat = '1着軸・ヒモ手広型（12点）';
    }
  } else if (gap23 >= 180) {
    first = [ranked[0].teiban, ranked[1].teiban];
    second = [ranked[0].teiban, ranked[1].teiban, ranked[2].teiban];
    third = [ranked[0].teiban, ranked[1].teiban, ranked[2].teiban, ranked[3].teiban, ranked[4].teiban];
    strat = '2強折り返し・バランス型（12点）';
  } else {
    first = [ranked[0].teiban, ranked[1].teiban];
    second = [ranked[0].teiban, ranked[1].teiban, ranked[2].teiban];
    third = [ranked[0].teiban, ranked[1].teiban, ranked[2].teiban, ranked[3].teiban, ranked[4].teiban, ranked[5].teiban];
    strat = '混戦対応・高配当カバー型（16点）';
  }

  var combos = [];
  for (var i = 0; i < first.length; i++) {
    var a = first[i];
    for (var j = 0; j < second.length; j++) {
      var b = second[j];
      if (a === b) continue;
      for (var k = 0; k < third.length; k++) {
        var c = third[k];
        if (c === a || c === b) continue;
        combos.push([a, b, c]);
      }
    }
  }
  return { firstBoats: first, secondBoats: second, thirdBoats: third, combos: combos.slice(0, 16), strategyName: strat };
}

function renderPhase4() {
  var ranked = state.party.slice().sort(function(a, b) {
    return (b.goldEarned - a.goldEarned) || (b.damageDealt - a.damageDealt);
  });
  var maxGold = Math.max(1, ranked[0].goldEarned);

  if ($('#battleOutcomeBadge')) {
    var bothDead = state.battle.bossHp <= 0 && state.battle.queenHp <= 0;
    $('#battleOutcomeBadge').textContent = bothDead
      ? '★ ' + state.battle.turn + 'ターンで完全討伐成功！'
      : '★ ' + state.battle.turn + 'ターン完走！';
  }

  if ($('#goldRankingList')) {
    $('#goldRankingList').innerHTML = ranked.map(function(p, idx) {
      var pct = clamp(Math.round((p.goldEarned / maxGold) * 100), 10, 100);
      var badge = idx === 0 ? '1着本命軸' : (idx === 1 ? '対抗・筆頭' : '連下・ヒモ穴');
      return '<div class="p-3 rounded-lg border-2 ' + (idx === 0 ? 'border-yellow-400 bg-yellow-950/20' : 'border-slate-700 bg-slate-950/90') + '">' +
        '<div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">' +
          '<div class="flex items-center gap-2.5">' +
            '<span class="font-mono font-bold text-sm ' + (idx === 0 ? 'text-yellow-300' : 'text-slate-400') + '">' + (idx + 1) + '位</span>' +
            renderRacerSpriteSvg(p, p.gender, 'w-8 h-8') +
            '<span class="boat-badge boat-' + p.teiban + '">' + p.teiban + '</span>' +
            '<span class="font-bold text-white">' + esc(p.name) + '</span>' +
            '<span class="text-xs text-cyan-300 font-bold">[' + esc(p.jobShort) + ']</span>' +
            '<span class="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-600">' + badge + '</span>' +
          '</div>' +
          '<div class="flex items-center gap-3 text-xs sm:text-sm font-mono">' +
            '<span class="text-slate-400">与ダメ:' + p.damageDealt + ' / 会心:' + p.critCount + '</span>' +
            '<span class="text-yellow-300 font-bold text-base">' + p.goldEarned.toLocaleString() + ' G</span>' +
          '</div>' +
        '</div>' +
        '<div class="w-full h-2.5 bg-slate-900 rounded overflow-hidden border border-slate-700"><div class="h-full ' + (idx === 0 ? 'bg-yellow-400' : 'bg-emerald-400') + '" style="width:' + pct + '%"></div></div>' +
      '</div>';
    }).join('');
  }

  var form = buildFormationTickets(ranked);
  var notation = form.firstBoats.join('') + ' - ' + form.secondBoats.join('') + ' - ' + form.thirdBoats.join('');

  if ($('#formationNotation')) $('#formationNotation').textContent = notation;
  if ($('#formationStrategyTag')) $('#formationStrategyTag').textContent = form.strategyName;
  if ($('#ticketCountBadge')) $('#ticketCountBadge').textContent = '計 ' + form.combos.length + '点';

  if ($('#formationMatrix')) {
    $('#formationMatrix').innerHTML = [
      { label: '1着（アタマ）', boats: form.firstBoats },
      { label: '2着（相手）', boats: form.secondBoats },
      { label: '3着（ヒモ）', boats: form.thirdBoats }
    ].map(function(s) {
      return '<div class="p-3 rounded-lg border border-slate-600 bg-slate-900/90 flex items-center justify-between gap-2">' +
        '<span class="text-xs font-bold text-slate-300">' + s.label + '</span>' +
        '<div class="flex items-center gap-1.5">' + s.boats.map(function(b) { return '<span class="boat-badge boat-' + b + '">' + b + '</span>'; }).join('') + '</div>' +
      '</div>';
    }).join('');
  }

  if ($('#ticketsGrid')) {
    $('#ticketsGrid').innerHTML = form.combos.map(function(combo, i) {
      var key = combo.join('');
      var odd = state.oddsMap[key] || ((12.5 + i * 4.2).toFixed(1) + '倍');
      var main = i < 2;
      return '<div class="p-2.5 rounded-lg border-2 ' + (main ? 'border-yellow-400 bg-yellow-950/25' : 'border-slate-600 bg-slate-900/90') + ' flex items-center justify-between gap-2">' +
        '<div class="flex items-center gap-1">' +
          '<span class="boat-badge boat-' + combo[0] + ' !w-6 !h-6 !text-xs">' + combo[0] + '</span>' +
          '<span class="text-slate-400 text-xs">-</span>' +
          '<span class="boat-badge boat-' + combo[1] + ' !w-6 !h-6 !text-xs">' + combo[1] + '</span>' +
          '<span class="text-slate-400 text-xs">-</span>' +
          '<span class="boat-badge boat-' + combo[2] + ' !w-6 !h-6 !text-xs">' + combo[2] + '</span>' +
        '</div>' +
        '<div class="text-right">' +
          '<div class="text-[10px] ' + (main ? 'text-yellow-300 font-bold' : 'text-slate-400') + '">' + (main ? '★本線' : '押さえ') + '</div>' +
          '<div class="text-xs font-mono text-cyan-200">' + odd + '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }
}

window.addEventListener('DOMContentLoaded', init);
