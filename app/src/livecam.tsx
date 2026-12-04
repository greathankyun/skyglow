// App 版即時畫面播放器：WebView 載入 YouTube 官方嵌入頁
import React from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { embedUrl, type Cam } from './livecams';

export function CamPlayer({ cam }: { cam: Cam }) {
  return (
    <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' }}>
      <WebView source={{ uri: embedUrl(cam) }} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} allowsFullscreenVideo
        style={{ flex: 1, backgroundColor: '#000' }} />
    </View>
  );
}
