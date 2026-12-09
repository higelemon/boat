import os
import glob
import json
from datetime import datetime, timedelta
import numpy as np
import pandas as pd

# ==========================================
# HTML側と完全に同一の理論スコア計算ロジック
# ==========================================
def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))

def estimate_water_temp(month: int) -> float:
    table = {1: 8, 2: 8, 3: 11, 4: 15, 5: 19, 6: 23, 7: 27, 8: 29, 9: 26, 10: 21, 11: 15, 12: 10}
    return float(table.get(month, 18))

def calc_race_days(dates: pd.Series) -> pd.Series:
    unique_dates = pd.Series(sorted(dates.unique()))
    dt = pd.to_datetime(unique_dates)
    is_new_series = (dt.diff().dt.days > 2).fillna(True)
    series_id = is_new_series.cumsum()
    day_num = series_id.groupby(series_id).cumcount() + 1
    return dates.map(dict(zip(unique_dates, day_num)))

def load_syussou_map(data_dir: str = "data") -> dict:
    """data/toda_YYYYMMDD.json があれば選手勝率・平均ST・展示順位を読み込む"""
    mapping = {}
    for fp in glob.glob(os.path.join(data_dir, "toda_*.json")):
        try:
            with open(fp, "r", encoding="utf-8") as f:
                raw = json.load(f)
            d_str = str(raw.get("date", ""))
            if len(d_str) != 8:
                continue
            date_fmt = f"{d_str[:4]}-{d_str[4:6]}-{d_str[6:8]}"
            for rno_str, r_data in raw.get("races", {}).items():
                racers = sorted(r_data.get("racers", []), key=lambda x: int(x.get("boat", 9)))
                if len(racers) >= 6:
                    ex_times = sorted([b["exhibitionTime"] for b in racers if b.get("exhibitionTime", 0) > 0])
                    r1_ex = racers[0].get("exhibitionTime", 0)
                    ex_rank = (ex_times.index(r1_ex) + 1) if (len(ex_times) == 6 and r1_ex > 0) else 0
                    mapping[(date_fmt, int(rno_str))] = {
                        "wins": [float(b.get("natWinRate", 5.5)) for b in racers[:6]],
                        "sts": [float(b.get("avgST", 0.16)) for b in racers[:6]],
                        "ex_rank": ex_rank,
                        "r4_tilt": float(racers[3].get("tilt", 0.0)),
                        "r1_name": racers[0].get("name", "").replace("  ", " ")
                    }
        except Exception:
            continue
    return mapping

