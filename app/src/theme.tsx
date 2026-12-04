// Skyline Design System：Atmospheric Dark
import React from 'react';
import { View, Text, Pressable, StyleSheet, Image, type ViewStyle, type StyleProp, type TextStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';

export const T = {
  // 依 Skyline UI Kit design-tokens.json
  bg: '#090D18',
  bg2: '#0C1427',
  sidebar: '#0C1427',
  card: 'rgba(21,29,48,0.86)',
  cardSolid: '#151D30',
  card2: '#1C2740',
  border: '#34415B',
  line: 'rgba(170,190,235,0.16)',
  fg: '#F5F7FF',
  muted: '#96A3B8',
  dim: '#66738C',
  sunset: '#FF9671',
  sunrise: '#F6BD77',
  quality: '#63DCC6',
  accent: '#B48BFA',
  danger: '#FF748F',
  good: '#B48BFA',
  r: { sm: 10, md: 14, lg: 22 },
  bp: { mobile: 640, tablet: 1024, desktop: 1440 },
  sidebarW: 224,
  contentMax: 1680,
};

/* 等級定義與既有模型一致：0–29 普通、30–59 不錯、60–79 很美、80+ 火燒雲 */
export function gradeColor(score: number) {
  return score >= 80 ? T.sunset : score >= 60 ? T.quality : score >= 30 ? T.good : T.muted;
}
/* 景觀示意插圖（Hank 提供，非實景照片）：依景點類型與事件挑選 */
export const SCENES = {
  coast: require('../assets/scenes/coastal-sunset.jpg'),
  cape: require('../assets/scenes/cape-sunrise.jpg'),
  mountain: require('../assets/scenes/mountain-cloudsea.jpg'),
  city: require('../assets/scenes/city-night.jpg'),
};
export function sceneFor(event?: string, elev = 0) {
  if (elev >= 1500) return SCENES.mountain;
  return event === 'sunrise' ? SCENES.cape : SCENES.coast;
}

import { PHOTOS, type Photo } from './photos';
/** 景點圖片：有授權實景照片就用照片，否則用示意插圖 */
export function spotImage(event: string | undefined, spot?: { id: string; elev: number } | null): { src: any; photo?: Photo } {
  const photo = spot ? PHOTOS[spot.id] : undefined;
  return photo ? { src: photo.src, photo } : { src: sceneFor(event, spot?.elev ?? 0) };
}

export const evColor = (e: string) => (e === 'sunrise' ? T.sunrise : T.sunset);
export const evName = (e: string) => (e === 'sunrise' ? '日出' : '夕陽');

const WK = ['日', '一', '二', '三', '四', '五', '六'];
export function dayLabel(d: string, today: string, withDate = true) {
  const tm = new Date(Date.parse(today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  const base = d === today ? '今日' : d === tm ? '明天' : '週' + WK[new Date(d + 'T12:00:00Z').getUTCDay()];
  return withDate ? `${base} ${d.slice(5).replace('-', '/')}` : base;
}
export function weekday(d: string) { return '週' + WK[new Date(d + 'T12:00:00Z').getUTCDay()]; }

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export function Icon({ name, size = 18, color = T.muted }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} />;
}

export function Card({ children, style, onPress, padded = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; padded?: boolean }) {
  const base = [ds.card, padded && { padding: 16 }, style];
  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed, hovered }: any) => [...base, (pressed || hovered) && { borderColor: 'rgba(150,163,184,0.34)' }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={base}>{children}</View>;
}

export function SectionTitle({ icon, title, right, color = T.fg }: { icon?: IconName; title: string; right?: React.ReactNode; color?: string }) {
  return (
    <View style={ds.secRow}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
        {icon && <Icon name={icon} size={18} color={T.sunrise} />}
        <Text style={[ds.secTitle, { color }]}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function GradePill({ score, grade, small }: { score: number; grade: string; small?: boolean }) {
  const c = gradeColor(score);
  return (
    <View style={[ds.pill, { backgroundColor: c + '24', borderColor: c + '55' }, small && { paddingHorizontal: 7, paddingVertical: 1 }]}>
      <Text style={[ds.pillTxt, { color: c }, small && { fontSize: 12 }]}>{grade}</Text>
    </View>
  );
}

export function Score({ value, size = 34, unit = true, color }: { value: number; size?: number; unit?: boolean; color?: string }) {
  return (
    <Text style={{ color: color ?? T.fg, fontSize: size, fontWeight: '800', fontVariant: ['tabular-nums'], lineHeight: size * 1.1 }}>
      {value}{unit && <Text style={{ fontSize: size * 0.42, fontWeight: '600', color: T.muted }}> 分</Text>}
    </Text>
  );
}

export function Chip({ label, active, onPress, disabled, icon, accent = T.sunset }: { label: string; active?: boolean; onPress?: () => void; disabled?: boolean; icon?: IconName; accent?: string }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={[ds.chip, active && { backgroundColor: accent, borderColor: accent }, disabled && { opacity: 0.4 }]}>
      {icon && <Icon name={icon} size={14} color={active ? T.bg : T.muted} />}
      <Text style={[ds.chipTxt, active && { color: T.bg, fontWeight: '700' }]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={ds.chipRow}>{children}</View>;
}

export function Meter({ label, value, display, color = T.good, icon }: { label: string; value: number; display: string; color?: string; icon?: IconName }) {
  return (
    <View style={ds.meterRow}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, width: 92 }}>
        {icon && <Icon name={icon} size={15} />}
        <Text style={ds.meterLbl}>{label}</Text>
      </View>
      <View style={ds.meterTrack}><View style={[ds.meterFill, { width: `${Math.max(2, Math.min(100, value))}%`, backgroundColor: color }]} /></View>
      <Text style={ds.meterVal}>{display}</Text>
    </View>
  );
}

export function Stat({ icon, label, value, color = T.fg }: { icon: IconName; label: string; value: string; color?: string }) {
  return (
    <View style={ds.stat}>
      <Icon name={icon} size={20} color={color === T.fg ? T.sunrise : color} />
      <Text style={ds.statLbl}>{label}</Text>
      <Text style={[ds.statVal, { color }]}>{value}</Text>
    </View>
  );
}

/** 預測色調條：顏色來自模型輸出的 colors，不是裝飾 */
export function SkyStrip({ colors, height = 10, style }: { colors: string[]; height?: number; style?: StyleProp<ViewStyle> }) {
  const cs = (colors.length >= 2 ? colors : [colors[0] ?? '#444', colors[0] ?? '#444']) as [string, string, ...string[]];
  return <LinearGradient colors={cs} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[{ height, borderRadius: height / 2 }, style]} />;
}

/** 天空場景：依預測色調畫出的抽象地平線（非照片） */
export function SkyScene({ colors, height = 160, children, style, image, photo }: { colors: string[]; height?: number; children?: React.ReactNode; style?: StyleProp<ViewStyle>; image?: any; photo?: Photo }) {
  const cs = colors.length >= 2 ? colors : ['#2E3A66', '#FF9671'];
  const vertical = [T.bg2, ...cs] as [string, string, ...string[]];
  return (
    <View style={[{ height, overflow: 'hidden', borderRadius: T.r.lg }, style]}>
      {image ? (
        <>
          <Image source={image} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} resizeMode="cover" accessibilityIgnoresInvertColors />
          <LinearGradient colors={[cs[0] + '55', cs[cs.length - 1] + '33']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={ds.illu}><Text style={ds.illuTxt} numberOfLines={1}>{photo ? `攝影：${photo.artist} · ${photo.license} · Wikimedia Commons` : '示意插圖'}</Text></View>
        </>
      ) : (
        <>
          <LinearGradient colors={vertical} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={[ds.sun, { backgroundColor: cs[cs.length - 1] }]} />
          <View style={ds.ridge1} />
          <View style={ds.ridge2} />
        </>
      )}
      <LinearGradient colors={['transparent', 'rgba(9,13,24,0.85)']} start={{ x: 0.5, y: 0.35 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, justifyContent: 'flex-end', padding: 16 }}>{children}</View>
    </View>
  );
}

export function Button({ label, icon, onPress, kind = 'primary', style }: { label: string; icon?: IconName; onPress?: () => void; kind?: 'primary' | 'ghost'; style?: StyleProp<ViewStyle> }) {
  const content = (
    <>
      {icon && <Icon name={icon} size={17} color={kind === 'primary' ? T.bg : T.fg} />}
      <Text style={[ds.btnTxt, kind === 'primary' ? { color: T.bg } : { color: T.fg }]}>{label}</Text>
    </>
  );
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }: any) => [ds.btn, kind === 'ghost' && ds.btnGhost, pressed && { opacity: 0.85 }, style]}>
      {kind === 'primary' && <LinearGradient colors={[T.sunrise, T.sunset]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: 14 }]} />}
      {content}
    </Pressable>
  );
}

