// 參考同類 App 補上的功能：光線時段、月亮與暗空、倒數、分享、加入行事曆、本週最佳、7 天熱度表、預測變化
// 全部由既有預測資料或裝置上的天文計算產生，沒有任何假資料。
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Linking, Share, Platform } from 'react-native';
import type { Forecast, Spot } from './lib/model';
import { dayLight, hhmm, localMidnight, type Window } from './lib/astro';
import { T, ds, Card, Icon, Button, GradePill, evColor, evName, gradeColor, dayLabel, type IconName } from './theme';
import { CardHead } from './widgets';
import { isPast, useApp } from './data';

const SITE = 'https://greathankyun.github.io/skyline/';
const w = (x?: Window) => (x ? `${hhmm(x.start)}–${hhmm(x.end)}` : '—');
const toMs = (date: string, time: string) => localMidnight(date) + (+time.slice(0, 2) * 60 + +time.slice(3, 5)) * 60e3;
const nowMs = (now: string) => toMs(now.slice(0, 10), now.slice(11, 16));

/** 「還有 1 小時 20 分」；已過或超過 24 小時回傳 null */
export function untilText(f: Forecast, now: string) {
  const m = Math.round((toMs(f.date, f.time) - nowMs(now)) / 60e3);
  if (m <= 0 || m > 24 * 60) return null;
  const h = Math.floor(m / 60);
  return h ? `還有 ${h} 小時 ${m % 60} 分` : `還有 ${m} 分鐘`;
}

/* ---------------- 光線時段與天文 ---------------- */
export function LightCard({ x, f }: { x: Spot; f: Forecast }) {
  const { today } = useApp();
  const L = useMemo(() => dayLight(f.date, x.lat, x.lon), [f.date, x.lat, x.lon]);
  const sunset = f.event === 'sunset';
  const rows: { icon: IconName; color: string; label: string; value: string; note?: string }[] = sunset ? [
    { icon: 'sunny-outline', color: T.sunrise, label: '黃金時刻', value: w(L.eveningGolden), note: '太陽高度 6° 到 -4°，光線最暖' },
    { icon: 'partly-sunny', color: T.sunset, label: '日落', value: f.time, note: `方位 ${f.azimuth}°` },
    { icon: 'water-outline', color: '#7FA8FF', label: '藍調時刻', value: w(L.eveningBlue), note: '太陽高度 -4° 到 -6°' },
    { icon: 'moon-outline', color: T.muted, label: '天文暗夜', value: L.astroNight ? `${hhmm(L.astroNight.start)} 起` : '—', note: '太陽低於 -18°，天空完全變暗' },
  ] : [
    { icon: 'moon-outline', color: T.muted, label: '天文曙光', value: L.astroNight ? `${hhmm(L.astroNight.end)} 起` : '—', note: '太陽高於 -18°，天空開始變亮' },
    { icon: 'water-outline', color: '#7FA8FF', label: '藍調時刻', value: w(L.morningBlue), note: '太陽高度 -6° 到 -4°' },
    { icon: 'sunny', color: T.sunrise, label: '日出', value: f.time, note: `方位 ${f.azimuth}°` },
    { icon: 'sunny-outline', color: T.sunrise, label: '黃金時刻', value: w(L.morningGolden), note: '太陽高度 -4° 到 6°，光線最暖' },
  ];
  const pct = Math.round(L.moon.fraction * 100);
  return (
    <Card>
      <CardHead icon="time-outline" title={`${dayLabel(f.date, today, false)}光線時間軸`} extra="裝置計算 · 海平面" />
      <View style={{ gap: 2 }}>
        {rows.map((r, i) => (
          <View key={r.label} style={st.tl}>
            <View style={{ alignItems: 'center', width: 22 }}>
              <Icon name={r.icon} size={17} color={r.color} />
              {i < rows.length - 1 && <View style={st.tlLine} />}
            </View>
            <View style={{ flex: 1, paddingBottom: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={st.tlLbl}>{r.label}</Text>
                <Text style={[st.tlVal, { color: r.color }]}>{r.value}</Text>
              </View>
              {r.note && <Text style={ds.small}>{r.note}</Text>}
            </View>
          </View>
        ))}
      </View>
      <View style={st.moon}>
        <MoonIcon phase={L.moon.phase} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.tlLbl}>{L.moon.name} · 亮面 {pct}%</Text>
          <Text style={ds.small}>月出 {L.moonrise ? hhmm(L.moonrise) : '當天無'} · 月落 {L.moonset ? hhmm(L.moonset) : '當天無'}</Text>
          <Text style={ds.small}>當晚無月暗空：{L.darkNoMoon.length ? L.darkNoMoon.map(w).join('、') : '沒有（月光干擾或天色不夠暗）'}</Text>
        </View>
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>以天文公式在裝置上計算，與預測的日出日落時間相差約 1–2 分鐘；高山上日落會稍晚。暗空時段只看太陽與月亮，不含雲量。</Text>
    </Card>
  );
}

/** 用兩個圓畫出月相：亮面比例由 phase 決定（右側亮＝漸盈） */
function MoonIcon({ phase, size = 38 }: { phase: number; size?: number }) {
  const lit = phase <= 0.5 ? phase * 2 : (1 - phase) * 2; // 0 新月 → 1 滿月
  const waxing = phase < 0.5;
  const shift = (1 - lit) * size; // 遮罩位移
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: '#2A3550' }}
      accessibilityLabel={`月相 ${Math.round(lit * 100)}%`}>
      <View style={{ position: 'absolute', top: 0, width: size, height: size, borderRadius: size / 2, backgroundColor: '#F2EBD3',
        left: waxing ? shift : -shift }} />
    </View>
  );
}

