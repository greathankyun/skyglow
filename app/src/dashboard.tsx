// 一頁總覽：我的位置 5 天 + 全部景點 5 天矩陣，點任一格開詳細
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, RefreshControl, Modal, useWindowDimensions, StyleSheet, Linking } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { forecastFor, fetchSpots, nowTaipei, type Forecast, type Spot, type SpotsData } from './lib/model';
import { C, s, ForecastCard, SkyBar, dayLabel, evName, gradeColor } from './ui';

const DEFAULT_LOC = { lat: 25.0339, lon: 121.5645, label: '台北（預設位置）' };

async function cacheGet<T>(k: string): Promise<{ at: number; v: T } | null> {
  try { const raw = await AsyncStorage.getItem(k); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
async function cacheSet(k: string, v: unknown) {
  try { await AsyncStorage.setItem(k, JSON.stringify({ at: Date.now(), v })); } catch { /* ignore */ }
}

type Pick = { title: string; sub: string; f: Forecast; spot?: Spot };

const isPast = (f: Forecast, now: string) => f.date + 'T' + f.time < now;
const shortDay = (d: string, today: string) => dayLabel(d, today).split(' ')[0];

/* 分數格：顏色＝等級，大數字＝分數，小字＝很美機率 */
function Cell({ f, now, onPress, label }: { f?: Forecast; now: string; onPress?: () => void; label?: string }) {
  if (!f) return <View style={[st.cell, st.cellEmpty]}><Text style={st.cellDash}>—</Text></View>;
  const col = gradeColor(f.score);
  const past = isPast(f, now);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label ?? ''}${evName(f.event)} ${f.score} 分`}
      style={({ hovered, pressed }: any) => [st.cell, { backgroundColor: col + (f.score >= 30 ? '33' : '1F'), borderColor: col + '66' },
        past && { opacity: 0.38 }, (hovered || pressed) && { borderColor: col }]}>
      {label ? <Text style={st.cellTag}>{label}</Text> : null}
      <Text style={[st.cellNum, { color: col }]}>{f.score}</Text>
      <Text style={st.cellProb}>{f.p_good == null ? '' : `${f.p_good}%`}</Text>
    </Pressable>
  );
}

function Legend() {
  const items: [string, string][] = [['普通 0–29', C.muted], ['不錯 30–59', C.indigo], ['很美 60–79', C.amber], ['火燒雲 80+', C.accent]];
  return (
    <View style={st.legend}>
      {items.map(([t, c]) => (
        <View key={t} style={st.legendItem}><View style={[st.dot, { backgroundColor: c }]} /><Text style={st.legendTxt}>{t}</Text></View>
      ))}
      <Text style={st.legendTxt}>大字＝分數　小字＝很美機率　淡色＝已過</Text>
    </View>
  );
}

/* ---------- 我的位置 ---------- */
function useMyForecast() {
  const [loc, setLoc] = useState<{ lat: number; lon: number; label: string } | null>(null);
  const [fcs, setFcs] = useState<Forecast[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locate = useCallback(async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') { setLoc(DEFAULT_LOC); return; }
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLoc({ lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3), label: '目前位置' });
    } catch { setLoc(DEFAULT_LOC); }
  }, []);
  const load = useCallback(async (l: { lat: number; lon: number }, force = false) => {
    setBusy(true); setErr(null);
    const key = `fc:${l.lat.toFixed(2)},${l.lon.toFixed(2)}`;
    const cached = await cacheGet<Forecast[]>(key);
    if (cached) setFcs(cached.v);
    if (cached && !force && Date.now() - cached.at < 30 * 60e3) { setBusy(false); return; }
    try { const r = await forecastFor(l.lat, l.lon); setFcs(r); cacheSet(key, r); }
    catch { if (!cached) setErr('連不到天氣資料，請稍後再試。'); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { locate(); }, [locate]);
  useEffect(() => { if (loc) load(loc); }, [loc, load]);
  return { loc, fcs, err, busy, locate, reload: () => loc && load(loc, true) };
}

function useSpots() {
  const [data, setData] = useState<SpotsData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setErr(null);
    const cached = await cacheGet<SpotsData>('spots');
    if (cached) setData(cached.v);
    for (let i = 0; i < 3; i++) {
      try { const d = await fetchSpots(); setData(d); cacheSet('spots', d); return; }
      catch { await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
    }
    if (!cached) setErr('景點預測暫時無法下載。');
  }, []);
  useEffect(() => { load(); }, [load]);
  return { data, err, reload: load };
}

function Panel({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={st.panel}>
      <View style={st.panelHead}><Text style={st.panelTitle}>{title}</Text>{right}</View>
      {children}
    </View>
  );
}

function MyPanel({ my, now, onPick }: { my: ReturnType<typeof useMyForecast>; now: string; onPick: (p: Pick) => void }) {
  const today = now.slice(0, 10);
  const fcs = my.fcs ?? [];
  const next = fcs.find((f) => !isPast(f, now));
  const dates = [...new Set(fcs.map((f) => f.date))].sort();
  const get = (d: string, e: string) => fcs.find((f) => f.date === d && f.event === e);
  const label = my.loc ? `${my.loc.label} · ${my.loc.lat.toFixed(2)}, ${my.loc.lon.toFixed(2)}` : '取得位置中…';
  return (
    <Panel title="我的位置" right={my.loc?.label !== '目前位置' && my.loc ? (
      <Pressable onPress={my.locate}><Text style={st.link}>改用我的位置</Text></Pressable>) : undefined}>
      <Text style={st.meta}>{label}</Text>
      {my.err && <Text style={[st.meta, { color: C.accent }]}>{my.err}</Text>}
      {!my.fcs && !my.err && <Text style={st.meta}>計算中…</Text>}
      {next && (
        <Pressable onPress={() => onPick({ title: `我的位置 · ${dayLabel(next.date, today)} ${evName(next.event)}`, sub: `${next.time} · 方位 ${next.azimuth}°`, f: next })}
          style={st.hero} accessibilityRole="button">
          <View style={{ flex: 1, gap: 6, minWidth: 0 }}>
            <Text style={st.heroLbl}>下一個{evName(next.event)} · {shortDay(next.date, today)} {next.time}</Text>
            <SkyBar colors={next.colors} height={18} />
            <Text style={st.meta}>
              <Text style={{ color: C.fg, fontWeight: '700' }}>{next.palette}</Text>　很美 {next.p_good ?? '—'}%　火燒雲 {next.p_fire ?? '—'}%
              {'\n'}高雲 {next.clouds.high}%　中雲 {next.clouds.mid}%　低雲 {next.clouds.low}%　光路低雲 {next.clouds.path_low}%
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', minWidth: 64 }}>
            <Text style={[st.heroNum, { color: gradeColor(next.score) }]}>{next.score}</Text>
            <Text style={[st.heroGrade, { color: gradeColor(next.score) }]}>{next.grade}</Text>
          </View>
        </Pressable>
      )}
      {dates.length > 0 && (
        <View style={st.grid}>
          <View style={st.row}>
            <Text style={[st.rowHead, st.colHead]}> </Text>
            {dates.map((d) => <Text key={d} style={[st.colHead, st.colFlex]}>{shortDay(d, today)}{'\n'}<Text style={st.colDate}>{d.slice(5).replace('-', '/')}</Text></Text>)}
          </View>
          {(['sunrise', 'sunset'] as const).map((e) => (
            <View key={e} style={st.row}>
              <Text style={st.rowHead}>{evName(e)}</Text>
              {dates.map((d) => {
                const f = get(d, e);
                return <View key={d} style={st.colFlex}><Cell f={f} now={now} onPress={f ? () => onPick({ title: `我的位置 · ${dayLabel(d, today)} ${evName(e)}`, sub: `${f.time} · 方位 ${f.azimuth}°`, f }) : undefined} /></View>;
              })}
            </View>
          ))}
        </View>
      )}
    </Panel>
  );
}

function SpotsPanel({ sp, now, onPick }: { sp: ReturnType<typeof useSpots>; now: string; onPick: (p: Pick) => void }) {
  const today = now.slice(0, 10);
  const spots = sp.data?.spots ?? [];
  const dates = useMemo(() => [...new Set(spots.flatMap((x) => x.forecasts.map((f) => f.date)))].filter((d) => d >= today).sort().slice(0, 5), [sp.data, today]);
  const upcoming = spots.flatMap((x) => x.forecasts.filter((f) => !isPast(f, now)).map((f) => ({ x, f })));
  const bestOf = (e: string) => upcoming.filter((u) => u.f.event === e).sort((a, b) => (a.f.date + a.f.time).localeCompare(b.f.date + b.f.time) || b.f.score - a.f.score)
    .filter((u, _, arr) => u.f.date === arr[0]?.f.date).sort((a, b) => b.f.score - a.f.score)[0];
  const bestSet = bestOf('sunset'), bestRise = bestOf('sunrise');
  const rowScore = (x: Spot) => Math.max(0, ...x.forecasts.filter((f) => !isPast(f, now)).slice(0, 2).map((f) => f.score));
  const rows = [...spots].sort((a, b) => rowScore(b) - rowScore(a));
  const pick = (x: Spot, f: Forecast) => onPick({ title: `${x.name} · ${dayLabel(f.date, today)} ${evName(f.event)}`, sub: `${x.region} · ${x.type} · ${f.time} · 方位 ${f.azimuth}°`, f, spot: x });
  return (
    <Panel title="景點 5 天總覽" right={sp.data ? <Text style={st.meta}>更新 {sp.data.generated_at.slice(5, 16).replace('T', ' ')}</Text> : undefined}>
      {sp.err && (
        <Pressable onPress={sp.reload}><Text style={[st.meta, { color: C.accent }]}>{sp.err} 點這裡重試</Text></Pressable>
      )}
      {!sp.data && !sp.err && <Text style={st.meta}>載入中…</Text>}
      {(bestSet || bestRise) && (
        <View style={st.bestRow}>
          {[bestSet, bestRise].filter(Boolean).map((b) => (
            <Pressable key={b!.x.id + b!.f.event} style={[st.best, { borderColor: gradeColor(b!.f.score) + '88' }]} onPress={() => pick(b!.x, b!.f)}>
              <Text style={st.bestLbl}>{shortDay(b!.f.date, today)}{evName(b!.f.event)}最佳</Text>
              <Text style={st.bestName}>{b!.x.name}</Text>
              <Text style={[st.bestNum, { color: gradeColor(b!.f.score) }]}>{b!.f.score}<Text style={st.bestSmall}> 分 · {b!.f.time} · {b!.f.palette}</Text></Text>
            </Pressable>
          ))}
        </View>
      )}
      {dates.length > 0 && (
        <View style={st.grid}>
          <View style={st.row}>
            <Text style={[st.spotHead, st.colHead, { textAlign: 'left' }]}>景點</Text>
            {dates.map((d) => <Text key={d} style={[st.colHead, st.colFlex]}>{shortDay(d, today)}{'\n'}<Text style={st.colDate}>{d.slice(5).replace('-', '/')}</Text></Text>)}
          </View>
          {rows.map((x) => (
            <View key={x.id} style={st.row}>
              <View style={st.spotHead}>
                <Text style={st.spotName} numberOfLines={1}>{x.name}</Text>
                <Text style={st.spotSub} numberOfLines={1}>{x.region} · {x.events.map(evName).join('/')}</Text>
              </View>
              {dates.map((d) => {
                const fs = x.forecasts.filter((f) => f.date === d).sort((a, b) => (a.event === 'sunrise' ? -1 : 1));
                return (
                  <View key={d} style={[st.colFlex, { gap: 3 }]}>
                    {fs.length === 0 ? <Cell now={now} /> : fs.map((f) => (
                      <Cell key={f.event} f={f} now={now} label={fs.length > 1 ? (f.event === 'sunrise' ? '出' : '落') : undefined} onPress={() => pick(x, f)} />
                    ))}
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </Panel>
  );
}

function Detail({ pick, onClose }: { pick: Pick | null; onClose: () => void }) {
  const { width } = useWindowDimensions();
  if (!pick) return null;
  const f = pick.f;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose} accessibilityLabel="關閉">
        <Pressable style={[st.sheet, { width: Math.min(560, width - 24) }]} onPress={(e) => e.stopPropagation?.()}>
          <ScrollView contentContainerStyle={{ gap: 10, padding: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[st.panelTitle, { flex: 1 }]}>{pick.title}</Text>
              <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button"><Text style={{ color: C.muted, fontSize: 22 }}>✕</Text></Pressable>
            </View>
            <ForecastCard f={f} title={`${evName(f.event)} ${f.time}`} subtitle={pick.sub} />
            {f.path_profile && (
              <View style={[s.card, { gap: 6 }]}>
                <Text style={[s.sub, { marginTop: 0 }]}>往太陽方向的低雲剖面（越低越好）</Text>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 60 }}>
                  {f.path_profile.map((v, i) => <View key={i} style={{ flex: 1, height: `${Math.max(4, v)}%`, backgroundColor: C.accent, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />)}
                </View>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {[25, 50, 100, 150, 200, 300].map((d) => <Text key={d} style={{ flex: 1, color: C.muted, fontSize: 11, textAlign: 'center' }}>{d}km</Text>)}
                </View>
              </View>
            )}
            {pick.spot && (
              <Pressable style={s.ghost} onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${pick.spot!.lat},${pick.spot!.lon}`)}>
                <Text style={s.ghostTxt}>在 Google 地圖開啟</Text>
              </Pressable>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const HELP: [string, string][] = [
  ['分數', '0–100。30 以上不錯、60 以上很美、80 以上火燒雲。'],
  ['很美機率', 'ECMWF 51 個系集成員裡有幾成算出 60 分以上。'],
  ['光路低雲', '往太陽方向 25–300 公里的低雲，越低越好，太多會擋光。'],
  ['色調', '高雲多偏粉紫、中雲多偏橘紅、空氣混濁偏暗紅。'],
];

