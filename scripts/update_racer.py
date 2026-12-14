from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
import json
import os
from pathlib import Path
import re
import time
from urllib.parse import urljoin
from bs4 import BeautifulSoup
import requests

BASE_DIR = Path(__file__).resolve().parent.parent
CSV_FILE = str(BASE_DIR / "racer" / "racer.csv")
STATE_FILE = str(BASE_DIR / "racer" / ".racer_update_offset.json")

SEARCH_URL = "https://www.boatrace.jp/owpc/pc/data/racersearch/index"
PROFILE_URL = "https://www.boatrace.jp/owpc/pc/data/racersearch/profile"
SEASON_URL = "https://www.boatrace.jp/owpc/pc/data/racersearch/season"

RETIRED_COL = "is_retired"

# Trueにすると新規追加時に「期別成績・コース別成績」も取得します
FETCH_SEASON_DATA = True

# 既存レーサーの「身長・体重・級別・引退フラグ」更新を実行するか（環境変数 RUN_EXISTING_UPDATE=0 で無効化可能）
RUN_EXISTING_UPDATE = os.environ.get("RUN_EXISTING_UPDATE", "1").lower() not in ("0", "false", "no")

# 1回の実行で更新する既存レーサーの件数（1,601人目以降も末尾まで順に1周します）
BATCH_SIZE = 400

# リクエスト間隔（秒）
REQUEST_INTERVAL = 0.15

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/130.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
    "Referer": SEARCH_URL,
    "Origin": "https://www.boatrace.jp",
}


def clean_text(text):
    """余分な空白や改行を整理"""
    if not text:
        return ""
    return " ".join(text.split())


def load_update_offset():
    """前回の現役レーサー更新終了位置（offset）を読み込む"""
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, mode="r", encoding="utf-8") as f:
                data = json.load(f)
                offset = int(data.get("offset", 0))
                return max(0, offset)
        except Exception:
            return 0
    return 0


def save_update_offset(next_offset):
    """次回の現役レーサー更新開始位置（offset）を保存する"""
    os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
    with open(STATE_FILE, mode="w", encoding="utf-8") as f:
        json.dump({"offset": int(next_offset)}, f, ensure_ascii=False, indent=2)


