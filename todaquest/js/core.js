function determineJobByStats(stats, kyu, r) {
  var isA1 = String(kyu || '').trim() === 'A1';
  var chosenKey = 'senshi';

  if (isA1) {
    // A1選手：かしこさ優勢なら「けんじゃ」、それ以外は「ゆうしゃ」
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