function Help({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose}>
        <View style={[st.sheet, { maxWidth: 460, gap: 10 }]}>
          <Text style={st.panelTitle}>怎麼看</Text>
          {HELP.map(([h, t]) => <Text key={h} style={s.p}><Text style={{ color: C.fg, fontWeight: '700' }}>{h}　</Text>{t}</Text>)}
          <Text style={[s.p, { fontSize: 12 }]}>資料：Open-Meteo（ECMWF IFS、ECMWF 系集、CAMS）。景點每 6 小時更新，我的位置即時計算。</Text>
        </View>
      </Pressable>
    </Modal>
  );
}

export default function Dashboard() {
  const { width } = useWindowDimensions();
  const wide = width >= 960;
  const my = useMyForecast();
  const sp = useSpots();
  const [pick, setPick] = useState<Pick | null>(null);
  const [help, setHelp] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 60e3); return () => clearInterval(t); }, []);
  const now = useMemo(() => nowTaipei(), [tick]);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={st.page} refreshControl={<RefreshControl refreshing={my.busy} tintColor={C.muted} onRefresh={() => { my.reload(); sp.reload(); }} />}>
        <View style={st.wrap}>
          <View style={st.top}>
            <Text style={s.h1}>天際 SkyGlow</Text>
            <Pressable onPress={() => setHelp(true)} style={st.helpBtn} accessibilityRole="button"><Text style={st.helpTxt}>? 怎麼看</Text></Pressable>
          </View>
          <Legend />
          <View style={[st.cols, wide && { flexDirection: 'row', alignItems: 'flex-start' }]}>
            <View style={[{ gap: 16 }, wide ? { flex: 5, minWidth: 0 } : null]}><MyPanel my={my} now={now} onPick={setPick} /></View>
            <View style={[{ gap: 16 }, wide ? { flex: 7, minWidth: 0 } : null]}><SpotsPanel sp={sp} now={now} onPick={setPick} /></View>
          </View>
        </View>
      </ScrollView>
      <Detail pick={pick} onClose={() => setPick(null)} />
      <Help open={help} onClose={() => setHelp(false)} />
    </View>
  );
}

