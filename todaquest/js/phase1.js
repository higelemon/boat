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

function detectAbsentFromRecordXml(n, name) {
  var cleanName = String(name || '').replace(/[\s ]+/g, '');
  if (!cleanName || cleanName === '-' || cleanName === '－' || cleanName === '選手未定' || cleanName.indexOf('欠場') !== -1) {
    return true;
  }
  var toubanNode = n.querySelector('touban, toban, regno');
  if (toubanNode) {
    var tbVal = toubanNode.textContent.trim();
    if (!tbVal || tbVal === '0000' || tbVal === '-') return true;
  }
  var statusNodes = n.querySelectorAll('ketujo, status, kubun, bikou, remark, note');
  for (var i = 0; i < statusNodes.length; i++) {
    var sTxt = statusNodes[i].textContent.trim();
    if (sTxt === '欠' || sTxt.indexOf('欠場') !== -1 || sTxt.indexOf('返還') !== -1) {
      return true;
    }
  }
  return false;
}

function hasExplicitAbsentTag(node) {
  if (!node) return false;
  var checkTags = ['ketujo', 'status', 'kubun', 'bikou', 'remark', 'shinnyu', 'ttime', 'sst'];
  for (var i = 0; i < checkTags.length; i++) {
    var el = node.querySelector(checkTags[i]);
    if (el && el.textContent) {
      var txt = el.textContent.trim();
      if (txt === '欠' || txt.indexOf('欠場') !== -1 || txt.indexOf('返還') !== -1) {
        return true;
      }
    }
  }
  return false;
}

function syncAbsentFlagsToParty() {
  if (!state.racers || !state.party) return;
  for (var i = 0; i < state.racers.length; i++) {
    var r = state.racers[i];
    if (!r.isAbsent) continue;
    var p = state.party.find(function(x) { return x.teiban === r.teiban; });
    if (p) {
      p.isAbsent = true;
      p.hp = 0;
      p.mp = 0;
      p.maxHp = 0;
      p.maxMp = 0;
      p.totalPower = 0;
    }
  }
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

    if (hasExplicitAbsentTag(on)) {
      t.isAbsent = true;
    }

    var tt = parseCleanFloat(on.querySelector('ttime') ? on.querySelector('ttime').textContent : '');
    var tl = parseCleanFloat(on.querySelector('tiltc') ? on.querySelector('tiltc').textContent : '');
    var ct = parseCleanFloat(on.querySelector('ctaiju') ? on.querySelector('ctaiju').textContent : '');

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
  var validBeforeMap = {};

  for (var j = 0; j < bRecords.length; j++) {
    var bn = bRecords[j];
    var tbNode = bn.querySelector('teiban, waku');
    var tbAttr = bn.getAttribute('teiban') || bn.getAttribute('waku');
    var tb = parseInt(tbAttr || (tbNode ? tbNode.textContent.trim() : ''), 10);
    if (isNaN(tb) && bRecords.length === 6) tb = j + 1;

    var t = state.racers.find(function(r) { return r.teiban === tb; });
    if (!t) continue;

    if (hasExplicitAbsentTag(bn)) {
      t.isAbsent = true;
    }

    var tt = parseCleanFloat(bn.querySelector('ttime') ? bn.querySelector('ttime').textContent : '');
    var st = parseCleanFloat(bn.querySelector('sst') ? bn.querySelector('sst').textContent : '');
    var tl = parseCleanFloat(bn.querySelector('tiltc') ? bn.querySelector('tiltc').textContent : '');
    var ct = parseCleanFloat(bn.querySelector('ctaiju') ? bn.querySelector('ctaiju').textContent : '');

    if (!isNaN(tt) && tt > 0) {
      t.ttime = tt;
      foundBefore = true;
      validBeforeMap[tb] = true;
    }
    if (!isNaN(st)) {
      t.sst = st;
      foundBefore = true;
      validBeforeMap[tb] = true;
    }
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

  // 直前情報が公開済みなのに展示タイムも展示STも無い艇は欠場と判定
  if (foundBefore) {
    for (var k = 0; k < state.racers.length; k++) {
      var r = state.racers[k];
      if (!validBeforeMap[r.teiban]) {
        r.isAbsent = true;
      }
    }
  }

  return foundBefore;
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
      var totalValid = 0;
      var boatOddsCount = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };

      for (var i = 0; i < children.length; i++) {
        var node = children[i];
        var m = node.tagName.match(/^rt3_(\d)(\d)(\d)$/);
        var val = parseCleanFloat(node.textContent);
        if (m && !isNaN(val) && val > 0) {
          state.oddsMap[m[1] + m[2] + m[3]] = val.toFixed(1) + '倍';
          totalValid++;
          boatOddsCount[Number(m[1])]++;
          boatOddsCount[Number(m[2])]++;
          boatOddsCount[Number(m[3])]++;
        }
      }

      // 3連単オッズ発売済みなのに該当艇の買い目が0件なら欠場・返還艇と判定
      if (totalValid >= 20 && state.racers && state.racers.length === 6) {
        var updatedAbsent = false;
        for (var j = 0; j < state.racers.length; j++) {
          var r = state.racers[j];
          if (boatOddsCount[r.teiban] === 0 && !r.isAbsent) {
            r.isAbsent = true;
            updatedAbsent = true;
          }
        }
        if (updatedAbsent) {
          renderPhase1Table();
        }
      }
    }).catch(function() {});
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
        var name = n.querySelector('name') ? n.querySelector('name').textContent.trim() : '選手未定';
        var rawSex = n.querySelector('seibetu') ? n.querySelector('seibetu').textContent.trim() : '';
        var tb = parseInt(n.querySelector('teiban') ? n.querySelector('teiban').textContent.trim() : '', 10);
        if (isNaN(tb) && recNodes.length === 6) tb = i + 1;
        var isAbsent = detectAbsentFromRecordXml(n, name);

        records.push({
          teiban: tb || 0,
          name: isAbsent && (!name || name === '-' || name === '－') ? '欠場' : name,
          gender: detectRacerGender(name, rawSex),
          kyu: n.querySelector('kyu') ? n.querySelector('kyu').textContent.trim() : 'B1',
          zsyo: parseCleanFloat(n.querySelector('zsyo') ? n.querySelector('zsyo').textContent : 4.5) || 4.5,
          jsyo: parseCleanFloat(n.querySelector('jsyo') ? n.querySelector('jsyo').textContent : 4.5) || 4.5,
          m2ren: parseCleanFloat(n.querySelector('m2ren') ? n.querySelector('m2ren').textContent : 30) || 30.0,
          p_st: parseCleanFloat(n.querySelector('p_st') ? n.querySelector('p_st').textContent : 0.17) || 0.17,
          ttime: null, sst: null, isshu: null, mawari: null, chokusen: null,
          tiltc: -0.5, parts: '', ctaiju: 0, courseStats: null,
          isAbsent: isAbsent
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
        if (typeof buildPartyStats === 'function') buildPartyStats();
        syncAbsentFlagsToParty();
        renderPhase1Table();
      });
    })
    .catch(function() {
      if (fetchBtn) fetchBtn.disabled = false;
    });
}

