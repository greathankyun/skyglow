import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { TodayScreen, SpotsScreen, SpotDetail, AboutScreen } from './src/screens';
import { C } from './src/ui';
import type { Spot } from './src/lib/model';

type Tab = 'today' | 'spots' | 'about';
const TABS: [Tab, string, string][] = [
  ['today', '今天', '☀'],
  ['spots', '景點', '◎'],
  ['about', '說明', 'ⓘ'],
];

function Shell() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('today');
  const [spot, setSpot] = useState<Spot | null>(null);
  return (
    <View style={[st.root, { paddingTop: insets.top }]}>
      <View style={{ flex: 1 }}>
        {tab === 'today' && <TodayScreen />}
        {tab === 'spots' && (spot ? <SpotDetail spot={spot} onBack={() => setSpot(null)} /> : <SpotsScreen onOpen={setSpot} />)}
        {tab === 'about' && <AboutScreen />}
      </View>
      <View style={[st.tabbar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {TABS.map(([k, label, icon]) => {
          const on = tab === k;
          return (
            <Pressable key={k} style={st.tab} accessibilityRole="tab" accessibilityState={{ selected: on }}
              onPress={() => { if (k === 'spots' && tab === 'spots') setSpot(null); setTab(k); }}>
              <Text style={[st.icon, { color: on ? C.accent : C.muted }]}>{icon}</Text>
              <Text style={[st.label, { color: on ? C.fg : C.muted }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Shell />
    </SafeAreaProvider>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, ...(Platform.OS === 'web' ? { height: '100%' as any } : {}) },
  tabbar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.surface, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  icon: { fontSize: 18 },
  label: { fontSize: 12 },
});
