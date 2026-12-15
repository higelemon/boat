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
    toggle: function() { enabled = !enabled; return enabled; },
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
        [392.00, 0.09, 0.00], [523.25, 0.09, 0.10], [659.25, 0.09, 0.20], [783.99, 0.20, 0.30],
        [659.25, 0.10, 0.52], [880.00, 0.22, 0.64], [783.99, 0.12, 0.88], [698.46, 0.10, 1.02],
        [783.99, 0.10, 1.14], [880.00, 0.10, 1.26], [987.77, 0.14, 1.38], [1046.50, 0.55, 1.54]
      ];
      var harmony = [
        [261.63, 0.18, 0.30], [349.23, 0.20, 0.64], [392.00, 0.35, 1.02], [523.25, 0.55, 1.54]
      ];
      for (var i = 0; i < lead.length; i++) playTone(lead[i][0], lead[i][1], 'square', lead[i][2], 0.06);
      for (var j = 0; j < harmony.length; j++) playTone(harmony[j][0], harmony[j][1], 'triangle', harmony[j][2], 0.05);
    }
  };
})();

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
    if (!/(樹|輔|介|太|郎|男|夫|雄|彦|宏|広|博|勝|正|光|幸|明|司|史|志|士|人|斗|翔|大|貴|也|浩|竜|翼|哲|之)/.test(given)) return 'F';
  }
  return 'M';
}

var JOB_DEFS = {
  yuusha: { key: 'yuusha', label: 'ゆうしゃ', a1Only: true, role: 'phys_heavy', normal: 'こんしん斬り', spell: 'ギガスラッシュ', ult: '全身全霊まくり斬り', mpCost: 26 },
  kenja: { key: 'kenja', label: 'けんじゃ', a1Only: true, role: 'magic_heal', normal: '叡智のルーン杖', spell: 'イオナズー', ult: '神聖マダンナ・改', mpCost: 28 },
  senshi: { key: 'senshi', label: 'せんし', a1Only: false, role: 'phys_heavy', normal: 'こんしん斬り', spell: 'やいばくだき', ult: '剛拳イン粉砕斬り', mpCost: 24 },
  souryo: { key: 'souryo', label: 'そうりょ', a1Only: false, role: 'magic_heal', normal: '聖なるホーリー杖', spell: 'ベホマロー', ult: '天地浄化・ゴッドブレス', mpCost: 24 },
  mahoutsukai: { key: 'mahoutsukai', label: 'まほうつかい', a1Only: false, role: 'magic_heal', normal: '魔力のプロペラ杖', spell: 'モラミ', ult: '覚醒モラゾーマ', mpCost: 26 },
  butouka: { key: 'butouka', label: 'ぶとうか', a1Only: false, role: 'speed_crit', normal: 'スリット正拳突き', spell: 'せいけんづき', ult: '電光石火・連撃蹴り', mpCost: 22 },
  shounin: { key: 'shounin', label: 'しょうにん', a1Only: false, role: 'gamble_wild', normal: '重量調整・大盤振る舞い', spell: 'ゴールドシャワー', ult: '一攫千金・大商戦', mpCost: 22 },
  asobinin: { key: 'asobinin', label: 'あそびにん', a1Only: false, role: 'gamble_wild', normal: '気まぐれダイス投げ', spell: 'ぽふぽふ・かくらん', ult: '奇跡のポルプンテ', mpCost: 22 },
  touzoku: { key: 'touzoku', label: 'とうぞく', a1Only: false, role: 'tech_combo', normal: '鋭角サシの短剣', spell: 'デュアルカッター', ult: '引き波すり抜け斬り', mpCost: 24 }
};

