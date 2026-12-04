#!/usr/bin/env python3
"""天際 Skyline：各景點日出、夕陽、雲海、夜間雲量預測。

資料：Open-Meteo（ECMWF IFS 0.25° 決定性預報 + ECMWF 系集 + CAMS 空品）
輸出：data.json（給看板頁面）與 history.jsonl（每次預測存檔，之後對照回報做驗證）
用法：python3 predict.py [輸出資料夾]
"""
import gzip, json, math, sys, time, urllib.request, urllib.parse, datetime as dt
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE
# 第二個參數：預測存檔資料夾（GitHub Actions 用 archive 分支），用來事後驗證命中率
ARCHIVE = Path(sys.argv[2]) if len(sys.argv) > 2 else None
DAYS = 7
TZ = "Asia/Taipei"
MODEL = "ecmwf_ifs025"
PATH_KM = (25, 50, 100, 150, 200, 300)
PATH_W = (.05, .15, .25, .25, .2, .1)
R_EARTH = 6371.0
# 模型版本：評分公式、取樣方式或資料來源改變時要更新，歷史預測才能分版本比較
MODEL_VERSION = "2026.12-r2"
MODEL_NOTE = "ECMWF IFS 0.25° + ECMWF ENS（Open-Meteo）；光路點對齊 0.25° 網格；雲海指數 v1"
GRID = 0.25


def get(url, params, tries=6):
    q = urllib.parse.urlencode(params, safe=",")
    for i in range(tries):
        try:
            with urllib.request.urlopen(f"{url}?{q}", timeout=60) as r:
                return json.load(r)
        except Exception as e:  # network hiccup or rate limit: back off and retry
            if i == tries - 1:
                raise
            limited = getattr(e, "code", None) == 429
            time.sleep((15 if limited else 2) * 2 ** i)


def snap(lat, lon):
    """光路取樣點對齊 ECMWF 0.25° 網格：同一格只查一次，鄰近景點可以共用。"""
    return (round(round(lat / GRID) * GRID, 2), round(round(lon / GRID) * GRID, 2))


class Batch:
    """把很多座標合併成少數幾次 Open-Meteo 請求（一次最多 CHUNK 個座標），並控制請求速度避免 429。"""
    CHUNK = 50

    def __init__(self, url, params, weight=1.0):
        self.url, self.params, self.weight = url, params, weight
        self.pts, self.res = {}, {}

    def add(self, lat, lon, elev="nan"):
        key = (round(lat, 4), round(lon, 4), str(elev))
        self.pts[key] = True
        return key

    def fetch(self):
        todo = [k for k in self.pts if k not in self.res]
        for i in range(0, len(todo), self.CHUNK):
            part = todo[i:i + self.CHUNK]
            q = dict(self.params, latitude=",".join(str(k[0]) for k in part), longitude=",".join(str(k[1]) for k in part))
            if any(k[2] != "None" for k in part):
                q["elevation"] = ",".join(k[2] for k in part)
            try:
                r = get(self.url, q)
                r = r if isinstance(r, list) else [r]
                for k, v in zip(part, r):
                    self.res[k] = v
            except Exception as e:  # 這一批失敗：用到它的景點會沿用上次預測
                print(f"batch failed ({self.url.split('/')[2]}, {len(part)} pts): {e}", file=sys.stderr)
            time.sleep(0.12 * len(part) * self.weight)

    def __getitem__(self, key):
        return self.res[key]


def offset(lat, lon, az_deg, d_km):
    """從 (lat, lon) 沿方位角 az 走 d 公里後的座標（大圓）。"""
    p1, l1, a, dr = map(math.radians, (lat, lon, az_deg, 0))
    dr = d_km / R_EARTH
    p2 = math.asin(math.sin(p1) * math.cos(dr) + math.cos(p1) * math.sin(dr) * math.cos(a))
    l2 = l1 + math.atan2(math.sin(a) * math.sin(dr) * math.cos(p1), math.cos(dr) - math.sin(p1) * math.sin(p2))
    return round(math.degrees(p2), 4), round(math.degrees(l2), 4)


