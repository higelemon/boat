// 1. MODEL初期値（切片を -0.39 に微調整し実績平均5.08本に完全一致）
let MODEL = {
  intercept: -0.39,
  weights: { in_power: 0.42, wall_strength: 0.38, in_st: 0.25, env: 0.45, day: 0.35 },
  adj: { top1: 0.25, worst: -0.35, tilt: -0.40 }
};

// 2. evaluateRace 内の開催日目・風向スコア（v2.1）
function evaluateRace(race, env) {
  const [r1, r2, r3, r4, r5, r6] = race.boats;
  const x1 = r1.win - (r2.win + r3.win + r4.win + r5.win + r6.win) / 5;
  const x2 = ((r2.win * 0.4 + r3.win * 0.6) - 5.5) + (r4.st - Math.min(r2.st, r3.st)) * 10;
  const x3 = (0.16 - r1.st) * 10;

  const wDir = race.weather?.windDir || env.windDir;
  const wSpd = race.weather?.windSpeed ?? env.windSpeed;
  let wScore = wSpd <= 2 ? 0.35 : (wSpd >= 5 ? -0.85 : 0);
  if (["無風", "西", "南西", "右横風"].includes(wDir)) wScore += 0.35;
  if (["南", "北西"].includes(wDir) && wSpd <= 4) wScore += 0.10;
  if (["南東", "北", "左横風", "向かい風"].includes(wDir)) wScore -= 0.25;
  const x4 = wScore;

  // 6日目（最終日）のズレ(+0.43本)を解消するため 0.75 に引き上げ
  const dayTable = { 1: 0.15, 2: -0.10, 3: -0.35, 4: 0.15, 5: 0.35, 6: 0.75 };
  const x5 = dayTable[env.raceDay] ?? 0;

  const z = MODEL.intercept + MODEL.weights.in_power * x1 + MODEL.weights.wall_strength * x2
          + MODEL.weights.in_st * x3 + MODEL.weights.env * x4 + MODEL.weights.day * x5 + (race.delta || 0);

  return {
    prob: sigmoid(z),
    wall: x2,
    wInfo: `${wDir} ${wSpd}m`,
    tags: [
      x1 > 0.8 ? "1号艇地力◎" : (x1 < -0.5 ? "1号艇劣勢" : ""),
      x2 > 0.8 ? "鉄壁(2・3枠)" : (x2 < -0.4 ? "壁薄い" : ""),
      r4.st <= 0.14 && x2 < 0.2 ? "カド一撃警戒" : "",
      env.raceDay === 3 ? "3日目鬼門-" : (env.raceDay >= 5 ? "後半節+" : ""),
      race.delta > 0 ? "展示1位+" : (race.delta < 0 ? "展示劣勢-" : "")
    ].filter(Boolean)
  };
}
