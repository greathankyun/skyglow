import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, RefreshControl, ActivityIndicator, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { forecastFor, fetchSpots, nowTaipei, type Forecast, type Spot, type SpotsData, type EventKind } from './lib/model';
import { C, s, ForecastCard, Segmented, dayLabel, evName, gradeColor } from './ui';

const DEFAULT_LOC = { lat: 25.0339, lon: 121.5645, label: '台北（預設位置）' };

async function cacheGet<T>(k: string): Promise<{ at: number; v: T } | null> {
  try { const raw = await AsyncStorage.getItem(k); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
async function cacheSet(k: string, v: unknown) {
  try { await AsyncStorage.setItem(k, JSON.stringify({ at: Date.now(), v })); } catch { /* 快取失敗不影響使用 */ }
}

function Section({ children }: { children: React.ReactNode }) {
  return <View style={{ gap: 12 }}>{children}</View>;
}

function ErrorBox({ msg, onRetry }: { msg: string; onRetry: () => void }) {
  return (
    <View style={[s.card, { gap: 8 }]}>
      <Text style={{ color: C.fg, fontWeight: '700' }}>資料沒有載入</Text>
      <Text style={s.p}>{msg}</Text>
      <Pressable style={s.btn} onPress={onRetry}><Text style={s.btnTxt}>重新載入</Text></Pressable>
    </View>
  );
}

/* ---------- 今天（目前位置） ---------- */
export function TodayScreen() {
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
    } catch {
      setLoc(DEFAULT_LOC);
    }
  }, []);

  const load = useCallback(async (l: { lat: number; lon: number }, force = false) => {
    setBusy(true); setErr(null);
    const key = `fc:${l.lat.toFixed(2)},${l.lon.toFixed(2)}`;
    const cached = await cacheGet<Forecast[]>(key);
    if (cached) setFcs(cached.v);
    if (cached && !force && Date.now() - cached.at < 30 * 60e3) { setBusy(false); return; }
    try {
      const r = await forecastFor(l.lat, l.lon);
      setFcs(r); cacheSet(key, r);
    } catch (e: any) {
      if (!cached) setErr('連不到天氣資料，請確認網路後再試一次。');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { locate(); }, [locate]);
  useEffect(() => { if (loc) load(loc); }, [loc, load]);

  const now = nowTaipei();
  const upcoming = (fcs ?? []).filter((f) => f.date + 'T' + f.time >= now);
  const next = upcoming[0];
  const days = useMemo(() => {
    const m = new Map<string, Forecast[]>();
    upcoming.slice(1).forEach((f) => m.set(f.date, [...(m.get(f.date) ?? []), f]));
    return [...m.entries()];
  }, [fcs, now.slice(0, 15)]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={busy} tintColor={C.muted} onRefresh={() => { if (loc) load(loc, true); }} />}>
      <View style={{ gap: 4 }}>
        <Text style={s.h1}>天際 SkyGlow</Text>
        <Text style={s.p}>{loc ? `${loc.label} · ${loc.lat.toFixed(2)}, ${loc.lon.toFixed(2)}` : '正在取得位置…'}</Text>
      </View>
      {loc?.label !== '目前位置' && loc && (
        <Pressable style={s.ghost} onPress={locate}><Text style={s.ghostTxt}>改用我的位置</Text></Pressable>
      )}
      {err && <ErrorBox msg={err} onRetry={() => { if (loc) load(loc, true); }} />}
      {!fcs && !err && <View style={{ paddingVertical: 40 }}><ActivityIndicator color={C.accent} /><Text style={[s.p, { textAlign: 'center', marginTop: 10 }]}>正在計算日出夕陽預測…</Text></View>}
      {next && (
        <Section>
          <Text style={s.h2}>下一個{evName(next.event)}</Text>
          <ForecastCard f={next} title={`${dayLabel(next.date, now.slice(0, 10))} ${evName(next.event)}`} subtitle={`${next.time} · 方位 ${next.azimuth}°`} />
        </Section>
      )}
      {days.map(([d, list]) => (
        <Section key={d}>
          <Text style={s.h2}>{dayLabel(d, now.slice(0, 10))}</Text>
          {list.map((f) => (
            <ForecastCard key={f.event} f={f} compact title={evName(f.event)} subtitle={`${f.time} · 方位 ${f.azimuth}°`} />
          ))}
        </Section>
      ))}
      {fcs && <Text style={[s.p, { fontSize: 12 }]}>以 ECMWF 預報與 51 個系集成員即時計算。往下拉可重新整理。</Text>}
    </ScrollView>
  );
}