function determineJobByStats(stats, kyu, r) {
  var isA1 = String(kyu || '').trim() === 'A1';
  var chosenKey = 'senshi';

  if (isA1) {
    chosenKey = stats.int > stats.atk + 4 ? 'kenja' : 'yuusha';
  } else {
    var m2ren = Number(r && r.m2ren) || 30;
    var ctaiju = Number(r && r.ctaiju) || 0;
    var hpDiff = (stats.hp - 460) * 0.15;

    var candidates = [
      { key: 'senshi',      score: stats.atk * 1.02 },
      { key: 'butouka',     score: stats.spd * 1.02 },
      { key: 'touzoku',     score: stats.dex * 1.02 },
      { key: 'mahoutsukai', score: stats.int * 1.01 + Math.max(0, m2ren - 33) * 0.35 },
      { key: 'souryo',      score: stats.int * 0.98 + hpDiff },
      { key: 'asobinin',    score: stats.luk * 1.12 },
      { key: 'shounin',     score: (stats.dex + stats.luk) * 0.51 + (m2ren - 32) * 0.65 + ctaiju * 4.0 }
    ];

    candidates.sort(function(a, b) { return b.score - a.score; });
    chosenKey = candidates[0].key;
  }

  var def = JOB_DEFS[chosenKey] || JOB_DEFS.senshi;
  return {
    jobKey: def.key, jobName: def.label, role: def.role,
    normalAttack: def.normal, spellName: def.spell, ultName: def.ult, mpCost: def.mpCost, isA1: isA1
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
    gender = teibanOrRacer.gender === 'F' ? 'F' : 'M';
    jobKey = teibanOrRacer.jobKey || 'senshi';
    teiban = teibanOrRacer.teiban || 1;
    isDead = teibanOrRacer.hp != null && teibanOrRacer.hp <= 0;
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

var state = {
  phase: 1, dataLoaded: false, raceTitle: 'データ未取得',
  wind: { label: '北 · 向かい風', speed: 3 }, oddsMap: {}, racers: [], party: [],
  battle: {
    turn: 1, maxTurns: 12, bossMaxHp: 2200, bossHp: 2200, queenMaxHp: 2000, queenHp: 2000,
    bossForm: 1, bossAwakened: false, bossFinalForm: false, queenAwakened: false,
    queue: [], finished: false, autoTimer: null, speedMode: 2
  }
};

function $(s) { return document.querySelector(s); }
function $$(s) { return document.querySelectorAll(s); }
function pad2(n) { return String(n).padStart(2, '0'); }
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function parseCleanFloat(raw) {
  if (raw == null) return NaN;
  var str = String(raw).replace(/[０-９．－]/g, function(ch) {
    return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
  }).replace(/[^0-9.-]+/g, '');
  if (!str || str === '-' || str === '.') return NaN;
  return parseFloat(str);
}

function fetchWithTimeout(url, timeoutMs) {
  timeoutMs = timeoutMs || 2500;
  return new Promise(function(resolve, reject) {
    var done = false;
    var timer = setTimeout(function() { if (!done) { done = true; reject(new Error('Timeout')); } }, timeoutMs);
    fetch(url, { cache: 'no-store' })
      .then(function(res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.text(); })
      .then(function(text) { if (!done) { done = true; clearTimeout(timer); resolve(text); } })
      .catch(function(err) { if (!done) { done = true; clearTimeout(timer); reject(err); } });
  });
}

function fetchXmlWithFallback(url) {
  return fetchWithTimeout(url, 2400).catch(function() {
    return fetchWithTimeout('https://api.allorigins.win/raw?url=' + encodeURIComponent(url), 2800);
  });
}

function goToPhase(p) {
  state.phase = p;
  var panels = ['phase1', 'phaseField', 'phase3', 'phase4'];
  for (var i = 0; i < panels.length; i++) {
    var el = $('#' + panels[i]);
    if (!el) continue;
    var isTarget = (p === 'field' && panels[i] === 'phaseField') || (panels[i] === 'phase' + p);
    el.classList.toggle('hidden', !isTarget);
  }
  if (p === 3 && state.party.length === 0 && typeof buildPartyStats === 'function' && typeof initBattle === 'function') {
    buildPartyStats();
    initBattle();
  }
}

window.addEventListener('DOMContentLoaded', function() {
  var now = new Date();
  var dateEl = $('#dateInput');
  if (dateEl) dateEl.value = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());

  var raceSelectEl = $('#raceSelect');
  if (raceSelectEl) {
    var opts = '';
    for (var i = 1; i <= 12; i++) opts += '<option value="' + i + '">' + i + 'R</option>';
    raceSelectEl.innerHTML = opts;
  }

  $('#soundToggleBtn').addEventListener('click', function() {
    var on = SoundFX.toggle();
    $('#soundToggleBtn').textContent = on ? '🔊 BGM/SE: ON' : '🔇 BGM/SE: OFF';
    if (on) SoundFX.cursor();
  });
 $('#fetchOfficialBtn').addEventListener('click', function() { SoundFX.confirm(); if (typeof loadOfficialData === 'function') loadOfficialData(); });
  $('#toPhase3Btn').addEventListener('click', function() {
    SoundFX.confirm();
    if (typeof initFieldPhase === 'function') {
      goToPhase('field');
      initFieldPhase();
    } else {
      if (typeof initBattle === 'function') initBattle();
      goToPhase(3);
    }
  });
  $('#autoBattleBtn').addEventListener('click', function() { SoundFX.confirm(); if (typeof toggleAutoBattle === 'function') toggleAutoBattle(); });
  $('#stepBattleBtn').addEventListener('click', function() { SoundFX.cursor(); if (typeof stopAutoBattle === 'function') stopAutoBattle(); if (typeof executeNextBattleAction === 'function') executeNextBattleAction(); });
  $('#turnStepBtn').addEventListener('click', function() { SoundFX.confirm(); if (typeof stopAutoBattle === 'function') stopAutoBattle(); if (typeof executeOneFullTurn === 'function') executeOneFullTurn(); });
  $('#toPhase4Btn').addEventListener('click', function() {
    SoundFX.confirm();
    if (state.battle && state.battle.mode === 'mob' && typeof state.battle.onMobWin === 'function') {
      state.battle.onMobWin();
    } else {
      if (typeof renderPhase4 === 'function') renderPhase4();
      goToPhase(4);
    }
  });  $('#backToStartBtn').addEventListener('click', function() { SoundFX.cursor(); goToPhase(1); });

  state.dataLoaded = false;
  state.racers = [];
  if (typeof renderPhase1Table === 'function') renderPhase1Table();
  goToPhase(1);
});
