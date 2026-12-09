import os
import glob
import json
import math
import re
from datetime import datetime, timedelta
import numpy as np
import pandas as pd

SUJI_SECOND_BONUS = {
    1: {2: 0.44, 3: 0.35, 4: 0.25, 5: 0.08, 6: -0.06},
    2: {1: 0.45, 3: 0.30, 4: 0.22, 5: 0.06, 6: -0.06},
    3: {4: 0.44, 1: 0.35, 2: 0.16, 5: 0.22, 6: 0.00},
    4: {5: 0.42, 1: 0.30, 2: 0.18, 3: 0.14, 6: 0.14},
    5: {1: 0.28, 4: 0.30, 6: 0.26, 2: 0.16, 3: 0.14},
    6: {1: 0.24, 5: 0.26, 4: 0.22, 2: 0.14, 3: 0.12},
}

TODA_WIN_LOGIT = {1: 1.32, 2: 0.34, 3: 0.28, 4: 0.16, 5: -0.34, 6: -1.16}
TODA_PLACE_LOGIT = {1: 0.95, 2: 0.56, 3: 0.45, 4: 0.34, 5: -0.12, 6: -0.65}
TODA_THIRD_LOGIT = {1: 0.72, 2: 0.52, 3: 0.46, 4: 0.38, 5: 0.08, 6: -0.30}


def parse_num(val, fallback: float = 0.0) -> float:
    """'4m' や '3.5m/s'、None などの値から安全に数値だけを抽出する"""
    if val is None:
        return fallback
    if isinstance(val, (int, float)):
        return fallback if math.isnan(float(val)) else float(val)
    m = re.search(r"-?\d+(?:\.\d+)?", str(val))
    return float(m.group(0)) if m else fallback


def detect_columns(df: pd.DataFrame) -> dict:
    """CSVの列名ゆれ（3連単/三連単、払戻/配当など）を自動検出する"""
    cols = list(df.columns)
    combo_col = next((c for c in cols if ("3連単" in c or "三連単" in c) and ("組" in c or "結果" in c or "出目" in c)), None)
    payout_col = next((c for c in cols if ("3連単" in c or "三連単" in c) and ("払" in c or "配" in c or "金" in c)), None)
    if not payout_col:
        payout_col = next((c for c in cols if "払戻" in c or "配当" in c), None)
    return {
        "combo": combo_col,
        "payout": payout_col,
        "has_123": all(c in cols for c in ["1着", "2着", "3着"]),
    }


def load_syussou_races(data_dir: str = "data") -> dict:
    """data/toda_YYYYMMDD.json から全出走表データを読み込む"""
    race_map = {}
    for fp in glob.glob(os.path.join(data_dir, "toda_*.json")):
        try:
            with open(fp, "r", encoding="utf-8") as f:
                raw = json.load(f)
            d_str = str(raw.get("date", "")).strip()
            if len(d_str) != 8:
                continue
            date_fmt = f"{d_str[:4]}-{d_str[4:6]}-{d_str[6:8]}"
            for rno_str, r_data in raw.get("races", {}).items():
                racers = sorted(r_data.get("racers", []), key=lambda x: int(x.get("boat", 9)))
                if len(racers) >= 6:
                    race_map[(date_fmt, int(rno_str))] = {
                        "racers": racers[:6],
                        "weather": r_data.get("weather") or {},
                        "odds3t": r_data.get("odds3t") or {},
                        "result": r_data.get("result") or {},
                    }
        except Exception:
            continue
    return race_map


