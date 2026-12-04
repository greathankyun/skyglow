// 真實地圖共用：標記資料與 HTML（網頁版與 App 內嵌網頁共用同一套樣式）
import type { MapPoint } from './map';
import { gradeColor, T } from './theme';

/** 太陽方向線：從景點往太陽方位畫到 300 公里，dots 是模型取樣低雲的位置 */
export type Ray = { from: [number, number]; to: [number, number]; dots: [number, number][]; color: string };
export type RealMapProps = { points: MapPoint[]; selected?: string; onSelect?: (id: string) => void; height: number; onFail?: () => void; compact?: boolean; ray?: Ray };
// OpenStreetMap 官方圖磚（免金鑰，需標示來源）；用 CSS 濾鏡轉成深色以配合介面
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const TILE_SUBDOMAINS = '';
export const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者';
export const DARK_CSS = '.leaflet-tile-pane{filter:invert(1) hue-rotate(200deg) brightness(.82) contrast(.9) saturate(.55)}.leaflet-container{background:#0E1526;font-family:Inter,"Noto Sans TC",sans-serif}.leaflet-control-attribution{background:rgba(12,20,39,.8)!important;color:#96A3B8!important}.leaflet-control-attribution a{color:#C9D2E3!important}';
export const TW_BOUNDS: [[number, number], [number, number]] = [[21.85, 119.3], [25.35, 122.05]];

export type Marker = { id: string; lat: number; lon: number; name: string; score: number | null; color: string };
export function toMarkers(points: MapPoint[]): Marker[] {
  return points.map(({ x, f }) => ({ id: x.id, lat: x.lat, lon: x.lon, name: x.name, score: f ? f.score : null, color: f ? gradeColor(f.score) : T.dim }));
}

export function markerHtml(m: Marker, active: boolean, compact?: boolean) {
  const r = m.score == null ? 10 : compact ? 26 : 30;
  const ring = active ? '0 0 0 3px #fff, 0 0 0 9px ' + m.color + '55' : '0 2px 8px rgba(0,0,0,.5)';
  const label = m.score == null || compact ? '' : `<div style="position:absolute;left:${r + 6}px;top:50%;transform:translateY(-50%);white-space:nowrap;color:${active ? '#F5F7FF' : '#C9D2E3'};font:600 12px Inter,'Noto Sans TC',sans-serif;text-shadow:0 1px 3px #000">${m.name}</div>`;
  return `<div style="position:relative;width:${r}px;height:${r}px;border-radius:50%;background:${m.color};box-shadow:${ring};display:flex;align-items:center;justify-content:center;color:#090D18;font:800 ${compact ? 11 : 12}px Inter,sans-serif;opacity:${m.score == null ? 0.55 : 1}">${m.score ?? ''}${label}</div>`;
}
