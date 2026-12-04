// 別人沒有的功能：一晚行程（夜景、星空）、命中率、高山風險、開車時間、出發前最後確認、推播訂閱
// 資料來源：data.json（Open-Meteo 逐時夜間雲量、風險指標、事後驗證）、裝置天文計算、
// OSRM 路線服務、中央氣象署衛星雲圖與雷達圖、ntfy.sh 推播。沒有任何假資料。
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Image, Linking } from 'react-native';
import type { Forecast, Spot } from './lib/model';
import { dayLight, hhmm, localMidnight, moonAlt, moonPhase, sunAlt } from './lib/astro';
import { T, ds, Card, Icon, Button, Chip, ChipRow, gradeColor, evName, dayLabel } from './theme';
import { CardHead, StateCard } from './widgets';
import { useApp, isMountain, DEFAULT_LOC, areaOf } from './data';

export const NTFY_ALL = 'skyline-tw-alerts';
export const ntfyTopic = (id: string) => `skyline-tw-${id}`;
const ROAD_URL = 'https://1968.thb.gov.tw/';
const hourMs = (date: string, h: string) => localMidnight(date) + ((+h < 12 ? +h + 24 : +h) * 3600e3);

/* ---------------- 夜景與星空 ---------------- */
/** 星空分數：天色要夠暗（太陽低於 -18° 為 1、-12° 到 -18° 為 0.5），雲越少越好，月亮在天上時依亮面扣分 */
export function starScore(lat: number, lon: number, ms: number, cloud: number | null) {
  if (cloud == null) return null;
  const s = sunAlt(ms, lat, lon);
  const dark = s < -18 ? 1 : s < -12 ? 0.5 : 0;
  if (!dark) return 0;
  const moon = moonAlt(ms, lat, lon) > 0 ? moonPhase(ms).fraction : 0;
  return Math.round(100 * dark * Math.pow(1 - cloud / 100, 1.5) * (1 - 0.6 * moon));
}
/** 夜景通透度：看景點附近的低雲，越少越清楚 */
const viewScore = (low: number | null) => (low == null ? null : Math.round(100 - low));

