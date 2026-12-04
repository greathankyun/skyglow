// 網頁版即時畫面播放器：YouTube 官方 iframe
import React from 'react';
import { View } from 'react-native';
import { embedUrl, type Cam } from './livecams';

export function CamPlayer({ cam }: { cam: Cam }) {
  return (
    <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' }}>
      {React.createElement('iframe', {
        src: embedUrl(cam), title: cam.title, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
        allowFullScreen: true, referrerPolicy: 'strict-origin-when-cross-origin', loading: 'lazy',
        style: { border: 0, width: '100%', height: '100%' },
      })}
    </View>
  );
}
