// 新版本提示：比對網站上的 version.json 與目前執行的版本。
// 網頁版：按一下重新整理；Android App：連到最新 APK 下載。
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Platform, Linking } from 'react-native';
import { T, Icon } from './theme';

export const APP_VERSION = '0.6.1';
const VERSION_URL = 'https://greathankyun.github.io/skyline/version.json';
const APK_URL = 'https://github.com/greathankyun/skyline/releases/download/android-latest/Skyline.apk';
const newer = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

export function UpdateBanner() {
  const [latest, setLatest] = useState<string | null>(null);
  useEffect(() => {
    fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (j?.version && newer(j.version, APP_VERSION)) setLatest(j.version);
    }).catch(() => {});
  }, []);
  if (!latest) return null;
  const web = Platform.OS === 'web';
  return (
    <Pressable onPress={() => (web ? (globalThis as any).location?.reload() : Linking.openURL(APK_URL))} accessibilityRole="button"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: 'rgba(110,231,183,0.12)', borderWidth: 1, borderColor: T.quality, marginBottom: 12 }}>
      <Icon name="arrow-up-circle" size={20} color={T.quality} />
      <Text style={{ color: T.fg, flex: 1, fontSize: 14 }}>有新版本 v{latest}（目前 v{APP_VERSION}）</Text>
      <Text style={{ color: T.quality, fontWeight: '700' }}>{web ? '重新整理' : '下載更新'}</Text>
    </Pressable>
  );
}
