// App 版真實地圖：在 WebView 內執行 Leaflet，免地圖金鑰
import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';

// react-native-webview 的型別與目前 React 型別不相容，這裡放寬型別
const WebView = RNWebView as any;
import { type RealMapProps, TILE_URL, ATTRIBUTION, DARK_CSS, TW_BOUNDS, toMarkers, markerHtml } from './realmap.shared';

export function RealMap({ points, selected, onSelect, height, onFail, compact, ray }: RealMapProps) {
  const ref = useRef<any>(null);
  const markers = toMarkers(points).map((m) => ({ ...m, html: markerHtml(m, m.id === selected, compact), r: m.score == null ? 10 : compact ? 26 : 30 }));
  const html = useMemo(() => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>html,body,#m{margin:0;height:100%;background:#0E1526}${DARK_CSS}</style></head><body><div id="m"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
var post=function(o){window.ReactNativeWebView.postMessage(JSON.stringify(o))};
if(!window.L){post({fail:true})}else{
var m=L.map('m',{zoomControl:${!compact}});m.fitBounds(${JSON.stringify(TW_BOUNDS)},{padding:[8,8]});
var ok=0,bad=0,t=L.tileLayer('${TILE_URL}',{attribution:'${ATTRIBUTION.replace(/'/g, "\\'")}',maxZoom:18});
t.on('tileload',function(){ok++});t.on('tileerror',function(){bad++;if(bad>=4&&ok===0)post({fail:true})});t.addTo(m);
var g=L.layerGroup().addTo(m);
window.setMarkers=function(list,ray){g.clearLayers();if(ray){L.polyline([ray.from,ray.to],{color:ray.color,weight:2.5,opacity:.9,dashArray:'6 6',interactive:false}).addTo(g);ray.dots.forEach(function(p){L.circleMarker(p,{radius:3.5,color:ray.color,weight:1.5,fillColor:'#090D18',fillOpacity:1,interactive:false}).addTo(g)})}list.forEach(function(k){var mk=L.marker([k.lat,k.lon],{icon:L.divIcon({html:k.html,className:'',iconSize:[k.r,k.r],iconAnchor:[k.r/2,k.r/2]})});if(k.score!=null)mk.on('click',function(){post({id:k.id})});mk.addTo(g)})};
window.setMarkers(${JSON.stringify(markers)},${JSON.stringify(ray ?? null)});}
</script></body></html>`, [compact]); // eslint-disable-line react-hooks/exhaustive-deps
  const js = `window.setMarkers&&window.setMarkers(${JSON.stringify(markers)},${JSON.stringify(ray ?? null)});true;`;
  // 選取或圖層改變時，把新的標記與方向線送進地圖
  useEffect(() => { ref.current?.injectJavaScript(js); }, [js]);
  return (
    <View style={{ height, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0E1526' }}>
      <WebView ref={ref} originWhitelist={['*']} source={{ html }} style={{ backgroundColor: 'transparent' }}
        onLoadEnd={() => ref.current?.injectJavaScript(js)}
        injectedJavaScript={js}
        onMessage={(e: any) => { try { const d = JSON.parse(e.nativeEvent.data); if (d.fail) onFail?.(); else if (d.id) onSelect?.(d.id); } catch { /* ignore */ } }}
        onError={() => onFail?.()} />
    </View>
  );
}