def evaluate_toda_v4_models(racers: list, weather: dict, wind_dir_csv: str, wind_spd_csv: float) -> list:
    """todasta_v2.html と同一の戸田v4理論評価モデルを再現"""
    avg_win = np.mean([parse_num(r.get("natWinRate"), 5.0) for r in racers])
    avg_two = np.mean([parse_num(r.get("nat2Rate"), 34.0) for r in racers])
    avg_motor = np.mean([parse_num(r.get("motor2Rate"), 34.0) for r in racers])
    avg_boat = np.mean([parse_num(r.get("boat2Rate"), 33.5) for r in racers])

    w_dir = str(weather.get("windDir") or wind_dir_csv or "無風").strip()
    w_spd = parse_num(weather.get("windSpeed"), wind_spd_csv)
    is_headwind = ("向" in w_dir) and (w_spd >= 3.0)
    is_tailwind = ("追" in w_dir) and (w_spd >= 3.0)
    strong_wind = max(0.0, (w_spd - 2.0) * 0.14)

    def skill_idx(r):
        nat = parse_num(r.get("natWinRate"), 5.0)
        loc = parse_num(r.get("locWinRate"), 0.0) or nat
        w = (nat * 0.6 + loc * 0.4) - avg_win
        m = (parse_num(r.get("motor2Rate"), 34.0) - avg_motor) * 0.04
        f_cnt = int(parse_num(r.get("fCount"), 0))
        l_cnt = int(parse_num(r.get("lCount"), 0))
        st_val = parse_num(r.get("avgST"), 0.16)
        st = (0.16 - st_val) * 6.5 if 0 < st_val < 1 else 0.0
        return w * 0.55 + m + (f_cnt * -0.55 + l_cnt * -0.35) + st

    s2 = skill_idx(racers[1])
    s3 = skill_idx(racers[2])
    s4 = skill_idx(racers[3])

    boat2_wall = max(-1.2, min(1.2, s2))
    boat3_attack = max(-0.8, min(1.4, s3 - boat2_wall * 0.45))
    r1_raw = racers[0]
    r1_f = int(parse_num(r1_raw.get("fCount"), 0))
    r1_rank = str(r1_raw.get("rank", "B1"))
    boat1_weak = max(
        0.0,
        (avg_win - parse_num(r1_raw.get("natWinRate"), 5.0)) * 0.45
        + r1_f * 0.55
        + (0.55 if r1_rank == "B2" else (0.15 if r1_rank == "B1" else 0.0)),
    )

    models = []
    for idx, r in enumerate(racers):
        boat = int(r.get("boat", idx + 1))
        nat = parse_num(r.get("natWinRate"), 5.0)
        loc = parse_num(r.get("locWinRate"), 0.0) or nat
        nat2 = parse_num(r.get("nat2Rate"), 34.0)
        loc2 = parse_num(r.get("loc2Rate"), 0.0) or nat2

        blended_win = nat * 0.60 + loc * 0.40
        blended_two = nat2 * 0.60 + loc2 * 0.40
        three_rate = min(88.0, blended_two * 1.48)

        rel_win = blended_win - avg_win
        rel_two = (blended_two - avg_two) / 15.0
        rel_three = (three_rate - 50.0) / 25.0
        rk = str(r.get("rank", "B1"))
        rank_adj = 0.38 if rk == "A1" else (0.16 if rk == "A2" else (-0.06 if rk == "B1" else -0.45))

        rel_motor = (parse_num(r.get("motor2Rate"), 34.0) - avg_motor) / 12.0
        rel_boat = (parse_num(r.get("boat2Rate"), 33.5) - avg_boat) / 20.0

        f_cnt = int(parse_num(r.get("fCount"), 0))
        l_cnt = int(parse_num(r.get("lCount"), 0))
        fl_pen = f_cnt * -0.48 + l_cnt * -0.30

        st_val = parse_num(r.get("avgST"), 0.16)
        st_score = max(-0.6, min(0.6, (0.16 - st_val) * 8.0)) if 0 < st_val < 1 else 0.0

        s_ranks = r.get("seriesRanks", [])
        series_adj = 0.0
        if isinstance(s_ranks, list) and len(s_ranks) > 0:
            avg_r = np.mean([parse_num(x, 3.5) for x in s_ranks])
            rec_r = parse_num(s_ranks[-1], 3.5)
            trend = (3.5 - avg_r) * 0.75 + (avg_r - rec_r) * 0.45
            series_adj = max(-0.4, min(0.4, trend * 0.20))

        parts_adj = -0.15 if (isinstance(r.get("partsChanged"), list) and len(r.get("partsChanged")) > 0) else 0.0

        wind_adj = 0.0
        if is_headwind:
            if boat == 1:
                wind_adj -= 0.28 + strong_wind
            elif boat in (3, 4):
                wind_adj += 0.22 + strong_wind * 0.6
        elif is_tailwind:
            if boat in (1, 2):
                wind_adj += 0.22 + strong_wind * 0.5
            elif boat >= 5:
                wind_adj -= 0.18

        flow_win, flow_place = 0.0, 0.0
        if boat == 1:
            flow_win = boat2_wall * 0.24 - max(0.0, boat3_attack) * 0.26 - boat1_weak * 0.35
            flow_place = boat2_wall * 0.12 - max(0.0, boat3_attack) * 0.15
        elif boat == 2:
            flow_win = boat1_weak * 0.36 + (0.12 if s2 > 0 else 0.0)
            flow_place = boat1_weak * 0.14 + 0.10
        elif boat == 3:
            flow_win = max(0.0, -boat2_wall) * 0.34 + boat1_weak * 0.28
            flow_place = max(0.0, -boat2_wall) * 0.20 + boat1_weak * 0.12
        elif boat == 4:
            flow_win = max(0.0, boat3_attack) * 0.30 + boat1_weak * 0.18
            flow_place = max(0.0, boat3_attack) * 0.32 + max(0.0, -boat2_wall) * 0.14
        elif boat == 5:
            b4_att = max(0.0, s4 - s3 * 0.3)
            flow_win = b4_att * 0.22 + max(0.0, boat3_attack) * 0.14
            flow_place = b4_att * 0.28 + max(0.0, boat3_attack) * 0.22
        else:
            flow_place = max(0.0, boat3_attack) * 0.15

        win_p = (TODA_WIN_LOGIT[boat] + rel_win * 0.56 + rel_two * 0.22 + rank_adj
                 + rel_motor * 0.42 + rel_boat * 0.10 + fl_pen + st_score * 0.65
                 + series_adj + parts_adj + wind_adj + flow_win)
        place_p = (TODA_PLACE_LOGIT[boat] + rel_win * 0.42 + rel_two * 0.44 + rank_adj * 0.75
                   + rel_motor * 0.46 + rel_boat * 0.14 + fl_pen * 0.65 + st_score * 0.35
                   + series_adj * 0.8 + flow_place)
        third_p = (TODA_THIRD_LOGIT[boat] + rel_win * 0.32 + rel_two * 0.32 + rel_three * 0.42
                   + rank_adj * 0.55 + rel_motor * 0.38 + rel_boat * 0.16 + series_adj * 0.6 + flow_place * 0.85)

        models.append({
            "boat": boat,
            "winPower": win_p,
            "placePower": place_p,
            "thirdPower": third_p,
            "_raw": r,
        })
    return models


