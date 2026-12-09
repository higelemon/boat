import os
import glob
import json
from datetime import datetime, timedelta
import numpy as np
import pandas as pd
from scipy.optimize import minimize

# 既存のv4特徴量抽出ロジックを流用
from scripts.train_in_nige import try_merge_syussou_json_v4, extract_features_v4

def get_season_key(month: int) -> str:
    if month in [1, 2, 3]:
        return "Q1_winter"
    elif month in [4, 5, 6]:
        return "Q2_spring"
    elif month in [7, 8, 9]:
        return "Q3_summer"
    else:
        return "Q4_autumn"

def train_and_compare_seasonal(
    csv_dir: str = "demetodadata",
    output_json: str = "data/model_weights_seasonal.json",
    years: int = 3
):
    all_csvs = sorted(glob.glob(os.path.join(csv_dir, "demetodadata_*.csv")), reverse=True)
    if not all_csvs:
        raise FileNotFoundError(f"CSVが見つかりません: {csv_dir}/demetodadata_*.csv")

    df = pd.concat([pd.read_csv(f) for f in sorted(all_csvs[:years + 1])], ignore_index=True)
    df["dt"] = pd.to_datetime(df["日付"])
    cutoff = datetime.now() - timedelta(days=365 * years)
    df = df[df["dt"] >= cutoff].sort_values(["dt", "レース番号"]).reset_index(drop=True)
    df = try_merge_syussou_json_v4(df)
    df["season"] = df["dt"].dt.month.map(get_season_key)

    y_all = (pd.to_numeric(df["1着"], errors="coerce") == 1).astype(int).values
    X_all, f_offset_all, has_syussou = extract_features_v4(df)
    X_bias_all = np.column_stack([np.ones(len(X_all)), X_all])

    # シーズンごとの初期値（ドメイン知識ベースの事前設定）
    season_inits = {
        "Q1_winter": [-0.38, 0.42, 0.38, 0.25, 0.55, 0.35, 0.20, 0.18], # 風(env)重視
        "Q2_spring": [-0.40, 0.48, 0.38, 0.25, 0.40, 0.35, 0.22, 0.22], # 地力・整備重視
        "Q3_summer": [-0.48, 0.44, 0.40, 0.25, 0.42, 0.35, 0.10, 0.18], # 低切片・新モーター期でmotor軽減
        "Q4_autumn": [-0.40, 0.44, 0.42, 0.25, 0.45, 0.40, 0.22, 0.18], # 壁・開催日目重視
    }

    bounds = [
        (None, None),
        (0.15, 1.5), (0.15, 1.5), (0.05, 1.5),
        (0.15, 1.5), (0.15, 1.5), (0.05, 1.0), (0.05, 1.0)
    ]

    seasonal_models = {}
    df["pred_seasonal"] = 0.0

    # 比較用の通年v4デフォルト重み
    w_v4 = np.array([-0.42, 0.44, 0.38, 0.25, 0.45, 0.35, 0.20, 0.18])
    z_v4 = X_bias_all @ w_v4 + f_offset_all
    df["pred_v4"] = 1.0 / (1.0 + np.exp(-z_v4))

    print("=== 四季別モデル（v4.5-Seasonal）最適化＆精度比較 ===")
    for s_key in ["Q1_winter", "Q2_spring", "Q3_summer", "Q4_autumn"]:
        mask = (df["season"] == s_key).values
        X_sub = X_bias_all[mask]
        y_sub = y_all[mask]
        f_sub = f_offset_all[mask]
        init_w = season_inits[s_key]

        def loss_func(weights):
            z = X_sub @ weights + f_sub
            preds = np.clip(1.0 / (1.0 + np.exp(-z)), 1e-15, 1.0 - 1e-15)
            # 過学習防止のため初期理論値への軽いL2正則化(0.02)を付与
            reg = 0.02 * np.sum((weights[1:] - np.array(init_w[1:])) ** 2)
            return -np.mean(y_sub * np.log(preds) + (1 - y_sub) * np.log(1 - preds)) + reg

        res = minimize(loss_func, init_w, method="L-BFGS-B", bounds=bounds)
        w_opt = res.x

        # 出走表JSONが少ない特徴量は初期理論値を安全にブレンド
        json_days = int(df.loc[mask & df["r1_win"].notna(), "日付"].nunique()) if "r1_win" in df.columns else 0
        if json_days < 40:
            w_final = np.array([
                w_opt[0], init_w[1], init_w[2], init_w[3],
                w_opt[4], w_opt[5], init_w[6], init_w[7]
            ])
        else:
            w_final = w_opt

        z_s = X_sub @ w_final + f_sub
        df.loc[mask, "pred_seasonal"] = 1.0 / (1.0 + np.exp(-z_s))

        seasonal_models[s_key] = {
            "races": int(mask.sum()),
            "actual_in_rate": round(float(y_sub.mean() * 100), 2),
            "intercept": round(float(w_final[0]), 4),
            "weights": {
                "in_power": round(float(w_final[1]), 4),
                "wall_strength": round(float(w_final[2]), 4),
                "in_st": round(float(w_final[3]), 4),
                "env": round(float(w_final[4]), 4),
                "day": round(float(w_final[5]), 4),
                "motor": round(float(w_final[6]), 4),
                "series_form": round(float(w_final[7]), 4)
            }
        }

    # 1日(12R)単位でのMAE比較
    df["actual_in"] = y_all
    daily = df.groupby(["日付", "season"]).agg(
        races=("レース番号", "count"),
        actual=("actual_in", "sum"),
        pred_v4=("pred_v4", "sum"),
        pred_s=("pred_seasonal", "sum")
    ).reset_index()
    daily = daily[daily["races"] == 12]

    for s_key, grp in daily.groupby("season"):
        mae_v4 = (grp["actual"] - grp["pred_v4"]).abs().mean()
        mae_s = (grp["actual"] - grp["pred_s"]).abs().mean()
        print(f"・{s_key:10s} ({len(grp):3d}日): 実績平均 {grp['actual'].mean():.2f}本 | v4予想 {grp['pred_v4'].mean():.2f}本 (MAE {mae_v4:.3f}) -> 四季別 {grp['pred_s'].mean():.2f}本 (MAE {mae_s:.3f})")

    total_mae_v4 = (daily["actual"] - daily["pred_v4"]).abs().mean()
    total_mae_s = (daily["actual"] - daily["pred_s"]).abs().mean()
    print(f"\n[全体比較] 通年v4 MAE: {total_mae_v4:.3f}本 -> 四季別v4.5 MAE: {total_mae_s:.3f}本")

    out_payload = {
        "version": "v4.5_seasonal",
        "updated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "seasons": seasonal_models,
        "adj": {"top1": 0.25, "worst": -0.35, "tilt": -0.40}
    }
    os.makedirs(os.path.dirname(output_json), exist_ok=True)
    with open(output_json, "w", encoding="utf-8") as f:
        json.dump(out_payload, f, ensure_ascii=False, indent=2)
    print(f"保存完了: {output_json}")

if __name__ == "__main__":
    train_and_compare_seasonal()