def solar_azimuth(lat, lon, when_utc):
    """NOAA 近似公式計算太陽方位角（度，北=0 順時針）。"""
    doy = when_utc.timetuple().tm_yday
    hr = when_utc.hour + when_utc.minute / 60
    g = 2 * math.pi / 365 * (doy - 1 + (hr - 12) / 24)
    decl = (0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g)
            + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g))
    eqt = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g)
                    - 0.014615 * math.cos(2 * g) - 0.040849 * math.sin(2 * g))
    tst = hr * 60 + eqt + 4 * lon
    ha = math.radians(tst / 4 - 180)
    phi = math.radians(lat)
    cz = math.sin(phi) * math.sin(decl) + math.cos(phi) * math.cos(decl) * math.cos(ha)
    zen = math.acos(max(-1, min(1, cz)))
    az = math.degrees(math.atan2(math.sin(ha), math.cos(ha) * math.sin(phi) - math.tan(decl) * math.cos(phi)))
    return (az + 180) % 360


def at(series, times, t_local):
    """在小時序列中線性內插到 t_local（'YYYY-MM-DDTHH:MM'）。"""
    t = dt.datetime.fromisoformat(t_local)
    base = t.replace(minute=0)
    key = base.strftime("%Y-%m-%dT%H:%M")
    if key not in times:
        return None
    i = times.index(key)
    v0 = series[i]
    v1 = series[i + 1] if i + 1 < len(series) else v0
    if v0 is None or v1 is None:
        return v0 if v0 is not None else v1
    f = t.minute / 60
    return v0 + (v1 - v0) * f


def score(hi, mid, low, path_low, aod, rh, rain_cleared, event, mountain, fog):
    """回傳 (總分, 子分數)。雲量皆為 0–100。"""
    h, m, lo, p = hi / 100, mid / 100, low / 100, path_low / 100
    if mountain:  # 高山：腳下的低雲不擋光，也不算本地陰天
        p *= 0.35
        lo = 0.0
    c = 1 - (1 - h) * (1 - m)
    C = 0.15 + 0.85 * math.exp(-((c - 0.55) / 0.28) ** 2)
    L = (1 - p) ** 1.6
    rh_lim = 95 if event == "sunrise" else 90
    A = (0.4 + 0.6 * math.exp(-(math.log(max(aod, 0.02) / 0.15) / 1.1) ** 2)) * (0.75 if rh > rh_lim else 1)
    B = 1.0 if lo <= 0.7 else 1 - (lo - 0.7) / 0.3 * 0.8
    if 0.2 <= lo <= 0.5:
        B *= 1.05
    if fog:
        B *= 0.35
    H = 1 + 0.1 * (h / (h + m) if (h + m) > 0 else 0)
    E = 1.15 if rain_cleared else 1.0
    s = max(0.0, min(100.0, 100 * L * C * A * B * H * E))
    return s, {"L": L, "C": C, "A": A, "B": min(B, 1.0)}


def palette(s, hi, mid, aod, c, sub):
    if sub["L"] < 0.4 or sub["B"] < 0.5 or s < 8:
        return "灰白", ["#5E5D6B", "#8E8C98", "#B5B2B9"]
    if aod >= 0.4:
        return "暗紅", ["#3A2433", "#8E1E26", "#D9452B", "#E98A4A"]
    if hi > mid * 1.4 and hi >= 25:
        return "粉紫", ["#2E2C6E", "#6E4A9E", "#C8569C", "#F59FB5"]
    if c < 0.12:
        return "金黃漸層", ["#3B5BA8", "#9FB4D8", "#FFE29A", "#F7B042"]
    if s >= 70:
        return "橘紅火燒雲", ["#3A2D6A", "#B8283A", "#E2502E", "#F7A13B"]
    return "金黃到橘紅", ["#4C4F8E", "#C77A6A", "#F2A04A", "#FFD38A"]


def peak_window(event, hi, mid):
    """顏色最濃的時間窗（相對日出/日落的分鐘）。"""
    if hi > mid and hi >= 20:
        w = (8, 20)
    elif mid >= 20:
        w = (0, 10)
    else:
        w = (-8, 3)
    return w if event == "sunset" else (-w[1], -w[0])


def grade(s):
    return "火燒雲" if s >= 80 else "很美" if s >= 60 else "不錯" if s >= 30 else "普通"


