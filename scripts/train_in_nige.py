import os
import glob
import json
from datetime import datetime, timedelta
import numpy as np
import pandas as pd
from scipy.optimize import minimize

# ==========================================
# 0. 補助関数：ST変換・開催日目計算・出走表JSON結合
# ==========================================
def parse_st(series: pd.Series) -> pd.Series:
    """'.12' や 'F.02' などのST文字列を数値(秒)に変換する"""
    s = series.astype(str).str.strip()
    # F(フライング)やL(出遅れ)は遅れ/事故扱いとして数値化
    is_f = s.str.startswith('F')
    s_clean = s.str.replace('F', '', regex=False).str.replace('L', '', regex=False)
    vals = pd.to_numeric(s_clean, errors='coerce').fillna(0.16)
    return np.where(is_f, 0.25, vals)

def calc_race_days(dates: pd.Series) -> pd.Series:
    """日付の連続性から、その開催節の何日目か(1, 2, 3...)を自動算出する"""
    unique_dates = pd.Series(sorted(dates.unique()))
    dt = pd.to_datetime(unique_dates)
    # 前開催日との差が2日以内なら同じ節とみなす（順延1日も許容）
    is_new_series = (dt.diff().dt.days > 2).fillna(True)
    series_id = is_new_series.cumsum()
    day_num = series_id.groupby(series_id).cumcount() + 1
    date_to_day = dict(zip(unique_dates, day_num))
    return dates.map(date_to_day)

def try_merge_syussou_json(df: pd.DataFrame, data_dir: str = "data") -> pd.DataFrame:
    """data/toda_YYYYMMDD.json が存在すれば勝率データを結合する"""
    json_files = glob.glob(os.path.join(data_dir, "toda_*.json"))
    if not json_files:
        return df

    records = []
    for fp in json_files:
        try:
            with open(fp, "r", encoding="utf-8") as f:
                raw = json.load(f)
            # ファイル名から日付抽出 (toda_20250103.json -> 2025-01-03)
            fname = os.path.basename(fp)
            d_str = fname.replace("toda_", "").replace(".json", "")
            date_fmt = f"{d_str[:4]}-{d_str[4:6]}-{d_str[6:8]}"
            
            # JSON構造に応じてレースごとの勝率を取得（一般的な配列/辞書構造に対応）
            races = raw.get("races", raw) if isinstance(raw, dict) else raw
            if isinstance(races, list):
                for idx, r in enumerate(races):
                    rno = r.get("rno", r.get("race_no", idx + 1))
                    boats = r.get("boats", r.get("racers", []))
                    if len(boats) >= 6:
                        win_rates = [float(b.get("win_rate", b.get("win", 5.5))) for b in boats[:6]]
                        records.append({
                            "日付": date_fmt, "レース番号": int(rno),
                            "r1_win": win_rates[0], "r2_win": win_rates[1], "r3_win": win_rates[2],
                            "r4_win": win_rates[3], "r5_win": win_rates[4], "r6_win": win_rates[5]
                        })
        except Exception:
            continue

    if records:
        win_df = pd.DataFrame(records)
        df = pd.merge(df, win_df, on=["日付", "レース番号"], how="left")
    return df

# ==========================================
# 1. 理論特徴量の計算（実際のdemetodadata列名対応）
# ==========================================
def extract_features(df: pd.DataFrame) -> tuple[np.ndarray, bool]:
    """
    人間が定義した理論パーツ（連続値スコア）を計算する
    """
    has_win_rate = 'r1_win' in df.columns and df['r1_win'].notna().sum() > 50

    # STを数値化
    st1 = parse_st(df['1コースST'])
    st2 = parse_st(df['2コースST'])
    st3 = parse_st(df['3コースST'])
    st4 = parse_st(df['4コースST'])

    # x1: 1号艇の相対地力（勝率データがあれば勝率差、なければ基準0）
    if has_win_rate:
        r1 = df['r1_win'].fillna(5.5)
        other_avg = (df['r2_win'].fillna(5.5) + df['r3_win'].fillna(5.5) +
                     df['r4_win'].fillna(5.5) + df['r5_win'].fillna(5.5) + df['r6_win'].fillna(5.5)) / 5.0
        x1_in_power = r1 - other_avg
    else:
        x1_in_power = np.zeros(len(df))

    # x2: 壁の強度スコア（4コースのカド攻めに対する2・3コースのST対抗力 ＋ 勝率壁）
    min_wall_st = np.minimum(st2, st3)
    st_advantage = (st4 - min_wall_st) * 10.0  # カドより壁のSTが早ければプラス
    if has_win_rate:
        wall_win = (df['r2_win'].fillna(5.5) * 0.4 + df['r3_win'].fillna(5.5) * 0.6) - 5.50
        x2_wall_strength = wall_win + st_advantage
    else:
        x2_wall_strength = st_advantage

    # x3: 1号艇のスタート優位性（基準0.16との差）
    x3_in_st = (0.16 - st1) * 10.0

    # x4: 気象・水面コンディションスコア（戸田の風向・風速・冬場低水温期）
    wind_speed = pd.to_numeric(df['風速'], errors='coerce').fillna(2.0)
    wind_dir = df['風向'].astype(str).str.strip()

    # 微風(<=3m)はプラス、強風(>=5m)はマイナス
    wind_score = np.where(wind_speed <= 3.0, 0.5,
                 np.where(wind_speed >= 5.0, -1.0, 0.0))
    # 戸田のイン有利風（無風・東・北東）を加点、強い向かい風・追い風（南・南東・北西など）を減点
    wind_score = np.where(wind_dir.isin(['無風', '東', '北東']), wind_score + 0.4, wind_score)
    wind_score = np.where((wind_speed >= 4.0) & (wind_dir.isin(['南', '南東', '南西', '北', '北西'])),
                          wind_score - 0.5, wind_score)

    # 月から低水温期（12月〜3月）を判定して加点
    months = pd.to_datetime(df['日付']).dt.month
    temp_score = np.where(months.isin([12, 1, 2, 3]), 0.3, 0.0)
    x4_env = wind_score + temp_score

    # x5: 節間の進行度（初日・2日目はマイナス、4日目以降はプラス）
    race_days = calc_race_days(df['日付'])
    x5_day = (race_days - 2.5) * 0.3

    return np.column_stack([x1_in_power, x2_wall_strength, x3_in_st, x4_env, x5_day]), has_win_rate