const st = StyleSheet.create({
  page: { paddingVertical: 16, paddingHorizontal: 12, paddingBottom: 40 },
  wrap: { width: '100%', maxWidth: 1240, alignSelf: 'center', gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  helpBtn: { borderWidth: 1, borderColor: C.line, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  helpTxt: { color: C.fg, fontSize: 13 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 10, height: 10, borderRadius: 3 },
  legendTxt: { color: C.muted, fontSize: 12 },
  cols: { gap: 16 },
  panel: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 14, gap: 10 },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  panelTitle: { color: C.fg, fontSize: 17, fontWeight: '800' },
  meta: { color: C.muted, fontSize: 12.5, lineHeight: 19 },
  link: { color: C.accent, fontSize: 13 },
  hero: { flexDirection: 'row', gap: 12, backgroundColor: C.surface2, borderRadius: 12, padding: 12, alignItems: 'center' },
  heroLbl: { color: C.fg, fontSize: 14, fontWeight: '700' },
  heroNum: { fontSize: 40, fontWeight: '800', lineHeight: 44, fontVariant: ['tabular-nums'] },
  heroGrade: { fontSize: 12, fontWeight: '700' },
  grid: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 4 },
  rowHead: { width: 44, color: C.fg, fontSize: 13, fontWeight: '700', alignSelf: 'center' },
  colHead: { color: C.muted, fontSize: 11.5, textAlign: 'center', lineHeight: 15 },
  colDate: { color: C.muted, fontSize: 10.5 },
  colFlex: { flex: 1, minWidth: 0 },
  spotHead: { width: 104, justifyContent: 'center' },
  spotName: { color: C.fg, fontSize: 13.5, fontWeight: '700' },
  spotSub: { color: C.muted, fontSize: 11 },
  cell: { borderRadius: 8, borderWidth: 1, paddingVertical: 5, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  cellEmpty: { borderColor: 'transparent', backgroundColor: 'transparent' },
  cellDash: { color: C.line, fontSize: 14 },
  cellNum: { fontSize: 17, fontWeight: '800', lineHeight: 20, fontVariant: ['tabular-nums'] },
  cellProb: { color: C.muted, fontSize: 10.5, lineHeight: 13, fontVariant: ['tabular-nums'] },
  cellTag: { position: 'absolute', top: 2, left: 4, color: C.muted, fontSize: 9 },
  bestRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  best: { flexGrow: 1, flexBasis: 200, borderWidth: 1, borderRadius: 12, padding: 10, backgroundColor: C.surface2 },
  bestLbl: { color: C.muted, fontSize: 12 },
  bestName: { color: C.fg, fontSize: 16, fontWeight: '800' },
  bestNum: { fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bestSmall: { fontSize: 12, color: C.muted, fontWeight: '400' },
  backdrop: { flex: 1, backgroundColor: 'rgba(5,4,12,0.72)', alignItems: 'center', justifyContent: 'center', padding: 12 },
  sheet: { backgroundColor: C.bg, borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 14, maxHeight: '90%', width: '100%' },
});
