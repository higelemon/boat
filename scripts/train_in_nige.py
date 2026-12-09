import os
import glob
import json
from datetime import datetime, timedelta
import numpy as np
import pandas as pd
from scipy.optimize import minimize

def calc_race_days(dates: pd.Series) -> pd.Series:
    unique_dates = pd.Series(sorted(dates.unique()))
    dt = pd.to_datetime(unique_dates)
    is_new_series = (dt.diff().dt.days > 2).fillna(True)
    series_id = is_new_series.cumsum()
    day_num = (series_id.groupby(series_id).cumcount() % 6) + 1
    return dates.map(dict(zip(unique_dates, day_num)))

def try_merge_syussou_json_v4(df: pd.DataFrame, data_dir: str = "data") -> pd.DataFrame:
    json_files = glob.glob(os.path.join(data_dir, "toda_*.json"))
    if not json_files:
        return df

    records = []
    for fp in json_files:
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
                    eff_wins = []
                    for b in racers[:6]:
                        nat = float(b.get("natWinRate", 5.5))
                        loc = float(b.get("locWinRate", 0.0))
                        eff_wins.append(nat * 0.6 + loc * 0.4 if loc > 0.5 else nat)
                    sts = [float(b.get("avgST", 0.16)) for b in racers[:6]]
                    motors = [float(b.get("motor2Rate", 33.0)) for b in racers[:6]]
                    r1 = racers[0]
                    s_ranks = r1.get("seriesRanks", [])
                    series_avg = float(np.mean(s_ranks)) if len(s_ranks) > 0 else 3.5

                    records.append({
                        "日付": date_fmt,
                        "レース番号": int(rno_str),
                        "r1_win": eff_wins[0], "r2_win": eff_wins[1], "r3_win": eff_wins[2],
                        "r4_win": eff_wins[3], "r5_win": eff_wins[4], "r6_win": eff_wins[5],
                        "r1_avg_st": sts[0], "r2_avg_st": sts[1], "r3_avg_st": sts[2], "r4_avg_st": sts[3],
                        "r1_motor": motors[0], "r4_motor": motors[3],
                        "r1_series_avg": series_avg,
                        "r1_has_parts": 1.0 if len(r1.get("partsChanged", [])) > 0 else 0.0
                    })
        except Exception:
            continue

    if records:
        df = pd.merge(df, pd.DataFrame(records), on=["日付", "レース番号"], how="left")
    return df

def extract_features_v4(df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray, bool]:
    has_syussou = "r1_win" in df.columns and df["r1_win"].notna().sum() > 50

    if has_syussou:
        r1 = df["r1_win"].fillna(5.5)
        other_avg = (
            df["r2_win"].fillna(5.5) + df["r3_win"].fillna(5.5) +
            df["r4_win"].fillna(5.5) + df["r5_win"].fillna(5.5) + df["r6_win"].fillna(5.5)
        ) / 5.0
        x1_in_power = r1 - other_avg

        wall_win = (df["r2_win"].fillna(5.5) * 0.4 + df["r3_win"].fillna(5.5) * 0.6) - 5.50
        min_wall_st = np.minimum(df["r2_avg_st"].fillna(0.16), df["r3_avg_st"].fillna(0.16))
        st_adv = (df["r4_avg_st"].fillna(0.16) - min_wall_st) * 10.0
        x2_wall = wall_win + st_adv

        x3_in_st = (0.16 - df["r1_avg_st"].fillna(0.16)) * 10.0

        m1 = df["r1_motor"].fillna(35.0)
        m4 = df["r4_motor"].fillna(35.0)
        x6_motor = ((m1 - 35.0) - np.maximum(0.0, m4 - 40.0)) / 15.0

        s_avg = df["r1_series_avg"].fillna(3.5)
        h_parts = df["r1_has_parts"].fillna(0.0)
        x7_form = (3.5 - s_avg) * 0.5 - (0.5 * h_parts)
    else:
        n = len(df)
        x1_in_power, x2_wall, x3_in_st, x6_motor, x7_form = [np.zeros(n) for _ in range(5)]

    wind_speed = pd.to_numeric(df["風速"], errors="coerce").fillna(2.0)
    wind_dir = df["風向"].astype(str).str.strip()

    wind_score = np.where(wind_speed <= 2.0, 0.35,
                 np.where(wind_speed >= 5.0, -0.85, 0.0))
    wind_score = np.where(wind_dir.isin(["無風", "西", "南西", "右横風"]), wind_score + 0.35, wind_score)
    wind_score = np.where(wind_dir.isin(["南", "北西"]) & (wind_speed <= 4.0), wind_score + 0.10, wind_score)
    wind_score = np.where(wind_dir.isin(["南東", "北", "左横風", "向かい風"]), wind_score - 0.25, wind_score)
    x4_env = wind_score

    race_days = calc_race_days(df["日付"])
    day_map = {1: 0.15, 2: -0.10, 3: -0.35, 4: 0.15, 5: 0.35, 6: 0.75}
    x5_day = race_days.map(day_map).fillna(0.0).values

    st_cols = [f"{i}コースST" for i in range(1, 7)]
    has_f = df[st_cols].apply(lambda r: any(str(val).strip().startswith("F") for val in r), axis=1)
    prior_f = df.assign(has_f=has_f).groupby("日付")["has_f"].cumsum() - has_f.astype(int)
    f_offset = np.where(prior_f > 0, -np.minimum(0.45, prior_f * 0.22), 0.0)

    X = np.column_stack([x1_in_power, x2_wall, x3_in_st, x4_env, x5_day, x6_motor, x7_form])
    return X, f_offset, has_syussou