# ==========================================
# 2. 過去データによる係数の統計的最適化（直近2年分を自動抽出）
# ==========================================
def train_theoretical_model(
    csv_dir: str = "demetodadata",
    output_json: str = "data/model_weights.json",
    years: int = 2
):
    # 1. フォルダ内の全CSVファイルを取得し、新しい順（ファイル名降順）に並べる
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    if not all_csvs:
        raise FileNotFoundError(f"CSVファイルが見つかりません: {csv_dir}/demetodadata_*.csv")

    # 2. 直近の年ファイルを対象にする（ローリング2年分を取るため最大 years + 1 ファイル読む）
    target_csvs = sorted(all_csvs[:years + 1])
    df_list = [pd.read_csv(f) for f in target_csvs]
    df = pd.concat(df_list, ignore_index=True)

    # 3. 実行日から「過去2年分（730日以内）」のデータだけに自動フィルタリング
    df['dt'] = pd.to_datetime(df['日付'])
    cutoff_date = datetime.now() - timedelta(days=365 * years)
    df = df[df['dt'] >= cutoff_date].copy()
    df = df.sort_values(['dt', 'レース番号']).reset_index(drop=True)

    print(f"対象ファイル: {[os.path.basename(f) for f in target_csvs]}")
    print(f"学習期間: {df['日付'].min()} ～ {df['日付'].max()} （計 {len(df)} レース）")

    # 出走表JSONがあれば勝率を結合
    df = try_merge_syussou_json(df)

    # 正解ラベル: '1着' 列が 1（1コース1着）なら 1、それ以外は 0
    y = (pd.to_numeric(df['1着'], errors='coerce') == 1).astype(int).values
    X, has_win_rate = extract_features(df)
    X_bias = np.column_stack([np.ones(len(X)), X])

    # 損失関数（対数損失）
    def loss_func(weights):
        z = X_bias @ weights
        preds = np.clip(1 / (1 + np.exp(-z)), 1e-15, 1 - 1e-15)
        return -np.mean(y * np.log(preds) + (1 - y) * np.log(1 - preds))

    # 理論制約: 切片(w0)は自由、理論パーツ(w1~w5)は必ず0以上
    bounds = [(None, None), (0.0, None), (0.0, None), (0.0, None), (0.0, None), (0.0, None)]
    init_weights = [-0.28, 0.40, 0.35, 0.25, 0.45, 0.20]

    res = minimize(loss_func, init_weights, method='L-BFGS-B', bounds=bounds)
    w = res.x

    w_in_power = round(float(w[1]), 4) if has_win_rate else 0.40

    model_data = {
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "period": f"{df['日付'].min()} ~ {df['日付'].max()}",
        "trained_races": int(len(df)),
        "actual_in_nige_rate": round(float(y.mean() * 100), 2),
        "intercept": round(float(w[0]), 4),
        "weights": {
            "in_power": w_in_power,
            "wall_strength": round(float(w[2]), 4),
            "in_st": round(float(w[3]), 4),
            "env": round(float(w[4]), 4),
            "day": round(float(w[5]), 4)
        },
        "realtime_adjustments": {
            "exhibition_top1": 0.25,
            "exhibition_worst": -0.35,
            "tilt_jump_kado": -0.40
        }
    }

    os.makedirs(os.path.dirname(output_json), exist_ok=True)
    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(model_data, f, ensure_ascii=False, indent=2)
    print(f"最適化完了 ({output_json} に保存しました):")
    print(json.dumps(model_data, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    train_theoretical_model()
