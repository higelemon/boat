from datetime import datetime, timedelta, timezone
import itertools
from bs4 import BeautifulSoup
from flask import Flask, jsonify, make_response, request
import requests

app = Flask(__name__)
JST = timezone(timedelta(hours=9))


def add_cors_headers(response):
    """GitHub Pages等の外部HTMLからfetchできるようにCORSヘッダーを付与"""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    return response


@app.route("/api/odds", methods=["GET", "OPTIONS"])
def get_realtime_toda_odds():
    if request.method == "OPTIONS":
        return add_cors_headers(make_response("", 204))

    # クエリパラメータからレース番号(1~12)と日付(YYYYMMDD)を取得（未指定なら今日・1R）
    rno = request.args.get("rno", default=1, type=int)
    hd = request.args.get("hd", default=datetime.now(JST).strftime("%Y%m%d"))
    jcd = "02"  # 戸田の場コード

    if not (1 <= rno <= 12):
        res = jsonify(
            {"status": "error", "message": "レース番号は1〜12で指定してください"}
        )
        return add_cors_headers(res), 400

    url = (
        f"https://www.boatrace.jp/owpc/pc/race/odds3t?rno={rno}&jcd={jcd}&hd={hd}"
    )
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            " (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        )
    }

    try:
        resp = requests.get(url, headers=headers, timeout=15)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.content, "html.parser")
        odds_elements = soup.select("td.oddsPoint")

        # 発売前・非開催・締切後などで120個揃っていない場合
        if len(odds_elements) != 120:
            res = jsonify({
                "status": "empty",
                "message": (
                    f"{hd} 戸田 {rno}R のオッズはまだ発売前、または非開催です。"
                ),
                "date": hd,
                "rno": rno,
            })
            return add_cors_headers(res)

        # HTMLの並び順を「1-2-3 ～ 6-5-4」の辞書に変換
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
                    raw_text = odds_elements[idx].text.strip()
                    try:
                        odds_dict[combo_key] = float(raw_text)
                    except ValueError:
                        # 欠場などの場合は None
                        odds_dict[combo_key] = None
                    idx += 1

        # 人気順リスト（1番人気〜120番人気）も同時に生成しておくとHTML側で使いやすい
        valid_items = [
            {"comb": k, "odds": v} for k, v in odds_dict.items() if v is not None
        ]
        valid_items.sort(key=lambda x: x["odds"])
        ranking = [
            {"ninki": i + 1, "comb": item["comb"], "odds": item["odds"]}
            for i, item in enumerate(valid_items)
        ]

        res = jsonify({
            "status": "ok",
            "date": hd,
            "rno": rno,
            "fetched_at": datetime.now(JST).strftime("%H:%M:%S"),
            "odds": odds_dict,  # {"1-2-3": 12.4, ...} の辞書形式
            "ranking": ranking,  # [{"ninki": 1, "comb": "1-2-3", "odds": 6.5}, ...] 人気順配列
        })
        return add_cors_headers(res)

    except Exception as e:
        res = jsonify({"status": "error", "message": str(e)})
        return add_cors_headers(res), 500


# ローカルテスト用
if __name__ == "__main__":
    app.run(debug=True, port=5000)
