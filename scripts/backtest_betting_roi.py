import os
import globimport os
import glob
import json
import math
import re
from datetime import datetime, timedelta
import numpy as np
import pandas as pd

SUJI_SECOND_BONUS = {
    1: {2: 0.44, 3: 0.35, 4: 0.25, 5: 0.08, 6: -0.06},
    2: {1: 0.48, 3: 0.38, 4: 0.25, 5: 0.08, 6: -0.06},
    3: {4: 0.42, 1: 0.40, 2: 0.32, 5: 0.24, 6: 0.12},
    4: {5: 0.36, 2: 0.34, 3: 0.32, 1: 0.28, 6: 0.18},
    5: {1: 0.28, 4: 0.30, 6: 0.26, 2: 0.16, 3: 0.14},
    6: {1: 0.24, 5: 0.26, 4: 0.22, 2: 0.14, 3: 0.12},
}

TODA_WIN_LOGIT = {1: 1.32, 2: 0.34, 3: 0.28, 4: 0.16, 5: -0.34, 6: -1.16}
TODA_PLACE_LOGIT = {1: 0.95, 2: 0.56, 3: 0.45, 4: 0.34, 5: -0.12, 6: -0.65}
TODA_THIRD_LOGIT = {1: 0.72, 2: 0.52, 3: 0.46, 4: 0.38, 5: 0.08, 6: -0.30}


def parse_num(val, fallback: float = 0.0) -> float:
    if val is None:
        return fallback
    if isinstance(val, (int, float)):
        return fallback if math.isnan(float(val)) else float(val)
    m = re.search(r"-?\d+(?:\.\d+)?", str(val))
    return float(m.group(0)) if m else fallback


def detect_columns(df: pd.DataFrame) -> dict:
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
    avg_win = np.mean([parse_num(r.get("natWinRate"), 5.0) for r in racers])
    avg_two = np.mean([parse_num(r.get("nat2Rate"), 34.0) for r in racers])
    avg_motor = np.mean([parse_num(r.get("motor2Rate"), 34.0) for r in racers])
    avg_boat = np.mean([parse_num(r.get("boat2Rate"), 33.5) for r in racers])

    ex_times = [parse_num(r.get("exhibitionTime"), 0.0) for r in racers]
    valid_ex = [t for t in ex_times if t > 0]
    avg_ex = np.mean(valid_ex) if len(valid_ex) == 6 else 0.0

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

    s1 = skill_idx(racers[0])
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

        before_adj = 0.0
        ex_t = parse_num(r.get("exhibitionTime"), 0.0)
        if avg_ex > 0 and ex_t > 0:
            before_adj += max(-0.45, min(0.45, (avg_ex - ex_t) * 3.5))
        tilt_v = parse_num(r.get("tilt"), 0.0)
        if boat >= 4 and tilt_v >= 0.5:
            before_adj += 0.25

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
                 + series_adj + parts_adj + before_adj + wind_adj + flow_win)
        place_p = (TODA_PLACE_LOGIT[boat] + rel_win * 0.42 + rel_two * 0.44 + rank_adj * 0.75
                   + rel_motor * 0.46 + rel_boat * 0.14 + fl_pen * 0.65 + st_score * 0.35
                   + series_adj * 0.8 + before_adj * 0.6 + flow_place)
        third_p = (TODA_THIRD_LOGIT[boat] + rel_win * 0.32 + rel_two * 0.32 + rel_three * 0.42
                   + rank_adj * 0.55 + rel_motor * 0.38 + rel_boat * 0.16 + series_adj * 0.6 + flow_place * 0.85)

        models.append({
            "boat": boat,
            "winPower": win_p,
            "placePower": place_p,
            "thirdPower": third_p,
            "skill": [s1, s2, s3, s4, 0, 0][idx],
            "is_headwind": is_headwind,
            "_raw": r,
        })
    return models


