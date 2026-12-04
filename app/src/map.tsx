// 台灣示意地圖：海岸線為簡化折線，景點標記依真實經緯度投影，可點選
import React from 'react';
import { Text } from 'react-native';
import Svg, { Path, Circle, G, Text as SvgText } from 'react-native-svg';
import { RealMap } from './realmap';
import type { Ray } from './realmap.shared';
import type { Forecast, Spot } from './lib/model';
import { T, gradeColor } from './theme';
import { SVG_FONT } from './parts';

const COAST: [number, number][] = [
  [121.537, 25.297], [121.74, 25.15], [122.0, 25.01], [121.87, 24.84], [121.86, 24.6], [121.62, 24.0], [121.55, 23.6], [121.42, 23.1],
  [121.16, 22.75], [120.9, 22.35], [120.85, 21.9], [120.72, 21.93], [120.58, 22.37], [120.27, 22.6], [120.08, 23.0], [120.1, 23.27],
  [120.15, 23.38], [120.15, 23.6], [120.32, 23.92], [120.42, 24.06], [120.5, 24.27], [120.62, 24.42], [120.85, 24.7], [120.92, 24.83],
  [121.08, 25.03], [121.33, 25.13], [121.41, 25.18],
];
const PENGHU: [number, number][] = [[119.5, 23.7], [119.62, 23.66], [119.66, 23.55], [119.58, 23.5], [119.5, 23.55], [119.44, 23.62]];
const BOX = { lon0: 119.2, lon1: 122.2, lat0: 21.8, lat1: 25.4 };
const MW = 300, MH = 400;
const proj = (lon: number, lat: number): [number, number] => [
  ((lon - BOX.lon0) / (BOX.lon1 - BOX.lon0)) * MW,
  ((BOX.lat1 - lat) / (BOX.lat1 - BOX.lat0)) * MH,
];
const poly = (pts: [number, number][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${proj(p[0], p[1]).map((v) => v.toFixed(1)).join(',')}`).join(' ') + ' Z';

export type MapPoint = { x: Spot; f?: Forecast };

export function TaiwanMap({ points, selected, onSelect, height = 420, labels = true, compact = false }: { points: MapPoint[]; selected?: string; onSelect?: (id: string) => void; height?: number; labels?: boolean; compact?: boolean }) {
  const r = compact ? 10 : 12;
  return (
    <Svg width="100%" height={height} viewBox={`0 0 ${MW} ${MH}`} fontFamily={SVG_FONT} accessibilityLabel="台灣景點示意地圖">
      <Path d={poly(COAST)} fill="#17233F" stroke="rgba(99,220,198,0.35)" strokeWidth={1} />
      <Path d={poly(PENGHU)} fill="#17233F" stroke="rgba(99,220,198,0.35)" strokeWidth={1} />
      {points.map(({ x, f }) => {
        const [cx, cy] = proj(x.lon, x.lat);
        const on = !!f, active = selected === x.id;
        const c = f ? gradeColor(f.score) : T.dim;
        const right = x.lon <= 121.3;
        return (
          <G key={x.id} onPress={on && onSelect ? () => onSelect(x.id) : undefined}>
            {active && <Circle cx={cx} cy={cy} r={r + 6} fill={c} opacity={0.22} />}
            <Circle cx={cx} cy={cy} r={on ? r : 4.5} fill={on ? c : T.dim} stroke={active ? '#fff' : T.bg} strokeWidth={active ? 2 : 1.5} opacity={on ? 1 : 0.5} />
            {on && <SvgText x={cx} y={cy + 3.8} fill={T.bg} fontSize={compact ? 9.5 : 10.5} fontWeight="800" textAnchor="middle">{f!.score}</SvgText>}
            {on && labels && <SvgText x={cx + (right ? r + 4 : -r - 4)} y={cy + 4} fill={active ? T.fg : T.muted} fontSize={compact ? 9.5 : 10.5} textAnchor={right ? 'start' : 'end'}>{x.name}</SvgText>}
          </G>
        );
      })}
    </Svg>
  );
}

/** 有網路時用真實地圖（OpenStreetMap），離線或底圖載入失敗時改用示意地圖 */
export function SmartMap(props: { points: MapPoint[]; selected?: string; onSelect?: (id: string) => void; height: number; compact?: boolean; online: boolean; ray?: Ray }) {
  const [failed, setFailed] = React.useState(false);
  if (!props.online || failed) {
    return (
      <>
        <TaiwanMap points={props.points} selected={props.selected} onSelect={props.onSelect} height={props.height} compact={props.compact} labels={!props.compact} />
        <Text style={{ color: T.dim, fontSize: 12 }}>{props.online ? '底圖載入失敗，改用示意地圖' : '離線中，改用示意地圖'}</Text>
      </>
    );
  }
  return <RealMap points={props.points} selected={props.selected} onSelect={props.onSelect} height={props.height} compact={props.compact} ray={props.ray} onFail={() => setFailed(true)} />;
}
