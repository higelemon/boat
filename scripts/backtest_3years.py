import os
import glob
import json
from datetime import datetime, timedelta
import numpy as np
import pandas as pd

def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))

def calc_race_days(dates: pd.Series) -> pd.Series:
    """連続開催日をカウント（最大6日でキャップ）"""
    unique_dates = pd.Series(sorted(dates.unique()))
    dt = pd.to_datetime(unique_dates)
    is_new_series = (dt.diff().dt.days > 2).fillna(True)
    series_id = is_new_series.cumsum()
    day_num = (series_id.groupby(series_id).cumcount() % 6) + 1
    return dates.map(dict(zip(unique_dates, day_num)))

def load_syussou_map(data_dir: str = "data") -> dict:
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
                        "r4_tilt": float(racers[3].get("tilt", 0.0))
                    }
        except Exception:
            continue
    return mapping

def run_3year_backtest_v2(csv_dir="demetodadata", data_dir="data", output_txt="data/backtest_report.txt"):
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    if not all_csvs:
        raise FileNotFoundError(f"CSVが見つかりません: {csv_dir}/demetodadata_*.csv")

    df = pd.concat([pd.read_csv(f) for f in sorted(all_csvs[:4])], ignore_index=True)
    df["dt"] = pd.to_datetime(df["日付"])
    cutoff = datetime.now() - timedelta(days=365 * 3)
    df = df[df["dt"] >= cutoff].sort_values(["dt", "レース番号"]).reset_index(drop=True)

    # 最新の model_weights.json があれば読み込む
    weights_path = os.path.join(data_dir, "model_weights.json")
    if os.path.exists(weights_path):
        with open(weights_path, "r", encoding="utf-8") as f:
            model = json.load(f)
    else:
        model = {
            "intercept": -0.45,
            "weights": {"in_power": 0.42, "wall_strength": 0.38, "in_st": 0.25, "env": 0.45, "day": 0.35}
        }

    w = model["weights"]
    syussou_map = load_syussou_map(data_dir)
    df["race_day"] = calc_race_days(df["日付"])
    day_table = {1: 0.10, 2: -0.15, 3: -0.35, 4: 0.15, 5: 0.35, 6: 0.50}

    probs, actuals, has_json_flags = [], [], []

    for _, row in df.iterrows():
        d_str = str(row["日付"])
        rno = int(row["レース番号"])
        w_spd = float(row["風速"]) if pd.notna(row["風速"]) else 2.0
        w_dir = str(row["風向"]).strip()

        info = syussou_map.get((d_str, rno))
        if info:
            wins, sts = info["wins"], info["sts"]
            x1 = wins[0] - sum(wins[1:]) / 5.0
            x2 = ((wins[1] * 0.4 + wins[2] * 0.6) - 5.50) + (sts[3] - min(sts[1], sts[2])) * 10.0
            x3 = (0.16 - sts[0]) * 10.0
            delta = (0.25 if info["ex_rank"] == 1 else (-0.35 if info["ex_rank"] >= 5 else 0.0))
            if info["r4_tilt"] >= 0.5:
                delta -= 0.40
            has_json_flags.append(1)
        else:
            x1, x2, x3, delta = 0.0, 0.0, 0.0, 0.0
            has_json_flags.append(0)

        # v2風向・風速ロジック（南東・北・左横風減点、冬場加点廃止）
        w_score = 0.35 if w_spd <= 2.0 else (-0.90 if w_spd >= 5.0 else 0.0)
        if w_dir in ["無風", "西", "南西", "右横風"]:
            w_score += 0.35
        if w_dir in ["南東", "北", "左横風", "向かい風"]:
            w_score -= 0.30
        x4 = w_score

        # v2開催日目U字カーブ
        x5 = day_table.get(int(row["race_day"]), 0.0)

        z = (model["intercept"] + w["in_power"] * x1 + w["wall_strength"] * x2
             + w["in_st"] * x3 + w["env"] * x4 + w["day"] * x5 + delta)
        probs.append(sigmoid(z))
        actuals.append(1 if int(row["1着"]) == 1 else 0)

    df["pred_prob"] = probs
    df["actual_in"] = actuals
    df["has_json"] = has_json_flags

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

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines = [
        f"=== 戸田イン逃げ祭りモデル v2 3年間バックテスト検証レポート ===",
        f"実行日時: {now_str} | 使用切片(intercept): {model['intercept']}",
        f"検証期間: {daily['日付'].min()} ～ {daily['日付'].max()} (全 {len(daily)} 開催日 / {len(daily)*12} レース)",
        f"うち出走表JSON結合済み: {daily['json_avail'].sum()} 日",
        f"1日平均 予想イン逃げ本数: {daily['pred_wins'].mean():.2f} 本 / 実績平均: {daily['actual_wins'].mean():.2f} 本",
        f"1日あたりの平均絶対誤差 (MAE): {daily['abs_error'].mean():.2f} 本\n"
    ]

    for label, cond in [
        ("祭り濃厚判定 (予想6.5本以上)", daily["pred_wins"] >= 6.5),
        ("やや優勢判定 (予想5.3〜6.4本)", (daily["pred_wins"] >= 5.3) & (daily["pred_wins"] < 6.5)),
        ("荒れ警戒判定 (予想5.3本未満)", daily["pred_wins"] < 5.3)
    ]:
        sub = daily[cond]
        if len(sub) > 0:
            fest_rate = (sub["actual_wins"] >= 7).mean() * 100
            lines.append(f"・{label}: {len(sub)}日 | 実績平均 {sub['actual_wins'].mean():.2f}本 | 実際7本以上達成率 {fest_rate:.1f}%")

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

    report_text = "\n".join(lines)
    abs_output = os.path.abspath(output_txt)
    os.makedirs(os.path.dirname(abs_output), exist_ok=True)
    with open(abs_output, "w", encoding="utf-8") as f:
        f.write(report_text)
    print(f"\n[保存完了] {abs_output}\n")
    print(report_text)

if __name__ == "__main__":
    run_3year_backtest_v2()
