import React, { useCallback, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Platform, RefreshControl, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { StoreProvider, useApp } from './src/data';
import { T, Icon, type IconName } from './src/theme';
import { Home, Rank, MapScreen, Plan, Me, Detail, PageTitle, type Route, type Tab, type Nav } from './src/screens';
import { dayLabel } from './src/theme';

const TABS: { key: Tab; label: string; icon: IconName; on: IconName; title: string }[] = [
  { key: 'home', label: '首頁', icon: 'home-outline', on: 'home', title: '今日預測' },
  { key: 'rank', label: '景點排行', icon: 'trophy-outline', on: 'trophy', title: '景點排行' },
  { key: 'map', label: '地圖探索', icon: 'map-outline', on: 'map', title: '地圖探索' },
  { key: 'plan', label: '觀測計畫', icon: 'calendar-outline', on: 'calendar', title: '觀測計畫' },
  { key: 'me', label: '我的', icon: 'person-outline', on: 'person', title: '我的' },
];

function Brand({ compact }: { compact?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <LinearGradient colors={[T.sunrise, T.sunset]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.logo}>
        <Icon name="sunny" size={compact ? 16 : 18} color={T.bg} />
      </LinearGradient>
      <View>
        <Text style={st.brand}>天際 SkyGlow</Text>
        {!compact && <Text style={st.brandSub}>日出 · 夕陽 · 雲海預測</Text>}
      </View>
    </View>
  );
}

function Shell() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const desktop = width >= 900;
  const wide = width >= 1100 || (desktop && width >= 980);
  const app = useApp();
  const [stack, setStack] = useState<Route[]>([{ tab: 'home' }]);
  const route = stack[stack.length - 1];
  const scroller = useRef<any>(null);
  const toTop = () => scroller.current?.scrollTo({ y: 0, animated: false });
  const nav: Nav = {
    go: useCallback((r: Route) => { setStack([r]); toTop(); }, []),
    openSpot: useCallback((id, event, date) => { setStack((s) => [...s, { tab: s[s.length - 1].tab, detail: { id, event, date } }]); toTop(); }, []),
    back: useCallback(() => { setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)); toTop(); }, []),
  };
  const tab = TABS.find((t) => t.key === route.tab)!;
  const spot = route.detail ? app.findSpot(route.detail.id) : null;
  const pageWide = desktop && width >= 1000;

  const body = route.detail
    ? <Detail key={JSON.stringify(route.detail)} {...route.detail} nav={nav} wide={pageWide} />
    : route.tab === 'home' ? <Home nav={nav} wide={pageWide} />
    : route.tab === 'rank' ? <Rank nav={nav} wide={pageWide} />
    : route.tab === 'map' ? <MapScreen nav={nav} wide={pageWide} />
    : route.tab === 'plan' ? <Plan nav={nav} wide={pageWide} />
    : <Me nav={nav} wide={pageWide} />;

  const sub = route.detail ? undefined : route.tab === 'home' ? `${dayLabel(app.today, app.today)} · 台灣時間 ${app.now.slice(11, 16)}`
    : route.tab === 'rank' || route.tab === 'map' ? (app.sp.data ? `景點預測更新 ${app.sp.data.generated_at.slice(5, 16).replace('T', ' ').replace('-', '/')}` : undefined)
    : undefined;

  return (
    <View style={[st.root, { paddingTop: insets.top }, desktop && { flexDirection: 'row' }]}>
      {desktop && (
        <View style={st.side}>
          <Brand />
          <View style={{ gap: 4, marginTop: 28 }}>
            {TABS.map((t) => {
              const on = t.key === route.tab;
              return (
                <Pressable key={t.key} onPress={() => nav.go({ tab: t.key })} accessibilityRole="tab" accessibilityState={{ selected: on }}
                  style={({ hovered }: any) => [st.sideItem, on && st.sideOn, hovered && !on && { backgroundColor: 'rgba(150,163,184,0.07)' }]}>
                  <Icon name={on ? t.on : t.icon} size={19} color={on ? T.sunrise : T.muted} />
                  <Text style={[st.sideTxt, on && { color: T.fg, fontWeight: '700' }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flex: 1 }} />
          <Text style={st.sideFoot}>資料：Open-Meteo · ECMWF{'\n'}景點每 6 小時更新</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <ScrollView ref={scroller} contentContainerStyle={[st.page, { paddingBottom: desktop ? 40 : 96 + insets.bottom }]}
          refreshControl={<RefreshControl refreshing={app.my.busy} tintColor={T.muted} onRefresh={app.refresh} />}>
          <View style={[st.wrap, { maxWidth: desktop ? 1200 : 640 }]}>
            {!desktop && !route.detail && <View style={{ marginBottom: 14 }}><Brand compact /></View>}
            {route.detail
              ? <PageTitle title={spot?.name ?? '景點'} sub="景點詳細" onBack={nav.back} />
              : <PageTitle title={tab.title} sub={sub} right={
                  <Pressable onPress={app.refresh} accessibilityRole="button" accessibilityLabel="重新整理" style={st.iconBtn} hitSlop={6}>
                    <Icon name="refresh" size={18} color={T.muted} />
                  </Pressable>} />}
            {body}
          </View>
        </ScrollView>
        {!desktop && (
          <View style={[st.tabbar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
            {TABS.map((t) => {
              const on = t.key === route.tab;
              return (
                <Pressable key={t.key} onPress={() => nav.go({ tab: t.key })} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label} style={st.tabItem}>
                  <Icon name={on ? t.on : t.icon} size={22} color={on ? T.sunrise : T.dim} />
                  <Text style={[st.tabTxt, on && { color: T.sunrise, fontWeight: '700' }]}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg, ...(Platform.OS === 'web' ? { height: '100%' as any } : {}) },
  page: { paddingHorizontal: 16, paddingTop: 18 },
  wrap: { width: '100%', alignSelf: 'center' },
  logo: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  brand: { color: T.fg, fontSize: 16, fontWeight: '800', letterSpacing: 0.3 },
  brandSub: { color: T.muted, fontSize: 11.5, marginTop: 1 },
  side: { width: 232, paddingHorizontal: 18, paddingVertical: 24, borderRightWidth: 1, borderRightColor: T.line, backgroundColor: T.bg2 },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12 },
  sideOn: { backgroundColor: 'rgba(246,189,119,0.10)' },
  sideTxt: { color: T.muted, fontSize: 14.5 },
  sideFoot: { color: T.dim, fontSize: 11.5, lineHeight: 17 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.line },
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', backgroundColor: 'rgba(14,20,36,0.96)', borderTopWidth: 1, borderTopColor: T.line, paddingTop: 8 },
  tabItem: { flex: 1, alignItems: 'center', gap: 3, minHeight: 48, justifyContent: 'center' },
  tabTxt: { color: T.dim, fontSize: 11 },
});
