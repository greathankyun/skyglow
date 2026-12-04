// 別人沒有的功能：一晚行程（夜景、星空）、與事後分析一致率、高山風險、開車時間、出發前最後確認、推播訂閱
// 資料來源：data.json（Open-Meteo 逐時夜間雲量、風險指標、事後驗證）、裝置天文計算、
// OSRM 路線服務、中央氣象署衛星雲圖與雷達圖、ntfy.sh 推播。沒有任何假資料。
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Image, Linking } from 'react-native';
import type { Forecast, Spot } from './lib/model';
import { dayLight, hhmm, localMidnight, moonAlt, moonPhase, sunAlt, gcAlt, raDecAlt, moonDist } from './lib/astro';
import { LIVECAMS } from './livecams';
import { CamPlayer } from './livecam';
import { T, ds, Card, Icon, Button, Chip, ChipRow, gradeColor, evName, dayLabel } from './theme';
import { CardHead, StateCard } from './widgets';
import { useApp, isMountain, DEFAULT_LOC, areaOf } from './data';

export const NTFY_ALL = 'skyline-tw-alerts';
export const ntfyTopic = (id: string) => `skyline-tw-${id}`;
const ROAD_URL = 'https://1968.thb.gov.tw/';
const hourMs = (date: string, h: string) => localMidnight(date) + ((+h < 12 ? +h + 24 : +h) * 3600e3);

/* ---------------- 夜景與星空 ---------------- */
/** 星空分數：天色要夠暗（太陽低於 -18° 為 1、-12° 到 -18° 為 0.5），雲越少越好，月亮在天上時依亮面扣分 */
export function starScore(lat: number, lon: number, ms: number, cloud: number | null, bortle?: number) {
  if (cloud == null) return null;
  const s = sunAlt(ms, lat, lon);
  const dark = s < -18 ? 1 : s < -12 ? 0.5 : 0;
  if (!dark) return 0;
  const moon = moonAlt(ms, lat, lon) > 0 ? moonPhase(ms).fraction : 0;
  return Math.round(100 * dark * Math.pow(1 - cloud / 100, 1.5) * (1 - 0.6 * moon) * lpFactor(bortle));
}
/** 光害扣分：Bortle 3 以下不扣，城市（8–9）只剩兩成。沒有估計值（我的位置）時不扣。 */
export const lpFactor = (b?: number) => (b == null ? 1 : b <= 3 ? 1 : b === 4 ? 0.85 : b === 5 ? 0.7 : b === 6 ? 0.5 : b === 7 ? 0.35 : 0.2);
export const lpName = (b?: number) => (b == null ? '未估計' : b <= 3 ? '暗空' : b <= 4 ? '郊外' : b <= 5 ? '鄉村' : b <= 6 ? '近郊' : '城市');

/** 景點適合的景觀類型（資料有 views 就用，沒有就由事件與海拔推得） */
export function viewsOf(x: Spot): string[] {
  if (x.views) return x.views;
  const v: string[] = [...x.events];
  if (x.elev >= 1500) v.push('cloudsea', 'stars');
  return v;
}
export const hasView = (x: Spot, v: string) => viewsOf(x).includes(v);
/** 某天的雲海指數：取日出與夕陽中較高者 */
export function seaOf(x: Spot, date: string) {
  const fs = x.forecasts.filter((f) => f.date === date && f.sea_score != null);
  return fs.sort((a, b) => (b.sea_score ?? 0) - (a.sea_score ?? 0))[0] ?? null;
}
export const seaGrade = (s: number) => (s >= 70 ? '機會很高' : s >= 45 ? '有機會' : s >= 20 ? '機會低' : '不太可能');

