// 天際 Skyline 預測模型（與 phase0/predict.py 同一套規則，供「目前位置」在手機上即時計算）

export type EventKind = 'sunrise' | 'sunset';

export type Forecast = {
  date: string;
  event: EventKind;
  time: string;
  azimuth: number;
  score: number;
  score_det?: number;
  grade: string;
  p_good: number | null;
  p_fire: number | null;
  p_blocked: number | null;
  range: [number | null, number | null];
  members: number;
  clouds: { high: number; mid: number; low: number; path_low: number };
  path_profile?: number[];
  aod: number;
  pm25: number | null;
  rh: number;
  temp?: number | null;
  visibility_km: number | null;
  sub: { L: number; C: number; A: number; B: number };
  palette: string;
  colors: string[];
  peak: [number, number];
  sea_of_clouds: boolean;
  /** 雲海指數 0–100（只有高山或雲海景點有） */
  sea_score?: number | null;
  fog: boolean;
  reasons: string[];
};

export type Spot = {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  elev: number;
  type: string;
  events: EventKind[];
  /** 適合的景觀類型：sunrise、sunset、cloudsea、stars、nightview */
  views?: string[];
  /** 這次更新沒抓到，沿用上一次的預測 */
  stale?: boolean;
  /** 光害等級估計（Bortle 1–9，依地點類型粗估） */
  bortle?: number;
  forecasts: Forecast[];
  /** 夜間逐時：[時, 總雲量%, 低雲%, 能見度km, 氣溫°C, 陣風km/h]，當天 18 時到隔天 05 時 */
  nights?: { date: string; hours: [string, number | null, number | null, number | null, number | null, number | null][] }[];
  /** 白天（04–20 時）風險指標 */
  risk?: { date: string; tmin: number | null; gust: number | null; snow: number; vis_min: number | null }[];
};

export type VerifyStats = { n: number; hits: number; mae: number | null };
export type Verification = {
  window_days: number; since: string | null; overall: VerifyStats; spots: Record<string, VerifyStats>;
  recent: { date: string; spot: string; event: EventKind; pred: number; obs: number }[];
};
export type SpotsData = { generated_at: string; model: string; model_version?: string; spots: Spot[]; verification?: Verification };

const TZ = 'Asia/Taipei';
const DAYS = 7;
const MODEL = 'ecmwf_ifs025';
const PATH_KM = [25, 50, 100, 150, 200, 300];
const PATH_W = [0.05, 0.15, 0.25, 0.25, 0.2, 0.1];
const EPATH_IDX = [1, 2, 4]; // 系集只取 50 / 100 / 200 km，減少手機流量
const EPATH_W = [0.3, 0.4, 0.3];
const R = 6371;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function offset(lat: number, lon: number, az: number, dKm: number): [number, number] {
  const p1 = rad(lat), l1 = rad(lon), a = rad(az), dr = dKm / R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(dr) + Math.cos(p1) * Math.sin(dr) * Math.cos(a));
  const l2 = l1 + Math.atan2(Math.sin(a) * Math.sin(dr) * Math.cos(p1), Math.cos(dr) - Math.sin(p1) * Math.sin(p2));
  return [Math.round(deg(p2) * 1e4) / 1e4, Math.round(deg(l2) * 1e4) / 1e4];
}

/** NOAA 近似公式：太陽方位角（北 = 0，順時針）。whenUtc 為 UTC 時間。 */
export function solarAzimuth(lat: number, lon: number, whenUtc: Date): number {
  const start = Date.UTC(whenUtc.getUTCFullYear(), 0, 1);
  const doy = Math.floor((whenUtc.getTime() - start) / 864e5) + 1;
  const hr = whenUtc.getUTCHours() + whenUtc.getUTCMinutes() / 60;
  const g = ((2 * Math.PI) / 365) * (doy - 1 + (hr - 12) / 24);
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g)
    + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g)
    - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const tst = hr * 60 + eqt + 4 * lon;
  const ha = rad(tst / 4 - 180);
  const phi = rad(lat);
  const az = deg(Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi)));
  return (az + 180 + 360) % 360;
}

type Hourly = Record<string, (number | null)[]> & { time: string[] };