export function Pending({ text }: { text: string }) {
  return (
    <View style={ds.pending}>
      <Icon name="construct-outline" size={14} color={T.sunrise} />
      <Text style={ds.pendingTxt}>{text}</Text>
    </View>
  );
}

export function Empty({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: React.ReactNode }) {
  return (
    <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 28 }}>
      <Icon name={icon} size={30} color={T.dim} />
      <Text style={{ color: T.fg, fontSize: 15, fontWeight: '700' }}>{title}</Text>
      <Text style={[ds.body, { textAlign: 'center', maxWidth: 320 }]}>{text}</Text>
      {children}
    </Card>
  );
}

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[ds.h1, style]}>{children}</Text>;
}

export const ds = StyleSheet.create({
  card: { backgroundColor: T.card, borderRadius: T.r.lg, borderWidth: 1, borderColor: T.line },
  secRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  secTitle: { fontSize: 16, fontWeight: '700' },
  h1: { color: T.fg, fontSize: 26, fontWeight: '800', letterSpacing: 0.3 },
  body: { color: T.muted, fontSize: 13.5, lineHeight: 20 },
  small: { color: T.muted, fontSize: 12 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2, alignSelf: 'flex-start' },
  pillTxt: { fontSize: 12, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 40, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: T.card, borderWidth: 1, borderColor: T.line },
  chipTxt: { color: T.fg, fontSize: 13.5 },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  meterLbl: { color: T.muted, fontSize: 13 },
  meterTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(150,163,184,0.14)', overflow: 'hidden' },
  meterFill: { height: 6, borderRadius: 3 },
  meterVal: { color: T.fg, fontSize: 13, minWidth: 64, textAlign: 'right', fontVariant: ['tabular-nums'] },
  stat: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 4 },
  statLbl: { color: T.muted, fontSize: 12 },
  statVal: { fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sun: { position: 'absolute', width: 70, height: 70, borderRadius: 35, left: '50%', marginLeft: -35, bottom: 30, opacity: 0.85 },
  ridge1: { position: 'absolute', left: -40, right: '30%', bottom: -40, height: 90, backgroundColor: '#0B1020', borderTopRightRadius: 200, transform: [{ rotate: '-4deg' }] },
  ridge2: { position: 'absolute', left: '35%', right: -40, bottom: -50, height: 100, backgroundColor: '#0A0E1C', borderTopLeftRadius: 220, transform: [{ rotate: '5deg' }] },
  illu: { position: 'absolute', top: 10, right: 10, maxWidth: '70%', backgroundColor: 'rgba(9,13,24,0.5)', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  illuTxt: { color: 'rgba(245,247,255,0.75)', fontSize: 12 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 48, borderRadius: 14, paddingHorizontal: 18, overflow: 'hidden' },
  btnGhost: { borderWidth: 1, borderColor: T.line, backgroundColor: T.card },
  btnTxt: { fontSize: 15, fontWeight: '700' },
  pending: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(246,189,119,0.08)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, alignSelf: 'flex-start' },
  pendingTxt: { color: T.sunrise, fontSize: 12 },
});
