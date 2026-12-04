#!/usr/bin/env python3
"""分數大幅上升時發推播（ntfy.sh，免帳號）。

比較上一版（目前網站上的 data.json）與這一版的預測：未來 48 小時內，
某景點的日出或夕陽從 60 分以下跳到 60 分以上、且至少上升 20 分，就發一則通知。
訂閱方式：手機安裝 ntfy App 訂閱主題，或在瀏覽器打開 https://ntfy.sh/<主題>。
用法：python3 notify.py 上一版.json 新版.json
"""
import json, sys, urllib.request, datetime as dt
from pathlib import Path

TOPIC_ALL = "skyline-tw-alerts"
SITE = "https://greathankyun.github.io/skyline/"
EV = {"sunrise": "日出", "sunset": "夕陽"}


def load(p):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except Exception:
        return None


def jumps(prev, new, now):
    old = {(sp["id"], f["date"], f["event"]): f["score"] for sp in prev["spots"] for f in sp["forecasts"]}
    out = []
    for sp in new["spots"]:
        for f in sp["forecasts"]:
            t = dt.datetime.fromisoformat(f"{f['date']}T{f['time']}")
            if not (now <= t <= now + dt.timedelta(hours=48)):
                continue
            before = old.get((sp["id"], f["date"], f["event"]))
            if before is not None and before < 60 <= f["score"] and f["score"] - before >= 20:
                out.append((sp, f, before))
    return out


def post(topic, title, body, tags):
    # JSON 發布可直接用中文標題
    msg = {"topic": topic, "title": title, "message": body, "tags": [tags], "click": SITE, "priority": 4}
    req = urllib.request.Request("https://ntfy.sh/", data=json.dumps(msg).encode("utf-8"), method="POST",
                                 headers={"Content-Type": "application/json"})
    urllib.request.urlopen(req, timeout=20).read()


def main():
    prev, new = load(sys.argv[1]), load(sys.argv[2])
    if not prev or not new:
        print("notify: no previous forecast, skipped")
        return
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).replace(tzinfo=None)
    for sp, f, before in jumps(prev, new, now):
        day = "今天" if f["date"] == now.date().isoformat() else f["date"][5:].replace("-", "/")
        title = f"{sp['name']} {day}{EV[f['event']]}變好了：{f['score']} 分"
        body = (f"{EV[f['event']]} {f['time']}，預測從 {before} 分升到 {f['score']} 分（{f['grade']}）"
                + (f"，很美機率 {f['p_good']}%" if f.get("p_good") is not None else "") + f"。{f['palette']}。")
        tags = "sunrise" if f["event"] == "sunrise" else "city_sunset"
        for topic in (TOPIC_ALL, f"skyline-tw-{sp['id']}"):
            try:
                post(topic, title, body, tags)
            except Exception as e:
                print("notify failed:", topic, e)
        print("notified:", title)


if __name__ == "__main__":
    main()
