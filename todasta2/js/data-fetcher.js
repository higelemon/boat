// =========================================================================
// 3. アプリケーション状態管理＆スナップショットキャッシュ（v32）
// =========================================================================
const SNAPSHOT_STORAGE_KEY = 'todasta2_race_snapshots_v32';
const dataCache = new Map();
const racerMasterMap = new Map();
let racerMasterPromise = null;
const raceSnapshotMap = new Map();

const netCache = {
  xmlDirectOk: null,
  preferredProxyIdx: 0
};

const CORS_PROXIES = [
  (u) => `https://corsproxy.io/?url=${encodeURIComponent(u)}`,
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}`
];

function loadRaceSnapshotsFromStorage() {
  try {
    for (let v = 1; v <= 31; v++) {
      localStorage.removeItem(`todasta_race_snapshots_v${v}`);
      localStorage.removeItem(`todasta_live_tracker_v${v}`);
      localStorage.removeItem(`todasta2_race_snapshots_v${v}`);
    }
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object') {
      Object.entries(obj).forEach(([k, v]) => raceSnapshotMap.set(k, v));
    }
  } catch (e) {}
}

function saveRaceSnapshot(hd, rno, snapshot) {
  const key = `${hd}-R${rno}`;
  raceSnapshotMap.set(key, snapshot);
  try {
    const obj = {};
    const entries = Array.from(raceSnapshotMap.entries()).slice(-60);
    entries.forEach(([k, v]) => { obj[k] = v; });
    localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(obj));
  } catch (e) {}
}

const state = {
  phase: 'loading',
  raceInfo: {
    jcd: '02',
    venueName: 'ボートレース戸田',
    date: '',
    rno: 1
  },
  conditions: {
    raceName: '戸田 第1レース',
    weather: 'sunny',
    surface: 'turf',
    trackState: 'good'
  },
  horses: [],
  raceFrames: [],
  currentFrameIdx: 0,
  goalFrameIndex: 192,
  raceSpeed: 1,
  gateOpened: false,
  raceTimerId: null,
  realOddsMap: {},
  officialResult: null,
  latestBetResults: null,
  latestFormationText: '',
  waterWeather: { windSpeed: 2, waveCm: 2, windType: 'calm', isReal: false }
};

function showToast(message, type = 'info') {
  const box = document.getElementById('toast-box');
  if (!box) return;
  const toast = document.createElement('div');
  const colors = {
    info: 'bg-emerald-900 text-white border-lime-400',
    success: 'bg-emerald-700 text-white border-lime-300',
    warn: 'bg-rose-700 text-white border-rose-300'
  };
  toast.className = `${colors[type] || colors.info} border-2 px-4 py-2.5 rounded-2xl shadow-xl text-xs sm:text-sm font-black transition-all duration-300`;
  toast.textContent = message;
  box.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

function setLoadingStatus(text, progressPct, isError = false) {
  const box = document.getElementById('loading-status-box');
  const txtEl = document.getElementById('loading-status-text');
  const barEl = document.getElementById('loading-progress-bar');
  const wrapEl = document.getElementById('loading-progress-wrap');
  if (!box || !txtEl || !barEl || !wrapEl) return;

  box.classList.remove(
    'hidden',
    'bg-rose-50', 'border-rose-400', 'text-rose-800',
    'bg-emerald-50', 'border-emerald-400', 'text-emerald-950'
  );
  if (isError) {
    box.classList.add('bg-rose-50', 'border-rose-400', 'text-rose-800');
    wrapEl.classList.add('hidden');
  } else {
    box.classList.add('bg-emerald-50', 'border-emerald-400', 'text-emerald-950');
    wrapEl.classList.remove('hidden');
    barEl.style.width = `${progressPct}%`;
  }
  txtEl.textContent = text;
}

// =========================================================================
// 4. 選手マスターCSV（racer.csv）直接取得＆キャッシュ
// =========================================================================
const RACER_CSV_URL = 'https://higelemon.github.io/boat/racer/racer.csv';
const RACER_CSV_CACHE_KEY = 'toda_stallion2_racer_master_v2';

function parseRacerCsvIntoMap(csvText) {
  if (!csvText) return 0;
  const lines = csvText.split(/\r?\n/);
  let count = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.includes('\t') ? line.split('\t') : line.split(',');
    const regNo = (cols[0] || '').replace(/["'\s]/g, '').trim();
    if (!/^\d{4}$/.test(regNo)) continue;

    const name = (cols[1] || '').replace(/["']/g, '').replace(/ /g, ' ').trim();
    let kana = '';
    let term = '';
    let branch = '';
    let hometown = '';
    let rawGender = '';

    const normalizeKanaCol = (raw) => String(raw || '').replace(/["']/g, '').normalize('NFKC').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
    const isKanaLike = (s) => Boolean(s) && /^[ぁ-ゟァ-ヿー・\s]+$/.test(s);
    const col2Kana = normalizeKanaCol(cols[2]);
    const col2Clean = col2Kana.replace(/\s/g, '');
    if (isKanaLike(col2Kana)) {
      kana = col2Kana;
      term = (cols[3] || '').replace(/["'\s]/g, '').trim();
      branch = (cols[4] || '').replace(/["'\s]/g, '').trim();
      hometown = (cols[5] || '').replace(/["'\s]/g, '').trim();
      rawGender = (cols[6] || '').replace(/["'\s]/g, '').trim();
    } else {
      term = col2Clean;
      branch = (cols[3] || '').replace(/["'\s]/g, '').trim();
      hometown = (cols[4] || '').replace(/["'\s]/g, '').trim();
      rawGender = (cols[5] || '').replace(/["'\s]/g, '').trim();
      const col6Kana = normalizeKanaCol(cols[6]);
      if (isKanaLike(col6Kana)) {
        kana = col6Kana;
      }
    }

    const gender = (rawGender === '女' || rawGender === '♀' || rawGender === '2' || rawGender.toUpperCase() === 'F') ? '♀' : '♂';

    racerMasterMap.set(regNo, { regNo, name, kana, term, branch, hometown, gender });
    count++;
  }
  return count;
}

function loadRacerMasterCsv() {
  if (racerMasterMap.size > 100) {
    return Promise.resolve(racerMasterMap.size);
  }
  if (racerMasterPromise) {
    return racerMasterPromise;
  }

  try {
    const cachedRaw = localStorage.getItem(RACER_CSV_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (parsed && parsed.ts && (Date.now() - parsed.ts < 86400000) && typeof parsed.csv === 'string') {
        const cnt = parseRacerCsvIntoMap(parsed.csv);
        if (cnt > 100) {
          return Promise.resolve(cnt);
        }
      }
    }
  } catch (e) {}

  racerMasterPromise = (async () => {
    try {
      const res = await fetch(`${RACER_CSV_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`CSV HTTP ${res.status}`);
      const text = await res.text();
      const cnt = parseRacerCsvIntoMap(text);
      if (cnt > 100) {
        try {
          localStorage.setItem(RACER_CSV_CACHE_KEY, JSON.stringify({ ts: Date.now(), csv: text }));
        } catch (e) {}
      }
      return cnt;
    } catch (err) {
      racerMasterPromise = null;
      return 0;
    }
  })();

  return racerMasterPromise;
}