def reasons(d):
    r = []
    if d["path_low"] >= 60:
        r.append(f"太陽方向遠方低雲多（{d['path_low']:.0f}%），光線容易被擋")
    elif d["path_low"] <= 20:
        r.append(f"太陽方向遠方很通透（低雲 {d['path_low']:.0f}%）")
    canvas = 100 * (1 - (1 - d["high"] / 100) * (1 - d["mid"] / 100))
    if 30 <= canvas <= 75:
        r.append(f"頭頂中高雲 {canvas:.0f}%，是好畫布")
    elif canvas < 10:
        r.append("頭頂幾乎無雲，只會有乾淨的漸層")
    elif canvas > 85:
        r.append(f"中高雲太厚（{canvas:.0f}%），可能整片灰")
    if d["mountain"]:
        if d["low"] >= 50:
            r.append(f"腳下低雲 {d['low']:.0f}%，有機會看到雲海")
    elif d["low"] >= 70:
        r.append(f"本地低雲 {d['low']:.0f}%，可能陰天")
    if d["fog"]:
        r.append("清晨溫度接近露點、風弱，可能起霧")
    if d["aod"] >= 0.4:
        r.append(f"氣膠偏多（AOD {d['aod']:.2f}），色彩會比較混濁")
    elif d["aod"] <= 0.2:
        r.append(f"空氣乾淨（AOD {d['aod']:.2f}）")
    if d["rain_cleared"]:
        r.append("雨剛停，空氣清透加分")
    return r


def sea_score(low, path_low, mid, hi, rh, fog):
    """雲海指數 0–100：腳下（本地與光路）低雲越厚、上方中高雲越少、山頂沒被雲包住，分數越高。
    只用低雲量與山頂濕度估算，沒有雲頂高度資料，所以是指數而不是機率。"""
    if fog:
        return 0
    below = max(0.0, min(1.0, (max(low, path_low) - 35) / 55))      # 低雲 35% 以下幾乎不會有雲海，90% 滿分
    above = 1 - 0.7 * max(mid, hi) / 100                              # 上方被中高雲蓋住會變灰
    dry = 1.0 if rh < 88 else max(0.0, (98 - rh) / 10)                # 山頂濕度接近飽和代表可能在雲裡
    return round(100 * below * above * dry)


def inputs(loc, pathd, aq, t, ev, mountain):
    """把 Open-Meteo 逐時資料整理成評分需要的輸入（預測與事後驗證共用同一套）。"""
    g = lambda name: at(loc[name], loc["time"], t)
    low, mid, hi = g("cloud_cover_low"), g("cloud_cover_mid"), g("cloud_cover_high")
    if low is None or mid is None or hi is None:
        return None
    profile = [at(p["cloud_cover_low"], p["time"], t) or 0 for p in pathd]
    path_low = sum(w * v for w, v in zip(PATH_W, profile))
    rh = g("relative_humidity_2m") or 70
    tdd = (g("temperature_2m") or 20) - (g("dew_point_2m") or 15)
    wind = g("wind_speed_10m") or 10
    vis = g("visibility")
    aod = at(aq["hourly"]["aerosol_optical_depth"], aq["hourly"]["time"], t)
    pm = at(aq["hourly"]["pm2_5"], aq["hourly"]["time"], t)
    aod = aod if aod is not None else 0.2
    # 雨後清空：事件前 1–3 小時有雨、前 1 小時已停
    ti = loc["time"].index(dt.datetime.fromisoformat(t).replace(minute=0).strftime("%Y-%m-%dT%H:%M"))
    pr = loc["precipitation"]
    rain_before = sum((pr[j] or 0) for j in range(max(0, ti - 3), max(0, ti - 1)))
    rain_now = (pr[ti] or 0) + (pr[ti - 1] or 0 if ti > 0 else 0)
    rain_cleared = rain_before >= 0.5 and rain_now < 0.1
    fog = (ev == "sunrise" and not mountain and tdd < 1.5 and wind < 7)
    if mountain and rh >= 98:
        fog = True  # 山頂被雲包住
    return dict(low=low, mid=mid, hi=hi, profile=profile, path_low=path_low, rh=rh, vis=vis, aod=aod, pm=pm,
                rain_cleared=rain_cleared, fog=fog)


