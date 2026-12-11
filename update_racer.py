from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
import os
import re
import time
from urllib.parse import urljoin
from bs4 import BeautifulSoup
import requests

CSV_FILE = "racer/racer.csv"
SEARCH_URL = "https://www.boatrace.jp/owpc/pc/data/racersearch/index"
PROFILE_URL = "https://www.boatrace.jp/owpc/pc/data/racersearch/profile"
SEASON_URL = "https://www.boatrace.jp/owpc/pc/data/racersearch/season"

# Trueにすると「期別成績・コース別成績（勝率・平均ST・コース別着順など）」もすべて取得します
FETCH_SEASON_DATA = True

# Trueにすると既存レーサーの「身長・体重・級別」も更新します
UPDATE_EXISTING_RACERS = True

# 1回の実行で更新する既存レーサーの上限（0 で全対象を更新。時間制限が厳しい場合は 500 などに設定）
MAX_EXISTING_UPDATE = 0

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
                rows.append(row)
                toban_num = int(toban_str)
                if toban_num > max_toban:
                    max_toban = toban_num

    return rows, fieldnames, max_toban


def is_likely_retired(row):
    """既存レコードの文言から引退・退会済みの可能性が高いかを判定"""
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


def parse_profile_page(soup):
    """プロフィールページ（profile）から取得可能な全項目を辞書化"""
    data = {}
    data["フリガナ"] = extract_furigana(soup)

    # 顔写真URLの取得
    img_el = soup.select_one(".racer1_head img, .racer1 img")
    if img_el and img_el.get("src"):
        data["顔写真URL"] = urljoin(PROFILE_URL, img_el.get("src"))

    # 基本プロフィール（dt/dd または th/td 形式の全項目）
    for dt in soup.find_all(["dt", "th"]):
        key = "".join(dt.get_text().split())
        if not key:
            continue
        val_tag = dt.find_next_sibling(["dd", "td"])
        if val_tag:
            val = clean_text(val_tag.get_text())
            if key not in data:
                data[key] = val

    # 級別履歴などのテーブルデータ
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
    """プロフィールページから身長・体重・級別等を取得"""
    profile_url = f"{PROFILE_URL}?toban={toban}"
    for _ in range(3):
        try:
            res = requests.get(profile_url, headers=HEADERS, timeout=15)
            res.raise_for_status()
            res.encoding = "utf-8"
            soup = BeautifulSoup(res.text, "html.parser")
            time.sleep(REQUEST_INTERVAL)
            return parse_profile_page(soup)
        except Exception:
            time.sleep(0.5)
    return {}


def update_existing_racer_stats(existing_rows):
    """現役レーサーの身長・体重・級別を更新した辞書を返す"""
    active_candidates = [r for r in existing_rows if not is_likely_retired(r)]
    if MAX_EXISTING_UPDATE > 0:
        active_candidates = active_candidates[:MAX_EXISTING_UPDATE]

    if not active_candidates:
        return {}

    print(f"[*] 現役レーサー（{len(active_candidates)} 名）の身長・体重・級別を更新中...")
    updated_map = {}
    done_count = 0

    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = {
            executor.submit(fetch_profile_only, row["登録番号"]): row
            for row in active_candidates
        }
        for future in as_completed(futures):
            orig_row = futures[future]
            toban = orig_row["登録番号"]
            prof = future.result()
            done_count += 1

            new_row = dict(orig_row)
            changed = False
            for col in ("身長", "体重", "級別"):
                new_val = (prof.get(col) or "").strip()
                if new_val and new_val != (orig_row.get(col) or "").strip():
                    new_row[col] = new_val
                    changed = True

            # プロフィールから取得できたその他項目も空欄補完
            for k, v in prof.items():
                if v and not (new_row.get(k) or "").strip():
                    new_row[k] = v

            if changed:
                updated_map[toban] = new_row

            if done_count % 200 == 0 or done_count == len(active_candidates):
                print(f"  現役更新進捗: {done_count}/{len(active_candidates)} 名（変更あり: {len(updated_map)} 名）")

    return updated_map


def fetch_racer_all_info(toban, name, gender):
    """1選手分のプロフィール詳細（＋期別成績）をすべて取得"""
    record = {
        "登録番号": toban,
        "レーサー名": name,
        "性別": gender,
    }

    profile_url = f"{PROFILE_URL}?toban={toban}"
    for _ in range(3):
        try:
            res = requests.get(profile_url, headers=HEADERS, timeout=15)
            res.raise_for_status()
            res.encoding = "utf-8"
            soup = BeautifulSoup(res.text, "html.parser")
            record.update(parse_profile_page(soup))
            break
        except Exception:
            time.sleep(0.5)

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


def main():
    existing_rows, existing_fieldnames, max_toban = get_existing_racers()
    search_start = max_toban + 1
    print(f"[*] 現在の登録済み選手数: {len(existing_rows)} 名（最大登録番号: {max_toban}）")
    print(f"[*] 登録番号 {search_start} 以降の新人選手を検索中...")

    session = requests.Session()
    base_payload = get_base_payload(session)

    new_all = search_new_racers(session, base_payload, search_start, gender_code="SELECTALL")
    new_results = []

    if not new_all:
        print("[-] 新規登録された選手は見つかりませんでした。")
    else:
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
                print(f"  取得完了: {row_dict.get('登録番号')} {row_dict.get('レーサー名')}（{len(row_dict)}項目）")

    updated_existing_map = {}
    if UPDATE_EXISTING_RACERS and existing_rows:
        updated_existing_map = update_existing_racer_stats(existing_rows)

    if not new_results and not updated_existing_map:
        print("[-] 追加・更新対象のデータはありませんでした。")
        return

    # 既存データ → 現役更新 → 新規データの順で登録番号キーでマージ
    combined_dict = {r["登録番号"]: r for r in existing_rows}
    for toban, u_row in updated_existing_map.items():
        combined_dict[toban] = u_row
    for r in new_results:
        combined_dict[r["登録番号"]] = r

    sorted_rows = sorted(combined_dict.values(), key=lambda x: int(x["登録番号"]))

    # 全ヘッダー（優先列 → 既存CSVの列 → 新規に増えた列）を重複なく統合
    priority_cols = [
        "登録番号", "レーサー名", "フリガナ", "性別",
        "生年月日", "身長", "体重", "血液型", "支部", "出身地", "登録期", "級別",
    ]
    all_keys = []
    seen_keys = set()

    for col in priority_cols + existing_fieldnames:
        if col and col not in seen_keys:
            all_keys.append(col)
            seen_keys.add(col)

    for r in sorted_rows:
        for k in r.keys():
            if k not in seen_keys:
                all_keys.append(k)
                seen_keys.add(k)

    os.makedirs(os.path.dirname(CSV_FILE), exist_ok=True)
    with open(CSV_FILE, mode="w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=all_keys, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(sorted_rows)

    print(
        f"[★] 完了！ {CSV_FILE} を更新しました"
        f"（総選手数: {len(sorted_rows)} 名 / 新規: {len(new_results)} 名 / 現役更新: {len(updated_existing_map)} 名 / 全 {len(all_keys)} 項目）"
    )


if __name__ == "__main__":
    main()