// =========================================================================
// 5. データ通信・管理JSON＆VercelリアルタイムAPI＆公式XML取得
// =========================================================================
const VERCEL_RACE_API_URL = 'https://boat-iota-eight.vercel.app/api/race';
const TODA_DATA_BASE_URL = 'https://higelemon.github.io/boat/data';
const TODA_OFFICIAL_XML_BASE = 'https://www.boatrace-toda.jp/xml/kaisai';

function getTodayJstStr() {
  const now = new Date();
  const jst = new Date(now.getTime() + (now.getTimezoneOffset() + 540) * 60000);
  return `${jst.getFullYear()}-${String(jst.getMonth() + 1).padStart(2, '0')}-${String(jst.getDate()).padStart(2, '0')}`;
}

function isTodayDate(dateStr) {
  return Boolean(dateStr && dateStr === getTodayJstStr());
}

function parseNumericValue(val, fallback = 0) {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (typeof val === 'string') {
    const m = val.match(/-?\d+(\.\d+)?/);
    if (m) return parseFloat(m[0]);
  }
  return fallback;
}

function parseXmlFloat(raw) {
  if (raw === null || raw === undefined) return NaN;
  const s = String(raw)
    .replace(/[０-９＋－．]/g, (c) => {
      if (c === '＋') return '+';
      if (c === '－') return '-';
      if (c === '．') return '.';
      return String.fromCharCode(c.charCodeAt(0) - 0xfee0);
    })
    .trim();
  if (!s || s === '-' || s === '－') return NaN;
  const fMatch = s.match(/^F\.?(\d{1,2})$/i);
  if (fMatch) return -Number((parseInt(fMatch[1], 10) / 100).toFixed(2));
  const num = parseFloat(s.replace(/[^\d.+\-]/g, ''));
  return isNaN(num) ? NaN : num;
}