NIGHT_HOURLY = "cloud_cover,cloud_cover_low,visibility,temperature_2m,wind_gusts_10m,snowfall"


def night_and_risk(d):
    """夜間逐時雲量（夜景、星空）與高山風險（低溫、陣風、降雪、能見度）；d 是景點的逐時決定性預報。"""
    idx = {t: i for i, t in enumerate(d["time"])}
    r = lambda v, n=0: None if v is None else round(v, n) if n else round(v)
    nights, risk = [], []
    dates = sorted({t[:10] for t in d["time"]})[:DAYS]
    for day in dates:
        nxt = (dt.date.fromisoformat(day) + dt.timedelta(days=1)).isoformat()
        hours = []
        for t in [f"{day}T{h:02d}:00" for h in range(18, 24)] + [f"{nxt}T{h:02d}:00" for h in range(0, 6)]:
            i = idx.get(t)
            if i is None or d["cloud_cover"][i] is None:
                continue
            vis = d["visibility"][i]
            hours.append([t[11:13], r(d["cloud_cover"][i]), r(d["cloud_cover_low"][i]),
                          None if vis is None else round(vis / 1000, 1), r(d["temperature_2m"][i]), r(d["wind_gusts_10m"][i])])
        if hours:
            nights.append({"date": day, "hours": hours})
        day_i = [idx[t] for t in (f"{day}T{h:02d}:00" for h in range(4, 21)) if t in idx]
        vals = lambda k: [d[k][i] for i in day_i if d[k][i] is not None]
        if day_i and vals("temperature_2m"):
            vs = vals("visibility")
            risk.append({"date": day, "tmin": r(min(vals("temperature_2m"))), "gust": r(max(vals("wind_gusts_10m") or [0])),
                         "snow": round(sum(vals("snowfall")), 1), "vis_min": None if not vs else round(min(vs) / 1000, 1)})
    return nights, risk


def hit(pred, obs):
    """命中：分數差在 15 分內，或落在同一個等級。"""
    return abs(pred - obs) <= 15 or grade(pred) == grade(obs)


def archive_and_verify(out_spots, spots, today):
    """存下「前一天的預測」，並用事後分析的雲量回算實際分數，統計近 30 天命中率。"""
    pred_dir = ARCHIVE / "pred"
    pred_dir.mkdir(parents=True, exist_ok=True)
    tomorrow = (today + dt.timedelta(days=1)).isoformat()
    run_at = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="minutes")
    snap = {f"{sp['id']}|{f['event']}": {"score": f["score"], "time": f["time"], "azimuth": f["azimuth"], "run": run_at,
                                         "model_version": MODEL_VERSION}
            for sp in out_spots if not sp.get("stale") for f in sp["forecasts"] if f["date"] == tomorrow}
    if snap:  # 同一天多次執行時，保留當天最後一次（仍是前一天做的預測）
        (pred_dir / f"{tomorrow}.json").write_text(json.dumps(snap, ensure_ascii=False, indent=0), encoding="utf-8")
    vfile = ARCHIVE / "verify.json"
    ver = json.loads(vfile.read_text(encoding="utf-8")) if vfile.exists() else []
    done = {(v["date"], v["spot"], v["event"]) for v in ver}
    by_id = {sp["id"]: sp for sp in spots}
    for pf in sorted(pred_dir.glob("*.json")):
        day = pf.stem
        age = (today - dt.date.fromisoformat(day)).days
        if age < 1 or age > 5:  # 事件結束後隔天才驗證；超過 5 天的不再補
            continue
        preds = json.loads(pf.read_text(encoding="utf-8"))
        for key, pr in preds.items():
            sid, ev = key.split("|")
            if (day, sid, ev) in done or sid not in by_id:
                continue
            obs = observed_score(by_id[sid], ev, day, pr["time"], pr["azimuth"], age)
            if obs is None:
                continue
            ver.append({"date": day, "spot": sid, "event": ev, "pred": pr["score"], "obs": obs})
            time.sleep(0.3)
    ver.sort(key=lambda v: (v["date"], v["spot"], v["event"]))
    vfile.write_text(json.dumps(ver, ensure_ascii=False, indent=0), encoding="utf-8")
    cutoff = (today - dt.timedelta(days=30)).isoformat()
    recent = [v for v in ver if v["date"] >= cutoff]
    def stats(rows):
        n = len(rows)
        return {"n": n, "hits": sum(hit(v["pred"], v["obs"]) for v in rows),
                "mae": None if not n else round(sum(abs(v["pred"] - v["obs"]) for v in rows) / n, 1)}
    return {"window_days": 30, "since": min((v["date"] for v in ver), default=None), "overall": stats(recent),
            "spots": {sid: stats([v for v in recent if v["spot"] == sid]) for sid in by_id},
            "recent": recent[-40:]}