def run_3year_backtest(csv_dir="demetodadata", data_dir="data", output_txt="data/backtest_report.txt"):
    # 1. 直近3年分のCSVを読み込み
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    df = pd.concat([pd.read_csv(f) for f in sorted(all_csvs[:4])], ignore_index=True)
    df["dt"] = pd.to_datetime(df["日付"])
    cutoff = datetime.now() - timedelta(days=365 * 3)
    df = df[df["dt"] >= cutoff].sort_values(["dt", "レース番号"]).reset_index(drop=True)

    # 現在の係数（model_weights.json があれば使用、なければHTMLデフォルト）
    weights_path = os.path.join(data_dir, "model_weights.json")
    if os.path.exists(weights_path):
        with open(weights_path, "r", encoding="utf-8") as f:
            model = json.load(f)
    else:
        model = {
            "intercept": -0.28,
            "weights": {"in_power": 0.42, "wall_strength": 0.38, "in_st": 0.25, "env": 0.45, "day": 0.18}
        }

    w = model["weights"]
    syussou_map = load_syussou_map(data_dir)
    df["race_day"] = calc_race_days(df["日付"])

    # 2. 全レースの理論確率を算出
    probs = []
    actuals = []
    has_json_flags = []

    for _, row in df.iterrows():
        d_str = str(row["日付"])
        rno = int(row["レース番号"])
        month = int(d_str.split("-")[1])
        w_temp = estimate_water_temp(month)
        w_spd = float(row["風速"]) if pd.notna(row["風速"]) else 2.0
        w_dir = str(row["風向"]).strip()

        info = syussou_map.get((d_str, rno))
        if info:
            wins = info["wins"]
            sts = info["sts"]
            x1 = wins[0] - sum(wins[1:]) / 5.0
            x2 = ((wins[1] * 0.4 + wins[2] * 0.6) - 5.50) + (sts[3] - min(sts[1], sts[2])) * 10.0
            x3 = (0.16 - sts[0]) * 10.0
            delta = (0.25 if info["ex_rank"] == 1 else (-0.35 if info["ex_rank"] >= 5 else 0.0))
            if info["r4_tilt"] >= 0.5:
                delta -= 0.40
            has_json_flags.append(1)
        else:
            # 出走表JSONがない過去日は平均値ベース＋ST実績で評価
            x1 = 0.0
            x2 = 0.0
            x3 = 0.0
            delta = 0.0
            has_json_flags.append(0)

        w_score = 0.5 if w_spd <= 3 else (-1.0 if w_spd >= 5 else 0.0)
        if w_dir in ["無風", "右横風", "南", "南東"]:
            w_score += 0.4
        if w_dir in ["左横風", "向かい風", "北", "北西", "東"] and w_spd >= 3:
            w_score -= 0.4
        x4 = w_score + (0.3 if w_temp < 15 else 0.0)
        x5 = (float(row["race_day"]) - 2.5) * 0.3

        z = (model["intercept"] + w["in_power"] * x1 + w["wall_strength"] * x2
             + w["in_st"] * x3 + w["env"] * x4 + w["day"] * x5 + delta)
        probs.append(sigmoid(z))
        actuals.append(1 if int(row["1着"]) == 1 else 0)

    df["pred_prob"] = probs
    df["actual_in"] = actuals
    df["has_json"] = has_json_flags

    # 3. 1日（12R）単位での集計と誤差分析
    daily = df.groupby("日付").agg(
        races=("レース番号", "count"),
        pred_wins=("pred_prob", "sum"),
        actual_wins=("actual_in", "sum"),
        avg_wind=("風速", "mean"),
        main_wind=("風向", lambda s: s.mode()[0] if len(s) else ""),
        race_day=("race_day", "first"),
        json_avail=("has_json", "max")
    ).reset_index()

    daily = daily[daily["races"] == 12].copy()
    daily["error"] = daily["actual_wins"] - daily["pred_wins"]
    daily["abs_error"] = daily["error"].abs()
    daily["month"] = pd.to_datetime(daily["日付"]).dt.month

    # レポート文字列生成
    lines = []
    lines.append(f"=== 戸田イン逃げ祭りモデル 3年間バックテスト検証レポート ===")
    lines.append(f"検証期間: {daily['日付'].min()} ～ {daily['日付'].max()} (全 {len(daily)} 開催日 / {len(daily)*12} レース)")
    lines.append(f"うち出走表JSON結合済み: {daily['json_avail'].sum()} 日")
    lines.append(f"1日平均 予想イン逃げ本数: {daily['pred_wins'].mean():.2f} 本 / 実績平均: {daily['actual_wins'].mean():.2f} 本")
    lines.append(f"1日あたりの平均絶対誤差 (MAE): {daily['abs_error'].mean():.2f} 本\n")

    # 判定ゾーン別の的中実績
    for label, cond in [
        ("祭り濃厚判定 (予想7.0本以上)", daily["pred_wins"] >= 7.0),
        ("やや優勢判定 (予想5.5〜6.9本)", (daily["pred_wins"] >= 5.5) & (daily["pred_wins"] < 7.0)),
        ("荒れ警戒判定 (予想5.5本未満)", daily["pred_wins"] < 5.5)
    ]:
        sub = daily[cond]
        if len(sub) > 0:
            fest_rate = (sub["actual_wins"] >= 7).mean() * 100
            lines.append(f"・{label}: {len(sub)}日 | 実績平均 {sub['actual_wins'].mean():.2f}本 | 実際7本以上達成率 {fest_rate:.1f}%")

    # 季節別・風向別のバイアス（理論と現実のズレ）
    lines.append("\n--- 季節別バイアス (実績 - 予想) ---")
    for m, grp in daily.groupby("month"):
        lines.append(f"  {m:2d}月 ({len(grp):2d}日): 予想 {grp['pred_wins'].mean():.2f}本 -> 実績 {grp['actual_wins'].mean():.2f}本 (ズレ {grp['error'].mean():+.2f}本)")

    lines.append("\n--- 風向別バイアス (実績 - 予想) ---")
    for wd, grp in daily.groupby("main_wind"):
        if len(grp) >= 5:
            lines.append(f"  {wd:4s} ({len(grp):3d}日): 予想 {grp['pred_wins'].mean():.2f}本 -> 実績 {grp['actual_wins'].mean():.2f}本 (ズレ {grp['error'].mean():+.2f}本)")

    lines.append("\n--- 開催日目別バイアス (実績 - 予想) ---")
    for rd, grp in daily.groupby("race_day"):
        lines.append(f"  {int(rd)}日目 ({len(grp):2d}日): 予想 {grp['pred_wins'].mean():.2f}本 -> 実績 {grp['actual_wins'].mean():.2f}本 (ズレ {grp['error'].mean():+.2f}本)")

    # 大きく外れたワースト10日（過大評価5日・過小評価5日）
    lines.append("\n--- ワースト乖離日（予想よりインが飛んだ日 TOP5） ---")
    for _, r in daily.sort_values("error").head(5).iterrows():
        lines.append(f"  {r['日付']} ({int(r['race_day'])}日目 / {r['main_wind']} {r['avg_wind']:.1f}m): 予想 {r['pred_wins']:.1f}本 vs 実績 {int(r['actual_wins'])}本 (差 {r['error']:+.1f})")

    lines.append("\n--- ワースト乖離日（予想よりインが逃げた日 TOP5） ---")
    for _, r in daily.sort_values("error", ascending=False).head(5).iterrows():
        lines.append(f"  {r['日付']} ({int(r['race_day'])}日目 / {r['main_wind']} {r['avg_wind']:.1f}m): 予想 {r['pred_wins']:.1f}本 vs 実績 {int(r['actual_wins'])}本 (差 {r['error']:+.1f})")

    report_text = "\n".join(lines)
    os.makedirs(os.path.dirname(output_txt), exist_ok=True)
    with open(output_txt, "w", encoding="utf-8") as f:
        f.write(report_text)
    print(report_text)

if __name__ == "__main__":
    run_3year_backtest()