def train_theoretical_model_v4(
    csv_dir: str = "demetodadata",
    output_json: str = "data/model_weights.json",
    years: int = 3
):
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    if not all_csvs:
        raise FileNotFoundError(f"CSVファイルが見つかりません: {csv_dir}/demetodadata_*.csv")

    target_csvs = sorted(all_csvs[:years + 1])
    df = pd.concat([pd.read_csv(f) for f in target_csvs], ignore_index=True)

    df["dt"] = pd.to_datetime(df["日付"])
    cutoff_date = datetime.now() - timedelta(days=365 * years)
    df = df[df["dt"] >= cutoff_date].sort_values(["dt", "レース番号"]).reset_index(drop=True)
    df = try_merge_syussou_json_v4(df)

    y = (pd.to_numeric(df["1着"], errors="coerce") == 1).astype(int).values
    X, f_offset, has_syussou = extract_features_v4(df)
    X_bias = np.column_stack([np.ones(len(X)), X])

    def loss_func(weights):
        z = X_bias @ weights + f_offset
        preds = np.clip(1.0 / (1.0 + np.exp(-z)), 1e-15, 1.0 - 1e-15)
        return -np.mean(y * np.log(preds) + (1 - y) * np.log(1 - preds))

    bounds = [
        (None, None),
        (0.10, 1.5), (0.10, 1.5), (0.05, 1.5),
        (0.10, 1.5), (0.10, 1.5), (0.05, 1.0), (0.05, 1.0)
    ]
    init_weights = [-0.42, 0.44, 0.38, 0.25, 0.45, 0.35, 0.20, 0.18]

    res = minimize(loss_func, init_weights, method="L-BFGS-B", bounds=bounds)
    w = res.x

    json_days = int(df.loc[df["r1_win"].notna(), "日付"].nunique()) if "r1_win" in df.columns else 0
    use_trained_syussou = has_syussou and json_days >= 100

    model_data = {
        "version": "v4_calibrated",
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "period": f"{df['日付'].min()} ~ {df['日付'].max()}",
        "trained_races": int(len(df)),
        "syussou_json_days": json_days,
        "actual_in_nige_rate": round(float(y.mean() * 100), 2),
        "intercept": round(float(w[0]), 4),
        "weights": {
            "in_power": round(float(w[1]), 4) if use_trained_syussou else 0.44,
            "wall_strength": round(float(w[2]), 4) if use_trained_syussou else 0.38,
            "in_st": round(float(w[3]), 4) if use_trained_syussou else 0.25,
            "env": round(float(w[4]), 4),
            "day": round(float(w[5]), 4),
            "motor": round(float(w[6]), 4) if use_trained_syussou else 0.20,
            "series_form": round(float(w[7]), 4) if use_trained_syussou else 0.18
        },
        "adj": {
            "top1": 0.25,
            "worst": -0.35,
            "tilt": -0.40
        }
    }

    os.makedirs(os.path.dirname(output_json), exist_ok=True)
    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(model_data, f, ensure_ascii=False, indent=2)
    print(f"v4モデル最適化完了 ({output_json} に保存しました):")
    print(json.dumps(model_data, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    train_theoretical_model_v4()