def generate_v8_center_focus(models: list, odds3t: dict):
    """v8.0: センター攻め(2・3・4コース)集中 ＋ 4頭時の2・3・5着実力連動ロジック"""
    boat_map = {m["boat"]: m for m in models}
    max_wp = max(m["winPower"] for m in models)
    exp_w = {m["boat"]: math.exp((m["winPower"] - max_wp) * 0.92) for m in models}
    sum_w = sum(exp_w.values())
    win_prob = {b: v / sum_w for b, v in exp_w.items()}
    in_prob = win_prob[1]

    # イン逃げ率が高いレース(36%超)は控除率負けするため完全見送り
    if in_prob > 0.36:
        return "見（ケン）", {}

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

    # 2・3・4コースの中で最も1着期待度(win_prob)が高い本命攻め艇を選出
    center_sorted = sorted([2, 3, 4], key=lambda b: win_prob[b], reverse=True)
    lead = center_sorted[0]

    # 攻め頭の勝率が一定水準未満（混戦すぎる）なら見送り
    if win_prob[lead] < 0.21:
        return "見（ケン）", {}

    raw_cands = []
    if lead == 2:
        mode = "①2コース差し・まくり"
        # 1枠残し ＋ 3・4枠の連動
        sec2 = [1] + sorted([3, 4], key=lambda x: place_sc(2, x), reverse=True)[:1]
        thd4 = sorted([1, 3, 4, 5, 6], key=lambda x: third_sc(2, x), reverse=True)[:4]
        for s in sec2:
            for t in thd4:
                if s != t:
                    raw_cands.append((2, s, t))

    elif lead == 3:
        mode = "②3コースまくり差し"
        # 1枠残し・4枠連動・2枠残しの上位2艇を2着へ
        sec2 = sorted([1, 4, 2], key=lambda x: place_sc(3, x), reverse=True)[:2]
        thd4 = sorted([1, 2, 4, 5, 6], key=lambda x: third_sc(3, x), reverse=True)[:4]
        for s in sec2:
            for t in thd4:
                if s != t:
                    raw_cands.append((3, s, t))

    else:  # lead == 4
        mode = "③4カド一撃(実力2着連動)"
        # 4頭時は「5枠固定」をやめ、2・3・5号艇の2着適性上位2艇(4-2, 4-3, 4-5)を柔軟に採用！
        sec2 = sorted([2, 3, 5], key=lambda x: place_sc(4, x), reverse=True)[:2]
        thd4 = sorted([1, 2, 3, 5, 6], key=lambda x: third_sc(4, x), reverse=True)[:4]
        for s in sec2:
            for t in thd4:
                if s != t:
                    raw_cands.append((4, s, t))

    uniq = []
    seen = set()
    for f, s, t in raw_cands:
        code = f"{f}-{s}-{t}"
        if code in seen:
            continue
        seen.add(code)
        real_o = parse_num(odds3t.get(code), 0.0)
        if real_o > 0 and (real_o < 9.0 or real_o > 180.0):
            continue
        uniq.append((code, combo_prob(f, s, t), real_o))

    uniq.sort(key=lambda x: x[1], reverse=True)
    picked = uniq[:6]
    if not picked:
        return mode, {}

    budget = 3000
    weights = [(1.0 / x[2] if x[2] > 0 else x[1]) for x in picked]
    sum_wt = sum(weights)
    stakes = [max(100, int((budget * (wt / sum_wt)) // 100) * 100) for wt in weights]
    rem = budget - sum(stakes)
    i = 0
    while rem >= 100:
        stakes[i % len(stakes)] += 100
        rem -= 100
        i += 1
    return mode, {picked[idx][0]: stakes[idx] for idx in range(len(picked))}


def run_v8_backtest(csv_dir="demetodadata", data_dir="data", output_txt="data/betting_roi_report.txt"):
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    df = pd.concat([pd.read_csv(f) for f in sorted(all_csvs[:4])], ignore_index=True)
    df["dt"] = pd.to_datetime(df["日付"])
    df = df[df["dt"] >= (datetime.now() - timedelta(days=365 * 3))].sort_values(["dt", "レース番号"]).reset_index(drop=True)

    col_info = detect_columns(df)
    syussou_map = load_syussou_races(data_dir)

    rows = []
    for _, row in df.iterrows():
        d_str = str(row["日付"]).strip()
        rno = int(row["レース番号"])
        s_info = syussou_map.get((d_str, rno))
        if not s_info:
            continue

        actual_combo = ""
        if col_info["combo"] and pd.notna(row[col_info["combo"]]):
            actual_combo = str(row[col_info["combo"]]).strip()
        elif col_info["has_123"]:
            try:
                actual_combo = f"{int(row['1着'])}-{int(row['2着'])}-{int(row['3着'])}"
            except Exception:
                continue

        payout_100 = int(parse_num(row.get(col_info["payout"]), 0)) if col_info["payout"] else 0
        if not actual_combo or payout_100 <= 0:
            continue

        models = evaluate_toda_v4_models(
            s_info["racers"],
            s_info["weather"],
            str(row.get("風向", "無風")),
            parse_num(row.get("風速"), 2.0),
        )
        mode, bets = generate_v8_center_focus(models, s_info["odds3t"])
        if not bets:
            continue

        cost = sum(bets.values())
        ret = int((bets.get(actual_combo, 0) / 100) * payout_100)
        rows.append({
            "date": d_str,
            "rno": rno,
            "mode": mode,
            "actual": actual_combo,
            "payout": payout_100,
            "cost": cost,
            "ret": ret,
            "hit": 1 if ret > 0 else 0,
            "bets_str": ",".join(bets.keys()),
        })

    res_df = pd.DataFrame(rows)
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines = [
        "=== 戸田スタリオン v8.0（センター2・3・4枠集中＆4頭実力2着連動）検証レポート ===",
        f"実行日時: {now_str} | 総厳選購入レース: {len(res_df)} R（全 {res_df['date'].nunique()} 開催日）\n",
    ]

    if len(res_df) > 0:
        tc, tr, th = res_df["cost"].sum(), res_df["ret"].sum(), res_df["hit"].sum()
        roi = (tr / tc * 100) if tc > 0 else 0.0
        lines.append(
            f"【全期間トータル】的中 {th:2d}/{len(res_df)}R ({th/len(res_df)*100:4.1f}%) | 投資 {tc:7,d}円 -> 回収 {tr:7,d}円 | 収支 {tr - tc:+8,d}円 (回収率 {roi:5.1f}%)\n"
        )

        lines.append("--- 1. 戦術シナリオ別 成績内訳 ---")
        for m_name, grp in res_df.groupby("mode"):
            mc, mr, mh = grp["cost"].sum(), grp["ret"].sum(), grp["hit"].sum()
            m_roi = (mr / mc * 100) if mc > 0 else 0.0
            lines.append(
                f"  ・{m_name:22s} ({len(grp):3d}R): 的中 {mh:2d}R ({mh/len(grp)*100:4.1f}%) | 収支 {mr - mc:+8,d}円 (回収率 {m_roi:5.1f}%)"
            )

        recent_dates = sorted(res_df["date"].unique())[-5:]
        rec_sub = res_df[res_df["date"].isin(recent_dates)]
        rc, rr, rh = rec_sub["cost"].sum(), rec_sub["ret"].sum(), rec_sub["hit"].sum()
        r_roi = (rr / rc * 100) if rc > 0 else 0.0
        lines.append(f"\n--- 2. 直近5開催日 ({recent_dates[0]} ～ {recent_dates[-1]}) のパフォーマンス ---")
        lines.append(f"  購入 {len(rec_sub)}R | 的中 {rh}R ({rh/len(rec_sub)*100:.1f}%) | 投資 {rc:,}円 -> 回収 {rr:,}円 | 収支 {rr - rc:+,}円 (回収率 {r_roi:.1f}%)")
        for _, rr_row in rec_sub.iterrows():
            mark = f"㊗ 的中 (+{rr_row['ret']-rr_row['cost']:,}円)" if rr_row["hit"] else "× 不的中"
            lines.append(f"  ・{rr_row['date']} {rr_row['rno']:2d}R [{rr_row['mode']}] 結果 {rr_row['actual']} (配当 {rr_row['payout']:,}円) -> {mark} | 買い目: {rr_row['bets_str']}")

    report_text = "\n".join(lines)
    abs_out = os.path.abspath(output_txt)
    os.makedirs(os.path.dirname(abs_out), exist_ok=True)
    with open(abs_out, "w", encoding="utf-8") as f:
        f.write(report_text)
    print(f"\n[保存完了] {abs_out}\n")
    print(report_text)


if __name__ == "__main__":
    run_v8_backtest()
import json
import math
import re
from datetime import datetime, timedelta
import numpy as np
import pandas as pd

SUJI_SECOND_BONUS = {
    1: {2: 0.44, 3: 0.35, 4: 0.25, 5: 0.08, 6: -0.06},
    2: {1: 0.48, 3: 0.32, 4: 0.22, 5: 0.06, 6: -0.06},
    3: {4: 0.44, 1: 0.38, 2: 0.16, 5: 0.22, 6: 0.00},
    4: {5: 0.48, 1: 0.35, 2: 0.14, 3: 0.12, 6: 0.18},
    5: {1: 0.28, 4: 0.30, 6: 0.26, 2: 0.16, 3: 0.14},
    6: {1: 0.24, 5: 0.26, 4: 0.22, 2: 0.14, 3: 0.12},
}

TODA_WIN_LOGIT = {1: 1.32, 2: 0.34, 3: 0.28, 4: 0.16, 5: -0.34, 6: -1.16}
TODA_PLACE_LOGIT = {1: 0.95, 2: 0.56, 3: 0.45, 4: 0.34, 5: -0.12, 6: -0.65}
TODA_THIRD_LOGIT = {1: 0.72, 2: 0.52, 3: 0.46, 4: 0.38, 5: 0.08, 6: -0.30}


def parse_num(val, fallback: float = 0.0) -> float:
    if val is None:
        return fallback
    if isinstance(val, (int, float)):
        return fallback if math.isnan(float(val)) else float(val)
    m = re.search(r"-?\d+(?:\.\d+)?", str(val))
    return float(m.group(0)) if m else fallback


def detect_columns(df: pd.DataFrame) -> dict:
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
    avg_win = np.mean([parse_num(r.get("natWinRate"), 5.0) for r in racers])
    avg_two = np.mean([parse_num(r.get("nat2Rate"), 34.0) for r in racers])
    avg_motor = np.mean([parse_num(r.get("motor2Rate"), 34.0) for r in racers])
    avg_boat = np.mean([parse_num(r.get("boat2Rate"), 33.5) for r in racers])

    ex_times = [parse_num(r.get("exhibitionTime"), 0.0) for r in racers]
    valid_ex = [t for t in ex_times if t > 0]
    avg_ex = np.mean(valid_ex) if len(valid_ex) == 6 else 0.0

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

    s1 = skill_idx(racers[0])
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

        before_adj = 0.0
        ex_t = parse_num(r.get("exhibitionTime"), 0.0)
        if avg_ex > 0 and ex_t > 0:
            before_adj += max(-0.45, min(0.45, (avg_ex - ex_t) * 3.5))
        tilt_v = parse_num(r.get("tilt"), 0.0)
        if boat >= 4 and tilt_v >= 0.5:
            before_adj += 0.25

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
                 + series_adj + parts_adj + before_adj + wind_adj + flow_win)
        place_p = (TODA_PLACE_LOGIT[boat] + rel_win * 0.42 + rel_two * 0.44 + rank_adj * 0.75
                   + rel_motor * 0.46 + rel_boat * 0.14 + fl_pen * 0.65 + st_score * 0.35
                   + series_adj * 0.8 + before_adj * 0.6 + flow_place)
        third_p = (TODA_THIRD_LOGIT[boat] + rel_win * 0.32 + rel_two * 0.32 + rel_three * 0.42
                   + rank_adj * 0.55 + rel_motor * 0.38 + rel_boat * 0.16 + series_adj * 0.6 + flow_place * 0.85)

        models.append({
            "boat": boat,
            "winPower": win_p,
            "placePower": place_p,
            "thirdPower": third_p,
            "skill": [s1, s2, s3, s4, 0, 0][idx],
            "is_headwind": is_headwind,
            "_raw": r,
        })
    return models


def generate_v7_multihead_bets(models: list, odds3t: dict):
    """v7.0: 2コース・3コース・4コース・1コースヒモ荒れの4展開マルチヘッド選出"""
    boat_map = {m["boat"]: m for m in models}
    max_wp = max(m["winPower"] for m in models)
    exp_w = {m["boat"]: math.exp((m["winPower"] - max_wp) * 0.92) for m in models}
    sum_w = sum(exp_w.values())
    win_prob = {b: v / sum_w for b, v in exp_w.items()}
    in_prob = win_prob[1]

    r1, r2, r3, r4 = [boat_map[i]["_raw"] for i in (1, 2, 3, 4)]
    b2_w = parse_num(r2.get("natWinRate"), 5.0) * 0.6 + (parse_num(r2.get("locWinRate"), 0.0) or parse_num(r2.get("natWinRate"), 5.0)) * 0.4
    b3_w = parse_num(r3.get("natWinRate"), 5.0) * 0.6 + (parse_num(r3.get("locWinRate"), 0.0) or parse_num(r3.get("natWinRate"), 5.0)) * 0.4
    st1, st2, st3, st4 = [parse_num(x.get("avgST"), 0.16) for x in (r1, r2, r3, r4)]
    m2, m3, m4 = [parse_num(x.get("motor2Rate"), 33.0) for x in (r2, r3, r4)]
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

    raw_cands = []
    mode = "見（ケン）"

    # ① 2コース差し・ジカまくり展開（2コースの勝率・ST優位で1枠を差す/叩く）
    if 0.28 <= in_prob <= 0.46 and (win_prob[2] >= 0.20 or (boat_map[2]["skill"] > boat_map[1]["skill"] + 0.25 and st2 <= st1)):
        mode = "①2コース差し・まくり"
        sec2 = [1] + [b for b in sorted([3, 4, 5, 6], key=lambda x: place_sc(2, x), reverse=True)][:1]
        thd4 = [b for b in sorted([1, 3, 4, 5, 6], key=lambda x: third_sc(2, x), reverse=True)][:4]
        for s in sec2:
            for t in thd4:
                if s != t:
                    raw_cands.append((2, s, t))

    # ② 3コースまくり差し展開（2号艇の壁薄＋3号艇攻め）
    elif 0.26 <= in_prob <= 0.44 and wall_score < -0.30 and (win_prob[3] >= 0.18 or m3 >= 40 or st3 <= 0.15):
        mode = "②3コースまくり差し"
        sec2 = [1, 4]
        thd4 = [b for b in sorted([1, 2, 4, 5, 6], key=lambda x: third_sc(3, x), reverse=True)][:4]
        for s in sec2:
            for t in thd4:
                if s != t:
                    raw_cands.append((3, s, t))

    # ③ 4コースカド一撃（4-5スジ ＋ 4-1残し両立）
    elif in_prob <= 0.32 and (models[0]["is_headwind"] or m4 >= 41 or st4 <= 0.15 or win_prob[4] >= 0.16):
        mode = "③4カド一撃(4-51)"
        sec2 = [5, 1]
        thd4 = [b for b in sorted([1, 2, 3, 5, 6], key=lambda x: third_sc(4, x), reverse=True)][:4]
        for s in sec2:
            for t in thd4:
                if s != t:
                    raw_cands.append((4, s, t))

    # ④ 1コース逃げ・ヒモ荒れ（1-2-3消しの外枠2着付け）
    elif 0.50 <= in_prob <= 0.64 and wall_score < -0.20 and (st1 >= 0.16 or m3 >= 41 or m4 >= 41):
        mode = "④イン逃げヒモ荒れ"
        outer2 = sorted([3, 4, 5, 6], key=lambda b: place_sc(1, b), reverse=True)[:2]
        thd4 = sorted([2, 3, 4, 5, 6], key=lambda b: third_sc(1, b), reverse=True)[:4]
        for s in outer2:
            for t in thd4:
                if s != t and not (s == 2 and t == 3):
                    raw_cands.append((1, s, t))
    else:
        return mode, {}

    uniq = []
    seen = set()
    for f, s, t in raw_cands:
        code = f"{f}-{s}-{t}"
        if code in seen:
            continue
        seen.add(code)
        real_o = parse_num(odds3t.get(code), 0.0)
        if real_o > 0 and (real_o < 8.0 or real_o > 160.0):
            continue
        uniq.append((code, combo_prob(f, s, t), real_o))

    uniq.sort(key=lambda x: x[1], reverse=True)
    picked = uniq[:6]
    if not picked:
        return mode, {}

    budget = 3000
    weights = [(1.0 / x[2] if x[2] > 0 else x[1]) for x in picked]
    sum_wt = sum(weights)
    stakes = [max(100, int((budget * (wt / sum_wt)) // 100) * 100) for wt in weights]
    rem = budget - sum(stakes)
    i = 0
    while rem >= 100:
        stakes[i % len(stakes)] += 100
        rem -= 100
        i += 1
    return mode, {picked[idx][0]: stakes[idx] for idx in range(len(picked))}


def run_v7_backtest(csv_dir="demetodadata", data_dir="data", output_txt="data/betting_roi_report.txt"):
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    df = pd.concat([pd.read_csv(f) for f in sorted(all_csvs[:4])], ignore_index=True)
    df["dt"] = pd.to_datetime(df["日付"])
    df = df[df["dt"] >= (datetime.now() - timedelta(days=365 * 3))].sort_values(["dt", "レース番号"]).reset_index(drop=True)

    col_info = detect_columns(df)
    syussou_map = load_syussou_races(data_dir)

    rows = []
    for _, row in df.iterrows():
        d_str = str(row["日付"]).strip()
        rno = int(row["レース番号"])
        s_info = syussou_map.get((d_str, rno))
        if not s_info:
            continue

        actual_combo = ""
        if col_info["combo"] and pd.notna(row[col_info["combo"]]):
            actual_combo = str(row[col_info["combo"]]).strip()
        elif col_info["has_123"]:
            try:
                actual_combo = f"{int(row['1着'])}-{int(row['2着'])}-{int(row['3着'])}"
            except Exception:
                continue

        payout_100 = int(parse_num(row.get(col_info["payout"]), 0)) if col_info["payout"] else 0
        if not actual_combo or payout_100 <= 0:
            continue

        models = evaluate_toda_v4_models(
            s_info["racers"],
            s_info["weather"],
            str(row.get("風向", "無風")),
            parse_num(row.get("風速"), 2.0),
        )
        mode, bets = generate_v7_multihead_bets(models, s_info["odds3t"])
        if not bets:
            continue

        cost = sum(bets.values())
        ret = int((bets.get(actual_combo, 0) / 100) * payout_100)
        rows.append({
            "date": d_str,
            "rno": rno,
            "mode": mode,
            "actual": actual_combo,
            "payout": payout_100,
            "cost": cost,
            "ret": ret,
            "hit": 1 if ret > 0 else 0,
            "bets_str": ",".join(bets.keys()),
        })

    res_df = pd.DataFrame(rows)
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines = [
        "=== 戸田スタリオン v7.0（展開マルチヘッド・2/3/4コース＆インヒモ荒れ）検証レポート ===",
        f"実行日時: {now_str} | 総厳選購入レース: {len(res_df)} R（全 {res_df['date'].nunique()} 開催日）\n",
    ]

    if len(res_df) > 0:
        tc, tr, th = res_df["cost"].sum(), res_df["ret"].sum(), res_df["hit"].sum()
        roi = (tr / tc * 100) if tc > 0 else 0.0
        lines.append(
            f"【全期間トータル】的中 {th:2d}/{len(res_df)}R ({th/len(res_df)*100:4.1f}%) | 投資 {tc:7,d}円 -> 回収 {tr:7,d}円 | 収支 {tr - tc:+8,d}円 (回収率 {roi:5.1f}%)\n"
        )

        lines.append("--- 1. 戦術シナリオ別 成績内訳 ---")
        for m_name, grp in res_df.groupby("mode"):
            mc, mr, mh = grp["cost"].sum(), grp["ret"].sum(), grp["hit"].sum()
            m_roi = (mr / mc * 100) if mc > 0 else 0.0
            lines.append(
                f"  ・{m_name:16s} ({len(grp):3d}R): 的中 {mh:2d}R ({mh/len(grp)*100:4.1f}%) | 収支 {mr - mc:+8,d}円 (回収率 {m_roi:5.1f}%)"
            )

        # 直近開催日（最新5開催日）の検証結果
        recent_dates = sorted(res_df["date"].unique())[-5:]
        rec_sub = res_df[res_df["date"].isin(recent_dates)]
        rc, rr, rh = rec_sub["cost"].sum(), rec_sub["ret"].sum(), rec_sub["hit"].sum()
        r_roi = (rr / rc * 100) if rc > 0 else 0.0
        lines.append(f"\n--- 2. 直近5開催日 ({recent_dates[0]} ～ {recent_dates[-1]}) のパフォーマンス ---")
        lines.append(f"  購入 {len(rec_sub)}R | 的中 {rh}R ({rh/len(rec_sub)*100:.1f}%) | 投資 {rc:,}円 -> 回収 {rr:,}円 | 収支 {rr - rc:+,}円 (回収率 {r_roi:.1f}%)")
        for _, rr_row in rec_sub.iterrows():
            mark = f"㊗ 的中 (+{rr_row['ret']-rr_row['cost']:,}円)" if rr_row["hit"] else "× 不的中"
            lines.append(f"  ・{rr_row['date']} {rr_row['rno']:2d}R [{rr_row['mode']}] 結果 {rr_row['actual']} (配当 {rr_row['payout']:,}円) -> {mark} | 買い目: {rr_row['bets_str']}")

    report_text = "\n".join(lines)
    abs_out = os.path.abspath(output_txt)
    os.makedirs(os.path.dirname(abs_out), exist_ok=True)
    with open(abs_out, "w", encoding="utf-8") as f:
        f.write(report_text)
    print(f"\n[保存完了] {abs_out}\n")
    print(report_text)


if __name__ == "__main__":
    run_v7_backtest()