/* ---------- 景點排行 ---------- */
export function SpotsScreen({ onOpen }: { onOpen: (spot: Spot) => void }) {
  const [data, setData] = useState<SpotsData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [ev, setEv] = useState<'all' | EventKind>('all');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    const cached = await cacheGet<SpotsData>('spots');
    if (cached) setData(cached.v);
    try { const d = await fetchSpots(); setData(d); cacheSet('spots', d); }
    catch { if (!cached) setErr('景點預測暫時無法下載，請稍後再試。'); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const now = nowTaipei();
  const dates = useMemo(() => {
    const set = new Set<string>();
    data?.spots.forEach((sp) => sp.forecasts.forEach((f) => { if (f.date >= now.slice(0, 10)) set.add(f.date); }));
    return [...set].sort();
  }, [data]);
  const curDay = day && dates.includes(day) ? day : dates[0];
  const items = useMemo(() => {
    const out: { sp: Spot; f: Forecast }[] = [];
    data?.spots.forEach((sp) => sp.forecasts.forEach((f) => { if (f.date === curDay && (ev === 'all' || f.event === ev)) out.push({ sp, f }); }));
    const isPast = (f: Forecast) => (f.date + 'T' + f.time < now ? 1 : 0);
    return out.sort((a, b) => isPast(a.f) - isPast(b.f) || b.f.score - a.f.score);
  }, [data, curDay, ev]);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={busy} tintColor={C.muted} onRefresh={load} />}>
      <Text style={s.h1}>景點排行</Text>
      {dates.length > 0 && <Segmented items={dates.map((d) => [d, dayLabel(d, now.slice(0, 10))] as [string, string])} value={curDay!} onChange={setDay} />}
      <Segmented items={[['all', '全部'], ['sunrise', '日出'], ['sunset', '夕陽']]} value={ev} onChange={setEv} />
      {err && <ErrorBox msg={err} onRetry={load} />}
      {!data && !err && <ActivityIndicator color={C.accent} style={{ marginTop: 30 }} />}
      {items[0] && items[0].f.date + 'T' + items[0].f.time >= now && (
        <Text style={s.p}>最推薦：<Text style={{ color: gradeColor(items[0].f.score), fontWeight: '700' }}>{items[0].sp.name} {evName(items[0].f.event)} {items[0].f.score} 分</Text></Text>
      )}
      {items.map(({ sp, f }) => (
        <ForecastCard key={sp.id + f.event} f={f} compact past={f.date + 'T' + f.time < now}
          title={sp.name} subtitle={`${sp.region} · ${evName(f.event)} ${f.time} · 方位 ${f.azimuth}°`} onPress={() => onOpen(sp)} />
      ))}
      {data && <Text style={[s.p, { fontSize: 12 }]}>更新於 {data.generated_at.slice(5, 16).replace('T', ' ')} · {data.model}。點景點看詳細。</Text>}
    </ScrollView>
  );
}

/* ---------- 景點詳情 ---------- */
export function SpotDetail({ spot, onBack }: { spot: Spot; onBack: () => void }) {
  const now = nowTaipei();
  const list = spot.forecasts.filter((f) => f.date >= now.slice(0, 10));
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
      <Pressable onPress={onBack} accessibilityRole="button"><Text style={{ color: C.accent, fontSize: 15 }}>‹ 返回排行</Text></Pressable>
      <View style={{ gap: 2 }}>
        <Text style={s.h1}>{spot.name}</Text>
        <Text style={s.p}>{spot.region} · {spot.type} · 海拔 {spot.elev} m · 適合{spot.events.map(evName).join('、')}</Text>
      </View>
      <Pressable style={s.ghost} onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lon}`)}>
        <Text style={s.ghostTxt}>在地圖上開啟</Text>
      </Pressable>
      {list.map((f) => (
        <View key={f.date + f.event} style={{ gap: 8 }}>
          <Text style={s.h2}>{dayLabel(f.date, now.slice(0, 10))} {evName(f.event)}</Text>
          <ForecastCard f={f} title={`${evName(f.event)} ${f.time}`} past={f.date + 'T' + f.time < now} />
          {f.path_profile && (
            <View style={[s.card, { gap: 6 }]}>
              <Text style={[s.sub, { marginTop: 0 }]}>往太陽方向的低雲剖面</Text>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 70 }}>
                {f.path_profile.map((v, i) => (
                  <View key={i} style={{ flex: 1, height: `${Math.max(4, v)}%`, backgroundColor: C.accent, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[25, 50, 100, 150, 200, 300].map((d) => <Text key={d} style={{ flex: 1, color: C.muted, fontSize: 11, textAlign: 'center' }}>{d}km</Text>)}
              </View>
            </View>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

/* ---------- 說明 ---------- */
export function AboutScreen() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}>
      <Text style={s.h1}>怎麼看這些數字</Text>
      {[
        ['好看程度', '0–100 分。0–29 普通、30–59 不錯、60–79 很美、80 以上火燒雲。'],
        ['很美機率', 'ECMWF 51 個系集成員裡，有幾成算出 60 分以上。區間是 10% 到 90% 成員的分數範圍，越寬越不確定。'],
        ['光路低雲', '往太陽方向 25–300 公里的低雲。這是最關鍵的數字：遠方低雲會擋住陽光，頭頂的雲再漂亮也染不紅。'],
        ['預測色調', '依雲的高度與空氣中的氣膠判斷：高雲多偏粉紫，中雲多偏橘紅，空氣混濁偏暗紅。'],
        ['最濃時段', '相對日出或日落的分鐘數，負數代表之前。高雲在日落後還能被照亮 10–20 分鐘。'],
      ].map(([h, t]) => (
        <View key={h} style={[s.card, { gap: 4 }]}>
          <Text style={{ color: C.fg, fontWeight: '700', fontSize: 15 }}>{h}</Text>
          <Text style={s.p}>{t}</Text>
        </View>
      ))}
      <Text style={s.p}>資料來源：Open-Meteo（ECMWF IFS 0.25°、ECMWF 系集、CAMS 空氣品質）。景點排行每 6 小時更新，「今天」頁面依你的位置即時計算。</Text>
      <Text style={s.p}>這是第一版規則模型，係數還在校正中。版本 0.1.0{Platform.OS === 'web' ? ' · 網頁版' : ''}</Text>
    </ScrollView>
  );
}
