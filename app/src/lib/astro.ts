// 天文計算：太陽與月亮的高度、黃金／藍調時刻、月相、月出月落、暗空時段
// 採用常見的低精度天文公式（誤差約 1–2 分鐘），全部在裝置上計算，不需要網路。
// 台灣沒有日光節約時間，當地時間固定為 UTC+8。

const RAD = Math.PI / 180;
const E = RAD * 23.4397; // 黃赤交角
const TZ_MIN = 8 * 60;

const toDays = (ms: number) => ms / 864e5 + 2440587.5 - 2451545; // 距 J2000 的日數

function sunCoords(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: Math.asin(Math.sin(L) * Math.sin(E)), ra: Math.atan2(Math.sin(L) * Math.cos(E), Math.cos(L)), dist: 149598000 };
}

function moonCoords(d: number) {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  return {
    ra: Math.atan2(Math.sin(l) * Math.cos(E) - Math.tan(b) * Math.sin(E), Math.cos(l)),
    dec: Math.asin(Math.sin(b) * Math.cos(E) + Math.cos(b) * Math.sin(E) * Math.sin(l)),
    dist: 385001 - 20905 * Math.cos(M),
  };
}

function altitude(ra: number, dec: number, d: number, lat: number, lon: number) {
  const H = RAD * (280.16 + 360.9856235 * d) + RAD * lon - ra;
  const phi = RAD * lat;
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) / RAD;
}

export const sunAlt = (ms: number, lat: number, lon: number) => { const d = toDays(ms); const s = sunCoords(d); return altitude(s.ra, s.dec, d, lat, lon); };
/** 地月距離（公里），低於約 36 萬公里的滿月常被稱為超級月亮 */
export const moonDist = (ms: number) => moonCoords(toDays(ms)).dist;
/** 任一天體（赤經、赤緯，度）的高度 */
export const raDecAlt = (raDeg: number, decDeg: number, ms: number, lat: number, lon: number) => altitude(RAD * raDeg, RAD * decDeg, toDays(ms), lat, lon);
/** 銀河核心（人馬座 A*，赤經 266.4°、赤緯 −28.9°）的高度 */
export const gcAlt = (ms: number, lat: number, lon: number) => altitude(RAD * 266.405, RAD * -28.936, toDays(ms), lat, lon);
export const moonAlt = (ms: number, lat: number, lon: number) => { const d = toDays(ms); const m = moonCoords(d); return altitude(m.ra, m.dec, d, lat, lon); };

/** 月亮被照亮的比例（0–1）與相位（0 新月、0.25 上弦、0.5 滿月、0.75 下弦） */
export function moonPhase(ms: number) {
  const d = toDays(ms);
  const s = sunCoords(d), m = moonCoords(d);
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(s.dist * Math.sin(phi), m.dist - s.dist * Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  return { fraction: (1 + Math.cos(inc)) / 2, phase: 0.5 + (0.5 * inc * (angle < 0 ? -1 : 1)) / Math.PI };
}

export function phaseName(p: number) {
  if (p < 0.03 || p > 0.97) return '新月';
  if (p < 0.22) return '眉月';
  if (p < 0.28) return '上弦月';
  if (p < 0.47) return '盈凸月';
  if (p < 0.53) return '滿月';
  if (p < 0.72) return '虧凸月';
  if (p < 0.78) return '下弦月';
  return '殘月';
}

/** 當地日期 YYYY-MM-DD 的 00:00（UTC 毫秒） */
export const localMidnight = (date: string) => Date.parse(`${date}T00:00:00Z`) - TZ_MIN * 60e3;
/** UTC 毫秒 → 當地 HH:MM */
export function hhmm(ms: number) {
  const t = new Date(ms + TZ_MIN * 60e3);
  return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
}

type Cross = { ms: number; up: boolean };
/** 在 [from, to) 之間每分鐘取樣，找出高度穿過 h 的時刻 */
function crossings(f: (ms: number) => number, h: number, from: number, to: number): Cross[] {
  const out: Cross[] = [];
  let prev = f(from) - h;
  for (let t = from + 60e3; t <= to; t += 60e3) {
    const cur = f(t) - h;
    if ((prev < 0) !== (cur < 0)) out.push({ ms: t, up: cur >= 0 });
    prev = cur;
  }
  return out;
}

export type Window = { start: number; end: number };
export type DayLight = {
  sunrise?: number; sunset?: number;
  morningBlue?: Window; morningGolden?: Window; eveningGolden?: Window; eveningBlue?: Window;
  moonrise?: number; moonset?: number;
  moon: { fraction: number; phase: number; name: string };
  /** 當晚（當天傍晚到隔天清晨）太陽低於 -18° 且月亮在地平線下的時段 */
  darkNoMoon: Window[];
  /** 當晚天文暗夜（太陽低於 -18°），不考慮月亮 */
  astroNight?: Window;
};

/** 某地某日的光線時段。日出日落取太陽上緣與大氣折射（-0.833°）。 */
export function dayLight(date: string, lat: number, lon: number): DayLight {
  const t0 = localMidnight(date), t1 = t0 + 864e5;
  const sun = (ms: number) => sunAlt(ms, lat, lon);
  const first = (h: number, up: boolean, from = t0, to = t1) => crossings(sun, h, from, to).find((c) => c.up === up)?.ms;
  const sunrise = first(-0.833, true), sunset = first(-0.833, false);
  const mB0 = first(-6, true), mG0 = first(-4, true), mG1 = first(6, true);
  const eG0 = first(6, false), eB0 = first(-4, false), eB1 = first(-6, false);
  const win = (a?: number, b?: number) => (a != null && b != null && b > a ? { start: a, end: b } : undefined);
  const moonC = crossings((ms) => moonAlt(ms, lat, lon), 0.133, t0, t1);
  const noon = t0 + 12 * 3600e3;
  const ph = moonPhase(noon + 9 * 3600e3); // 以當晚 21:00 的月相為準
  // 當晚：當天 12:00 到隔天 12:00
  const nightFrom = noon, nightTo = noon + 864e5;
  const dark: Window[] = [];
  let open: number | null = null, astroStart: number | undefined, astroEnd: number | undefined;
  for (let t = nightFrom; t <= nightTo; t += 5 * 60e3) {
    const sd = sun(t) < -18;
    if (sd && astroStart == null) astroStart = t;
    if (!sd && astroStart != null && astroEnd == null && t > astroStart) astroEnd = t;
    const ok = sd && moonAlt(t, lat, lon) < 0;
    if (ok && open == null) open = t;
    if (!ok && open != null) { if (t - open >= 30 * 60e3) dark.push({ start: open, end: t }); open = null; }
  }
  return {
    sunrise, sunset,
    morningBlue: win(mB0, mG0), morningGolden: win(mG0, mG1), eveningGolden: win(eG0, eB0), eveningBlue: win(eB0, eB1),
    moonrise: moonC.find((c) => c.up)?.ms, moonset: moonC.find((c) => !c.up)?.ms,
    moon: { ...ph, name: phaseName(ph.phase) },
    darkNoMoon: dark,
    astroNight: win(astroStart, astroEnd),
  };
}