def observed_score(sp, ev, day, hhmm, az, age):
    """用 Open-Meteo 事後的逐時資料（past_days）回算當時的分數，不含系集，代表「實際條件」的分數。"""
    t = f"{day}T{hhmm}"
    mountain = sp["elev"] >= 1500
    pts = [(sp["lat"], sp["lon"])] + [snap(*offset(sp["lat"], sp["lon"], az, k)) for k in PATH_KM]
    past = min(92, age + 1)
    det = get("https://api.open-meteo.com/v1/forecast", {
        "latitude": ",".join(str(p[0]) for p in pts), "longitude": ",".join(str(p[1]) for p in pts),
        "models": MODEL, "timezone": TZ, "past_days": past, "forecast_days": 1,
        "elevation": ",".join([str(sp["elev"])] + ["nan"] * len(PATH_KM)),
        "hourly": "cloud_cover_low,cloud_cover_mid,cloud_cover_high,relative_humidity_2m,"
                  "temperature_2m,dew_point_2m,precipitation,wind_speed_10m,visibility"})
    aq = get("https://air-quality-api.open-meteo.com/v1/air-quality", {
        "latitude": sp["lat"], "longitude": sp["lon"], "timezone": TZ, "past_days": past, "forecast_days": 1,
        "hourly": "aerosol_optical_depth,pm2_5"})
    try:
        inp = inputs(det[0]["hourly"], [x["hourly"] for x in det[1:]], aq, t, ev, mountain)
    except ValueError:
        return None
    if inp is None:
        return None
    s, _ = score(inp["hi"], inp["mid"], inp["low"], inp["path_low"], inp["aod"], inp["rh"], inp["rain_cleared"], ev, mountain, inp["fog"])
    return round(s)