function at(series: (number | null)[] | undefined, times: string[], tLocal: string): number | null {
  if (!series) return null;
  const key = tLocal.slice(0, 13) + ':00';
  const i = times.indexOf(key);
  if (i < 0) return null;
  const v0 = series[i];
  const v1 = i + 1 < series.length ? series[i + 1] : v0;
  if (v0 == null || v1 == null) return v0 ?? v1 ?? null;
  const f = Number(tLocal.slice(14, 16)) / 60;
  return v0 + (v1 - v0) * f;
}

export function score(hi: number, mid: number, low: number, pathLow: number, aod: number, rh: number,
  rainCleared: boolean, event: EventKind, mountain: boolean, fog: boolean) {
  const h = hi / 100, m = mid / 100;
  let lo = low / 100, p = pathLow / 100;
  if (mountain) { p *= 0.35; lo = 0; }
  const c = 1 - (1 - h) * (1 - m);
  const C = 0.15 + 0.85 * Math.exp(-(((c - 0.55) / 0.28) ** 2));
  const L = (1 - p) ** 1.6;
  const rhLim = event === 'sunrise' ? 95 : 90;
  const A = (0.4 + 0.6 * Math.exp(-((Math.log(Math.max(aod, 0.02) / 0.15) / 1.1) ** 2))) * (rh > rhLim ? 0.75 : 1);
  let B = lo <= 0.7 ? 1 : 1 - ((lo - 0.7) / 0.3) * 0.8;
  if (lo >= 0.2 && lo <= 0.5) B *= 1.05;
  if (fog) B *= 0.35;
  const H = 1 + 0.1 * (h + m > 0 ? h / (h + m) : 0);
  const E = rainCleared ? 1.15 : 1;
  const s = Math.max(0, Math.min(100, 100 * L * C * A * B * H * E));
  return { s, sub: { L, C, A, B: Math.min(B, 1) } };
}

export function palette(s: number, hi: number, mid: number, aod: number, c: number, sub: { L: number; B: number }): [string, string[]] {
  if (sub.L < 0.4 || sub.B < 0.5 || s < 8) return ['灰白', ['#5E5D6B', '#8E8C98', '#B5B2B9']];
  if (aod >= 0.4) return ['暗紅', ['#3A2433', '#8E1E26', '#D9452B', '#E98A4A']];
  if (hi > mid * 1.4 && hi >= 25) return ['粉紫', ['#2E2C6E', '#6E4A9E', '#C8569C', '#F59FB5']];
  if (c < 0.12) return ['金黃漸層', ['#3B5BA8', '#9FB4D8', '#FFE29A', '#F7B042']];
  if (s >= 70) return ['橘紅火燒雲', ['#3A2D6A', '#B8283A', '#E2502E', '#F7A13B']];
  return ['金黃到橘紅', ['#4C4F8E', '#C77A6A', '#F2A04A', '#FFD38A']];
}

export function peakWindow(event: EventKind, hi: number, mid: number): [number, number] {
  const w: [number, number] = hi > mid && hi >= 20 ? [8, 20] : mid >= 20 ? [0, 10] : [-8, 3];
  return event === 'sunset' ? w : [-w[1], -w[0]];
}

export const grade = (s: number) => (s >= 80 ? '火燒雲' : s >= 60 ? '很美' : s >= 30 ? '不錯' : '普通');

function reasons(d: { path_low: number; high: number; mid: number; low: number; mountain: boolean; fog: boolean; aod: number; rain: boolean }) {
  const r: string[] = [];
  if (d.path_low >= 60) r.push(`太陽方向遠方低雲多（${d.path_low.toFixed(0)}%），光線容易被擋`);
  else if (d.path_low <= 20) r.push(`太陽方向遠方很通透（低雲 ${d.path_low.toFixed(0)}%）`);
  const canvas = 100 * (1 - (1 - d.high / 100) * (1 - d.mid / 100));
  if (canvas >= 30 && canvas <= 75) r.push(`頭頂中高雲 ${canvas.toFixed(0)}%，是好畫布`);
  else if (canvas < 10) r.push('頭頂幾乎無雲，只會有乾淨的漸層');
  else if (canvas > 85) r.push(`中高雲太厚（${canvas.toFixed(0)}%），可能整片灰`);
  if (d.mountain) { if (d.low >= 50) r.push(`腳下低雲 ${d.low.toFixed(0)}%，有機會看到雲海`); }
  else if (d.low >= 70) r.push(`本地低雲 ${d.low.toFixed(0)}%，可能陰天`);
  if (d.fog) r.push('清晨溫度接近露點、風弱，可能起霧');
  if (d.aod >= 0.4) r.push(`氣膠偏多（AOD ${d.aod.toFixed(2)}），色彩會比較混濁`);
  else if (d.aod <= 0.2) r.push(`空氣乾淨（AOD ${d.aod.toFixed(2)}）`);
  if (d.rain) r.push('雨剛停，空氣清透加分');
  return r;
}

