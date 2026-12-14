from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
import os
from pathlib import Path
import time
from bs4 import BeautifulSoup
import requests

BASE_DIR = Path(__file__).resolve().parent.parent
CSV_FILE = str(BASE_DIR / "racer" / "racer.csv")
PROFILE_URL = "https://www.boatrace.jp/owpc/pc/data/racersearch/profile"
RETIRED_COL = "is_retired"

# 1回にチェックする件数（0 なら全件チェック）
LIMIT = int(os.environ.get("RETIRED_CHECK_LIMIT", "0"))
# すでに is_retired="1" の行も再確認するか（0 ならスキップして高速化）
RECHECK_RETIRED = os.environ.get("RECHECK_RETIRED", "0").lower() in ("1", "true", "yes")
# 並列数とリクエスト間隔
MAX_WORKERS = 5
REQUEST_INTERVAL = 0.15

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/130.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
}


def has_valid_racer_profile(soup):
    """公式プロフィールページに有効な選手データが存在するか確認"""
    if soup.select_one("p.racer1_bodyName, .racer1_bodyName, .racer1"):
        return True
    for dt in soup.find_all(["dt", "th"]):
        key = "".join(dt.get_text().split())
        if key in ("支部", "出身地", "登録期", "級別", "生年月日"):
            return True
    return False


def check_profile_exists(toban):
    """プロフィールページが取得可能なら True、取得不可・削除済みなら False"""
    url = f"{PROFILE_URL}?toban={toban}"
    for _ in range(3):
        try:
            res = requests.get(url, headers=HEADERS, timeout=15)
            if res.status_code == 404:
                time.sleep(REQUEST_INTERVAL)
                return False
            res.raise_for_status()
            res.encoding = "utf-8"
            soup = BeautifulSoup(res.text, "html.parser")
            time.sleep(REQUEST_INTERVAL)
            return has_valid_racer_profile(soup)
        except Exception:
            time.sleep(0.5)
    return False


def main():
    if not os.path.exists(CSV_FILE):
        print(f"[!] CSVが見つかりません: {CSV_FILE}")
        return

    with open(CSV_FILE, mode="r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        fieldnames = list(reader.fieldnames or [])
        rows = list(reader)

    if not rows:
        print("[-] 対象データがありません。")
        return

    targets = []
    for row in rows:
        toban = (row.get("登録番号") or "").strip()
        if not toban.isdigit():
            continue
        row["登録番号"] = toban
        cur_flag = str(row.get(RETIRED_COL) or "").strip()
        if cur_flag == "1" and not RECHECK_RETIRED:
            continue
        targets.append(row)

    if LIMIT > 0:
        targets = targets[:LIMIT]

    print(f"[*] 引退チェック対象: {len(targets)} 名 / 全 {len(rows)} 名")

    results_map = {}
    done = 0
    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as executor:
        futures = {
            executor.submit(check_profile_exists, r["登録番号"]): r["登録番号"]
            for r in targets
        }
        for future in as_completed(futures):
            toban = futures[future]
            exists = future.result()
            results_map[toban] = "0" if exists else "1"
            done += 1
            if done % 200 == 0 or done == len(targets):
                retired_cnt = sum(1 for v in results_map.values() if v == "1")
                print(f"  進捗: {done}/{len(targets)} 名（取得不可・引退判定: {retired_cnt} 名）")

    for row in rows:
        toban = row["登録番号"]
        if toban in results_map:
            row[RETIRED_COL] = results_map[toban]
        elif not str(row.get(RETIRED_COL) or "").strip():
            row[RETIRED_COL] = "0"

    # 末尾列に is_retired を配置
    out_cols = [c for c in fieldnames if c and c != RETIRED_COL]
    out_cols.append(RETIRED_COL)

    with open(CSV_FILE, mode="w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=out_cols, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)

    total_retired = sum(1 for r in rows if str(r.get(RETIRED_COL) or "").strip() == "1")
    print(f"[★] 完了！ {CSV_FILE} を保存しました（is_retired=1 合計: {total_retired} 名 / 列数: {len(out_cols)}）")


if __name__ == "__main__":
    main()
