// 預測信心標籤：和分數、機率分開顯示
import React from 'react';
import { View, Text } from 'react-native';
import type { Forecast } from './lib/model';
import { confidence } from './lib/confidence';
import { T, ds, Icon, type IconName } from './theme';

/** 預測信心標籤（高／中／低），點一下看原因 */
export function ConfidencePill({ f, today, withWhy }: { f: Forecast; today: string; withWhy?: boolean }) {
  const c = confidence(f, today);
  const col = c.level === 'high' ? T.quality : c.level === 'mid' ? T.sunrise : T.muted;
  const icon: IconName = c.level === 'high' ? 'shield-checkmark-outline' : c.level === 'mid' ? 'shield-half-outline' : 'help-circle-outline';
  return (
    <View style={{ gap: 4 }} accessibilityLabel={`預測${c.label}：${c.why}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderWidth: 1, borderColor: col, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
        <Icon name={icon} size={13} color={col} />
        <Text style={{ color: col, fontSize: 12.5, fontWeight: '700' }}>{c.label}</Text>
      </View>
      {withWhy && <Text style={[ds.small, { color: T.dim }]}>{c.why}</Text>}
    </View>
  );
}