async function getJson(url: string, params: Record<string, string | number>) {
  const q = Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(String(v)).replace(/%2C/g, ',')}`).join('&');
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${url}?${q}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise((res) => setTimeout(res, 800 * (i + 1)));
    }
  }
}

/** 計算任意座標未來 7 天的日出與夕陽預測。 */
export async function forecastFor(lat: number, lon: number, elev = 0): Promise<Forecast[]> {
  const base = await getJson('https://api.open-meteo.com/v1/forecast', {
    latitude: lat, longitude: lon, daily: 'sunrise,sunset', timezone: TZ, forecast_days: DAYS,
  });
  const mountain = elev >= 1500;
  const out: Forecast[] = [];
  const aqP = getJson('https://air-quality-api.open-meteo.com/v1/air-quality', {
    latitude: lat, longitude: lon, timezone: TZ, forecast_days: DAYS, hourly: 'aerosol_optical_depth,pm2_5',
  });
  for (const ev of ['sunrise', 'sunset'] as EventKind[]) {
    const t0: string = base.daily[ev][0];
    const t0utc = new Date(Date.parse(t0 + ':00+08:00'));
    const az = solarAzimuth(lat, lon, t0utc);
    const pts: [number, number][] = [[lat, lon], ...PATH_KM.map((d) => offset(lat, lon, az, d))];
    const epts = [pts[0], ...EPATH_IDX.map((i) => pts[i + 1])];
    const [det, ens, aq] = await Promise.all([
      getJson('https://api.open-meteo.com/v1/forecast', {
        latitude: pts.map((p) => p[0]).join(','), longitude: pts.map((p) => p[1]).join(','),
        models: MODEL, timezone: TZ, forecast_days: DAYS,
        hourly: 'cloud_cover_low,cloud_cover_mid,cloud_cover_high,relative_humidity_2m,temperature_2m,dew_point_2m,precipitation,wind_speed_10m,visibility',
      }),
      getJson('https://ensemble-api.open-meteo.com/v1/ensemble', {
        latitude: epts.map((p) => p[0]).join(','), longitude: epts.map((p) => p[1]).join(','),
        models: MODEL, timezone: TZ, forecast_days: DAYS, hourly: 'cloud_cover_low,cloud_cover_mid,cloud_cover_high',
      }).catch(() => null),
      aqP.catch(() => null),
    ]);
    const loc: Hourly = det[0].hourly;
    const pathd: Hourly[] = det.slice(1).map((d: any) => d.hourly);
    const eloc: Hourly | null = ens ? ens[0].hourly : null;
    const epath: Hourly[] = ens ? ens.slice(1).map((e: any) => e.hourly) : [];
    const members = eloc ? Object.keys(eloc).filter((k) => k.startsWith('cloud_cover_low_member')).map((k) => k.slice('cloud_cover_low'.length)) : [];
    for (let di = 0; di < DAYS; di++) {
      const t: string = base.daily[ev][di];
      if (!t) continue;
      const g = (name: string) => at(loc[name], loc.time, t);
      const low = g('cloud_cover_low'), mid = g('cloud_cover_mid'), hi = g('cloud_cover_high');
      if (low == null || mid == null || hi == null) continue;
      const profile = pathd.map((p) => at(p.cloud_cover_low, p.time, t) ?? 0);
      const pathLow = profile.reduce((s, v, i) => s + PATH_W[i] * v, 0);
      const rh = g('relative_humidity_2m') ?? 70;
      const tdd = (g('temperature_2m') ?? 20) - (g('dew_point_2m') ?? 15);
      const wind = g('wind_speed_10m') ?? 10;
      const vis = g('visibility');
      const aod = (aq && at(aq.hourly.aerosol_optical_depth, aq.hourly.time, t)) ?? 0.2;
      const pm = aq ? at(aq.hourly.pm2_5, aq.hourly.time, t) : null;
      const ti = loc.time.indexOf(t.slice(0, 13) + ':00');
      const pr = loc.precipitation;
      let rainBefore = 0;
      for (let j = Math.max(0, ti - 3); j < Math.max(0, ti - 1); j++) rainBefore += pr[j] ?? 0;
      const rainNow = (pr[ti] ?? 0) + (ti > 0 ? pr[ti - 1] ?? 0 : 0);
      const rain = rainBefore >= 0.5 && rainNow < 0.1;
      let fog = ev === 'sunrise' && !mountain && tdd < 1.5 && wind < 7;
      if (mountain && rh >= 98) fog = true;
      const det1 = score(hi, mid, low, pathLow, aod, rh, rain, ev, mountain, fog);
      const ms: number[] = [];
      if (eloc) {
        for (const mb of ['', ...members]) {
          const el = at(eloc['cloud_cover_low' + mb], eloc.time, t);
          const em = at(eloc['cloud_cover_mid' + mb], eloc.time, t);
          const eh = at(eloc['cloud_cover_high' + mb], eloc.time, t);
          if (el == null || em == null || eh == null) continue;
          const ep = epath.reduce((s, p, i) => s + EPATH_W[i] * (at(p['cloud_cover_low' + mb], p.time, t) ?? 0), 0);
          ms.push(score(eh, em, el, ep, aod, rh, rain, ev, mountain, fog).s);
        }
      }
      ms.sort((a, b) => a - b);
      const n = ms.length;
      const s = n ? 0.5 * det1.s + 0.5 * ms[n >> 1] : det1.s;
      const c = 1 - (1 - hi / 100) * (1 - mid / 100);
      const [pname, cols] = palette(s, hi, mid, aod, c, det1.sub);
      const frac = (f: (x: number) => boolean) => (n ? Math.round((ms.filter(f).length / n) * 100) : null);
      out.push({
        date: t.slice(0, 10), event: ev, time: t.slice(11, 16), azimuth: Math.round(az),
        score: Math.round(s), score_det: Math.round(det1.s), grade: grade(s),
        p_good: frac((x) => x >= 60), p_fire: frac((x) => x >= 80), p_blocked: frac((x) => x < 15),
        range: n ? [Math.round(ms[Math.floor(0.1 * (n - 1))]), Math.round(ms[Math.floor(0.9 * (n - 1))])] : [null, null],
        members: n,
        clouds: { high: Math.round(hi), mid: Math.round(mid), low: Math.round(low), path_low: Math.round(pathLow) },
        path_profile: profile.map((v) => Math.round(v)),
        aod: Math.round(aod * 100) / 100, pm25: pm == null ? null : Math.round(pm), rh: Math.round(rh),
        temp: g('temperature_2m') == null ? null : Math.round(g('temperature_2m')!),
        visibility_km: vis == null ? null : Math.round(vis / 100) / 10,
        sub: { L: +det1.sub.L.toFixed(2), C: +det1.sub.C.toFixed(2), A: +det1.sub.A.toFixed(2), B: +det1.sub.B.toFixed(2) },
        palette: pname, colors: cols, peak: peakWindow(ev, hi, mid),
        sea_of_clouds: mountain && low >= 50 && !fog, fog,
        reasons: reasons({ path_low: pathLow, high: hi, mid, low, mountain, fog, aod, rain }),
      });
    }
  }
  out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return out;
}

export const DATA_URL = 'https://greathankyun.github.io/skyline/data.json';

export async function fetchSpots(): Promise<SpotsData> {
  const r = await fetch(DATA_URL + '?t=' + Math.floor(Date.now() / 6e5));
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export function nowTaipei(): string {
  return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16);
}