function appendCacheBuster(url) {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}_t=${Date.now()}`;
}

function isValidXmlText(txt) {
  if (typeof txt !== 'string') return false;
  const s = txt.replace(/^\uFEFF/, '').trim();
  if (s.length < 20 || !s.startsWith('<')) return false;
  if (/^<!doctype\s+html/i.test(s) || /^<html[\s>]/i.test(s)) return false;
  return true;
}

function fetchTextWithTimeout(url, timeoutMs = 6000) {
  if (dataCache.has(url)) {
    return Promise.resolve(dataCache.get(url));
  }
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        reject(new Error('Timeout'));
      }
    }, timeoutMs);
    fetch(url, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((txt) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          if (txt && txt.length > 100 && !txt.includes('データがありません')) {
            dataCache.set(url, txt);
          }
          resolve(txt);
        }
      })
      .catch((err) => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          reject(err);
        }
      });
  });
}

async function fetchViaSmartProxy(url, timeoutMs = 6000, validator = null) {
  const targetUrl = appendCacheBuster(url);
  const order = [];
  for (let i = 0; i < CORS_PROXIES.length; i++) {
    order.push((netCache.preferredProxyIdx + i) % CORS_PROXIES.length);
  }

  let lastErr = new Error('Proxy failed');
  for (const idx of order) {
    try {
      const text = await fetchTextWithTimeout(CORS_PROXIES[idx](targetUrl), timeoutMs);
      const ok = validator ? validator(text) : (text && text.trim().length > 20);
      if (ok) {
        netCache.preferredProxyIdx = idx;
        return text;
      }
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function fetchTodaXmlWithFallback(url) {
  if (netCache.xmlDirectOk !== false) {
    try {
      const raw = await fetchTextWithTimeout(appendCacheBuster(url), 2500);
      if (isValidXmlText(raw)) {
        netCache.xmlDirectOk = true;
        return raw;
      }
    } catch (err) {
      if (err && err.name === 'TypeError') {
        netCache.xmlDirectOk = false;
      }
    }
  }
  return fetchViaSmartProxy(url, 6000, isValidXmlText);
}

function normalizeWindTypeFromDir(windDir) {
  const s = String(windDir || '').trim();
  if (s.includes('向')) return 'headwind';
  if (s.includes('追')) return 'tailwind';
  if (s.includes('左') || s.includes('右') || s.includes('横')) return 'crosswind';
  return 'calm';
}

function normalizeXmlWindDir(rawText) {
  const s = String(rawText || '').trim();
  if (!s) return null;
  if (s.includes('向')) return '向かい風';
  if (s.includes('追')) return '追い風';
  if (s.includes('左')) return '左横風';
  if (s.includes('右')) return '右横風';
  if (s.includes('無')) return '無風';
  return null;
}

function extractOritenFromNode(node) {
  const pick = (tags, minV, maxV) => {
    for (const tag of tags) {
      const elNode = node.querySelector(tag);
      if (elNode && elNode.textContent) {
        const v = parseXmlFloat(elNode.textContent);
        if (!isNaN(v) && v >= minV && v <= maxV) return v;
      }
      if (node.hasAttribute && node.hasAttribute(tag)) {
        const av = parseXmlFloat(node.getAttribute(tag));
        if (!isNaN(av) && av >= minV && av <= maxV) return av;
      }
    }
    return null;
  };
  return {
    isshu: pick(['rnd', 'isshu', 'isshutime', 'isshu_time', 'issyu', 'laptime', 't_isshu', 'otime1'], 30.0, 45.0),
    mawari: pick(['cnr', 'mawari', 'mawaritime', 'mawari_time', 'mawariashi', 'turn', 't_mawari', 'otime2'], 4.0, 7.5),
    chokusen: pick(['str', 'chokusen', 'chokusentime', 'chokusen_time', 'cyokusen', 'straight', 't_chokusen', 'otime3'], 5.8, 8.8)
  };
}

function parseRacePayloadToBundle(raw, rno) {
  if (!raw || !Array.isArray(raw.racers) || raw.racers.length < 6) return null;

  const raceName = raw.raceName || raw.title || `戸田 第${rno}レース`;
  const rawW = raw.weather || {};
  const windSpeed = parseNumericValue(rawW.windSpeed, 2);
  const waveCm = parseNumericValue(rawW.waveHeight, 2);
  const windDir = rawW.windDir || '無風';
  const windType = normalizeWindTypeFromDir(windDir);
  const isRealWeather = Boolean(rawW.windDir || rawW.windSpeed || rawW.condition);

  const racers = raw.racers.slice(0, 6).map((r, idx) => {
    const boat = Number(r.boat) || idx + 1;
    const regNo = String(r.regNo || '');
    const rank = r.rank || 'B1';
    const fMatch = String(r.fCount || '').match(/F(\d)/);
    const lMatch = String(r.lCount || '').match(/L(\d)/);
    const avgSTParsed = parseNumericValue(r.avgST, NaN);
    const baseAvgSt = (!isNaN(avgSTParsed) && avgSTParsed > 0 && avgSTParsed < 1) ? avgSTParsed : null;

    const hasBefore = typeof r.exhibitionTime === 'number' || typeof r.exhibitionST === 'number' || typeof r.oriChokusen === 'number';
    const chokusenTime = typeof r.oriChokusen === 'number'
      ? r.oriChokusen
      : (typeof r.exhibitionTime === 'number' ? r.exhibitionTime : undefined);
    const mawariTime = typeof r.oriMawari === 'number'
      ? r.oriMawari
      : (typeof r.oriIsshu === 'number' ? Number((r.oriIsshu / 6.55).toFixed(2)) : undefined);

    return {
      boat,
      regNo,
      name: r.name || `選手${boat}`,
      rank,
      gender: '♂',
      winRate: parseNumericValue(r.natWinRate, 5.0),
      twoRate: parseNumericValue(r.nat2Rate, 34.0),
      threeRate: Math.min(88.0, parseNumericValue(r.nat2Rate, 34.0) * 1.48),
      localWinRate: parseNumericValue(r.locWinRate, 0) || parseNumericValue(r.natWinRate, 5.0),
      localTwoRate: parseNumericValue(r.loc2Rate, 0) || parseNumericValue(r.nat2Rate, 34.0),
      fCount: fMatch ? Number(fMatch[1]) : 0,
      lCount: lMatch ? Number(lMatch[1]) : 0,
      baseAvgSt,
      motorRate: parseNumericValue(r.motor2Rate, 34.0),
      boatRate: parseNumericValue(r.boat2Rate, 33.5),
      courseStats: {},
      seriesRanks: Array.isArray(r.seriesRanks) ? r.seriesRanks.map(Number).filter((n) => n >= 1 && n <= 6) : [],
      tilt: typeof r.tilt === 'number' ? r.tilt : undefined,
      exhibitSt: typeof r.exhibitionST === 'number' && r.exhibitionST >= 0 ? r.exhibitionST : undefined,
      isExhibitionFlying: typeof r.exhibitionST === 'number' && r.exhibitionST < 0,
      chokusenTime,
      mawariTime,
      hasMajorParts: Array.isArray(r.partsChanged) && r.partsChanged.length > 0,
      hasPropeller: Array.isArray(r.partsChanged) && r.partsChanged.some((p) => String(p).includes('ペラ')),
      hasRealBeforeInfo: hasBefore
    };
  });

  const realOddsMap = {};
  if (raw.odds3t && typeof raw.odds3t === 'object') {
    Object.entries(raw.odds3t).forEach(([k, v]) => {
      const num = Number(v);
      if (/^[1-6]-[1-6]-[1-6]$/.test(k) && num > 0) {
        realOddsMap[k] = num;
      }
    });
  }

  let officialResult = null;
  if (raw.result && raw.result.combo) {
    const combo = String(raw.result.combo).trim();
    const payout = Number(raw.result.payout3t ?? raw.result.payout ?? 0);
    const odds = payout > 0
      ? Math.round((payout / 100) * 10) / 10
      : (realOddsMap[combo] || 0);
    if (/^[1-6]-[1-6]-[1-6]$/.test(combo)) {
      officialResult = {
        combo,
        payout,
        odds,
        kimarite: raw.result.kimarite || ''
      };
      if (odds > 0 && !realOddsMap[combo]) {
        realOddsMap[combo] = odds;
      }
    }
  }

  return {
    raceName,
    racers,
    realOddsMap,
    officialResult,
    waterWeather: {
      windSpeed,
      waveCm,
      windType,
      isReal: isRealWeather
    }
  };
}

function parseManagedJsonForRace(jsonObj, rno) {
  if (!jsonObj || !jsonObj.races) return null;
  return parseRacePayloadToBundle(jsonObj.races[String(rno)], rno);
}

async function fetchRaceFromVercelApi(hd, rno) {
  const url = `${VERCEL_RACE_API_URL}?date=${hd}&rno=${rno}&_t=${Date.now()}`;
  const txt = await fetchTextWithTimeout(url, 12000);
  const json = JSON.parse(txt);
  return parseRacePayloadToBundle(json, rno);
}

function parseOfficialRacelistXml(xmlText, rno) {
  if (!xmlText) return null;
  try {
    const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
    if (xml.querySelector('parsererror')) return null;
    const recs = xml.querySelectorAll('record');
    const racers = [];
    recs.forEach((n, rIdx) => {
      const tb = parseInt(n.querySelector('teiban')?.textContent?.trim() || String(rIdx + 1), 10);
      const regNo = n.querySelector('touban, toban, regno')?.textContent?.trim() || '';
      const name = n.querySelector('name')?.textContent?.trim() || `選手${tb}`;
      const rawSex = n.querySelector('seibetu')?.textContent?.trim() || '';
      const gender = rawSex === '2' || rawSex.includes('女') ? '♀' : '♂';
      const fRaw = n.querySelector('f_cnt, fcount')?.textContent?.trim() || 'F0';
      const lRaw = n.querySelector('l_cnt, lcount')?.textContent?.trim() || 'L0';
      const fMatch = fRaw.match(/F(\d)/);
      const lMatch = lRaw.match(/L(\d)/);
      const stParsed = parseXmlFloat(n.querySelector('p_st')?.textContent);
      const winRate = parseXmlFloat(n.querySelector('zsyo')?.textContent) || 5.0;
      const twoRate = parseXmlFloat(n.querySelector('z2ren')?.textContent) || 34.0;
      const localWinRate = parseXmlFloat(n.querySelector('jsyo')?.textContent) || winRate;
      const localTwoRate = parseXmlFloat(n.querySelector('j2ren')?.textContent) || twoRate;

      racers.push({
        boat: tb,
        regNo,
        name,
        rank: n.querySelector('kyu')?.textContent?.trim() || 'B1',
        gender,
        winRate,
        twoRate,
        threeRate: Math.min(88.0, twoRate * 1.48),
        localWinRate,
        localTwoRate,
        fCount: fMatch ? Number(fMatch[1]) : 0,
        lCount: lMatch ? Number(lMatch[1]) : 0,
        baseAvgSt: (!isNaN(stParsed) && stParsed > 0 && stParsed < 1) ? stParsed : null,
        motorRate: parseXmlFloat(n.querySelector('m2ren')?.textContent) || 34.0,
        boatRate: parseXmlFloat(n.querySelector('b2ren')?.textContent) || 33.5,
        courseStats: {},
        seriesRanks: []
      });
    });
    const valid = racers.filter((b) => b.boat >= 1 && b.boat <= 6).sort((a, b) => a.boat - b.boat);
    return valid.length === 6 ? { raceName: `戸田 第${rno}レース`, racers: valid } : null;
  } catch (e) {
    return null;
  }
}

function parseOfficialBeforeXml(beforeRaw) {
  if (!beforeRaw) return null;
  try {
    const xml = new DOMParser().parseFromString(beforeRaw, 'application/xml');
    if (xml.querySelector('parsererror')) return null;

    const metricsMap = {};
    const recs = xml.querySelectorAll('record');
    recs.forEach((bn, idx) => {
      const tbNode = bn.querySelector('teiban, waku');
      let tb = parseInt(bn.getAttribute('teiban') || bn.getAttribute('waku') || (tbNode ? tbNode.textContent.trim() : ''), 10);
      if (isNaN(tb) && recs.length === 6) tb = idx + 1;
      if (tb < 1 || tb > 6) return;

      const tt = parseXmlFloat(bn.querySelector('ttime')?.textContent);
      const st = parseXmlFloat(bn.querySelector('sst')?.textContent);
      const tl = parseXmlFloat(bn.querySelector('tiltc')?.textContent);
      const ori = extractOritenFromNode(bn);

      const partsNodes = bn.querySelectorAll('parts, buhin, koukan, parts_name');
      const partsArr = [];
      partsNodes.forEach((pn) => {
        const pTxt = pn.textContent.trim();
        if (pTxt && pTxt !== '-' && pTxt !== '－') partsArr.push(pTxt);
      });

      const entryCourseNode = bn.querySelector('shinnyu, course');
      const entryCourseVal = entryCourseNode ? parseInt(entryCourseNode.textContent.trim(), 10) : NaN;

      const item = {};
      if (!isNaN(tt) && tt > 0) item.chokusenTime = tt;
      if (ori.chokusen != null) item.chokusenTime = ori.chokusen;
      if (ori.mawari != null) item.mawariTime = ori.mawari;
      else if (ori.isshu != null) item.mawariTime = Number((ori.isshu / 6.55).toFixed(2));
      if (!isNaN(st)) {
        item.isExhibitionFlying = st < 0;
        item.exhibitSt = st >= 0 ? st : 0.16;
      }
      if (!isNaN(tl)) item.tilt = tl;
      if (!isNaN(entryCourseVal) && entryCourseVal >= 1 && entryCourseVal <= 6) item.entryCourse = entryCourseVal;
      if (partsArr.length > 0) {
        item.hasMajorParts = true;
        item.hasPropeller = partsArr.some((p) => p.includes('ペラ'));
      }
      if (Object.keys(item).length > 0) {
        metricsMap[tb] = item;
      }
    });

    const windDirNode = xml.querySelector('kazamuki, wind_dir, wind_direction, kaze_muki');
    const windSpdNode = xml.querySelector('fusoku, wind_speed, kaze, wind');
    const waveNode = xml.querySelector('hako, wave, nami');

    const mappedWind = normalizeXmlWindDir(windDirNode?.textContent);
    const wSpd = parseXmlFloat(windSpdNode?.textContent);
    const wWave = parseXmlFloat(waveNode?.textContent);

    const waterWeather = {
      windSpeed: (!isNaN(wSpd) && wSpd >= 0 && wSpd <= 30) ? wSpd : 2,
      waveCm: (!isNaN(wWave) && wWave >= 0 && wWave <= 50) ? wWave : 2,
      windType: mappedWind ? normalizeWindTypeFromDir(mappedWind) : 'calm',
      isReal: Boolean(mappedWind || (!isNaN(wSpd) && wSpd >= 0))
    };

    return Object.keys(metricsMap).length > 0 || waterWeather.isReal
      ? { metricsMap, waterWeather }
      : null;
  } catch (e) {
    return null;
  }
}

function parseOfficialOriginalXml(originalRaw) {
  if (!originalRaw) return null;
  try {
    const xml = new DOMParser().parseFromString(originalRaw, 'application/xml');
    if (xml.querySelector('parsererror')) return null;

    const metricsMap = {};
    const recs = xml.querySelectorAll('record');
    recs.forEach((onNode, idx) => {
      const tbNode = onNode.querySelector('teiban, waku');
      let tb = parseInt(onNode.getAttribute('teiban') || onNode.getAttribute('waku') || (tbNode ? tbNode.textContent.trim() : ''), 10);
      if (isNaN(tb) && recs.length === 6) tb = idx + 1;
      if (tb < 1 || tb > 6) return;

      const tt = parseXmlFloat(onNode.querySelector('ttime')?.textContent);
      const tl = parseXmlFloat(onNode.querySelector('tiltc')?.textContent);
      const ori = extractOritenFromNode(onNode);

      const item = {};
      if (!isNaN(tt) && tt > 0) item.chokusenTime = tt;
      if (ori.chokusen != null) item.chokusenTime = ori.chokusen;
      if (ori.mawari != null) item.mawariTime = ori.mawari;
      else if (ori.isshu != null) item.mawariTime = Number((ori.isshu / 6.55).toFixed(2));
      if (!isNaN(tl)) item.tilt = tl;

      if (Object.keys(item).length > 0) {
        metricsMap[tb] = item;
      }
    });
    return Object.keys(metricsMap).length > 0 ? metricsMap : null;
  } catch (e) {
    return null;
  }
}

function parseOfficialOddsXml(oddsRaw) {
  if (!oddsRaw) return null;
  try {
    const xml = new DOMParser().parseFromString(oddsRaw.replace(/^\uFEFF/, ''), 'application/xml');
    if (xml.querySelector('parsererror')) return null;
    const table = xml.querySelector('odds_rt3');
    const nodes = table ? Array.from(table.querySelectorAll('*')) : Array.from(xml.querySelectorAll('*'));

    const trifecta = {};
    let count = 0;
    nodes.forEach((node) => {
      const m = node.tagName.match(/^rt3_(\d)(\d)(\d)$/i);
      const val = parseXmlFloat(node.textContent);
      if (m && !isNaN(val) && val > 0) {
        trifecta[`${m[1]}-${m[2]}-${m[3]}`] = val;
        count++;
      }
    });
    return count > 0 ? trifecta : null;
  } catch (e) {
    return null;
  }
}

async function fetchOfficialResultFromBoatrace(hd, rno) {
  const managedJsonUrl = `${TODA_DATA_BASE_URL}/toda_${hd}.json?t=${Date.now()}`;
  const latestJsonUrl = `${TODA_DATA_BASE_URL}/toda_latest.json?t=${Date.now()}`;

  try {
    const apiBundle = await fetchRaceFromVercelApi(hd, rno);
    if (apiBundle) {
      if (apiBundle.realOddsMap && Object.keys(apiBundle.realOddsMap).length > 0) {
        Object.assign(state.realOddsMap, apiBundle.realOddsMap);
      }
      if (apiBundle.officialResult && apiBundle.officialResult.combo) {
        return apiBundle.officialResult;
      }
    }
  } catch (e) {}

  try {
    const txt = await fetchTextWithTimeout(managedJsonUrl, 4500);
    const parsed = parseManagedJsonForRace(JSON.parse(txt), rno);
    if (parsed && parsed.officialResult && parsed.officialResult.combo) {
      if (parsed.realOddsMap) Object.assign(state.realOddsMap, parsed.realOddsMap);
      return parsed.officialResult;
    }
  } catch (e) {}

  if (isTodayDate(`${hd.slice(0, 4)}-${hd.slice(4, 6)}-${hd.slice(6, 8)}`)) {
    try {
      const txt = await fetchTextWithTimeout(latestJsonUrl, 4500);
      const obj = JSON.parse(txt);
      if (String(obj.date || '').replace(/\D/g, '') === hd) {
        const parsed = parseManagedJsonForRace(obj, rno);
        if (parsed && parsed.officialResult && parsed.officialResult.combo) {
          if (parsed.realOddsMap) Object.assign(state.realOddsMap, parsed.realOddsMap);
          return parsed.officialResult;
        }
      }
    } catch (e) {}
  }

  return null;
}

async function fetchLiveXmlBundleForRace(hd, rno) {
  const rnoStr = String(rno).padStart(2, '0');
  const base = `${TODA_OFFICIAL_XML_BASE}/${hd}`;

  const [beforeRaw, originalRaw, oddsRaw] = await Promise.all([
    fetchTodaXmlWithFallback(`${base}/race_table_before_${rnoStr}.xml`).catch(() => null),
    fetchTodaXmlWithFallback(`${base}/race_table_original_${rnoStr}.xml`).catch(() => null),
    fetchTodaXmlWithFallback(`${base}/odds_${rnoStr}.xml`).catch(() => null)
  ]);

  const beforeParsed = parseOfficialBeforeXml(beforeRaw);
  const originalMap = parseOfficialOriginalXml(originalRaw);
  const oddsMap = parseOfficialOddsXml(oddsRaw);

  return {
    beforeParsed,
    originalMap,
    oddsMap
  };
}

function enrichRacersWithMasterAndMetrics(racers, hd, rno) {
  return racers.map((r, idx) => {
    const boat = r.boat || idx + 1;
    const regNo = String(r.regNo || '').trim();
    const master = regNo ? racerMasterMap.get(regNo) : null;

    const resolvedName = (master && master.name) ? master.name : r.name;
    const resolvedKana = (master && master.kana) ? master.kana : (r.kana || '');
    const resolvedGender = master ? master.gender : (r.gender || '♂');

    const rng = createDeterministicRng(`metrics-${hd}-${rno}-${regNo || boat}-${boat}`);
    const defaultSt = Number(Math.min(0.25, Math.max(0.08, 0.12 + rng() * 0.11 - (r.winRate - 6.2) * 0.012)).toFixed(2));
    const defaultMawari = Number(Math.min(5.98, Math.max(5.42, 5.58 + rng() * 0.26 - (r.motorRate - 36) * 0.006)).toFixed(2));
    const defaultChokusen = Number(Math.min(7.08, Math.max(6.52, 6.68 + rng() * 0.26 - (r.motorRate - 36) * 0.006)).toFixed(2));

    const fallbackLocalWin = Number(Math.max(2.0, Math.min(9.2, r.winRate + (rng() - 0.48) * 1.1)).toFixed(2));
    const fallbackLocalTwo = Number(Math.max(8.0, Math.min(75.0, r.twoRate + (rng() - 0.48) * 9.5)).toFixed(2));
    const fallbackTilt = (boat >= 4 && rng() < 0.22) ? 0.5 : -0.5;

    const sRanks = Array.isArray(r.seriesRanks) ? r.seriesRanks : [];
    let seriesTrendScore = 0;
    const hasRealSeries = sRanks.length > 0;
    if (hasRealSeries) {
      const avgRank = sRanks.reduce((a, b) => a + b, 0) / sRanks.length;
      const recentRank = sRanks[sRanks.length - 1];
      seriesTrendScore = (3.5 - avgRank) * 0.75 + (avgRank - recentRank) * 0.45;
    }

    return {
      ...r,
      name: resolvedName,
      kana: resolvedKana,
      gender: resolvedGender,
      localWinRate: typeof r.localWinRate === 'number' ? r.localWinRate : fallbackLocalWin,
      localTwoRate: typeof r.localTwoRate === 'number' ? r.localTwoRate : fallbackLocalTwo,
      fCount: typeof r.fCount === 'number' ? r.fCount : 0,
      lCount: typeof r.lCount === 'number' ? r.lCount : 0,
      baseAvgSt: typeof r.baseAvgSt === 'number' ? r.baseAvgSt : null,
      entryCourse: typeof r.entryCourse === 'number' ? r.entryCourse : boat,
      tilt: typeof r.tilt === 'number' ? r.tilt : fallbackTilt,
      isExhibitionFlying: Boolean(r.isExhibitionFlying),
      hasMajorParts: Boolean(r.hasMajorParts),
      hasPropeller: Boolean(r.hasPropeller),
      hasRealBeforeInfo: Boolean(r.hasRealBeforeInfo),
      hasRealSeries,
      courseStats: r.courseStats || {},
      seriesTrendScore,
      exhibitSt: typeof r.exhibitSt === 'number' ? r.exhibitSt : defaultSt,
      mawariTime: typeof r.mawariTime === 'number' ? r.mawariTime : defaultMawari,
      chokusenTime: typeof r.chokusenTime === 'number' ? r.chokusenTime : defaultChokusen
    };
  });
}

async function handleFetchRemoteData() {
  const dateStr = document.getElementById('select-date').value;
  const rno = Number(document.getElementById('select-race').value);

  if (!dateStr) {
    showToast('開催日を選択してください', 'warn');
    return;
  }

  const hd = dateStr.replace(/-/g, '');
  const snapKey = `${hd}-R${rno}`;
  const btn = document.getElementById('btn-fetch-remote');
  btn.disabled = true;
  btn.classList.add('opacity-60');

  const isTodayTarget = isTodayDate(dateStr);
  setLoadingStatus(`戸田 ${rno}R（${dateStr}）を取得中...`, 28);
  sfx.playClick();

  if (raceSnapshotMap.has(snapKey)) {
    const snap = raceSnapshotMap.get(snapKey);
    state.raceInfo = snap.raceInfo;
    state.conditions = snap.conditions;
    state.horses = snap.horses;
    state.realOddsMap = snap.realOddsMap || {};
    state.officialResult = snap.officialResult || null;
    state.waterWeather = snap.waterWeather || { windSpeed: 2, waveCm: 2, windType: 'calm', isReal: false };

    if (!state.officialResult || !state.officialResult.payout) {
      fetchOfficialResultFromBoatrace(hd, rno).then((latestRes) => {
        if (state.raceInfo.date !== dateStr || state.raceInfo.rno !== rno) return;
        if (latestRes) {
          state.officialResult = latestRes;
          if (latestRes.odds > 0) state.realOddsMap[latestRes.combo] = latestRes.odds;
          saveRaceSnapshot(hd, rno, {
            ...snap,
            realOddsMap: state.realOddsMap,
            officialResult: state.officialResult
          });
        }
      }).catch(() => {});
    }

    btn.disabled = false;
    btn.classList.remove('opacity-60');
    setLoadingStatus(`✅ 戸田 ${rno}R 出馬表読込完了！`, 100);
    renderNewspaperPhase();
    switchPhase('showcase');
    return;
  }

  const managedJsonUrl = `${TODA_DATA_BASE_URL}/toda_${hd}.json?t=${Date.now()}`;
  const latestJsonUrl = `${TODA_DATA_BASE_URL}/toda_latest.json?t=${Date.now()}`;

  const masterWithCap = Promise.race([
    loadRacerMasterCsv(),
    new Promise((res) => setTimeout(() => res(0), 1500))
  ]);

  const vercelPromise = fetchRaceFromVercelApi(hd, rno).catch(() => null);
  const managedPromise = fetchTextWithTimeout(managedJsonUrl, 4500)
    .then((txt) => parseManagedJsonForRace(JSON.parse(txt), rno))
    .catch(() => null);
  const latestPromise = isTodayTarget
    ? fetchTextWithTimeout(latestJsonUrl, 4500)
        .then((txt) => {
          const obj = JSON.parse(txt);
          const jHd = String(obj.date || '').replace(/\D/g, '');
          return jHd === hd ? parseManagedJsonForRace(obj, rno) : null;
        })
        .catch(() => null)
    : Promise.resolve(null);

  let resolvedBundle = null;
  if (isTodayTarget) {
    const [vBundle, mBundle, lBundle] = await Promise.all([vercelPromise, managedPromise, latestPromise, masterWithCap]);
    resolvedBundle = vBundle || mBundle || lBundle;
  } else {
    const [mBundle] = await Promise.all([managedPromise, masterWithCap]);
    resolvedBundle = mBundle || (await vercelPromise);
  }

  if (!resolvedBundle && isTodayTarget) {
    setLoadingStatus(`戸田公式XMLから ${rno}R 出走表を取得中...`, 55);
    const rnoStr = String(rno).padStart(2, '0');
    const xmlTableRaw = await fetchTodaXmlWithFallback(`${TODA_OFFICIAL_XML_BASE}/${hd}/race_table_${rnoStr}.xml`).catch(() => null);
    const xmlTableParsed = parseOfficialRacelistXml(xmlTableRaw, rno);
    if (xmlTableParsed) {
      resolvedBundle = {
        ...xmlTableParsed,
        realOddsMap: {},
        officialResult: null,
        waterWeather: { windSpeed: 2, waveCm: 2, windType: 'calm', isReal: false }
      };
    }
  }

  if (!resolvedBundle || !resolvedBundle.racers || resolvedBundle.racers.length < 6) {
    btn.disabled = false;
    btn.classList.remove('opacity-60');
    setLoadingStatus(`⚠️ ${dateStr} 戸田${rno}R の出走表を取得できませんでした（非開催日または未公開）。`, 0, true);
    showToast('出走表データを取得できませんでした。開催日をご確認のうえ再試行してください。', 'warn');
    return;
  }

  setLoadingStatus(`戸田 ${rno}R（${dateStr}）の直前情報・オッズを反映中...`, 80);

  let racers = resolvedBundle.racers;
  const realOddsMap = { ...(resolvedBundle.realOddsMap || {}) };
  let officialResult = resolvedBundle.officialResult || null;
  let waterWeather = resolvedBundle.waterWeather || { windSpeed: 2, waveCm: 2, windType: 'calm', isReal: false };

  if (isTodayTarget && (!racers.some(r => r.hasRealBeforeInfo) || Object.keys(realOddsMap).length === 0)) {
    const xmlBundle = await Promise.race([
      fetchLiveXmlBundleForRace(hd, rno),
      new Promise((res) => setTimeout(() => res(null), 2500))
    ]);

    if (xmlBundle) {
      if (xmlBundle.beforeParsed) {
        if (xmlBundle.beforeParsed.waterWeather && xmlBundle.beforeParsed.waterWeather.isReal) {
          waterWeather = xmlBundle.beforeParsed.waterWeather;
        }
        if (xmlBundle.beforeParsed.metricsMap) {
          racers = racers.map((r) => ({
            ...r,
            ...(xmlBundle.beforeParsed.metricsMap[r.boat] || {}),
            hasRealBeforeInfo: Boolean(xmlBundle.beforeParsed.metricsMap[r.boat]) || r.hasRealBeforeInfo
          }));
        }
      }
      if (xmlBundle.originalMap) {
        racers = racers.map((r) => ({
          ...r,
          ...(xmlBundle.originalMap[r.boat] || {}),
          hasRealBeforeInfo: Boolean(xmlBundle.originalMap[r.boat]) || r.hasRealBeforeInfo
        }));
      }
      if (xmlBundle.oddsMap) {
        Object.assign(realOddsMap, xmlBundle.oddsMap);
      }
    }
  }

  if (!waterWeather.isReal) {
    const fallbackWeatherRng = createDeterministicRng(`ww-${hd}-${rno}`);
    const fallbackWindTypes = ['calm', 'headwind', 'tailwind', 'crosswind'];
    waterWeather = {
      windSpeed: 1 + Math.floor(fallbackWeatherRng() * 5),
      waveCm: 1 + Math.floor(fallbackWeatherRng() * 5),
      windType: fallbackWindTypes[Math.floor(fallbackWeatherRng() * fallbackWindTypes.length)],
      isReal: false
    };
  }

  state.waterWeather = waterWeather;
  racers = enrichRacersWithMasterAndMetrics(racers, hd, rno);

  btn.disabled = false;
  btn.classList.remove('opacity-60');

  state.raceInfo = {
    jcd: '02',
    venueName: 'ボートレース戸田',
    date: dateStr,
    rno
  };
  state.realOddsMap = realOddsMap;
  state.officialResult = officialResult;

  buildDeterministicHorsesAndConditions(racers, resolvedBundle.raceName, hd, rno);

  const baseSnapshot = {
    raceInfo: state.raceInfo,
    conditions: state.conditions,
    horses: state.horses,
    realOddsMap: state.realOddsMap,
    officialResult: state.officialResult,
    waterWeather: state.waterWeather
  };
  saveRaceSnapshot(hd, rno, baseSnapshot);

  setLoadingStatus(`✅ 戸田 ${rno}R 出馬表作成完了！`, 100);
  renderNewspaperPhase();
  switchPhase('showcase');
}