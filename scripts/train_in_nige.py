import os
import glob
import json
from datetime import datetime, timedelta
import numpy as np
import pandas as pd
from scipy.optimize import minimize

def parse_st(series: pd.Series) -> pd.Series:
    s = series.astype(str).str.strip()
    is_f = s.str.startswith('F')
    s_clean = s.str.replace('F', '', regex=False).str.replace('L', '', regex=False)
    vals = pd.to_numeric(s_clean, errors='coerce').fillna(0.16)
    return np.where(is_f, 0.25, vals)

def calc_race_days(dates: pd.Series) -> pd.Series:
    """連続開催日をカウント（最大6日でキャップし、別節の連続開催による7日目以上を防止）"""
    unique_dates = pd.Series(sorted(dates.unique()))
    dt = pd.to_datetime(unique_dates)
    is_new_series = (dt.diff().dt.days > 2).fillna(True)
    series_id = is_new_series.cumsum()
    day_num = (series_id.groupby(series_id).cumcount() % 6) + 1
    return dates.map(dict(zip(unique_dates, day_num)))

def try_merge_syussou_json(df: pd.DataFrame, data_dir: str = "data") -> pd.DataFrame:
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
                    win_rates = [float(b.get("natWinRate", 5.5)) for b in racers[:6]]
                    sts = [float(b.get("avgST", 0.16)) for b in racers[:6]]
                    records.append({
                        "日付": date_fmt, "レース番号": int(rno_str),
                        "r1_win": win_rates[0], "r2_win": win_rates[1], "r3_win": win_rates[2],
                        "r4_win": win_rates[3], "r5_win": win_rates[4], "r6_win": win_rates[5],
                        "r1_avg_st": sts[0], "r2_avg_st": sts[1], "r3_avg_st": sts[2], "r4_avg_st": sts[3]
                    })
        except Exception:
            continue
    if records:
        df = pd.merge(df, pd.DataFrame(records), on=["日付", "レース番号"], how="left")
    return df

def extract_features_v2(df: pd.DataFrame) -> tuple[np.ndarray, bool]:
    """
    バックテスト検証結果を反映した「補正版理論特徴量 v2」
    """
    has_win_rate = 'r1_win' in df.columns and df['r1_win'].notna().sum() > 50

    # x1: 1号艇相対地力
    if has_win_rate:
        r1 = df['r1_win'].fillna(5.5)
        other_avg = (df['r2_win'].fillna(5.5) + df['r3_win'].fillna(5.5) +
                     df['r4_win'].fillna(5.5) + df['r5_win'].fillna(5.5) + df['r6_win'].fillna(5.5)) / 5.0
        x1_in_power = r1 - other_avg
        
        # x2: 壁強度（勝率＋平均ST）
        wall_win = (df['r2_win'].fillna(5.5) * 0.4 + df['r3_win'].fillna(5.5) * 0.6) - 5.50
        min_wall_st = np.minimum(df['r2_avg_st'].fillna(0.16), df['r3_avg_st'].fillna(0.16))
        st_adv = (df['r4_avg_st'].fillna(0.16) - min_wall_st) * 10.0
        x2_wall = wall_win + st_adv
        
        # x3: 1号艇ST優位性
        x3_in_st = (0.16 - df['r1_avg_st'].fillna(0.16)) * 10.0
    else:
        x1_in_power = np.zeros(len(df))
        x2_wall = np.zeros(len(df))
        x3_in_st = np.zeros(len(df))

    # x4: 風向・風速スコア（3年検証結果に基づき「南東」を減点側へ修正、冬場加点は廃止）
    wind_speed = pd.to_numeric(df['風速'], errors='coerce').fillna(2.0)
    wind_dir = df['風向'].astype(str).str.strip()

    wind_score = np.where(wind_speed <= 2.0, 0.35,
                 np.where(wind_speed >= 5.0, -0.90, 0.0))
    # 戸田でインが逃げやすい風向（無風・西・南西・右横風）
    wind_score = np.where(wind_dir.isin(['無風', '西', '南西', '右横風']), wind_score + 0.35, wind_score)
    # 戸田でインが飛びやすい風向（南東・北・北西・東・左横風・向かい風）
    wind_score = np.where(wind_dir.isin(['南東', '北', '左横風', '向かい風']), wind_score - 0.30, wind_score)
    x4_env = wind_score

    # x5: 開催日目U字カーブスコア（3日目が底、4〜6日目の準優・最終日で上昇）
    race_days = calc_race_days(df['日付'])
    day_map = {1: 0.10, 2: -0.15, 3: -0.35, 4: 0.15, 5: 0.35, 6: 0.50}
    x5_day = race_days.map(day_map).fillna(0.0).values

    return np.column_stack([x1_in_power, x2_wall, x3_in_st, x4_env, x5_day]), has_win_rate

def train_theoretical_model_v2(csv_dir="demetodadata", output_json="data/model_weights.json", years=3):
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    df = pd.concat([pd.read_csv(f) for f in sorted(all_csvs[:years + 1])], ignore_index=True)
    df['dt'] = pd.to_datetime(df['日付'])
    df = df[df['dt'] >= (datetime.now() - timedelta(days=365 * years))].sort_values(['dt', 'レース番号']).reset_index(drop=True)
    df = try_merge_syussou_json(df)

    y = (pd.to_numeric(df['1着'], errors='coerce') == 1).astype(int).values
    X, has_win_rate = extract_features_v2(df)
    X_bias = np.column_stack([np.ones(len(X)), X])

    def loss_func(weights):
        z = X_bias @ weights
        preds = np.clip(1 / (1 + np.exp(-z)), 1e-15, 1 - 1e-15)
        return -np.mean(y * np.log(preds) + (1 - y) * np.log(1 - preds))

    bounds = [(None, None), (0.0, None), (0.0, None), (0.0, None), (0.0, None), (0.0, None)]
    init_weights = [-0.45, 0.42, 0.38, 0.25, 0.45, 0.35]

    res = minimize(loss_func, init_weights, method='L-BFGS-B', bounds=bounds)
    w = res.x

    model_data = {
        "version": "v2_calibrated",
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "trained_races": int(len(df)),
        "actual_in_nige_rate": round(float(y.mean() * 100), 2),
        "intercept": round(float(w[0]), 4),
        "weights": {
            "in_power": round(float(w[1]), 4) if has_win_rate else 0.42,
            "wall_strength": round(float(w[2]), 4) if has_win_rate else 0.38,
            "in_st": round(float(w[3]), 4) if has_win_rate else 0.25,
            "env": round(float(w[4]), 4),
            "day": round(float(w[5]), 4)
        },
        "adj": { "top1": 0.25, "worst": -0.35, "tilt": -0.40 }
    }

    os.makedirs(os.path.dirname(output_json), exist_ok=True)
    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(model_data, f, ensure_ascii=False, indent=2)
    print("v2モデル最適化完了:", json.dumps(model_data, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    train_theoretical_model_v2()
