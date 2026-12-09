import os
import glob
import json
from datetime import datetime, timedelta
import numpy as np
import pandas as pd

def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-z))

def calc_race_days(dates: pd.Series) -> pd.Series:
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
                        "motors": [float(b.get("motor2Rate", 33.0)) for b in racers[:6]],
                        "ex_rank": ex_rank,
                        "r4_tilt": float(racers[3].get("tilt", 0.0))
                    }
        except Exception:
            continue
    return mapping

def run_3year_backtest_v3(csv_dir="demetodadata", data_dir="data", output_txt="data/backtest_report.txt"):
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    if not all_csvs:
        raise FileNotFoundError(f"CSVが見つかりません: {csv_dir}/demetodadata_*.csv")

    df = pd.concat([pd.read_csv(f) for f in sorted(all_csvs[:4])], ignore_index=True)
    df["dt"] = pd.to_datetime(df["日付"])
    cutoff = datetime.now() - timedelta(days=365 * 3)
    df = df[df["dt"] >= cutoff].sort_values(["dt", "レース番号"]).reset_index(drop=True)

    # v2.1 補正済み係数
    model = {
        "intercept": -0.39,
        "weights": {"in_power": 0.42, "wall_strength": 0.38, "in_st": 0.25, "env": 0.45, "day": 0.35, "motor": 0.20}
    }

    w = model["weights"]
    syussou_map = load_syussou_map(data_dir)
    df["race_day"] = calc_race_days(df["日付"])
    day_table = {1: 0.15, 2: -0.10, 3: -0.35, 4: 0.15, 5: 0.35, 6: 0.75}

    # 当日内のフライング(F)発生累積フラグを計算
    st_cols = [f"{i}コースST" for i in range(1, 7)]
    df["has_f"] = df[st_cols].astype(str).apply(lambda r: any(val.strip().startswith("F") for val in r), axis=1)
    df["prior_f_count"] = df.groupby("日付")["has_f"].cumsum() - df["has_f"].astype(int)

    probs, actuals, has_json_flags = [], [], []

    for _, row in df.iterrows():
        d_str = str(row["日付"])
        rno = int(row["レース番号"])
        w_spd = float(row["風速"]) if pd.notna(row["風速"]) else 2.0
        w_dir = str(row["風向"]).strip()
        prior_f = int(row["prior_f_count"])

        info = syussou_map.get((d_str, rno))
        if info:
            wins, sts, motors = info["wins"], info["sts"], info["motors"]
            x1 = wins[0] - sum(wins[1:]) / 5.0
            x2 = ((wins[1] * 0.4 + wins[2] * 0.6) - 5.50) + (sts[3] - min(sts[1], sts[2])) * 10.0
            x3 = (0.16 - sts[0]) * 10.0
            # 新理論 x6: モーター機力スコア（1号艇モーターと4号艇カドモーターの差）
            x6_motor = ((motors[0] - 35.0) - max(0.0, motors[3] - 40.0)) / 15.0
            delta = (0.25 if info["ex_rank"] == 1 else (-0.35 if info["ex_rank"] >= 5 else 0.0))
            if info["r4_tilt"] >= 0.5:
                delta -= 0.40
            has_json_flags.append(1)
        else:
            x1, x2, x3, x6_motor, delta = 0.0, 0.0, 0.0, 0.0, 0.0
            has_json_flags.append(0)

        # 新理論: 前半レースでF発生済みの場合、以降のレースのイン慎重化ペナルティ
        if prior_f > 0:
            delta -= min(0.30, prior_f * 0.15)

        # v2.1 風向・風速ロジック
        w_score = 0.35 if w_spd <= 2.0 else (-0.85 if w_spd >= 5.0 else 0.0)
        if w_dir in ["無風", "西", "南西", "右横風"]:
            w_score += 0.35
        if w_dir in ["南", "北西"] and w_spd <= 4.0:
            w_score += 0.10
        if w_dir in ["南東", "北", "左横風", "向かい風"]:
            w_score -= 0.25
        x4 = w_score

        # v2.1 開催日目U字カーブ
        x5 = day_table.get(int(row["race_day"]), 0.0)

        z = (model["intercept"] + w["in_power"] * x1 + w["wall_strength"] * x2
             + w["in_st"] * x3 + w["env"] * x4 + w["day"] * x5 + w["motor"] * x6_motor + delta)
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
        json_avail=("has_json", "max"),
        f_total=("has_f", "sum")
    ).reset_index()

    daily = daily[daily["races"] == 12].copy()
    daily["error"] = daily["actual_wins"] - daily["pred_wins"]
    daily["abs_error"] = daily["error"].abs()

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines = [
        f"=== 戸田イン逃げ祭りモデル v3（3回目バックテスト検証レポート） ===",
        f"実行日時: {now_str} | 使用切片(intercept): {model['intercept']}",
        f"検証期間: {daily['日付'].min()} ～ {daily['日付'].max()} (全 {len(daily)} 開催日 / {len(daily)*12} レース)",
        f"うち出走表JSON結合済み: {daily['json_avail'].sum()} 日",
        f"1日平均 予想イン逃げ本数: {daily['pred_wins'].mean():.2f} 本 / 実績平均: {daily['actual_wins'].mean():.2f} 本",
        f"1日あたりの平均絶対誤差 (MAE): {daily['abs_error'].mean():.2f} 本\n"
    ]

    for label, cond in [
        ("祭り濃厚判定 (予想6.3本以上)", daily["pred_wins"] >= 6.3),
        ("やや優勢判定 (予想5.2〜6.2本)", (daily["pred_wins"] >= 5.2) & (daily["pred_wins"] < 6.3)),
        ("荒れ警戒判定 (予想5.2本未満)", daily["pred_wins"] < 5.2)
    ]:
        sub = daily[cond]
        if len(sub) > 0:
            fest_rate = (sub["actual_wins"] >= 7).mean() * 100
            lines.append(f"・{label}: {len(sub)}日 | 実績平均 {sub['actual_wins'].mean():.2f}本 | 実際7本以上達成率 {fest_rate:.1f}%")

    # 出走表JSONあり（フルスペック予測日）だけの精度検証
    json_days = daily[daily["json_avail"] == 1]
    if len(json_days) > 0:
        lines.append(f"\n--- 出走表JSON結合済み {len(json_days)}日間のフルスペック精度 ---")
        lines.append(f"  予想平均: {json_days['pred_wins'].mean():.2f}本 / 実績平均: {json_days['actual_wins'].mean():.2f}本 / MAE: {json_days['abs_error'].mean():.2f}本")
        for label, cond in [
            ("祭り濃厚 (予想6.3本以上)", json_days["pred_wins"] >= 6.3),
            ("やや優勢 (予想5.2〜6.2本)", (json_days["pred_wins"] >= 5.2) & (json_days["pred_wins"] < 6.3)),
            ("荒れ警戒 (予想5.2本未満)", json_days["pred_wins"] < 5.2)
        ]:
            sub = json_days[cond]
            if len(sub) > 0:
                lines.append(f"  ・{label}: {len(sub)}日 | 実績平均 {sub['actual_wins'].mean():.2f}本 | 7本以上達成率 {(sub['actual_wins'] >= 7).mean()*100:.1f}%")

    # F発生日のイン逃げ推移検証
    lines.append("\n--- 当日F（フライング）発生有無によるイン逃げ本数の違い ---")
    for has_f_day, grp in daily.groupby(daily["f_total"] > 0):
        tag = "F発生あり日" if has_f_day else "F発生なし日"
        lines.append(f"  {tag} ({len(grp):3d}日): 予想 {grp['pred_wins'].mean():.2f}本 -> 実績 {grp['actual_wins'].mean():.2f}本 (ズレ {grp['error'].mean():+.2f}本)")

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
    run_3year_backtest_v3()