/* ---------------- 分享與加入行事曆 ---------------- */
function gcalStamp(ms: number) { return new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'; }

export function calendarUrl(x: Spot, f: Forecast) {
  const L = dayLight(f.date, x.lat, x.lon);
  const ev = toMs(f.date, f.time);
  const win = f.event === 'sunset'
    ? { start: L.eveningGolden?.start ?? ev - 40 * 60e3, end: L.eveningBlue?.end ?? ev + 25 * 60e3 }
    : { start: L.morningBlue?.start ?? ev - 30 * 60e3, end: L.morningGolden?.end ?? ev + 40 * 60e3 };
  const start = win.start - 30 * 60e3; // 提前 30 分鐘到場架設
  const details = `${evName(f.event)} ${f.time}，預測 ${f.score} 分（${f.grade}）${f.p_good != null ? `，很美機率 ${f.p_good}%` : ''}。\n行程含提前 30 分鐘架設、黃金與藍調時刻。出發前請再看一次最新預測：${SITE}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `${x.name} ${evName(f.event)}`, dates: `${gcalStamp(start)}/${gcalStamp(win.end)}`, details, location: `${x.lat},${x.lon}` });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

export function shareText(x: Spot, f: Forecast) {
  return `${x.name} ${f.date.slice(5).replace('-', '/')} ${evName(f.event)} ${f.time}：${f.score} 分（${f.grade}）${f.p_good != null ? `，很美機率 ${f.p_good}%` : ''}，${f.palette}。\n天際 Skyline 預測 ${SITE}`;
}

export function ShareRow({ x, f }: { x: Spot; f: Forecast }) {
  const [msg, setMsg] = useState<string | null>(null);
  const share = async () => {
    const text = shareText(x, f);
    try {
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      if (Platform.OS === 'web' && !nav?.share) {
        await nav?.clipboard?.writeText(text);
        setMsg('已複製預測文字，可以貼到 LINE 或社群');
        return;
      }
      await Share.share({ message: text });
    } catch { setMsg('無法分享，請稍後再試'); }
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button kind="ghost" label="加入行事曆" icon="calendar-outline" onPress={() => Linking.openURL(calendarUrl(x, f))} style={{ flex: 1 }} />
        <Button kind="ghost" label="分享預測" icon="share-social-outline" onPress={share} style={{ flex: 1 }} />
      </View>
      {msg && <Text style={[ds.small, { textAlign: 'center' }]}>{msg}</Text>}
    </View>
  );
}

/* ---------------- 預測變化 ---------------- */
export function DeltaTag({ x, f }: { x: Spot; f: Forecast }) {
  const { delta } = useApp();
  const d = delta(x.id, f);
  if (!d || d.diff === 0) return null;
  const up = d.diff > 0;
  return (
    <Text style={{ color: up ? T.quality : T.danger, fontSize: 11.5, fontWeight: '700' }} accessibilityLabel={`比上一版預測${up ? '上升' : '下降'} ${Math.abs(d.diff)} 分`}>
      {up ? '▲' : '▼'} {Math.abs(d.diff)}
    </Text>
  );
}

/* ---------------- 本週最佳時機 ---------------- */
export function WeekBest({ onOpen, limit = 5 }: { onOpen: (x: Spot, f: Forecast) => void; limit?: number }) {
  const { spots, now, today } = useApp();
  const top = useMemo(() => spots.flatMap((x) => x.forecasts.filter((f) => !isPast(f, now)).map((f) => ({ x, f })))
    .sort((a, b) => b.f.score - a.f.score || (b.f.p_good ?? 0) - (a.f.p_good ?? 0)).slice(0, limit), [spots, now, limit]);
  return (
    <Card>
      <CardHead icon="trophy-outline" title="未來 7 天最佳時機" extra="所有景點 · 日出與夕陽" />
      {top.length === 0 ? <Text style={ds.body}>資料載入中或沒有預測。</Text> : top.map(({ x, f }, i) => (
        <Pressable key={x.id + f.date + f.event} onPress={() => onOpen(x, f)} accessibilityRole="button"
          style={({ hovered }: any) => [st.wb, hovered && { backgroundColor: 'rgba(170,190,235,0.06)' }]}>
          <Text style={[st.wbRank, i === 0 && { color: T.sunrise }]}>{i + 1}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.tlLbl} numberOfLines={1}>{x.name}</Text>
            <Text style={[ds.small, { color: evColor(f.event) }]} numberOfLines={1}>{dayLabel(f.date, today)} {evName(f.event)} {f.time}{f.p_good != null ? ` · 很美機率 ${f.p_good}%` : ''}</Text>
          </View>
          <DeltaTag x={x} f={f} />
          <Text style={[st.wbScore, { color: gradeColor(f.score) }]}>{f.score}</Text>
          <GradePill score={f.score} grade={f.grade} small />
        </Pressable>
      ))}
    </Card>
  );
}

/* ---------------- 7 天熱度表 ---------------- */
export function HeatMatrix({ event, onOpen }: { event: 'sunrise' | 'sunset'; onOpen: (x: Spot, f: Forecast) => void }) {
  const { spots, dates, today, now } = useApp();
  const rows = spots.filter((x) => x.forecasts.some((f) => f.event === event));
  const [hover, setHover] = useState<string | null>(null);
  return (
    <Card>
      <CardHead icon="grid-outline" title={`7 天${evName(event)}熱度表`} extra="一眼比較每個景點每一天" color={evColor(event)} />
      <View style={{ gap: 4 }}>
        <View style={st.hmRow}>
          <View style={st.hmName} />
          {dates.map((d) => <Text key={d} style={st.hmHead} numberOfLines={1}>{dayLabel(d, today, false)}</Text>)}
        </View>
        {rows.map((x) => (
          <View key={x.id} style={st.hmRow}>
            <Text style={[st.hmName, ds.small, { color: T.fg }]} numberOfLines={1}>{x.name}</Text>
            {dates.map((d) => {
              const f = x.forecasts.find((g) => g.date === d && g.event === event);
              const k = x.id + d;
              if (!f) return <View key={d} style={[st.hmCell, { backgroundColor: 'rgba(150,163,184,0.08)' }]} />;
              const c = gradeColor(f.score), past = isPast(f, now);
              return (
                <Pressable key={d} onPress={() => onOpen(x, f)} onHoverIn={() => setHover(k)} onHoverOut={() => setHover(null)}
                  accessibilityRole="button" accessibilityLabel={`${x.name} ${d} ${evName(event)} ${f.score} 分`}
                  style={[st.hmCell, { backgroundColor: c + (f.score >= 60 ? 'E6' : f.score >= 30 ? '99' : '40'), opacity: past ? 0.35 : 1 }, hover === k && { borderColor: '#fff' }]}>
                  <Text style={[st.hmTxt, { color: f.score >= 30 ? T.bg : T.fg }]}>{f.score}</Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>顏色越亮越值得去；淡色是已經過去的時段。點格子看詳細。</Text>
    </Card>
  );
}

const st = StyleSheet.create({
  tl: { flexDirection: 'row', gap: 10 },
  tlLine: { flex: 1, width: 2, backgroundColor: T.border, marginTop: 4, minHeight: 14 },
  tlLbl: { color: T.fg, fontSize: 14, fontWeight: '700' },
  tlVal: { fontSize: 14.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  moon: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 6, padding: 12, borderRadius: 14, backgroundColor: T.card2 },
  wb: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 6, borderRadius: 12 },
  wbRank: { width: 18, color: T.muted, fontWeight: '800', fontSize: 15, textAlign: 'center' },
  wbScore: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  hmRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hmName: { width: 92 },
  hmHead: { flex: 1, color: T.muted, fontSize: 11.5, textAlign: 'center' },
  hmCell: { flex: 1, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  hmTxt: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