/* ---------------- 流星雨 ---------------- */
/** 主要流星雨（國際流星組織 IMO 年曆的典型極大日期與天頂每時出現率 ZHR；每年日期可能差 1 天） */
export const SHOWERS = [
  { name: '象限儀座', md: '01-03', zhr: 110, ra: 230, dec: 49 },
  { name: '天琴座', md: '04-22', zhr: 18, ra: 271, dec: 34 },
  { name: '寶瓶座 η', md: '05-06', zhr: 50, ra: 338, dec: -1 },
  { name: '寶瓶座 δ 南', md: '07-30', zhr: 25, ra: 340, dec: -16 },
  { name: '英仙座', md: '08-12', zhr: 100, ra: 48, dec: 58 },
  { name: '獵戶座', md: '10-21', zhr: 20, ra: 95, dec: 16 },
  { name: '獅子座', md: '11-17', zhr: 15, ra: 152, dec: 22 },
  { name: '雙子座', md: '12-14', zhr: 150, ra: 112, dec: 33 },
  { name: '小熊座', md: '12-22', zhr: 10, ra: 217, dec: 76 },
];
export type Shower = (typeof SHOWERS)[number] & { date: string };
/** 從某天起算，接下來的流星雨（含極大日前後各 1 晚仍算在內） */
export function upcomingShowers(from: string, n = 3): Shower[] {
  const y = +from.slice(0, 4);
  const all = [y, y + 1].flatMap((yy) => SHOWERS.map((s) => ({ ...s, date: `${yy}-${s.md}` })));
  const start = new Date(Date.parse(from + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  return all.filter((s) => s.date >= start).slice(0, n);
}
/** 某景點在流星雨當晚每小時大約能看到幾顆：ZHR × 輻射點高度 × 星空條件（雲、月光、光害） */
export function meteorPlan(x: Spot, sh: Shower) {
  const n = x.nights?.find((k) => k.date === sh.date);
  if (!n) return null;
  return n.hours.map(([h, cloud]) => {
    const ms = hourMs(sh.date, h);
    const alt = raDecAlt(sh.ra, sh.dec, ms, x.lat, x.lon);
    const sky = starScore(x.lat, x.lon, ms, cloud, x.bortle);
    const rate = sky == null || alt <= 0 ? 0 : Math.round(sh.zhr * Math.sin((alt * Math.PI) / 180) * (sky / 100));
    return { h, alt: Math.round(alt), cloud, rate };
  });
}
/** 夜景通透度：看景點附近的低雲，越少越清楚 */
const viewScore = (low: number | null) => (low == null ? null : Math.round(100 - low));

export type NightHour = { h: string; ms: number; cloud: number | null; low: number | null; star: number | null; view: number | null; temp: number | null; gust: number | null };
export function nightPlan(x: Spot, date: string): NightHour[] | null {
  const n = x.nights?.find((k) => k.date === date);
  if (!n) return null;
  return n.hours.map(([h, cloud, low, , temp, gust]) => {
    const ms = hourMs(date, h);
    return { h, ms, cloud, low, star: starScore(x.lat, x.lon, ms, cloud, x.bortle), view: viewScore(low), temp, gust };
  });
}
export const bestOf = (hs: NightHour[], k: 'star' | 'view') =>
  hs.reduce<NightHour | null>((b, c) => (c[k] != null && (b == null || (c[k] as number) > (b[k] as number)) ? c : b), null);
export const starGrade = (s: number) => (s >= 80 ? '絕佳' : s >= 60 ? '很美' : s >= 30 ? '不錯' : '普通');

export function NightCard({ x, date }: { x: Spot; date: string }) {
  const { today } = useApp();
  const hs = useMemo(() => nightPlan(x, date), [x, date]);
  const L = useMemo(() => dayLight(date, x.lat, x.lon), [date, x.lat, x.lon]);
  if (!hs) {
    return (
      <Card>
        <CardHead icon="moon" title="一晚行程：夜景與星空" color={T.accent} />
        <StateCard kind="empty" text={x.nights ? '這一天沒有夜間雲量預測。' : '「我的位置」還沒有夜間預測，請選擇景點查看。'} />
      </Card>
    );
  }
  const bs = bestOf(hs, 'star'), bv = bestOf(hs.filter((k) => +k.h >= 18 || +k.h <= 1), 'view');
  const plan: { t: string; label: string; color: string }[] = [];
  if (L.eveningGolden) plan.push({ t: hhmm(L.eveningGolden.start), label: '黃金時刻', color: T.sunrise });
  if (L.sunset) plan.push({ t: hhmm(L.sunset), label: '日落', color: T.sunset });
  if (L.eveningBlue) plan.push({ t: hhmm(L.eveningBlue.start), label: '藍調時刻', color: '#7FA8FF' });
  if (bv?.view != null) plan.push({ t: `${bv.h}:00`, label: `夜景最清楚（${bv.view}）`, color: T.quality });
  if (bs?.star) plan.push({ t: `${bs.h}:00`, label: `星空最佳（${bs.star}）`, color: T.accent });
  const ord = (t: string) => { const h = +t.slice(0, 2); return (h < 12 ? h + 24 : h) * 60 + +t.slice(3, 5); };
  plan.sort((a, b) => ord(a.t) - ord(b.t));
  return (
    <Card>
      <CardHead icon="moon" title={`${dayLabel(date, today, false)}一晚行程：夜景與星空`} extra="逐時雲量 · 月光" color={T.accent} />
      <ChipRow>{plan.map((p) => (
        <View key={p.label} style={[st.planChip, { borderColor: p.color + '88' }]}>
          <Text style={[st.planT, { color: p.color }]}>{p.t}</Text>
          <Text style={st.planL}>{p.label}</Text>
        </View>
      ))}</ChipRow>
      <View style={st.bars} accessibilityLabel="逐時星空分數">
        {hs.map((k) => {
          const v = k.star ?? 0;
          return (
            <View key={k.h} style={st.barCol}>
              <Text style={st.barTop}>{k.cloud == null ? '—' : `${k.cloud}%`}</Text>
              <View style={st.barTrack}>
                <View style={{ height: `${Math.max(4, v)}%`, backgroundColor: v ? gradeColor(v) : T.border, borderRadius: 4 }} />
              </View>
              <Text style={[st.barTop, { color: T.fg, fontWeight: '700' }]}>{k.star ?? '—'}</Text>
              <Text style={st.barH}>{k.h}</Text>
            </View>
          );
        })}
      </View>
      <Text style={ds.small}>上排：總雲量；柱子與數字：星空分數（0–100）；下排：時刻。</Text>
      <View style={{ gap: 6, marginTop: 10 }}>
        <Text style={ds.body}>星空：{bs?.star ? `${bs.h}:00 最好，${bs.star} 分（${starGrade(bs.star)}），雲量 ${bs.cloud}%` : '整晚雲太多或天色不夠暗，不適合看星星'}。{L.moon.name}，亮面 {Math.round(L.moon.fraction * 100)}%。</Text>
        <Text style={ds.body}>夜景：{bv?.view != null ? `${bv.h}:00 低雲最少（${bv.low}%）` : '整晚低雲偏多'}{hs[0]?.temp != null ? `，傍晚氣溫約 ${hs[0].temp}°C` : ''}。</Text>
        <Text style={ds.body}>銀河：{galaxyText(x, date)}</Text>
        {moonExtra(date) ? <Text style={ds.body}>月亮：{moonExtra(date)}</Text> : null}
        {meteorLine(x, date) ? <Text style={ds.body}>流星雨：{meteorLine(x, date)}</Text> : null}
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>{`星空分數＝天色暗度 ×（1−雲量）× 月光扣分；夜景通透度＝100−低雲量。雲量來自 ECMWF 逐時預報，暗度、月亮與銀河位置由裝置計算。光害依地點類型粗估（${lpName(x.bortle)}${x.bortle ? `，約 Bortle ${x.bortle}` : ''}）。`}</Text>
    </Card>
  );
}

/* ---------------- 命中率 ---------------- */
export function HitRateCard({ x }: { x?: Spot }) {
  const { sp, today } = useApp();
  const v = sp.data?.verification;
  const s = v ? (x ? v.spots[x.id] : v.overall) : null;
  const rows = v && x ? v.recent.filter((r) => r.spot === x.id).slice(-6).reverse() : [];
  return (
    <Card>
      <CardHead icon="checkmark-circle-outline" title={x ? '這個景點與事後分析一致嗎' : '與事後分析一致率'} extra={`近 ${v?.window_days ?? 30} 天`} color={T.quality} />
      {!v || !s ? (
        <Text style={ds.body}>從 12/5 開始，每天存下「前一天的預測」，事件過後用 Open-Meteo 事後分析的雲量回算分數比對。累積 5 次以上就會顯示一致率。</Text>
      ) : s.n < 5 ? (
        <Text style={ds.body}>累積中：已驗證 {s.n} 次{v.since ? `（${v.since.slice(5).replace('-', '/')} 起）` : ''}，滿 5 次後顯示一致率。</Text>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 16 }}>
          <Text style={{ color: T.quality, fontSize: 38, fontWeight: '800' }}>{Math.round((s.hits / s.n) * 100)}<Text style={{ fontSize: 16 }}>%</Text></Text>
          <View style={{ paddingBottom: 6 }}>
            <Text style={ds.body}>{s.n} 次中一致 {s.hits} 次</Text>
            <Text style={ds.small}>平均誤差 {s.mae} 分</Text>
          </View>
        </View>
      )}
      {rows.length > 0 && (
        <View style={{ marginTop: 10, gap: 4 }}>
          {rows.map((r) => (
            <View key={r.date + r.event} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={ds.small}>{dayLabel(r.date, today)} {evName(r.event)}</Text>
              <Text style={ds.small}>預測 {r.pred} · 事後 {r.obs} {Math.abs(r.pred - r.obs) <= 15 ? '✓' : '✗'}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>一致＝分數差 15 分以內或同一個等級。「事後」是用 Open-Meteo 事後分析的雲量回算的分數，等於拿模型跟模型比，不是現場實際看到的天空，所以會高估準確度。真正的驗證要等觀測回報功能上線。</Text>
    </Card>
  );
}

/* ---------------- 高山與天候風險 ---------------- */
export function RiskCard({ x, date }: { x: Spot; date: string }) {
  const r = x.risk?.find((k) => k.date === date);
  const mountain = isMountain(x);
  if (!r && !mountain) return null;
  const warn: { icon: any; text: string; bad: boolean }[] = [];
  if (r) {
    if (r.tmin != null && r.tmin <= 3) warn.push({ icon: 'snow-outline', text: `最低氣溫 ${r.tmin}°C，路面可能結冰，要帶保暖衣物`, bad: true });
    if (r.gust != null && r.gust >= 50) warn.push({ icon: 'flag-outline', text: `陣風達 ${r.gust} km/h，腳架要壓重、小心落石`, bad: true });
    if (r.snow > 0) warn.push({ icon: 'snow', text: `預報降雪 ${r.snow} cm，可能封路或需要雪鏈`, bad: true });
    if (r.vis_min != null && r.vis_min < 1) warn.push({ icon: 'eye-off-outline', text: `能見度最低 ${r.vis_min} 公里，山路起霧`, bad: true });
  }
  return (
    <Card>
      <CardHead icon="warning-outline" title={mountain ? '高山路況與天候風險' : '天候風險'} color={warn.length ? T.danger : T.quality} />
      {!r ? <Text style={ds.body}>這一天沒有風險資料。</Text> : (
        <View style={{ gap: 8 }}>
          {warn.length === 0 && <Text style={ds.body}>沒有明顯天候風險（最低 {r.tmin ?? '—'}°C、最大陣風 {r.gust ?? '—'} km/h、無降雪）。</Text>}
          {warn.map((w) => (
            <View key={w.text} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <Icon name={w.icon} size={17} color={T.danger} />
              <Text style={[ds.body, { flex: 1 }]}>{w.text}</Text>
            </View>
          ))}
        </View>
      )}
      {mountain && (
        <View style={{ marginTop: 10, gap: 6 }}>
          <Button kind="ghost" label="查看公路局即時路況（封路、管制）" icon="car-outline" onPress={() => Linking.openURL(ROAD_URL)} />
          <Text style={[ds.small, { color: T.dim }]}>道路管制要自動顯示，需要交通部 TDX 帳號；目前先連到公路局 1968 路況網站。</Text>
        </View>
      )}
    </Card>
  );
}

/* ---------------- 開車時間與最晚出發 ---------------- */
const routeCache = new Map<string, { dur: number; dist: number } | 'error'>();
export function DriveCard({ x, f }: { x: Spot; f: Forecast }) {
  const { my, now } = useApp();
  const real = my.loc && my.loc.label !== DEFAULT_LOC.label ? my.loc : null;
  const key = real ? `${real.lat},${real.lon}>${x.id}` : '';
  const [r, setR] = useState(routeCache.get(key) ?? null);
  useEffect(() => {
    if (!real || routeCache.has(key)) { setR(routeCache.get(key) ?? null); return; }
    let live = true;
    fetch(`https://router.project-osrm.org/route/v1/driving/${real.lon},${real.lat};${x.lon},${x.lat}?overview=false`)
      .then((res) => res.json())
      .then((d) => { const v = d.code === 'Ok' ? { dur: d.routes[0].duration, dist: d.routes[0].distance } : 'error' as const; routeCache.set(key, v); if (live) setR(v); })
      .catch(() => { if (live) setR('error'); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!real) {
    return (
      <Card>
        <CardHead icon="car-outline" title="開車時間與最晚出發" />
        <Text style={ds.body}>允許定位後，會依你目前的位置算開車時間，告訴你最晚幾點要出發才趕得上。</Text>
      </Card>
    );
  }
  const L = dayLight(f.date, x.lat, x.lon);
  const ev = localMidnight(f.date) + (+f.time.slice(0, 2) * 60 + +f.time.slice(3, 5)) * 60e3;
  const target = f.event === 'sunset' ? (L.eveningGolden?.start ?? ev - 40 * 60e3) : (L.morningBlue?.start ?? ev - 30 * 60e3);
  const nowT = localMidnight(now.slice(0, 10)) + (+now.slice(11, 13) * 60 + +now.slice(14, 16)) * 60e3;
  return (
    <Card>
      <CardHead icon="car-outline" title="開車時間與最晚出發" extra="OSRM 路線" />
      {r == null ? <StateCard kind="loading" text="計算路線中…" />
        : r === 'error' ? <StateCard kind="error" text="路線服務暫時無法使用，請改用導航查看。" />
        : (() => {
          const leave = target - r.dur * 1000 - 15 * 60e3;
          const late = leave < nowT;
          return (
            <View style={{ gap: 6 }}>
              <Text style={{ color: T.fg, fontSize: 22, fontWeight: '800' }}>
                {late ? '趕不上' : `${hhmm(leave)} 前出發`}
              </Text>
              <Text style={ds.body}>開車約 {Math.floor(r.dur / 3600) ? `${Math.floor(r.dur / 3600)} 小時 ` : ''}{Math.round((r.dur % 3600) / 60)} 分、{Math.round(r.dist / 1000)} 公里。目標 {hhmm(target)} 抵達（{f.event === 'sunset' ? '黃金時刻開始' : '藍調時刻開始'}），已預留 15 分鐘停車走路。</Text>
              {late && <Text style={[ds.body, { color: T.danger }]}>現在出發約 {hhmm(nowT + r.dur * 1000)} 抵達，{nowT + r.dur * 1000 < ev ? `還來得及看${evName(f.event)}本身` : `會錯過${evName(f.event)}`}。</Text>}
            </View>
          );
        })()}
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>路線時間來自 OSRM（OpenStreetMap 道路資料），不含即時塞車；山路與連假請多抓時間。</Text>
    </Card>
  );
}

/* ---------------- 出發前最後確認：氣象署衛星雲圖、雷達 ---------------- */
const CWA = 'https://www.cwa.gov.tw/Data/';
function slots(stepMin: number, back: number, lagMin: number) {
  const out: { stamp: Date; label: string }[] = [];
  const t = new Date(Date.now() + 8 * 3600e3 - lagMin * 60e3); // 台灣時間
  t.setUTCSeconds(0, 0); t.setUTCMinutes(Math.floor(t.getUTCMinutes() / stepMin) * stepMin);
  for (let i = 0; i < back; i++) out.push({ stamp: new Date(t.getTime() - i * stepMin * 60e3), label: '' });
  return out.map((o) => ({ ...o, label: o.stamp.toISOString().slice(11, 16) }));
}
const p2 = (n: number) => String(n).padStart(2, '0');
const satUrl = (d: Date) => `${CWA}satellite/TWI_IR1_CR_800/TWI_IR1_CR_800-${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}-${p2(d.getUTCHours())}-${p2(d.getUTCMinutes())}.jpg`;
const radarUrl = (d: Date) => `${CWA}radar/CV1_3600_${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}.png`;

export function NowcastCard({ x, f }: { x: Spot; f: Forecast }) {
  const { online } = useApp();
  const [kind, setKind] = useState<'sat' | 'radar'>('sat');
  const [i, setI] = useState(0);
  const list = useMemo(() => (kind === 'sat' ? slots(10, 12, 15) : slots(10, 8, 5)), [kind]);
  const cur = list[i];
  const url = cur ? (kind === 'sat' ? satUrl(cur.stamp) : radarUrl(cur.stamp)) : null;
  return (
    <Card>
      <CardHead icon="planet-outline" title="出發前最後確認" extra="中央氣象署即時觀測" color="#7FA8FF" />
      <Text style={[ds.body, { marginBottom: 8 }]}>預測是幾小時前算的。出發前看最新的衛星雲圖：{x.name}往{f.azimuth > 180 ? '西' : '東'}方（方位 {f.azimuth}°）有沒有雲帶靠近。</Text>
      <ChipRow>
        <Chip label="衛星雲圖（紅外線）" active={kind === 'sat'} onPress={() => { setKind('sat'); setI(0); }} accent="#7FA8FF" />
        <Chip label="雷達回波" active={kind === 'radar'} onPress={() => { setKind('radar'); setI(0); }} accent="#7FA8FF" />
      </ChipRow>
      <View style={st.nowBox}>
        {!online ? <StateCard kind="offline" text="離線中，無法載入即時觀測圖。" />
          : !url ? <StateCard kind="error" text="最近 2 小時的觀測圖都無法載入，請稍後再試。" />
          : <Image key={url} source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" onError={() => setI((k) => k + 1)}
              accessibilityLabel={`${kind === 'sat' ? '衛星雲圖' : '雷達回波圖'} ${cur!.label}`} />}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={ds.small}>{cur ? `觀測時間 ${cur.label}（台灣時間）` : ''}</Text>
        <Pressable onPress={() => Linking.openURL(kind === 'sat' ? 'https://www.cwa.gov.tw/V8/C/W/OBS_Sat.html' : 'https://www.cwa.gov.tw/V8/C/W/OBS_Radar.html')} accessibilityRole="link">
          <Text style={[ds.small, { color: T.accent }]}>資料來源：中央氣象署</Text>
        </Pressable>
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 4 }]}>紅外線雲圖白天晚上都能看，顏色越亮代表雲頂越高、越厚。雷達只看得到降雨的雲。</Text>
    </Card>
  );
}

/* ---------------- 推播訂閱（ntfy.sh） ---------------- */
export function PushCard({ spot }: { spot?: Spot }) {
  const topic = spot ? ntfyTopic(spot.id) : NTFY_ALL;
  return (
    <Card>
      <CardHead icon="notifications-outline" title={spot ? `訂閱${spot.name}的推播` : '分數大幅上升時推播'} />
      <Text style={ds.body}>未來 48 小時內，{spot ? '這個景點' : '任何景點'}的日出或夕陽從 60 分以下升到 60 分以上、而且至少上升 20 分，就會發通知。預測每 6 小時更新一次。</Text>
      <View style={{ gap: 8, marginTop: 10 }}>
        <Button label="在瀏覽器訂閱" icon="notifications" onPress={() => Linking.openURL(`https://ntfy.sh/${topic}`)} />
        <Text style={ds.small}>手機建議安裝免費的 ntfy App（Android／iOS），按「＋」訂閱主題「{topic}」，就算沒開 Skyline 也收得到。</Text>
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>推播透過 ntfy.sh 公開主題發送，不需要帳號，也不會收集你的資料。</Text>
    </Card>
  );
}


/* ---------------- 銀河、月亮、流星雨文字 ---------------- */
/** 當晚銀河核心在天色全暗時高於 10° 的時段 */
export function galaxyWindow(x: { lat: number; lon: number }, date: string) {
  const t0 = localMidnight(date) + 17 * 3600e3, t1 = t0 + 14 * 3600e3;
  let a: number | null = null, b: number | null = null, peak = -90;
  for (let t = t0; t <= t1; t += 10 * 60e3) {
    const ok = sunAlt(t, x.lat, x.lon) < -18 && gcAlt(t, x.lat, x.lon) > 10;
    if (ok) { if (a == null) a = t; b = t; peak = Math.max(peak, gcAlt(t, x.lat, x.lon)); }
  }
  return a != null && b != null ? { start: a, end: b, peak: Math.round(peak) } : null;
}
function galaxyText(x: Spot, date: string) {
  const w = galaxyWindow(x, date);
  if (!w) return '這個季節天黑後銀河核心不在天上（台灣約 2–10 月看得到）。';
  return `${hhmm(w.start)}–${hhmm(w.end)} 銀河核心在南方天空，最高約 ${w.peak}°；要配合低雲量、無月與暗空才拍得到。`;
}
/** 滿月前後與超級月亮提示 */
function moonExtra(date: string) {
  const ms = localMidnight(date) + 21 * 3600e3;
  const ph = moonPhase(ms);
  if (ph.fraction < 0.97) return null;
  const d = Math.round(moonDist(ms));
  return `接近滿月（亮面 ${Math.round(ph.fraction * 100)}%），月出時適合拍海上或山頭升月${d < 362000 ? `；月地距離約 ${Math.round(d / 1000) * 1000} 公里，屬於「超級月亮」` : ''}。`;
}
function meteorLine(x: Spot, date: string) {
  const sh = upcomingShowers(date, 1)[0];
  if (!sh) return null;
  const diff = Math.round((Date.parse(sh.date) - Date.parse(date)) / 864e5);
  if (Math.abs(diff) > 1) return diff > 1 && diff <= 14 ? `${sh.name}流星雨 ${sh.date.slice(5).replace('-', '/')} 極大，還有 ${diff} 天。` : null;
  const plan = meteorPlan(x, { ...sh, date });
  const best = plan?.reduce((b, c) => (c.rate > b.rate ? c : b), plan[0]);
  return `${sh.name}流星雨極大期前後${best && best.rate > 0 ? `，${best.h}:00 最好，每小時約可看到 ${best.rate} 顆（理想暗空約 ${sh.zhr} 顆）` : '，但這裡當晚雲量、月光或光害太多，不適合'}。`;
}

/* ---------------- 各類景觀排行（雲海、星空、夜景、流星雨） ---------------- */
export type ViewMode = 'sea' | 'star' | 'view' | 'meteor';
const MODE: Record<ViewMode, { title: string; icon: any; color: string; unit: string; note: string; empty: string }> = {
  sea: { title: '雲海排行', icon: 'layers', color: T.quality, unit: '雲海指數', note: '雲海指數 0–100：腳下低雲越厚、上方越晴、山頂沒被雲包住越高。只依低雲量與山頂濕度估算，沒有雲頂高度資料，所以是指數不是機率。', empty: '這一天沒有雲海景點的預測。' },
  star: { title: '星空排行', icon: 'star', color: T.accent, unit: '星空分數', note: '依整晚最高的星空分數排序：雲量、天色暗度、月光與光害（依地點類型粗估）都算進去。', empty: '還沒有夜間雲量資料，預測更新後就會出現。' },
  view: { title: '夜景排行', icon: 'business', color: '#FFC86B', unit: '夜景通透度', note: '城市高處與觀景台，依傍晚到午夜低雲最少的時刻排序（100−低雲量）。低雲或霧會遮住燈海，高雲不太影響。', empty: '還沒有夜間雲量資料，預測更新後就會出現。' },
  meteor: { title: '流星雨排行', icon: 'sparkles', color: '#B49CFF', unit: '每小時顆數', note: '每小時可見流星數 ≈ ZHR × 輻射點高度 × 星空條件（雲量、月光、光害）。極大日期依 IMO 年曆，每年可能差 1 天。', empty: '流星雨當晚還不在 7 天預報內，接近時就會排名。' },
};
type VRow = { x: Spot; v: number; sub: string };
export function viewRows(spots: Spot[], mode: ViewMode, date: string, area = '全部'): VRow[] {
  const sh = mode === 'meteor' ? upcomingShowers(date, 1)[0] : null;
  return spots.filter((x) => area === '全部' || areaOf(x) === area).map((x): VRow | null => {
    if (mode === 'sea') {
      if (!hasView(x, 'cloudsea')) return null;
      const f = seaOf(x, date);
      return f ? { x, v: f.sea_score ?? 0, sub: `${evName(f.event)} ${f.time} · ${seaGrade(f.sea_score ?? 0)}` } : null;
    }
    if (mode === 'meteor') {
      if (!sh) return null;
      const p = meteorPlan(x, sh);
      if (!p) return null;
      const b = p.reduce((m, c) => (c.rate > m.rate ? c : m), p[0]);
      return { x, v: b.rate, sub: `${sh.name} · 最佳 ${b.h}:00 · 雲量 ${b.cloud ?? '—'}% · 輻射點高 ${b.alt}°` };
    }
    if (mode === 'view' && !hasView(x, 'nightview')) return null;
    if (mode === 'star' && !hasView(x, 'stars') && (x.bortle ?? 9) > 5) return null;
    const hs = nightPlan(x, date);
    if (!hs) return null;
    const b = mode === 'view' ? bestOf(hs.filter((k) => +k.h >= 18 || +k.h <= 0), 'view') : bestOf(hs, 'star');
    if (!b) return null;
    return mode === 'view'
      ? { x, v: b.view ?? 0, sub: `最清楚 ${b.h}:00 · 低雲 ${b.low}%` }
      : { x, v: b.star ?? 0, sub: `最佳 ${b.h}:00 · 雲量 ${b.cloud}% · ${lpName(x.bortle)}` };
  }).filter((r): r is VRow => !!r).sort((a, b) => b.v - a.v);
}
export function ViewRank({ mode, date, area = '全部', onOpen, limit }: { mode: ViewMode; date: string; area?: string; onOpen: (x: Spot) => void; limit?: number }) {
  const { spots, today } = useApp();
  const m = MODE[mode];
  const sh = mode === 'meteor' ? upcomingShowers(date, 1)[0] : null;
  const shDate = sh?.date ?? date;
  const { dates } = useApp();
  const rows = useMemo(() => viewRows(spots, mode, date, area), [spots, mode, date, area]);
  // 整頁都是 0 分沒有參考價值：先給一句摘要，並找出這週其他天最有機會的一天
  const weak = rows.length > 0 && rows[0].v <= (mode === 'meteor' ? 2 : 5);
  const [showAll, setShowAll] = useState(false);
  const alt = useMemo(() => {
    if (!weak || mode === 'meteor') return null;
    let b: { d: string; x: Spot; v: number } | null = null;
    for (const d of dates) {
      if (d === date) continue;
      const r = viewRows(spots, mode, d, area)[0];
      if (r && r.v > (b?.v ?? 5)) b = { d, x: r.x, v: r.v };
    }
    return b;
  }, [weak, mode, dates, date, spots, area]);
  const shown = weak && !showAll && !limit ? [] : limit ? rows.slice(0, limit) : rows;
  const what = mode === 'sea' ? '雲海' : mode === 'star' ? '看星星' : mode === 'view' ? '看夜景' : '看流星';
  const label = mode === 'sea' ? dayLabel(date, today, false) : mode === 'meteor' ? `${sh?.name ?? ''} ${shDate.slice(5).replace('-', '/')} 晚上` : `${dayLabel(date, today, false)}晚上`;
  const grade = (v: number) => (mode === 'sea' ? seaGrade(v) : mode === 'meteor' ? (v >= 30 ? '很多' : v >= 10 ? '不少' : v >= 3 ? '零星' : '很少') : starGrade(v));
  const color = (v: number) => (mode === 'meteor' ? gradeColor(Math.min(100, v * 2.5)) : gradeColor(v));
  return (
    <Card style={{ padding: 10 }}>
      <CardHead icon={m.icon} title={`${label}${m.title.replace('排行', '')}排行`} extra={`${rows.length} 筆 · ${m.unit}`} color={m.color} />
      {rows.length === 0 && <StateCard kind="empty" text={m.empty} />}
      {weak && (
        <View style={{ gap: 8, padding: 6 }}>
          <Text style={ds.body}>{mode === 'sea' ? dayLabel(date, today, false) : `${dayLabel(date, today, false)}晚上`}{area === '全部' ? '各地' : area}都不適合{what}，最高只有 {rows[0].v}。</Text>
          {alt ? (
            <Pressable onPress={() => onOpen(alt.x)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={[ds.body, { color: T.quality }]}>這週最有機會：{dayLabel(alt.d, today, false)} {alt.x.name}（{alt.v}）›</Text>
            </Pressable>
          ) : mode !== 'meteor' ? <Text style={[ds.small, { color: T.dim }]}>未來 7 天也都沒有明顯的機會。</Text> : null}
          {!limit && (
            <Pressable onPress={() => setShowAll((v) => !v)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={[ds.small, { color: T.muted }]}>{showAll ? '收合列表' : `仍然顯示全部 ${rows.length} 筆`}</Text>
            </Pressable>
          )}
        </View>
      )}
      {shown.map(({ x, v, sub }, i) => (
        <Pressable key={x.id} onPress={() => onOpen(x)} accessibilityRole="button" accessibilityLabel={`${x.name} ${m.unit} ${v}`}
          style={({ hovered }: any) => [st.srow, hovered && { backgroundColor: 'rgba(170,190,235,0.06)' }]}>
          <Text style={st.srank}>{i + 1}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: T.fg, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>{x.name}</Text>
            <Text style={ds.small} numberOfLines={1}>{x.region} · {sub}{x.elev >= 500 ? ` · ${x.elev} m` : ''}</Text>
          </View>
          <Text style={{ color: v ? color(v) : T.muted, fontSize: 20, fontWeight: '800' }}>{v}</Text>
          <Text style={[ds.small, { width: 52 }]} numberOfLines={1}>{grade(v)}</Text>
        </Pressable>
      ))}
      {!limit && <Text style={[ds.small, { color: T.dim, margin: 6 }]}>{m.note}</Text>}
    </Card>
  );
}
/** 舊名稱相容 */
export const StarRank = (p: { date: string; area?: string; onOpen: (x: Spot) => void }) => <ViewRank mode="star" {...p} />;

/** 流星雨年曆：接下來三場，附當晚月光 */
export function MeteorCard({ onOpen }: { onOpen?: (x: Spot, date: string) => void }) {
  const { today, spots } = useApp();
  const list = upcomingShowers(today, 3);
  return (
    <Card>
      <CardHead icon="sparkles" title="流星雨" extra="IMO 年曆" color="#B49CFF" />
      <View style={{ gap: 10 }}>
        {list.map((sh) => {
          const ms = localMidnight(sh.date) + 26 * 3600e3;
          const moon = moonAlt(ms, 23.7, 121) > 0 ? moonPhase(ms).fraction : 0;
          const days = Math.round((Date.parse(sh.date) - Date.parse(today)) / 864e5);
          const top = viewRows(spots, 'meteor', sh.date)[0];
          return (
            <View key={sh.date} style={st.showerRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: T.fg, fontSize: 15, fontWeight: '700' }}>{sh.name}流星雨</Text>
                <Text style={ds.small}>{sh.date.slice(5).replace('-', '/')} 極大{days > 0 ? `（${days} 天後）` : days === 0 ? '（今晚）' : '（昨晚，今晚仍可看）'} · 理想每小時約 {sh.zhr} 顆 · 凌晨 2 點月光{moon < 0.15 ? '幾乎沒有' : `亮面 ${Math.round(moon * 100)}%`}</Text>
                {top && top.v > 0 ? (
                  <Pressable onPress={() => onOpen?.(top.x, sh.date)} accessibilityRole="button">
                    <Text style={[ds.small, { color: T.quality }]}>目前預報最佳：{top.x.name}，每小時約 {top.v} 顆 ›</Text>
                  </Pressable>
                ) : <Text style={[ds.small, { color: T.dim }]}>{days > 6 ? '進入 7 天預報後會依雲量排出最佳地點。' : '目前預報各地條件都不理想。'}</Text>}
              </View>
            </View>
          );
        })}
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>ZHR 是理想暗空、輻射點在頭頂時的數字，實際會少很多；極大前後一晚通常也值得看。</Text>
    </Card>
  );
}

/* ---------------- 季節景觀 ---------------- */
/** 往年常見的季節景觀期間（各地每年依氣溫提早或延後，出發前請看官方花況） */
export const SEASONS: { name: string; where: string; from: string; to: string; icon: any }[] = [
  { name: '櫻花', where: '武陵農場', from: '02-10', to: '03-05', icon: 'flower-outline' },
  { name: '櫻花', where: '阿里山', from: '03-10', to: '04-10', icon: 'flower-outline' },
  { name: '海芋', where: '陽明山竹子湖', from: '03-01', to: '05-10', icon: 'flower-outline' },
  { name: '螢火蟲', where: '東勢林場、阿里山、新北山區', from: '04-01', to: '05-31', icon: 'sparkles-outline' },
  { name: '油桐花', where: '苗栗、新竹客家山區', from: '04-15', to: '05-20', icon: 'flower-outline' },
  { name: '藍眼淚', where: '馬祖', from: '04-01', to: '06-30', icon: 'water-outline' },
  { name: '金針花', where: '花蓮六十石山、赤科山', from: '08-10', to: '09-30', icon: 'flower-outline' },
  { name: '芒草', where: '陽明山擎天崗、草嶺古道', from: '10-15', to: '11-30', icon: 'leaf-outline' },
  { name: '楓紅', where: '太平山、奧萬大', from: '11-01', to: '12-31', icon: 'leaf-outline' },
  { name: '雪景', where: '合歡山（寒流或鋒面過後）', from: '12-15', to: '02-28', icon: 'snow-outline' },
];
function inRange(md: string, from: string, to: string) { return from <= to ? md >= from && md <= to : md >= from || md <= to; }
function daysUntil(today: string, md: string) {
  const y = +today.slice(0, 4);
  let t = Date.parse(`${y}-${md}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  if (t < 0) t = Date.parse(`${y + 1}-${md}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  return Math.round(t / 864e5);
}
export function SeasonCard({ onOpen }: { onOpen?: (x: Spot, date: string) => void }) {
  const { today, spots } = useApp();
  const md = today.slice(5);
  const now = SEASONS.filter((s) => inRange(md, s.from, s.to));
  const soon = SEASONS.filter((s) => !inRange(md, s.from, s.to) && daysUntil(today, s.from) <= 60).sort((a, b) => daysUntil(today, a.from) - daysUntil(today, b.from));
  // 預報中的降雪：高山景點未來幾天有降雪量
  const snow = spots.flatMap((x) => (x.risk ?? []).filter((r) => r.snow > 0).map((r) => ({ x, r }))).sort((a, b) => a.r.date.localeCompare(b.r.date)).slice(0, 3);
  const row = (s: (typeof SEASONS)[number], tag: string, c: string) => (
    <View key={s.name + s.where} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Icon name={s.icon} size={18} color={c} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: T.fg, fontSize: 14, fontWeight: '700' }}>{s.name} · <Text style={{ fontWeight: '400' }}>{s.where}</Text></Text>
        <Text style={ds.small}>往年約 {s.from.replace('-', '/')}–{s.to.replace('-', '/')}</Text>
      </View>
      <Text style={[ds.small, { color: c, fontWeight: '700' }]}>{tag}</Text>
    </View>
  );
  return (
    <Card>
      <CardHead icon="calendar-outline" title="季節景觀" extra="正當季與即將開始" color={T.sunrise} />
      <View style={{ gap: 10 }}>
        {snow.map(({ x, r }) => (
          <Pressable key={x.id + r.date} onPress={() => onOpen?.(x, r.date)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="snow" size={18} color="#9FD3FF" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: T.fg, fontSize: 14, fontWeight: '700' }}>預報可能下雪 · <Text style={{ fontWeight: '400' }}>{x.name}</Text></Text>
              <Text style={ds.small}>{dayLabel(r.date, today)} · 降雪約 {r.snow} cm · 最低 {r.tmin}°C（上山需雪鏈與管制資訊）</Text>
            </View>
            <Text style={[ds.small, { color: '#9FD3FF', fontWeight: '700' }]}>預報</Text>
          </Pressable>
        ))}
        {now.map((s) => row(s, '正當季', T.quality))}
        {soon.map((s) => row(s, `${daysUntil(today, s.from)} 天後`, T.sunrise))}
        {now.length + soon.length + snow.length === 0 && <Text style={ds.body}>近兩個月沒有常見的季節景觀。</Text>}
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>季節期間是往年常見範圍，不是預報；每年會隨氣溫提早或延後，出發前請看各地官方花況。降雪來自 ECMWF 預報。</Text>
    </Card>
  );
}

/* ---------------- 今晚與明早（首頁） ---------------- */
export function TonightCard({ onOpen }: { onOpen: (x: Spot, date: string) => void }) {
  const { spots, today, now, dates } = useApp();
  const tomorrow = dates.find((d) => d > today) ?? today;
  const seaDate = now.slice(11, 13) < '09' ? today : tomorrow;
  const items: { mode: ViewMode; label: string; date: string }[] = [
    { mode: 'star', label: '今晚星空', date: today },
    { mode: 'view', label: '今晚夜景', date: today },
    { mode: 'sea', label: `${dayLabel(seaDate, today, false)}雲海`, date: seaDate },
  ];
  const sh = upcomingShowers(today, 1)[0];
  const shDays = sh ? Math.round((Date.parse(sh.date) - Date.parse(today)) / 864e5) : 99;
  if (sh && shDays <= 7) items.push({ mode: 'meteor', label: `${sh.name}流星雨`, date: today });
  return (
    <Card>
      <CardHead icon="moon" title="其他景觀第一名" extra="星空 · 夜景 · 雲海 · 流星雨" color={T.accent} />
      <View style={st.tonight}>
        {items.map((it) => {
          const top = viewRows(spots, it.mode, it.date)[0];
          const r = top && top.v > 0 ? top : null;
          const m = MODE[it.mode];
          return (
            <Pressable key={it.mode} disabled={!r} onPress={() => r && onOpen(r.x, it.mode === 'meteor' ? sh!.date : it.date)} accessibilityRole="button" style={st.tile}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={m.icon} size={16} color={m.color} />
                <Text style={ds.small}>{it.label}</Text>
              </View>
              {r ? <>
                <Text style={{ color: T.fg, fontSize: 16, fontWeight: '800' }} numberOfLines={1}>{r.x.name}</Text>
                <Text style={[ds.small, { color: m.color }]} numberOfLines={1}>{m.unit} {r.v}</Text>
              </> : <Text style={[ds.small, { color: T.dim }]}>{it.mode === 'meteor' ? `${sh?.date.slice(5).replace('-', '/')} 極大，進入預報後排名` : top ? '這段時間各地條件都不好' : '預測更新後出現'}</Text>}
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

/* ---------------- 即時畫面 ---------------- */
/** 首頁的即時畫面入口：所有景點的公開直播集中在一起 */
export function LiveHubCard({ onOpen }: { onOpen: (x: Spot) => void }) {
  const { spots } = useApp();
  const list = useMemo(() => {
    const seen = new Set<string>();
    return Object.entries(LIVECAMS).flatMap(([id, cams]) => {
      const x = spots.find((k) => k.id === id);
      return cams.filter((c) => !seen.has(c.embed) && seen.add(c.embed)).map((c) => ({ x, id, c }));
    });
  }, [spots]);
  const [i, setI] = useState(0);
  const [on, setOn] = useState(false);
  const cur = list[Math.min(i, list.length - 1)];
  if (!cur) return null;
  const label = (k: (typeof list)[number]) => `${k.c.place ?? k.x?.name ?? k.c.title}${k.c.title.includes('播放清單') ? '（清單）' : ''}`;
  return (
    <Card>
      <CardHead icon="videocam" title="景點即時畫面" extra={`${list.length} 支公開直播`} color={T.danger} />
      <ChipRow>{list.map((k, j) => <Chip key={k.c.embed} label={label(k)} active={j === i} onPress={() => { setI(j); }} accent={T.danger} />)}</ChipRow>
      <View style={{ marginTop: 10 }}>
        {on ? <CamPlayer key={cur.c.embed} cam={cur.c} /> : (
          <Pressable onPress={() => setOn(true)} accessibilityRole="button" accessibilityLabel={`播放 ${cur.c.title}`} style={st.camCover}>
            <Icon name="play-circle" size={52} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', marginTop: 6 }}>播放即時畫面</Text>
            <Text style={[ds.small, { color: 'rgba(255,255,255,0.7)' }]}>按下才載入，避免耗用行動數據</Text>
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
        <Text style={[ds.small, { flex: 1, minWidth: 160 }]}>{cur.c.title} · 來源：{cur.c.by}</Text>
        {cur.x && <Pressable onPress={() => onOpen(cur.x!)} accessibilityRole="link"><Text style={[ds.small, { color: T.quality }]}>看這裡的預測 ›</Text></Pressable>}
        <Pressable onPress={() => Linking.openURL(cur.c.page)} accessibilityRole="link"><Text style={[ds.small, { color: T.accent }]}>原始頁面 ›</Text></Pressable>
      </View>
    </Card>
  );
}

export function LiveCamCard({ x }: { x: Spot }) {
  const cams = LIVECAMS[x.id];
  const [i, setI] = useState(0);
  const [on, setOn] = useState(false);
  if (!cams?.length) return null;
  const c = cams[Math.min(i, cams.length - 1)];
  return (
    <Card>
      <CardHead icon="videocam" title="即時畫面" extra={`${cams.length} 支公開直播`} color={T.danger} />
      {cams.length > 1 && <ChipRow>{cams.map((k, j) => <Chip key={k.embed} label={k.title} active={j === i} onPress={() => setI(j)} accent={T.danger} />)}</ChipRow>}
      <View style={{ marginTop: cams.length > 1 ? 10 : 0 }}>
        {on ? <CamPlayer cam={c} /> : (
          <Pressable onPress={() => setOn(true)} accessibilityRole="button" accessibilityLabel={`播放 ${c.title}`} style={st.camCover}>
            <Icon name="play-circle" size={52} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '700', marginTop: 6 }}>播放即時畫面</Text>
            <Text style={[ds.small, { color: 'rgba(255,255,255,0.7)' }]}>按下才載入，避免耗用行動數據</Text>
          </Pressable>
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <Text style={[ds.small, { flex: 1, minWidth: 160 }]}>{c.title} · 來源：{c.by}</Text>
        <Pressable onPress={() => Linking.openURL(c.page)} accessibilityRole="link"><Text style={[ds.small, { color: T.accent }]}>開啟原始頁面 ›</Text></Pressable>
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 4 }]}>畫面由來源單位以 YouTube 公開播放；若顯示無法播放，代表直播暫停或改了網址，請點原始頁面。</Text>
    </Card>
  );
}

const st = StyleSheet.create({
  showerRow: { flexDirection: 'row', gap: 10, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: T.border },
  tonight: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: 150, minWidth: 0, padding: 12, borderRadius: 12, backgroundColor: T.card2, gap: 4 },
  camCover: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: '#0B1020', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.border },
  planChip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, gap: 1 },
  planT: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  planL: { color: T.muted, fontSize: 12 },
  bars: { flexDirection: 'row', gap: 4, marginTop: 14, marginBottom: 6 },
  barCol: { flex: 1, alignItems: 'center', gap: 3 },
  barTrack: { width: '70%', height: 80, justifyContent: 'flex-end', backgroundColor: 'rgba(150,163,184,0.08)', borderRadius: 4 },
  barTop: { color: T.muted, fontSize: 12, fontVariant: ['tabular-nums'] },
  barH: { color: T.dim, fontSize: 12 },
  srow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 12 },
  srank: { width: 22, color: T.muted, fontWeight: '800', fontSize: 15, textAlign: 'center' },
  nowBox: { marginTop: 10, height: 300, borderRadius: 14, overflow: 'hidden', backgroundColor: '#05080F', alignItems: 'center', justifyContent: 'center' },
});