function computeRankMap(list, key) {
  var valid = [];
  for (var i = 0; i < list.length; i++) {
    if (list[i].isAbsent) continue;
    var v = list[i][key];
    if (v != null && !isNaN(v) && v > 0) valid.push(Number(v));
  }
  valid.sort(function(a, b) { return a - b; });
  var map = {};
  for (var j = 0; j < list.length; j++) {
    var r = list[j];
    if (r.isAbsent) {
      map[r.teiban] = null;
      continue;
    }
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
  if (rank === 1) return '<span class="text-yellow-300 font-bold">★' + s + '</span> <span class="px-1 py-0.5 rounded bg-yellow-400 text-slate-950 text-[10px] font-bold">1位</span>';
  if (rank === 2) return '<span class="text-cyan-200 font-bold">' + s + '</span> <span class="px-1 py-0.5 rounded bg-cyan-950 border border-cyan-400 text-cyan-300 text-[10px]">2位</span>';
  return '<span class="text-slate-200">' + s + '</span>' + (rank ? ' <span class="text-[10px] text-slate-500">' + rank + '位</span>' : '');
}

function renderPhase1Table() {
  var hasData = state.dataLoaded && state.racers && state.racers.length === 6;
  var rosterSection = $('#rosterPreviewSection');
  var noDataNotice = $('#noDataNotice');
  var nextBtn = $('#toPhase3Btn');

  if (rosterSection) rosterSection.classList.toggle('hidden', !hasData);
  if (noDataNotice) noDataNotice.classList.toggle('hidden', hasData);
  if (nextBtn) nextBtn.disabled = !hasData;

  if (!hasData) {
    var grid = $('#partySetupGrid');
    if (grid) grid.innerHTML = '';
    return;
  }

  if (typeof buildPartyStats === 'function') buildPartyStats();
  syncAbsentFlagsToParty();
  if (typeof renderPhase2 === 'function') renderPhase2();
}
