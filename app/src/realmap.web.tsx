// 網頁版真實地圖：Leaflet + CARTO 深色底圖（OpenStreetMap 資料）
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { type RealMapProps, TILE_URL, ATTRIBUTION, DARK_CSS, TW_BOUNDS, toMarkers, markerHtml } from './realmap.shared';

export function RealMap({ points, selected, onSelect, height, onFail, compact, ray }: RealMapProps) {
  const host = useRef<any>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const cb = useRef({ onSelect, onFail });
  cb.current = { onSelect, onFail };

  useEffect(() => {
    const el = host.current as HTMLElement | null;
    if (!el || map.current) return;
    if (typeof document !== 'undefined' && !document.getElementById('sg-map-css')) {
      const tag = document.createElement('style'); tag.id = 'sg-map-css'; tag.textContent = DARK_CSS; document.head.appendChild(tag);
    }
    const m = L.map(el, { zoomControl: !compact, attributionControl: true, scrollWheelZoom: !compact });
    m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    m.fitBounds(TW_BOUNDS, { padding: [8, 8] });
    let ok = 0, bad = 0;
    const tiles = L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 18 });
    tiles.on('tileload', () => { ok++; });
    tiles.on('tileerror', () => { bad++; if (bad >= 4 && ok === 0) cb.current.onFail?.(); });
    tiles.addTo(m);
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const t = setTimeout(() => m.invalidateSize(), 50);
    return () => { clearTimeout(t); m.remove(); map.current = null; };
  }, [compact]);

  useEffect(() => {
    const g = layer.current;
    if (!g) return;
    g.clearLayers();
    if (ray) {
      L.polyline([ray.from, ray.to], { color: ray.color, weight: 2.5, opacity: 0.9, dashArray: '6 6', interactive: false }).addTo(g);
      for (const p of ray.dots) L.circleMarker(p, { radius: 3.5, color: ray.color, weight: 1.5, fillColor: '#090D18', fillOpacity: 1, interactive: false }).addTo(g);
    }
    for (const mk of toMarkers(points)) {
      const active = mk.id === selected;
      const r = mk.score == null ? 10 : compact ? 26 : 30;
      const icon = L.divIcon({ html: markerHtml(mk, active, compact), className: '', iconSize: [r, r], iconAnchor: [r / 2, r / 2] });
      const label = `${mk.name}${mk.score != null ? ` ${mk.score} 分，開啟詳細` : '，沒有預測'}`;
      const marker = L.marker([mk.lat, mk.lon], { icon, keyboard: mk.score != null, title: label, zIndexOffset: active ? 1000 : 0 });
      if (mk.score != null) marker.on('click', () => cb.current.onSelect?.(mk.id));
      marker.addTo(g);
      // 讓讀螢幕軟體念得出標記名稱
      const el = marker.getElement();
      if (el) { el.setAttribute('aria-label', label); el.setAttribute('role', mk.score != null ? 'button' : 'img'); }
    }
  }, [points, selected, compact, ray?.to[0], ray?.to[1], ray?.color]); // eslint-disable-line react-hooks/exhaustive-deps

  return <View ref={host} style={{ height, borderRadius: 16, overflow: 'hidden', backgroundColor: '#0E1526' }} accessibilityLabel="台灣景點地圖（OpenStreetMap）" />;
}