export type NightHour = { h: string; ms: number; cloud: number | null; low: number | null; star: number | null; view: number | null; temp: number | null; gust: number | null };
export function nightPlan(x: Spot, date: string): NightHour[] | null {
  const n = x.nights?.find((k) => k.date === date);
  if (!n) return null;
  return n.hours.map(([h, cloud, low, , temp, gust]) => {
    const ms = hourMs(date, h);
    return { h, ms, cloud, low, star: starScore(x.lat, x.lon, ms, cloud), view: viewScore(low), temp, gust };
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
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>星空分數＝天色暗度 ×（1−雲量）× 月光扣分；夜景通透度＝100−低雲量。雲量來自 ECMWF 逐時預報，暗度與月亮由裝置計算。光害沒有算進去。</Text>
    </Card>
  );
}

/** 星空排行：某天各景點整晚最高的星空分數 */
export function StarRank({ date, area = '全部', onOpen }: { date: string; area?: string; onOpen: (x: Spot) => void }) {
  const { spots, today } = useApp();
  const rows = useMemo(() => spots.filter((x) => area === '全部' || areaOf(x) === area).map((x) => {
    const hs = nightPlan(x, date);
    return { x, best: hs ? bestOf(hs, 'star') : null };
  }).filter((r) => r.best).sort((a, b) => (b.best!.star ?? 0) - (a.best!.star ?? 0)), [spots, date, area]);
  return (
    <Card style={{ padding: 10 }}>
      <CardHead icon="star" title={`${dayLabel(date, today, false)}晚上星空排行`} extra={`${rows.length} 筆`} color={T.accent} />
      {rows.length === 0 && <StateCard kind="empty" text="還沒有夜間雲量資料，預測更新後就會出現。" />}
      {rows.map(({ x, best }, i) => {
        const s = best!.star ?? 0;
        return (
          <Pressable key={x.id} onPress={() => onOpen(x)} accessibilityRole="button" accessibilityLabel={`${x.name} 星空 ${s} 分`}
            style={({ hovered }: any) => [st.srow, hovered && { backgroundColor: 'rgba(170,190,235,0.06)' }]}>
            <Text style={st.srank}>{i + 1}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: T.fg, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>{x.name}</Text>
              <Text style={ds.small} numberOfLines={1}>{x.region} · 最佳 {best!.h}:00 · 雲量 {best!.cloud}%{x.elev >= 500 ? ` · 海拔 ${x.elev} m` : ''}</Text>
            </View>
            <Text style={{ color: s ? gradeColor(s) : T.muted, fontSize: 20, fontWeight: '800' }}>{s}</Text>
            <Text style={[ds.small, { width: 30 }]}>{starGrade(s)}</Text>
          </Pressable>
        );
      })}
      <Text style={[ds.small, { color: T.dim, margin: 6 }]}>依整晚最高的星空分數排序：雲量、天色暗度、月光都算進去，光害沒有算。</Text>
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
      <CardHead icon="checkmark-circle-outline" title={x ? '這個景點的預測準不準' : '預測命中率'} extra={`近 ${v?.window_days ?? 30} 天`} color={T.quality} />
      {!v || !s ? (
        <Text style={ds.body}>從 12/5 開始，每天存下「前一天的預測」，事件過後用實際雲量回算分數比對。累積 5 次以上就會顯示命中率。</Text>
      ) : s.n < 5 ? (
        <Text style={ds.body}>累積中：已驗證 {s.n} 次{v.since ? `（${v.since.slice(5).replace('-', '/')} 起）` : ''}，滿 5 次後顯示命中率。</Text>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 16 }}>
          <Text style={{ color: T.quality, fontSize: 38, fontWeight: '800' }}>{Math.round((s.hits / s.n) * 100)}<Text style={{ fontSize: 16 }}>%</Text></Text>
          <View style={{ paddingBottom: 6 }}>
            <Text style={ds.body}>{s.n} 次中命中 {s.hits} 次</Text>
            <Text style={ds.small}>平均誤差 {s.mae} 分</Text>
          </View>
        </View>
      )}
      {rows.length > 0 && (
        <View style={{ marginTop: 10, gap: 4 }}>
          {rows.map((r) => (
            <View key={r.date + r.event} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={ds.small}>{dayLabel(r.date, today)} {evName(r.event)}</Text>
              <Text style={ds.small}>預測 {r.pred} · 實際 {r.obs} {Math.abs(r.pred - r.obs) <= 15 ? '✓' : '✗'}</Text>
            </View>
          ))}
        </View>
      )}
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>命中＝分數差 15 分以內或同一個等級。「實際」是事後用 Open-Meteo 的過去雲量回算的分數，不是現場照片。</Text>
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

const st = StyleSheet.create({
  planChip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, gap: 1 },
  planT: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  planL: { color: T.muted, fontSize: 11.5 },
  bars: { flexDirection: 'row', gap: 4, marginTop: 14, marginBottom: 6 },
  barCol: { flex: 1, alignItems: 'center', gap: 3 },
  barTrack: { width: '70%', height: 80, justifyContent: 'flex-end', backgroundColor: 'rgba(150,163,184,0.08)', borderRadius: 4 },
  barTop: { color: T.muted, fontSize: 10.5, fontVariant: ['tabular-nums'] },
  barH: { color: T.dim, fontSize: 10.5 },
  srow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 12 },
  srank: { width: 22, color: T.muted, fontWeight: '800', fontSize: 15, textAlign: 'center' },
  nowBox: { marginTop: 10, height: 300, borderRadius: 14, overflow: 'hidden', backgroundColor: '#05080F', alignItems: 'center', justifyContent: 'center' },
});
