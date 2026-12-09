import os
import json
import numpy as np
import pandas as pd
from scipy.optimize import minimize

# ==========================================
# 1. 理論特徴量の計算（1レース単位）
# ==========================================
def extract_features(df: pd.DataFrame) -> np.ndarray:
    """
    人間が定義した理論パーツ（連続値スコア）を計算する
    """
    # x1: 1号艇の相対地力（1号艇勝率 - 他5艇の平均勝率）
    other_win_rate = (df['r2_win'] + df['r3_win'] + df['r4_win'] + df['r5_win'] + df['r6_win']) / 5.0
    x1_in_power = df['r1_win'] - other_win_rate

    # x2: 壁の強度スコア（級別ではなく勝率とSTを使用、戸田特性で3号艇比重0.6）
    wall_win_rate = (df['r2_win'] * 0.4 + df['r3_win'] * 0.6) - 5.50
    min_wall_st = np.minimum(df['r2_st'], df['r3_st'])
    # 4号艇(カド)より壁のSTが早ければプラス（STは小さいほど早い）
    st_advantage = (df['r4_st'] - min_wall_st) * 10.0  # 0.05秒差 -> 0.5pt換算
    x2_wall_strength = wall_win_rate + st_advantage

    # x3: 1号艇のスタート優位性（基準0.16との差）
    x3_in_st = (0.16 - df['r1_st']) * 10.0

    # x4: 気象・水面コンディションスコア（戸田の風向・風速・水温）
    # 微風(<=3m)または右横風をプラス、強い向かい風・追い風(>=5m)をマイナス
    wind_score = np.where(df['wind_speed'] <= 3, 0.5,
                 np.where(df['wind_speed'] >= 5, -1.0, 0.0))
    # 右横風補正（戸田のイン有利風）
    wind_score = np.where(df['wind_dir'].isin(['右横風', '北東', '東']), wind_score + 0.4, wind_score)
    # 低水温補正（15℃未満は出足が良くイン有利）
    temp_score = np.where(df['water_temp'] < 15.0, 0.3, 0.0)
    x4_env = wind_score + temp_score

    # x5: 節間の進行度（初日・2日目は調整途上でマイナス、4日目以降はプラス）
    x5_day = (df['race_day'] - 2.5) * 0.3

    return np.column_stack([x1_in_power, x2_wall_strength, x3_in_st, x4_env, x5_day])

# ==========================================
# 2. 過去データによる係数の統計的最適化
# ==========================================
def train_theoretical_model(csv_path: str, output_json: str = "data/model_weights.json"):
    # ※実際のdemetodadataのカラム名に合わせてマッピングしてください
    df = pd.read_csv(csv_path)
    
    # 正解ラベル: 1コース1着なら1、それ以外は0
    y = (df['rank1_course'] == 1).astype(int).values
    X = extract_features(df)
    X_bias = np.column_stack([np.ones(len(X)), X])

    # 損失関数（対数損失）
    def loss_func(weights):
        z = X_bias @ weights
        preds = np.clip(1 / (1 + np.exp(-z)), 1e-15, 1 - 1e-15)
        return -np.mean(y * np.log(preds) + (1 - y) * np.log(1 - preds))

    # 理論制約: 切片(w0)は自由、理論パーツ(w1~w5)は必ず0以上（理論の方向性を保護）
    bounds = [(None, None), (0.0, None), (0.0, None), (0.0, None), (0.0, None), (0.0, None)]
    init_weights = [-0.28, 0.40, 0.35, 0.25, 0.45, 0.20]  # 戸田基準43%(-0.28)からの初期値

    res = minimize(loss_func, init_weights, method='L-BFGS-B', bounds=bounds)
    w = res.x

    # モデルの保存（フロントエンド・APIで読み込み用）
    model_data = {
        "intercept": round(float(w[0]), 4),
        "weights": {
            "in_power": round(float(w[1]), 4),
            "wall_strength": round(float(w[2]), 4),
            "in_st": round(float(w[3]), 4),
            "env": round(float(w[4]), 4),
            "day": round(float(w[5]), 4)
        },
        "realtime_adjustments": {
            "exhibition_top1": 0.25,   # 展示タイム1位ならロジット加算
            "exhibition_worst": -0.35, # 展示タイム5-6位ならロジット減算
            "tilt_jump_kado": -0.40    # 4号艇チルト跳ね(+0.5以上)なら減算
        }
    }

    # 出力先フォルダ（data/）が存在しない場合は自動作成する
    os.makedirs(os.path.dirname(output_json), exist_ok=True)

    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(model_data, f, ensure_ascii=False, indent=2)
    print(f"最適化完了 ({output_json} に保存しました):", model_data)

# スクリプト直接実行時に動くようにコメントアウトを外す
if __name__ == "__main__":
    train_theoretical_model(
        csv_path="demetodadata/demetodadata_2025.csv",
        output_json="data/model_weights.json"
    )
