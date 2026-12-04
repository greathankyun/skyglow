import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { Forecast } from './lib/model';

export const C = {
  bg: '#0F0E18',
  surface: '#1C1A2A',
  surface2: '#262438',
  fg: '#F1EEF8',
  muted: '#A6A1BC',
  line: '#34314A',
  accent: '#F06C93',
  amber: '#F2AE4E',
  indigo: '#9AA0F0',
  good: '#5CC48A',
};

export const evName = (e: string) => (e === 'sunrise' ? '日出' : '夕陽');

export function gradeColor(s: number) {
  return s >= 80 ? C.accent : s >= 60 ? C.amber : s >= 30 ? C.indigo : C.muted;
}

const WK = ['日', '一', '二', '三', '四', '五', '六'];
export function dayLabel(d: string, today: string) {
  const tm = new Date(Date.parse(today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  const base = d === today ? '今天' : d === tm ? '明天' : '週' + WK[new Date(d + 'T12:00:00Z').getUTCDay()];
  return `${base} ${d.slice(5).replace('-', '/')}`;
}

export function GradePill({ score, grade }: { score: number; grade: string }) {
  const col = gradeColor(score);
  return (
    <View style={[s.pill, { backgroundColor: col + '2E' }]}>
      <Text style={[s.pillTxt, { color: col }]}>{grade}</Text>
    </View>
  );
}

export function SkyBar({ colors, height = 28 }: { colors: string[]; height?: number }) {
  const cs = (colors.length >= 2 ? colors : [colors[0] ?? '#555', colors[0] ?? '#555']) as [string, string, ...string[]];
  return <LinearGradient colors={cs} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height, borderRadius: 8 }} />;
}

export function Bar({ label, value, color = C.muted }: { label: string; value: number; color?: string }) {
  return (
    <View style={s.barRow}>
      <Text style={s.barLbl}>{label}</Text>
      <View style={s.barTrack}>
        <View style={[s.barFill, { width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: color }]} />
      </View>
      <Text style={s.barVal}>{value}%</Text>
    </View>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.statLbl}>{label}</Text>
      <Text style={s.statVal}>{value}</Text>
    </View>
  );
}

const pct = (v: number | null) => (v == null ? '—' : `${v}%`);
const peakTxt = (p: [number, number]) => `${p[0] >= 0 ? '+' : ''}${p[0]} 到 ${p[1] >= 0 ? '+' : ''}${p[1]} 分`;

export function ForecastCard({ f, title, subtitle, onPress, compact, past }: {
  f: Forecast; title: string; subtitle?: string; onPress?: () => void; compact?: boolean; past?: boolean;
}) {
  const body = (
    <View style={[s.card, past && { opacity: 0.6 }]}>
      <View style={s.top}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.sub}>{subtitle ?? `${evName(f.event)} ${f.time} · 方位 ${f.azimuth}°`}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[s.score, { color: gradeColor(f.score) }]}>{f.score}</Text>
          <GradePill score={f.score} grade={f.grade} />
        </View>
      </View>
      <SkyBar colors={f.colors} />
      <Text style={s.sub}>預測色調 <Text style={{ color: C.fg, fontWeight: '700' }}>{f.palette}</Text> · 最濃 {peakTxt(f.peak)}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stat label="很美機率" value={pct(f.p_good)} />
        <Stat label="火燒雲機率" value={pct(f.p_fire)} />
        <Stat label="區間" value={f.range[0] == null ? '—' : `${f.range[0]}–${f.range[1]}`} />
      </View>
      {!compact && (
        <>
          <View style={{ gap: 4 }}>
            <Bar label="高雲" value={f.clouds.high} />
            <Bar label="中雲" value={f.clouds.mid} />
            <Bar label="低雲" value={f.clouds.low} />
            <Bar label="光路低雲" value={f.clouds.path_low} color={C.accent} />
          </View>
          {(f.sea_of_clouds || f.fog) && (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {f.sea_of_clouds && <Text style={s.badge}>雲海機會</Text>}
              {f.fog && <Text style={s.badge}>可能起霧</Text>}
            </View>
          )}
          {f.reasons.map((r, i) => (
            <Text key={i} style={s.reason}>• {r}</Text>
          ))}
        </>
      )}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} accessibilityRole="button">{body}</Pressable> : body;
}

export function Segmented<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.seg}>
      {items.map(([k, label]) => (
        <Pressable key={k} onPress={() => onChange(k)} style={[s.segBtn, value === k && s.segOn]} accessibilityRole="button" accessibilityState={{ selected: value === k }}>
          <Text style={[s.segTxt, value === k && { color: '#fff', fontWeight: '700' }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.surface, borderRadius: 16, padding: 14, gap: 10, borderWidth: 1, borderColor: C.line },
  top: { flexDirection: 'row', alignItems: 'flex-start' },
  title: { color: C.fg, fontSize: 17, fontWeight: '700' },
  sub: { color: C.muted, fontSize: 12.5, marginTop: 2 },
  score: { fontSize: 36, fontWeight: '800', lineHeight: 40, fontVariant: ['tabular-nums'] },
  pill: { paddingHorizontal: 9, paddingVertical: 2, borderRadius: 999, marginTop: 2 },
  pillTxt: { fontSize: 12, fontWeight: '700' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLbl: { color: C.muted, fontSize: 12, width: 58 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: C.surface2, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3 },
  barVal: { color: C.fg, fontSize: 12, width: 38, textAlign: 'right', fontVariant: ['tabular-nums'] },
  statLbl: { color: C.muted, fontSize: 11.5 },
  statVal: { color: C.fg, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  badge: { color: C.fg, backgroundColor: C.surface2, fontSize: 11.5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  reason: { color: C.fg, fontSize: 13, lineHeight: 19 },
  seg: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface },
  segOn: { backgroundColor: C.accent, borderColor: C.accent },
  segTxt: { color: C.fg, fontSize: 13.5 },
  h1: { color: C.fg, fontSize: 26, fontWeight: '800' },
  h2: { color: C.fg, fontSize: 18, fontWeight: '700', marginTop: 8 },
  p: { color: C.muted, fontSize: 14, lineHeight: 21 },
  btn: { backgroundColor: C.accent, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, alignSelf: 'flex-start' },
  btnTxt: { color: '#fff', fontWeight: '700', fontSize: 14 },
  ghost: { borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, alignSelf: 'flex-start' },
  ghostTxt: { color: C.fg, fontSize: 13.5 },
});