def generate_bets_v1_and_v2(models: list, iron_th: float = 0.58, skip_ken: bool = True):
    """旧版(v1: 10点固定均等) と 改善版(v2: 4戦術圧縮＋傾斜配分) の両方の買い目を生成"""
    boat_map = {m["boat"]: m for m in models}
    max_wp = max(m["winPower"] for m in models)
    exp_w = {m["boat"]: math.exp((m["winPower"] - max_wp) * 0.92) for m in models}
    sum_w = sum(exp_w.values())
    win_prob = {b: v / sum_w for b, v in exp_w.items()}

    in_prob = win_prob[1]
    r2, r3, r4 = boat_map[2]["_raw"], boat_map[3]["_raw"], boat_map[4]["_raw"]
    b2_w = parse_num(r2.get("natWinRate"), 5.0) * 0.6 + (parse_num(r2.get("locWinRate"), 0.0) or parse_num(r2.get("natWinRate"), 5.0)) * 0.4
    b3_w = parse_num(r3.get("natWinRate"), 5.0) * 0.6 + (parse_num(r3.get("locWinRate"), 0.0) or parse_num(r3.get("natWinRate"), 5.0)) * 0.4
    st2 = parse_num(r2.get("avgST"), 0.16)
    st3 = parse_num(r3.get("avgST"), 0.16)
    st4 = parse_num(r4.get("avgST"), 0.16)
    wall_score = ((b2_w * 0.4 + b3_w * 0.6) - 5.50) + (st4 - min(st2, st3)) * 10.0

    def place_sc(ax, tg):
        return boat_map[tg]["placePower"] + SUJI_SECOND_BONUS.get(ax, {}).get(tg, 0.0) * 0.75

    def third_sc(ax, tg):
        return boat_map[tg]["thirdPower"] + SUJI_SECOND_BONUS.get(ax, {}).get(tg, 0.0) * 0.45

    def combo_prob(f, s, t):
        p1 = win_prob[f]
        o2 = [b for b in range(1, 7) if b != f]
        s_sum = sum(math.exp(place_sc(f, b) * 0.80) for b in o2)
        p2 = math.exp(place_sc(f, s) * 0.80) / s_sum
        o3 = [b for b in range(1, 7) if b not in (f, s)]
        t_sum = sum(math.exp(third_sc(f, b) * 0.75) for b in o3)
        p3 = math.exp(third_sc(f, t) * 0.75) / t_sum
        return p1 * p2 * p3

    # --- 旧版 v1 (2頭軸 10点固定均等買い) ---
    w_sorted = sorted(range(1, 7), key=lambda b: win_prob[b], reverse=True)
    v1_first = w_sorted[:2]
    v1_sec_sorted = sorted(range(1, 7), key=lambda b: (place_sc(v1_first[0], b) + place_sc(v1_first[1], b)) / 2, reverse=True)
    v1_sec = list(dict.fromkeys(v1_first + v1_sec_sorted))[:3]
    v1_thd_sorted = sorted(range(1, 7), key=lambda b: boat_map[b]["thirdPower"], reverse=True)
    v1_thd = list(dict.fromkeys(v1_sec + v1_thd_sorted))[:4]
    v1_combos = []
    for f in v1_first:
        for s in v1_sec:
            if f == s:
                continue
            for t in v1_thd:
                if t not in (f, s) and f"{f}-{s}-{t}" not in v1_combos:
                    v1_combos.append(f"{f}-{s}-{t}")
    v1_bets = {c: 300 for c in v1_combos[:10]}  # 1点300円均等（計3,000円）

    # --- 改善版 v2 (4戦術圧縮 + 確率傾斜配分 計3,000円) ---
    rank_n1_p = sorted([2, 3, 4, 5, 6], key=lambda b: place_sc(1, b), reverse=True)
    rank_n1_t = sorted([2, 3, 4, 5, 6], key=lambda b: third_sc(1, b), reverse=True)
    raw_v2 = []

    if in_prob >= iron_th and wall_score >= 0.35:
        mode = "①鉄板イン圧縮"
        sec = rank_n1_p[:2]
        thd = list(dict.fromkeys(sec + rank_n1_t[:3]))[:3]
        for s in sec:
            for t in thd:
                if s != t:
                    raw_v2.append((1, s, t))
    elif in_prob >= 0.48 and wall_score < 0.35:
        mode = "②壁薄ヒモ荒れ"
        outer_sec = sorted([3, 4, 5, 6], key=lambda b: place_sc(1, b), reverse=True)[:2]
        thd = list(dict.fromkeys(outer_sec + rank_n1_t[:4]))[:4]
        for s in outer_sec:
            for t in thd:
                if s != t and not (s == 2 and t == 3):
                    raw_v2.append((1, s, t))
    elif in_prob < 0.36:
        mode = "③カド一撃まくり"
        heads = sorted([2, 3, 4, 5], key=lambda b: win_prob[b], reverse=True)[:2]
        for f in heads:
            sc = sorted([b for b in range(1, 7) if b != f and not (f >= 4 and b == 3)], key=lambda b: place_sc(f, b), reverse=True)[:2]
            tc = sorted([b for b in range(1, 7) if b != f and not (f >= 4 and b == 3)], key=lambda b: third_sc(f, b), reverse=True)[:3]
            for s in sc:
                for t in tc:
                    if s != t:
                        raw_v2.append((f, s, t))
    else:
        mode = "④混戦グレー"
        if skip_ken:
            return mode, in_prob, wall_score, v1_bets, {}
        heads = sorted([1, 2, 3], key=lambda b: win_prob[b], reverse=True)[:2]
        for f in heads:
            sc = sorted([b for b in range(1, 7) if b != f], key=lambda b: place_sc(f, b), reverse=True)[:2]
            tc = sorted([b for b in range(1, 7) if b != f], key=lambda b: third_sc(f, b), reverse=True)[:3]
            for s in sc:
                for t in tc:
                    if s != t:
                        raw_v2.append((f, s, t))

    uniq = []
    for f, s, t in raw_v2:
        code = f"{f}-{s}-{t}"
        if code not in [u[0] for u in uniq] and len(uniq) < 8:
            uniq.append((code, combo_prob(f, s, t)))

    if not uniq:
        return mode, in_prob, wall_score, v1_bets, {}

    budget = 3000
    sum_p = sum(u[1] for u in uniq)
    stakes = [max(100, int((budget * (u[1] / sum_p)) // 100) * 100) for u in uniq]
    rem = budget - sum(stakes)
    idx = 0
    while rem >= 100:
        stakes[idx % len(stakes)] += 100
        rem -= 100
        idx += 1
    v2_bets = {uniq[i][0]: stakes[i] for i in range(len(uniq))}

    return mode, in_prob, wall_score, v1_bets, v2_bets


def run_betting_roi_backtest(csv_dir="demetodadata", data_dir="data", output_txt="data/betting_roi_report.txt"):
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    if not all_csvs:
        raise FileNotFoundError(f"CSVが見つかりません: {csv_dir}/demetodadata_*.csv")

    df = pd.concat([pd.read_csv(f) for f in sorted(all_csvs[:4])], ignore_index=True)
    df["dt"] = pd.to_datetime(df["日付"])
    cutoff = datetime.now() - timedelta(days=365 * 3)
    df = df[df["dt"] >= cutoff].sort_values(["dt", "レース番号"]).reset_index(drop=True)

    col_info = detect_columns(df)
    syussou_map = load_syussou_races(data_dir)

    records = []
    for _, row in df.iterrows():
        d_str = str(row["日付"]).strip()
        rno = int(row["レース番号"])

        actual_combo = ""
        if col_info["combo"] and pd.notna(row[col_info["combo"]]):
            actual_combo = str(row[col_info["combo"]]).strip()
        elif col_info["has_123"]:
            try:
                actual_combo = f"{int(row['1着'])}-{int(row['2着'])}-{int(row['3着'])}"
            except Exception:
                actual_combo = ""

        payout_100 = 0
        if col_info["payout"] and pd.notna(row[col_info["payout"]]):
            raw_p = str(row[col_info["payout"]]).replace(",", "").replace("円", "").strip()
            try:
                payout_100 = int(float(raw_p))
            except Exception:
                payout_100 = 0

        if not actual_combo or payout_100 <= 0:
            continue

        s_info = syussou_map.get((d_str, rno))
        if not s_info:
            continue

        models = evaluate_toda_v4_models(
            s_info["racers"],
            s_info["weather"],
            str(row.get("風向", "無風")),
            parse_num(row.get("風速"), 2.0),
        )
        mode, in_prob, wall_sc, v1_bets, v2_bets = generate_bets_v1_and_v2(models, iron_th=0.58, skip_ken=True)

        v1_cost = sum(v1_bets.values())
        v1_ret = int((v1_bets.get(actual_combo, 0) / 100) * payout_100)

        v2_cost = sum(v2_bets.values())
        v2_ret = int((v2_bets.get(actual_combo, 0) / 100) * payout_100)

        records.append({
            "date": d_str,
            "rno": rno,
            "mode": mode,
            "in_prob": in_prob,
            "wall_score": wall_sc,
            "actual_combo": actual_combo,
            "payout_100": payout_100,
            "v1_cost": v1_cost,
            "v1_ret": v1_ret,
            "v1_hit": 1 if v1_ret > 0 else 0,
            "v2_cost": v2_cost,
            "v2_ret": v2_ret,
            "v2_hit": 1 if v2_ret > 0 else 0,
            "v2_played": 1 if v2_cost > 0 else 0,
        })

    res_df = pd.DataFrame(records)
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines = [
        "=== 戸田スタリオン v2 買い方最適化・回収率(ROI)検証レポート ===",
        f"実行日時: {now_str} | 検出CSV列: combo={col_info['combo']}, payout={col_info['payout']}",
        f"検証対象レース数（出走表JSON＋確定配当揃い）: {len(res_df)} レース\n",
    ]

    if len(res_df) == 0:
        lines.append("⚠️ 検証対象レースが0件でした。CSVの列名（払戻金列）を確認してください。")
    else:
        v1_c, v1_r = res_df["v1_cost"].sum(), res_df["v1_ret"].sum()
        v1_roi = (v1_r / v1_c * 100) if v1_c > 0 else 0.0
        v2_c, v2_r = res_df["v2_cost"].sum(), res_df["v2_ret"].sum()
        v2_roi = (v2_r / v2_c * 100) if v2_c > 0 else 0.0

        lines.append("--- 1. トータル収支・回収率比較 (1R上限3,000円) ---")
        lines.append(f"【旧版 v1 (均等10点買い)】購入 {len(res_df)}R | 的中 {res_df['v1_hit'].sum()}R ({res_df['v1_hit'].mean()*100:.1f}%) | 投資 {v1_c:,}円 -> 回収 {v1_r:,}円 | 収支 {v1_r - v1_c:+,}円 (回収率 {v1_roi:.1f}%)")
        lines.append(f"【改善 v2 (4戦術圧縮＋傾斜)】購入 {res_df['v2_played'].sum()}R | 的中 {res_df['v2_hit'].sum()}R ({res_df[res_df['v2_played']==1]['v2_hit'].mean()*100:.1f}%) | 投資 {v2_c:,}円 -> 回収 {v2_r:,}円 | 収支 {v2_r - v2_c:+,}円 (回収率 {v2_roi:.1f}%)\n")

        lines.append("--- 2. 戦術モード別 パフォーマンス内訳 (v2) ---")
        for m_name, grp in res_df.groupby("mode"):
            mc, mr = grp["v2_cost"].sum(), grp["v2_ret"].sum()
            m_roi = (mr / mc * 100) if mc > 0 else 0.0
            lines.append(f"  ・{m_name:12s} ({len(grp):3d}R): 的中 {grp['v2_hit'].sum():2d}R | 投資 {mc:7,d}円 -> 回収 {mr:7,d}円 | 収支 {mr - mc:+8,d}円 (回収率 {m_roi:.1f}%)")

        lines.append("\n--- 3. 収益最大化フィルター検証（モード厳選） ---")
        for f_label, cond in [
            ("①②③のみ購入（④混戦見ケン・標準）", res_df["v2_played"] == 1),
            ("①鉄板イン＋②壁薄ヒモ荒れのみ（イン逃げ特化）", res_df["mode"].isin(["①鉄板イン圧縮", "②壁薄ヒモ荒れ"])),
            ("②壁薄ヒモ荒れ（1-2-3消し）単体", res_df["mode"] == "②壁薄ヒモ荒れ"),
            ("①鉄板イン圧縮（少点数厚張り）単体", res_df["mode"] == "①鉄板イン圧縮"),
        ]:
            sub = res_df[cond]
            sc = sub["v2_cost"].sum()
            sr = sub["v2_ret"].sum()
            s_roi = (sr / sc * 100) if sc > 0 else 0.0
            lines.append(f"  ・{f_label:30s}: 購入 {len(sub):3d}R | 的中 {sub['v2_hit'].sum():2d}R | 収支 {sr - sc:+8,d}円 (回収率 {s_roi:.1f}%)")

    report_text = "\n".join(lines)
    abs_out = os.path.abspath(output_txt)
    os.makedirs(os.path.dirname(abs_out), exist_ok=True)
    with open(abs_out, "w", encoding="utf-8") as f:
        f.write(report_text)
    print(f"\n[保存完了] {abs_out}\n")
    print(report_text)


if __name__ == "__main__":
    run_betting_roi_backtest()
