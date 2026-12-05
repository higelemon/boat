import csv
from datetime import datetime, timedelta, timezone
import itertools
import os
import time
from bs4 import BeautifulSoup
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

JST = timezone(timedelta(hours=9))
OUTPUT_DIR = "todaodds"  # 保存先フォルダ名


def create_session_with_retries():
    session = requests.Session()
    retries = Retry(
        total=3,
        backoff_factor=3,
        status_forcelist=[500, 502, 503, 504],
        allowed_methods=["GET"],
    )
    adapter = HTTPAdapter(max_retries=retries)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    session.headers.update({
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            " (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        )
    })
    return session


def fetch_single_race_odds(session, target_date: str, rno: int, combos: list):
    jcd = "02"
    base_url = "https://www.boatrace.jp/owpc/pc/race/odds3t"
    url = f"{base_url}?rno={rno}&jcd={jcd}&hd={target_date}"

    for attempt in range(1, 4):
        try:
            res = session.get(url, timeout=30)
            res.raise_for_status()
            soup = BeautifulSoup(res.content, "html.parser")
            odds_elements = soup.select("td.oddsPoint")

            if len(odds_elements) != 120:
                return None

            odds_dict = {}
            idx = 0
            for second_idx in range(5):
                for third_idx in range(4):
                    for first_boat in range(1, 7):
                        second_candidates = [
                            b for b in range(1, 7) if b != first_boat
                        ]
                        second_boat = second_candidates[second_idx]

                        third_candidates = [
                            b
                            for b in range(1, 7)
                            if b not in (first_boat, second_boat)
                        ]
                        third_boat = third_candidates[third_idx]

                        combo_key = f"{first_boat}-{second_boat}-{third_boat}"
                        odds_dict[combo_key] = odds_elements[idx].text.strip()
                        idx += 1

            row = [target_date, f"{rno}R"] + [
                odds_dict.get(c, "") for c in combos
            ]
            return row

        except Exception as e:
            print(f"  -> {target_date} {rno}R エラー（{attempt}/3回目）: {e}")
            time.sleep(5)

    return None


def update_daily_toda_odds(target_date_str: str):
    target_year = target_date_str[:4]
    # todaodds フォルダがなければ自動作成
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    filepath = os.path.join(OUTPUT_DIR, f"todaodds_{target_year}.csv")

    combos = [
        f"{p[0]}-{p[1]}-{p[2]}" for p in itertools.permutations(range(1, 7), 3)
    ]
    header = ["日付", "レース"] + combos

    # 重複チェック
    if os.path.exists(filepath):
        with open(filepath, mode="r", encoding="utf-8-sig", newline="") as f:
            reader = csv.reader(f)
            next(reader, None)
            existing_dates = {row[0] for row in reader if row}
            if target_date_str in existing_dates:
                print(
                    f"[{target_date_str}] は既に {filepath} に存在するためスキップします。"
                )
                return

    session = create_session_with_retries()
    print(f"=== {target_date_str} の戸田競艇オッズを取得開始 ===")

    r1_row = fetch_single_race_odds(session, target_date_str, 1, combos)
    time.sleep(1.5)

    if r1_row is None:
        print(f"[{target_date_str}] 本日は戸田競艇の開催がありませんでした。")
        return

    daily_rows = [r1_row]
    for rno in range(2, 13):
        print(f"  取得中: {rno}R ...")
        r_row = fetch_single_race_odds(session, target_date_str, rno, combos)
        if r_row is not None:
            daily_rows.append(r_row)
        time.sleep(1.5)

    # todaodds/todaodds_YYYY.csv へ追記保存
    file_exists = os.path.exists(filepath)
    with open(filepath, mode="a", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        if not file_exists:
            writer.writerow(header)
        writer.writerows(daily_rows)

    print(f"=== 保存完了: {filepath} に {len(daily_rows)} レース追記 ===")


if __name__ == "__main__":
    now_jst = datetime.now(JST)
    today_str = now_jst.strftime("%Y%m%d")
    update_daily_toda_odds(today_str)
