"""離線測試用的假 Open-Meteo：依座標產生固定的逐時資料，回應格式與真的 API 相同。
光路點（elevation=nan 或未指定）以 0.25° 網格取值，所以新舊取樣方式在同一格會拿到相同數字。"""
import datetime as dt, math

START = dt.date(2026, 12, 4)


def _val(seed, i, lo=0, hi=100):
    v = (math.sin(seed * 12.9898 + i * 0.37) * 43758.5453) % 1
    return round(lo + (hi - lo) * v, 1)


def _loc(lat, lon, elev, days, hourly, daily, ensemble, past=0):
    exact = elev not in (None, "nan", "None")
    if not exact:
        lat, lon = round(lat * 4) / 4, round(lon * 4) / 4
    seed = lat * 7.1 + lon * 3.3 + (float(elev) / 1000 if exact else 0)
    start = START - dt.timedelta(days=past)
    n = (days + past) * 24
    times = [(dt.datetime.combine(start, dt.time()) + dt.timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(n)]
    out = {"hourly": {"time": times}}
    names = hourly.split(",")
    suffixes = [""] + ([f"_member{m:02d}" for m in range(1, 51)] if ensemble else [])
    for k, name in enumerate(names):
        for sfx in suffixes:
            s2 = seed + k * 1.7 + (len(sfx) and int(sfx[-2:]) * 0.11)
            if name in ("precipitation", "snowfall"):
                arr = [max(0, _val(s2, i, -3, 2)) for i in range(n)]
            elif name == "aerosol_optical_depth":
                arr = [_val(s2, i, 0.05, 0.6) for i in range(n)]
            elif name in ("temperature_2m", "dew_point_2m"):
                arr = [_val(s2, i, 5, 25) for i in range(n)]
            elif name in ("wind_speed_10m", "wind_gusts_10m"):
                arr = [_val(s2, i, 0, 50) for i in range(n)]
            elif name == "visibility":
                arr = [_val(s2, i, 2000, 40000) for i in range(n)]
            else:
                arr = [_val(s2, i) for i in range(n)]
            out["hourly"][name + sfx] = arr
    if daily:
        dd = [(start + dt.timedelta(days=d)).isoformat() for d in range(days + past)]
        out["daily"] = {"time": dd, "sunrise": [f"{d}T06:{20 + int(lat) % 10:02d}" for d in dd],
                        "sunset": [f"{d}T17:{5 + int(lon) % 10:02d}" for d in dd]}
    return out


def fake_get(url, params, tries=1):
    lats = [float(x) for x in str(params["latitude"]).split(",")]
    lons = [float(x) for x in str(params["longitude"]).split(",")]
    elevs = str(params.get("elevation", "")).split(",") if "elevation" in params else [None] * len(lats)
    res = [_loc(a, b, e, int(params.get("forecast_days", 7)), params.get("hourly", ""), params.get("daily"),
                "ensemble" in url, int(params.get("past_days", 0))) for a, b, e in zip(lats, lons, elevs)]
    return res if len(res) > 1 else res[0]