def get_existing_racers():
    """既存のCSVから登録済み選手データ（辞書リスト）と最大登録番号を取得"""
    rows = []
    fieldnames = []
    max_toban = 2000

    if os.path.exists(CSV_FILE):
        with open(CSV_FILE, mode="r", encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            if reader.fieldnames:
                fieldnames = list(reader.fieldnames)
            for row in reader:
                toban_str = (row.get("登録番号") or "").strip()
                if not toban_str.isdigit():
                    continue
                row["登録番号"] = toban_str
                if RETIRED_COL not in row or str(row.get(RETIRED_COL) or "").strip() == "":
                    row[RETIRED_COL] = "0"
                rows.append(row)
                toban_num = int(toban_str)
                if toban_num > max_toban:
                    max_toban = toban_num

    return rows, fieldnames, max_toban


def is_likely_retired(row):
    """既存レコードのフラグまたは文言から引退・退会済みの可能性が高いかを判定"""
    if str(row.get(RETIRED_COL) or "").strip() == "1":
        return True
    status_fields = [
        row.get("級別", ""),
        row.get("備考", ""),
        row.get("状態", ""),
        row.get("レーサー名", ""),
    ]
    joined = " ".join(str(v) for v in status_fields if v)
    return any(kw in joined for kw in ("引退", "退会"))


def get_base_payload(session):
    res_get = session.get(SEARCH_URL, headers=HEADERS, timeout=15)
    res_get.raise_for_status()
    res_get.encoding = "utf-8"
    soup = BeautifulSoup(res_get.text, "html.parser")

    form = soup.find("form")
    if not form:
        raise RuntimeError("検索フォームの取得に失敗しました")

    base_payload = {}
    for inp in form.find_all(["input", "select"]):
        name = inp.get("name")
        if not name:
            continue
        if inp.name == "select":
            opt = inp.find("option")
            base_payload[name] = opt.get("value", "") if opt else ""
        else:
            base_payload[name] = inp.get("value", "")

    base_payload["TDATP310A_2:TDATP310A_7"] = ""
    return base_payload


def search_new_racers(session, base_payload, start_toban, gender_code="SELECTALL"):
    racer_dict = {}

    def fetch_range(start, end):
        payload = base_payload.copy()
        payload["TDATP310A_2:TDATP310A_6"] = gender_code
        payload["TDATP310A_2:inTobanLeft"] = str(start)
        payload["TDATP310A_2:inTobanRight"] = str(end)

        res_post = session.post(SEARCH_URL, headers=HEADERS, data=payload, timeout=15)
        res_post.raise_for_status()
        res_post.encoding = "utf-8"
        soup_post = BeautifulSoup(res_post.text, "html.parser")

        items = soup_post.select("ul.photoGallery3 li")

        if len(items) >= 40 and start < end:
            mid = (start + end) // 2
            fetch_range(start, mid)
            fetch_range(mid + 1, end)
            return

        for li in items:
            num_el = li.select_one("p.photoGallery3_bodyNumber")
            name_el = li.select_one("p.photoGallery3_bodyName")
            if num_el and name_el:
                toban = num_el.get_text(strip=True)
                if toban.isdigit() and int(toban) >= start_toban:
                    name = clean_text(name_el.get_text())
                    racer_dict[toban] = name

        time.sleep(REQUEST_INTERVAL)

    end_limit = ((start_toban // 100) + 5) * 100
    for s in range(start_toban, end_limit, 100):
        fetch_range(s, s + 99)

    return racer_dict


def extract_furigana(soup):
    kana_el = soup.select_one("p.racer1_bodyKana, .racer1_bodyKana, p[class*='Kana'], span[class*='Kana']")
    if kana_el:
        return clean_text(kana_el.get_text())

    name_el = soup.select_one("p.racer1_bodyName, .racer1_bodyName")
    if name_el:
        for sib in [name_el.find_previous_sibling(), name_el.find_next_sibling()]:
            if sib:
                txt = clean_text(sib.get_text())
                if txt and re.fullmatch(r"[ァ-ヶー・\s]+", txt):
                    return txt

    return ""


def has_valid_racer_profile(soup):
    """公式プロフィールページに有効な選手データが存在するか確認"""
    if soup.select_one("p.racer1_bodyName, .racer1_bodyName, .racer1"):
        return True
    for dt in soup.find_all(["dt", "th"]):
        key = "".join(dt.get_text().split())
        if key in ("支部", "出身地", "登録期", "級別", "生年月日"):
            return True
    return False


def parse_profile_page(soup):
    """プロフィールページ（profile）から取得可能な全項目を辞書化"""
    data = {}
    data["フリガナ"] = extract_furigana(soup)

    img_el = soup.select_one(".racer1_head img, .racer1 img")
    if img_el and img_el.get("src"):
        data["顔写真URL"] = urljoin(PROFILE_URL, img_el.get("src"))

    for dt in soup.find_all(["dt", "th"]):
        key = "".join(dt.get_text().split())
        if not key:
            continue
        val_tag = dt.find_next_sibling(["dd", "td"])
        if val_tag:
            val = clean_text(val_tag.get_text())
            if key not in data:
                data[key] = val

    for idx, table in enumerate(soup.select("div.table1 table"), 1):
        headers = [clean_text(th.get_text()) for th in table.select("thead th")]
        rows = table.select("tbody tr")
        if headers and rows:
            for tr in rows:
                cells = [clean_text(td.get_text()) for td in tr.find_all(["th", "td"])]
                if len(cells) == len(headers):
                    row_prefix = cells[0] if len(rows) > 1 else ""
                    for h, c in zip(headers, cells):
                        if not h or h == row_prefix:
                            continue
                        col_name = f"プロフィール表{idx}_{row_prefix}_{h}" if row_prefix else f"プロフィール表{idx}_{h}"
                        data[col_name] = c

    return data


def parse_season_page(soup):
    """期別成績ページ（season）から今期成績・コース別成績を辞書化"""
    data = {}

    period_el = soup.select_one(".title16_titleDetail, .heading2_titleDetail")
    if period_el:
        data["成績集計期間"] = clean_text(period_el.get_text())

    for t_idx, table in enumerate(soup.select("div.table1 table"), 1):
        thead_rows = table.select("thead tr")
        if not thead_rows:
            continue
        headers = [clean_text(th.get_text()) for th in thead_rows[-1].find_all(["th", "td"])]

        tbody_rows = table.select("tbody tr")
        for r_idx, tr in enumerate(tbody_rows, 1):
            cells = [clean_text(td.get_text()) for td in tr.find_all(["th", "td"])]
            if not cells:
                continue

            row_label = cells[0]
            if len(cells) == len(headers):
                for h, val in zip(headers, cells):
                    if not h or h == row_label:
                        continue
                    if len(tbody_rows) == 1:
                        col_name = f"期別成績_{h}"
                    else:
                        col_name = f"成績表{t_idx}_{row_label}_{h}"
                    data[col_name] = val
            else:
                for c_idx, val in enumerate(cells, 1):
                    data[f"成績表{t_idx}_行{r_idx}_列{c_idx}"] = val

    return data


def fetch_profile_only(toban):
    """プロフィールページから身長・体重・級別等を取得。(取得成功フラグ, 辞書)を返す"""
    profile_url = f"{PROFILE_URL}?toban={toban}"
    for _ in range(3):
        try:
            res = requests.get(profile_url, headers=HEADERS, timeout=15)
            if res.status_code == 404:
                time.sleep(REQUEST_INTERVAL)
                return False, {}
            res.raise_for_status()
            res.encoding = "utf-8"
            soup = BeautifulSoup(res.text, "html.parser")
            time.sleep(REQUEST_INTERVAL)
            if not has_valid_racer_profile(soup):
                return False, {}
            return True, parse_profile_page(soup)
        except Exception:
            time.sleep(0.5)
    return False, {}


def update_existing_racer_stats(existing_rows):
    """現役レーサーを BATCH_SIZE 件ずつ順番に更新し、次回開始位置を保存する"""
    active_candidates = [r for r in existing_rows if not is_likely_retired(r)]
    total_active = len(active_candidates)
    if total_active == 0:
        return {}

    offset = load_update_offset()
    if offset >= total_active:
        offset = 0

    if BATCH_SIZE > 0:
        batch = active_candidates[offset : offset + BATCH_SIZE]
        next_offset = offset + len(batch)
        if next_offset >= total_active:
            next_offset = 0
    else:
        batch = active_candidates
        next_offset = 0

    print(
        f"[*] 現役レーサーの身長・体重・級別・引退判定を更新中: "
        f"{offset + 1}〜{offset + len(batch)} / {total_active} 名（次回開始位置: {next_offset}）"
    )

    updated_map = {}
    done_count = 0

    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = {
            executor.submit(fetch_profile_only, row["登録番号"]): row
            for row in batch
        }
        for future in as_completed(futures):
            orig_row = futures[future]
            toban = orig_row["登録番号"]
            ok, prof = future.result()
            done_count += 1

            new_row = dict(orig_row)
            prev_retired = str(orig_row.get(RETIRED_COL) or "0").strip()
            changed = False

            if not ok:
                new_row[RETIRED_COL] = "1"
                if prev_retired != "1":
                    changed = True
            else:
                new_row[RETIRED_COL] = "0"
                if prev_retired != "0":
                    changed = True
                for col in ("身長", "体重", "級別"):
                    new_val = (prof.get(col) or "").strip()
                    if new_val and new_val != (orig_row.get(col) or "").strip():
                        new_row[col] = new_val
                        changed = True

                for k, v in prof.items():
                    if v and not (new_row.get(k) or "").strip():
                        new_row[k] = v
                        changed = True

            if changed:
                updated_map[toban] = new_row

            if done_count % 100 == 0 or done_count == len(batch):
                print(f"  現役更新進捗: {done_count}/{len(batch)} 名（変更あり: {len(updated_map)} 名）")

    save_update_offset(next_offset)
    return updated_map


def fetch_racer_all_info(toban, name, gender):
    """1選手分のプロフィール詳細（＋期別成績）を取得。取得不可時は引退フラグ=1"""
    record = {
        "登録番号": toban,
        "レーサー名": name,
        "性別": gender,
        RETIRED_COL: "0",
    }

    profile_ok = False
    profile_url = f"{PROFILE_URL}?toban={toban}"
    for _ in range(3):
        try:
            res = requests.get(profile_url, headers=HEADERS, timeout=15)
            if res.status_code == 404:
                break
            res.raise_for_status()
            res.encoding = "utf-8"
            soup = BeautifulSoup(res.text, "html.parser")
            if not has_valid_racer_profile(soup):
                break
            record.update(parse_profile_page(soup))
            profile_ok = True
            break
        except Exception:
            time.sleep(0.5)

    if not profile_ok:
        record[RETIRED_COL] = "1"
        return record

    if FETCH_SEASON_DATA:
        season_url = f"{SEASON_URL}?toban={toban}"
        for _ in range(3):
            try:
                res = requests.get(season_url, headers=HEADERS, timeout=15)
                res.raise_for_status()
                res.encoding = "utf-8"
                soup = BeautifulSoup(res.text, "html.parser")
                record.update(parse_season_page(soup))
                break
            except Exception:
                time.sleep(0.5)

    return record


def save_merged_csv(existing_rows, existing_fieldnames, updated_existing_map, new_results):
    combined_dict = {}
    for r in existing_rows:
        row_copy = dict(r)
        if not str(row_copy.get(RETIRED_COL) or "").strip():
            row_copy[RETIRED_COL] = "0"
        combined_dict[row_copy["登録番号"]] = row_copy

    for toban, u_row in updated_existing_map.items():
        row_copy = dict(u_row)
        if not str(row_copy.get(RETIRED_COL) or "").strip():
            row_copy[RETIRED_COL] = "0"
        combined_dict[toban] = row_copy

    for r in new_results:
        row_copy = dict(r)
        if not str(row_copy.get(RETIRED_COL) or "").strip():
            row_copy[RETIRED_COL] = "0"
        combined_dict[row_copy["登録番号"]] = row_copy

    sorted_rows = sorted(combined_dict.values(), key=lambda x: int(x["登録番号"]))

    priority_cols = [
        "登録番号", "レーサー名", "フリガナ", "性別",
        "生年月日", "身長", "体重", "血液型", "支部", "出身地", "登録期", "級別",
    ]
    all_keys = []
    seen_keys = set()

    for col in priority_cols + [c for c in existing_fieldnames if c != RETIRED_COL]:
        if col and col not in seen_keys:
            all_keys.append(col)
            seen_keys.add(col)

    for r in sorted_rows:
        for k in r.keys():
            if k != RETIRED_COL and k not in seen_keys:
                all_keys.append(k)
                seen_keys.add(k)

    # 必ず末尾列に引退フラグを追加
    all_keys.append(RETIRED_COL)

    os.makedirs(os.path.dirname(CSV_FILE), exist_ok=True)
    with open(CSV_FILE, mode="w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=all_keys, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(sorted_rows)

    print(
        f"[★] 完了！ {CSV_FILE} を更新しました"
        f"（総選手数: {len(sorted_rows)} 名 / 新規: {len(new_results)} 名 / 現役更新: {len(updated_existing_map)} 名 / 全 {len(all_keys)} 項目）"
    )


def main():
    existing_rows, existing_fieldnames, max_toban = get_existing_racers()
    search_start = max_toban + 1
    print(f"[*] 現在の登録済み選手数: {len(existing_rows)} 名（最大登録番号: {max_toban}）")
    print(f"[*] 登録番号 {search_start} 以降の新着番号を確認中...")

    session = requests.Session()
    base_payload = get_base_payload(session)
    new_all = search_new_racers(session, base_payload, search_start, gender_code="SELECTALL")

    if not new_all and not RUN_EXISTING_UPDATE:
        print("[-] 最終登録番号の増加はありません。処理を終了します。")
        return

    new_results = []
    if new_all:
        new_females = set(search_new_racers(session, base_payload, search_start, gender_code="2").keys())
        sorted_basics = sorted(new_all.items(), key=lambda x: int(x[0]))
        print(f"[+] {len(sorted_basics)} 名の新規選手が見つかりました（うち女子 {len(new_females)} 名）。詳細を取得します...")

        with ThreadPoolExecutor(max_workers=5) as executor:
            futures = {
                executor.submit(
                    fetch_racer_all_info,
                    toban,
                    name,
                    "女" if toban in new_females else "男",
                ): toban
                for toban, name in sorted_basics
            }
            for future in as_completed(futures):
                row_dict = future.result()
                new_results.append(row_dict)
                print(
                    f"  取得完了: {row_dict.get('登録番号')} {row_dict.get('レーサー名')}"
                    f"（{RETIRED_COL}={row_dict.get(RETIRED_COL)} / {len(row_dict)}項目）"
                )
    else:
        print("[-] 新規登録された選手は見つかりませんでした。")

    updated_existing_map = {}
    if RUN_EXISTING_UPDATE and existing_rows:
        updated_existing_map = update_existing_racer_stats(existing_rows)

    if not new_results and not updated_existing_map:
        print("[-] CSVに書き込む追加・変更データはありませんでした（次回位置のみ保存済）。")
        return

    save_merged_csv(existing_rows, existing_fieldnames, updated_existing_map, new_results)


if __name__ == "__main__":
    main()