def run():
    spots = json.loads((HERE / "spots.json").read_text(encoding="utf-8"))
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    out_spots = []
    # 上一次發布的 data.json（GitHub Actions 會先存成 prev.json），某景點這次抓不到時沿用
    prev = {}
    for cand in (Path("prev.json"), HERE.parent / "prev.json"):
        try:
            prev = {x["id"]: x for x in json.loads(cand.read_text(encoding="utf-8"))["spots"]}
            break
        except Exception:
            pass
    # ---- 1) 每個景點本身：夜間／風險逐時資料與日出日落時刻（同一批請求） ----
    night = Batch("https://api.open-meteo.com/v1/forecast", {
        "models": MODEL, "timezone": TZ, "forecast_days": DAYS + 1, "hourly": NIGHT_HOURLY, "daily": "sunrise,sunset"})
    nkey = {sp["id"]: night.add(sp["lat"], sp["lon"], sp["elev"]) for sp in spots}
    night.fetch()
    # ---- 2) 依日出／日落方位排出光路取樣點，合併成少數幾批請求 ----
    det = Batch("https://api.open-meteo.com/v1/forecast", {
        "models": MODEL, "timezone": TZ, "forecast_days": DAYS,
        "hourly": "cloud_cover_low,cloud_cover_mid,cloud_cover_high,relative_humidity_2m,"
                  "temperature_2m,dew_point_2m,precipitation,wind_speed_10m,visibility"})
    ens = Batch("https://ensemble-api.open-meteo.com/v1/ensemble", {
        "models": MODEL, "timezone": TZ, "forecast_days": DAYS,
        "hourly": "cloud_cover_low,cloud_cover_mid,cloud_cover_high"}, weight=3)
    aqb = Batch("https://air-quality-api.open-meteo.com/v1/air-quality", {
        "timezone": TZ, "forecast_days": DAYS, "hourly": "aerosol_optical_depth,pm2_5"})
    plan = {}
    for sp in spots:
        try:
            daily = night[nkey[sp["id"]]]["daily"]
        except KeyError:
            continue
        for ev in sp["events"]:
            t0_utc = dt.datetime.fromisoformat(daily[ev][0]) - dt.timedelta(hours=8)
            az = solar_azimuth(sp["lat"], sp["lon"], t0_utc)
            path = [snap(*offset(sp["lat"], sp["lon"], az, d)) for d in PATH_KM]
            plan[(sp["id"], ev)] = {
                "az": az,
                "det": [det.add(sp["lat"], sp["lon"], sp["elev"])] + [det.add(*p) for p in path],
                "ens": [ens.add(sp["lat"], sp["lon"], None)] + [ens.add(*p, None) for p in path],
                "aq": aqb.add(sp["lat"], sp["lon"], None)}
    for b in (det, ens, aqb):
        b.fetch()
    print(f"requests: night {len(night.pts)} pts, det {len(det.pts)}, ens {len(ens.pts)}, aq {len(aqb.pts)}", file=sys.stderr)
    # ---- 3) 逐景點計算 ----
    for sp in spots:
        try:
            mountain = sp["elev"] >= 1500
            sea_spot = mountain or "cloudsea" in sp.get("views", [])
            nd = night[nkey[sp["id"]]]
            daily = nd["daily"]
            fcs = []
            for ev in sp["events"]:
                pl = plan[(sp["id"], ev)]
                az = pl["az"]
                dets = [det[k] for k in pl["det"]]
                enss = [ens[k] for k in pl["ens"]]
                aq = aqb[pl["aq"]]
                loc, pathd = dets[0]["hourly"], [d["hourly"] for d in dets[1:]]
                eloc, epath = enss[0]["hourly"], [e["hourly"] for e in enss[1:]]
                members = sorted({k.split("_member")[1] for k in eloc if "_member" in k})
                for di in range(DAYS):
                    t = daily[ev][di]
                    tt = loc["time"]
                    inp = inputs(loc, pathd, aq, t, ev, mountain)
                    if inp is None:
                        continue
                    low, mid, hi, profile, path_low, rh, vis, aod, pm, rain_cleared, fog = (inp[k] for k in (
                        "low", "mid", "hi", "profile", "path_low", "rh", "vis", "aod", "pm", "rain_cleared", "fog"))
                    g = lambda name, src=loc: at(src[name], src["time"], t)
                    s, sub = score(hi, mid, low, path_low, aod, rh, rain_cleared, ev, mountain, fog)
                    # 系集
                    ms = []
                    for mbr in [""] + ["_member" + x for x in members]:
                        try:
                            el = at(eloc["cloud_cover_low" + mbr], eloc["time"], t)
                            em = at(eloc["cloud_cover_mid" + mbr], eloc["time"], t)
                            eh = at(eloc["cloud_cover_high" + mbr], eloc["time"], t)
                            ep = sum(w * (at(p["cloud_cover_low" + mbr], p["time"], t) or 0) for w, p in zip(PATH_W, epath))
                        except (KeyError, ValueError):
                            continue
                        if None in (el, em, eh):
                            continue
                        ms.append(score(eh, em, el, ep, aod, rh, rain_cleared, ev, mountain, fog)[0])
                    ms.sort()
                    n = len(ms)
                    pg = sum(x >= 60 for x in ms) / n if n else None
                    pf = sum(x >= 80 for x in ms) / n if n else None
                    pb = sum(x < 15 for x in ms) / n if n else None
                    p10 = ms[int(0.1 * (n - 1))] if n else None
                    p90 = ms[int(0.9 * (n - 1))] if n else None
                    c = 1 - (1 - hi / 100) * (1 - mid / 100)
                    det_s = s
                    if n:  # 標題分數：決定性預報與系集中位數各半，減少單一模式的大起大落
                        s = 0.5 * det_s + 0.5 * ms[n // 2]
                    pname, pcols = palette(s, hi, mid, aod, c, sub)
                    info = dict(path_low=path_low, high=hi, mid=mid, low=low, mountain=mountain, fog=fog,
                                aod=aod, rain_cleared=rain_cleared)
                    sea = mountain and low >= 50 and not fog
                    seai = sea_score(low, path_low, mid, hi, rh, fog) if sea_spot else None
                    fcs.append({
                        "date": t[:10], "event": ev, "time": t[11:16], "azimuth": round(az),
                        "score": round(s), "score_det": round(det_s), "grade": grade(s),
                        "p_good": None if pg is None else round(pg * 100), "p_fire": None if pf is None else round(pf * 100),
                        "p_blocked": None if pb is None else round(pb * 100),
                        "range": [None if p10 is None else round(p10), None if p90 is None else round(p90)],
                        "members": n,
                        "clouds": {"high": round(hi), "mid": round(mid), "low": round(low), "path_low": round(path_low)},
                        "path_profile": [round(v) for v in profile],
                        "aod": round(aod, 2), "pm25": None if pm is None else round(pm), "rh": round(rh),
                        "temp": None if g("temperature_2m") is None else round(g("temperature_2m")),
                        "visibility_km": None if vis is None else round(vis / 1000, 1),
                        "sub": {k: round(v, 2) for k, v in sub.items()},
                        "palette": pname, "colors": pcols, "peak": peak_window(ev, hi, mid),
                        "sea_of_clouds": sea, "sea_score": seai, "fog": fog, "reasons": reasons(info)})
            fcs.sort(key=lambda f: (f["date"], f["event"] != "sunrise"))
            nights, risk = night_and_risk(nd["hourly"])
            out_spots.append({k: sp[k] for k in ("id", "name", "region", "lat", "lon", "elev", "type", "events")}
                             | {k: sp[k] for k in ("views", "bortle") if k in sp}
                             | {"forecasts": fcs, "nights": nights, "risk": risk})
        except Exception as e:  # 單一景點失敗不影響其他景點
            print(f"skip {sp['id']}: {e}", file=sys.stderr)
            old = prev.get(sp["id"])
            if old:  # 沿用上一次成功的預測（只留今天以後），景點不會從 app 消失
                old = dict(old, forecasts=[f for f in old.get("forecasts", []) if f["date"] >= today.isoformat()],
                           nights=[n for n in old.get("nights", []) if n["date"] >= today.isoformat()],
                           risk=[r for r in old.get("risk", []) if r["date"] >= today.isoformat()], stale=True)
                out_spots.append(old)
                print(f"  kept previous forecast for {sp['id']}", file=sys.stderr)
    now = dt.datetime.now(dt.timezone(dt.timedelta(hours=8)))
    data = {"generated_at": now.isoformat(timespec="minutes"), "model": MODEL_NOTE, "model_version": MODEL_VERSION,
            "spots": out_spots}
    if ARCHIVE:
        try:
            data["verification"] = archive_and_verify(out_spots, spots, today)
        except Exception as e:  # 驗證失敗不影響預測發布
            print("verification skipped:", e)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "data.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    if ARCHIVE:  # 每次執行的完整原始預測（含模型版本）壓縮存檔，之後可以重算或校正
        raw = ARCHIVE / "raw" / now.strftime("%Y-%m")
        raw.mkdir(parents=True, exist_ok=True)
        body = json.dumps({k: v for k, v in data.items() if k != "verification"}, ensure_ascii=False).encode("utf-8")
        (raw / f"{now.strftime('%Y-%m-%dT%H%M')}.json.gz").write_bytes(gzip.compress(body, mtime=0))
        return data
    with open(HERE / "history.jsonl", "a", encoding="utf-8") as f:
        for sp in out_spots:
            for fc in sp["forecasts"]:
                f.write(json.dumps({"run": data["generated_at"], "spot": sp["id"], **{k: fc[k] for k in
                        ("date", "event", "time", "score", "p_good", "p_fire", "p_blocked", "clouds", "aod")}},
                        ensure_ascii=False) + "\n")
    return data


if __name__ == "__main__":
    d = run()
    for sp in d["spots"]:
        print(sp["name"], " | ".join(f"{f['date'][5:]} {'日出' if f['event']=='sunrise' else '夕陽'} {f['score']}({f['p_good']}%)"
                                    for f in sp["forecasts"][:4]))
