import os
import re
import time
import glob
import pandas as pd
import requests
from bs4 import BeautifulSoup

DATA_DIR = "demetodadata"
JCD = "02"  # ボートレース戸田の場コード
MAX_FETCH_PER_RUN = 1500  # 1回のGitHub Actions実行で取得する最大レース数（タイムアウト防止）

NEW_COLS = [
    "1号艇登録番号", "2号艇登録番号", "3号艇登録番号",
    "4号艇登録番号", "5号艇登録番号", "6号艇登録番号"
]

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
}


def fetch_racer_ids(date_str: str, race_no: int, session: requests.Session) -> list[str] | None:
    """
    公式サイトの出走表(racelist)から1〜6号艇の4桁登録番号を取得する
    date_str: 'YYYY-MM-DD'
    """
    hd = date_str.replace("-", "")
    url = f"https://www.boatrace.jp/owpc/pc/race/racelist?rno={race_no}&jcd={JCD}&hd={hd}"

    try:
        res = session.get(url, headers=HEADERS, timeout=15)
        if res.status_code != 200:
            return None

        soup = BeautifulSoup(res.text, "html.parser")
        # 選手プロフィールリンク (?toban=XXXX) から4桁の登録番号を順番に抽出
        links = soup.select('a[href*="toban="]')
        tobans = []
        for a in links:
            href = a.get("href", "")
            m = re.search(r"toban=(\d{4})", href)
            if m:
                code = m.group(1)
                if code not in tobans:
                    tobans.append(code)
            if len(tobans) == 6:
                break

        if len(tobans) == 6:
            return tobans
        return None
    except Exception as e:
        print(f"Error fetching {date_str} {race_no}R: {e}")
        return None


def main():
    csv_files = sorted(glob.glob(os.path.join(DATA_DIR, "demetodadata_*.csv")))
    if not csv_files:
        print("対象のCSVファイルが見つかりません。")
        return

    session = requests.Session()
    fetched_count = 0

    for filepath in csv_files:
        if fetched_count >= MAX_FETCH_PER_RUN:
            break

        print(f"チェック中: {filepath}")
        df = pd.read_csv(filepath, dtype=str)

        # 新しい6列が存在しない場合は空文字で追加
        modified = False
        for col in NEW_COLS:
            if col not in df.columns:
                df[col] = ""
                modified = True

        # 1号艇登録番号が空（またはNaN）の行を対象にする
        df[NEW_COLS] = df[NEW_COLS].fillna("")

        for idx, row in df.iterrows():
            if fetched_count >= MAX_FETCH_PER_RUN:
                break

            # すでに6艇分すべて埋まっている行はスキップ
            if all(str(row[c]).strip().isdigit() and len(str(row[c]).strip()) == 4 for c in NEW_COLS):
                continue

            date_str = str(row["日付"]).strip()
            try:
                race_no = int(float(str(row["レース番号"]).strip()))
            except ValueError:
                continue

            tobans = fetch_racer_ids(date_str, race_no, session)
            if tobans:
                for i, col in enumerate(NEW_COLS):
                    df.at[idx, col] = tobans[i]
                modified = True
                fetched_count += 1

                if fetched_count % 50 == 0:
                    print(f"  -> {fetched_count} レース取得完了 ({date_str} {race_no}R)")
                    # 途中経過を保存（万が一のエラー対策）
                    df.to_csv(filepath, index=False, encoding="utf-8-sig")

            # サーバー負荷軽減のため待機
            time.sleep(0.6)

        if modified:
            df.to_csv(filepath, index=False, encoding="utf-8-sig")
            print(f"保存完了: {filepath}")

    print(f"今回の処理完了: 計 {fetched_count} レースの選手登録番号を追記しました。")


if __name__ == "__main__":
    main()
