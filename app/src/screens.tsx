// 五個主分頁 + 景點詳細頁
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Linking } from 'react-native';
import Svg, { Path, Circle, G, Text as SvgText } from 'react-native-svg';
import type { Forecast, Spot } from './lib/model';
import { useApp, isPast, isMountain, pickForecast, upcomingDates, MY_ID } from './data';
import {
  T, ds, Card, SectionTitle, GradePill, Score, Chip, ChipRow, SkyScene, Button, Pending, Empty, Icon, H1,
  evColor, evName, gradeColor, dayLabel,
} from './theme';
import { SVG_FONT, EventCard, ProbTiles, Conditions, SpotRow, TrendChart, PathProfile, Reasons, PeakNote, evIcon } from './parts';

export type Route = { tab: Tab; detail?: { id: string; event?: 'sunrise' | 'sunset'; date?: string } };
export type Tab = 'home' | 'rank' | 'map' | 'plan' | 'me';
export type Nav = { go: (r: Route) => void; openSpot: (id: string, event?: 'sunrise' | 'sunset', date?: string) => void; back: () => void };

function Grid({ wide, children, ratio = [1, 1] }: { wide: boolean; children: React.ReactNode[]; ratio?: [number, number] }) {
  if (!wide) return <View style={{ gap: 16 }}>{children}</View>;
  return (
    <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
      <View style={{ flex: ratio[0], gap: 16, minWidth: 0 }}>{children[0]}</View>
      <View style={{ flex: ratio[1], gap: 16, minWidth: 0 }}>{children[1]}</View>
    </View>
  );
}

function Loading({ text }: { text: string }) {
  return <Card><Text style={ds.body}>{text}</Text></Card>;
}

/* ---------------- 首頁 ---------------- */
export function Home({ nav, wide }: { nav: Nav; wide: boolean }) {
  const { my, mySpot, spots, sp, now, today, favs } = useApp();
  const fcs = my.fcs ?? [];
  const next = fcs.find((f) => !isPast(f, now));
  const day = next?.date ?? today;
  const rise = fcs.find((f) => f.date === day && f.event === 'sunrise');
  const set = fcs.find((f) => f.date === day && f.event === 'sunset');
  const focus = next ?? set ?? rise;

  const top = useMemo(() => spots
    .map((x) => ({ x, f: x.forecasts.filter((f) => !isPast(f, now) && f.date === (upcomingDates([x], today, 2).find((d) => x.forecasts.some((g) => g.date === d && !isPast(g, now))) ?? today)).sort((a, b) => b.score - a.score)[0] }))
    .filter((r) => r.f).sort((a, b) => b.f!.score - a.f!.score).slice(0, 3) as { x: Spot; f: Forecast }[], [spots, now, today]);

  const left = (
    <>
      <View style={st.locRow}>
        <Icon name="location-outline" size={16} color={T.sunrise} />
        <Text style={st.locTxt} numberOfLines={1}>{my.loc ? `${my.loc.label} · ${my.loc.lat.toFixed(2)}, ${my.loc.lon.toFixed(2)}` : '取得位置中…'}</Text>
        {my.loc && my.loc.label !== '目前位置' && (
          <Pressable onPress={my.locate} hitSlop={8}><Text style={st.link}>改用目前位置</Text></Pressable>
        )}
      </View>
      {my.err && <Card><Text style={[ds.body, { color: T.sunset }]}>{my.err}</Text></Card>}
      {!my.fcs && !my.err && <Loading text="正在計算你所在位置的日出與夕陽…" />}
      {focus && (
        <Pressable onPress={() => nav.openSpot(MY_ID, focus.event, focus.date)} accessibilityRole="button">
          <SkyScene colors={focus.colors} height={wide ? 220 : 190}>
            <Text style={st.heroKicker}>{dayLabel(focus.date, today)} · 下一個{evName(focus.event)} {focus.time}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={st.heroTitle}>{focus.grade} · {focus.palette}</Text>
                <Text style={st.heroSub}>很美機率 {focus.p_good ?? '—'}% · 火燒雲 {focus.p_fire ?? '—'}%</Text>
              </View>
              <Score value={focus.score} size={46} />
            </View>
          </SkyScene>
        </Pressable>
      )}
      {(rise || set) && (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <EventCard f={rise} today={today} past={rise && isPast(rise, now)} onPress={rise ? () => nav.openSpot(MY_ID, 'sunrise', rise.date) : undefined} />
          <EventCard f={set} today={today} past={set && isPast(set, now)} onPress={set ? () => nav.openSpot(MY_ID, 'sunset', set.date) : undefined} />
        </View>
      )}
      {focus && (
        <Card>
          <SectionTitle icon="analytics-outline" title={`${evName(focus.event)}觀賞機率`} />
          <ProbTiles f={focus} />
        </Card>
      )}
      {focus && (
        <Card>
          <SectionTitle icon="partly-sunny-outline" title="天氣與觀賞條件" right={<PeakNote f={focus} />} />
          <Conditions f={focus} />
        </Card>
      )}
    </>
  );
  const right = (
    <>
      <Card>
        <SectionTitle icon="trophy-outline" title="推薦景點" right={
          <Pressable onPress={() => nav.go({ tab: 'rank' })} hitSlop={8}><Text style={st.link}>查看排行</Text></Pressable>} />
        {sp.err && <Pressable onPress={sp.reload}><Text style={[ds.body, { color: T.sunset }]}>{sp.err} 點這裡重試</Text></Pressable>}
        {!sp.data && !sp.err && <Text style={ds.body}>載入景點預測中…</Text>}
        <View style={{ gap: 2 }}>
          {top.map((r, i) => (
            <SpotRow key={r.x.id + r.f.event} rank={i + 1} x={r.x} f={r.f} today={today} fav={favs.includes(r.x.id)} onPress={() => nav.openSpot(r.x.id, r.f.event, r.f.date)} />
          ))}
        </View>
      </Card>
      {mySpot && (
        <Card>
          <SectionTitle icon="calendar-outline" title="我的位置 5 日走勢" right={
            <Pressable onPress={() => nav.openSpot(MY_ID, focus?.event)} hitSlop={8}><Text style={st.link}>詳細</Text></Pressable>} />
          <MiniWeek fs={mySpot.forecasts} today={today} now={now} onPress={(f) => nav.openSpot(MY_ID, f.event, f.date)} />
        </Card>
      )}
    </>
  );
  return <Grid wide={wide} ratio={[7, 5]}>{[left, right]}</Grid>;
}

/** 5 天 × 日出／夕陽的小格表 */
function MiniWeek({ fs, today, now, onPress }: { fs: Forecast[]; today: string; now: string; onPress: (f: Forecast) => void }) {
  const dates = [...new Set(fs.map((f) => f.date))].sort();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <View style={{ width: 36 }} />
        {dates.map((d) => <Text key={d} style={[st.mwHead]}>{dayLabel(d, today, false)}</Text>)}
      </View>
      {(['sunrise', 'sunset'] as const).map((e) => (
        <View key={e} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Text style={{ width: 36, color: evColor(e), fontSize: 12, fontWeight: '700' }}>{evName(e)}</Text>
          {dates.map((d) => {
            const f = fs.find((g) => g.date === d && g.event === e);
            if (!f) return <View key={d} style={[st.mwCell, { backgroundColor: T.bg2 }]} />;
            const c = gradeColor(f.score);
            return (
              <Pressable key={d} onPress={() => onPress(f)} accessibilityLabel={`${dayLabel(d, today)} ${evName(e)} ${f.score} 分`}
                style={[st.mwCell, { backgroundColor: c + '26', borderColor: c + '55' }, isPast(f, now) && { opacity: 0.35 }]}>
                <Text style={{ color: c, fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{f.score}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/* ---------------- 景點排行 ---------------- */
type Kind = 'all' | 'sunrise' | 'sunset' | 'clouds';
function useRanking(date: string, kind: Kind) {
  const { spots, now } = useApp();
  return useMemo(() => spots.flatMap((x) => x.forecasts
    .filter((f) => f.date === date)
    .filter((f) => (kind === 'sunrise' || kind === 'sunset' ? f.event === kind : kind === 'clouds' ? isMountain(x) && f.event === 'sunrise' : true))
    .map((f) => ({ x, f, past: isPast(f, now) })))
    .sort((a, b) => Number(a.past) - Number(b.past) || (kind === 'clouds' ? Number(b.f.sea_of_clouds) - Number(a.f.sea_of_clouds) : 0) || b.f.score - a.f.score),
  [spots, date, kind, now]);
}

function Filters({ dates, date, setDate, kind, setKind, today }: { dates: string[]; date: string; setDate: (d: string) => void; kind: Kind; setKind: (k: Kind) => void; today: string }) {
  return (
    <View style={{ gap: 10 }}>
      <ChipRow>
        {dates.map((d) => <Chip key={d} label={dayLabel(d, today)} active={d === date} onPress={() => setDate(d)} />)}
      </ChipRow>
      <ChipRow>
        <Chip label="全部" active={kind === 'all'} onPress={() => setKind('all')} accent={T.quality} />
        <Chip label="日出" icon="sunny-outline" active={kind === 'sunrise'} onPress={() => setKind('sunrise')} accent={T.sunrise} />
        <Chip label="夕陽" icon="partly-sunny-outline" active={kind === 'sunset'} onPress={() => setKind('sunset')} accent={T.sunset} />
        <Chip label="雲海" icon="layers-outline" active={kind === 'clouds'} onPress={() => setKind('clouds')} accent={T.quality} />
        <Chip label="星空 · 即將推出" icon="star-outline" disabled />
      </ChipRow>
    </View>
  );
}

export function Rank({ nav, wide }: { nav: Nav; wide: boolean }) {
  const { spots, sp, today, favs } = useApp();
  const dates = upcomingDates(spots, today);
  const [date, setDate] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>('all');
  const d = date ?? dates[0] ?? today;
  const rows = useRanking(d, kind);
  const best = rows.find((r) => !r.past);
  const list = (
    <Card padded={false} style={{ padding: 8 }}>
      {rows.length === 0 && <Text style={[ds.body, { padding: 12 }]}>{sp.data ? '這一天沒有符合條件的景點。' : sp.err ?? '載入中…'}</Text>}
      {rows.map((r, i) => (
        <View key={r.x.id + r.f.event} style={r.past && { opacity: 0.45 }}>
          <SpotRow rank={r.past ? undefined : i + 1} x={r.x} f={r.f} today={today} fav={favs.includes(r.x.id)} onPress={() => nav.openSpot(r.x.id, r.f.event, r.f.date)} />
        </View>
      ))}
    </Card>
  );
  const side = best && wide ? (
    <>
      <Pressable onPress={() => nav.openSpot(best.x.id, best.f.event, best.f.date)} accessibilityRole="button">
        <SkyScene colors={best.f.colors} height={200}>
          <Text style={st.heroKicker}>{dayLabel(d, today)} 第一名 · {evName(best.f.event)} {best.f.time}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={st.heroTitle}>{best.x.name}</Text>
              <Text style={st.heroSub}>{best.x.region} · {best.f.palette}</Text>
            </View>
            <Score value={best.f.score} size={44} />
          </View>
        </SkyScene>
      </Pressable>
      <Card>
        <SectionTitle icon="analytics-outline" title="第一名觀賞機率" />
        <ProbTiles f={best.f} mountain={isMountain(best.x)} />
      </Card>
      <GradeLegend />
    </>
  ) : <GradeLegend />;
  return (
    <View style={{ gap: 16 }}>
      <Filters dates={dates} date={d} setDate={setDate} kind={kind} setKind={setKind} today={today} />
      {kind === 'clouds' && <Text style={ds.small}>雲海只列高山景點的日出，條件成立的排在前面。雲海目前只有成立／不成立的判斷，還沒有機率。</Text>}
      <Grid wide={wide} ratio={[7, 5]}>{[list, side]}</Grid>
    </View>
  );
}

function GradeLegend() {
  const items: [string, string, number][] = [['普通', '0–29', 10], ['不錯', '30–59', 40], ['很美', '60–79', 70], ['火燒雲', '80+', 90]];
  return (
    <Card>
      <SectionTitle icon="information-circle-outline" title="分數等級" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {items.map(([g, r, s]) => (
          <View key={g} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <GradePill score={s} grade={g} small /><Text style={ds.small}>{r}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/* ---------------- 地圖探索 ---------------- */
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

export function MapScreen({ nav, wide }: { nav: Nav; wide: boolean }) {
  const { spots, today, now, favs } = useApp();
  const dates = upcomingDates(spots, today);
  const [date, setDate] = useState<string | null>(null);
  const [layer, setLayer] = useState<'sunset' | 'sunrise' | 'clouds'>('sunset');
  const [sel, setSel] = useState<string | null>(null);
  const d = date ?? dates[0] ?? today;
  const pts = spots.map((x) => {
    const f = layer === 'clouds' ? (isMountain(x) ? pickForecast(x, d, 'sunrise') : undefined) : pickForecast(x, d, layer);
    return { x, f };
  });
  const cur = pts.find((p) => p.x.id === sel && p.f) ?? pts.filter((p) => p.f).sort((a, b) => b.f!.score - a.f!.score)[0];
  const map = (
    <Card padded={false} style={{ padding: 12, gap: 8 }}>
      <Svg width="100%" height={wide ? 560 : 420} viewBox={`0 0 ${MW} ${MH}`} fontFamily={SVG_FONT}>
        <Path d={poly(COAST)} fill="#18223A" stroke="rgba(150,163,184,0.35)" strokeWidth={1} />
        <Path d={poly(PENGHU)} fill="#18223A" stroke="rgba(150,163,184,0.35)" strokeWidth={1} />
        {pts.map(({ x, f }) => {
          const [cx, cy] = proj(x.lon, x.lat);
          const on = !!f, active = cur?.x.id === x.id;
          const c = f ? gradeColor(f.score) : T.dim;
          return (
            <G key={x.id} onPress={on ? () => setSel(x.id) : undefined}>
              {active && <Circle cx={cx} cy={cy} r={17} fill={c} opacity={0.2} />}
              <Circle cx={cx} cy={cy} r={on ? 12 : 5} fill={on ? c : T.dim} stroke={active ? '#fff' : T.bg} strokeWidth={active ? 2 : 1.5} opacity={on ? 1 : 0.5} />
              {on && <SvgText x={cx} y={cy + 4} fill={T.bg} fontSize={10} fontWeight="800" textAnchor="middle">{f!.score}</SvgText>}
              {on && <SvgText x={cx + (x.lon > 121.3 ? -16 : 16)} y={cy + 4} fill={active ? T.fg : T.muted} fontSize={10} textAnchor={x.lon > 121.3 ? 'end' : 'start'}>{x.name}</SvgText>}
            </G>
          );
        })}
      </Svg>
      <Text style={[ds.small, { color: T.dim }]}>示意地圖，點標記看預測。灰點＝這個圖層沒有預測。</Text>
    </Card>
  );
  const info = cur?.f ? (
    <>
      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={st.cardTitle}>{cur.x.name}</Text>
            <Text style={ds.small}>{cur.x.region} · {cur.x.type}{cur.x.elev >= 500 ? ` · ${cur.x.elev} m` : ''}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Score value={cur.f.score} size={32} color={gradeColor(cur.f.score)} />
            <GradePill score={cur.f.score} grade={cur.f.grade} small />
          </View>
        </View>
        <Text style={[ds.small, { color: evColor(cur.f.event) }]}>{dayLabel(cur.f.date, today)} {evName(cur.f.event)} {cur.f.time} · {cur.f.palette}{isPast(cur.f, now) ? ' · 已過' : ''}</Text>
        <ProbTiles f={cur.f} mountain={isMountain(cur.x)} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="看詳細" icon="arrow-forward" onPress={() => nav.openSpot(cur.x.id, cur.f!.event, cur.f!.date)} style={{ flex: 1 }} />
          <Button kind="ghost" label="導航" icon="navigate-outline" onPress={() => openMaps(cur.x)} style={{ flex: 1 }} />
        </View>
      </Card>
      {wide && (
        <Card padded={false} style={{ padding: 8 }}>
          {pts.filter((p) => p.f).sort((a, b) => b.f!.score - a.f!.score).map((p, i) => (
            <SpotRow key={p.x.id} rank={i + 1} x={p.x} f={p.f!} today={today} compact fav={favs.includes(p.x.id)} onPress={() => setSel(p.x.id)} />
          ))}
        </Card>
      )}
    </>
  ) : <Empty icon="map-outline" title="沒有預測" text="這一天這個圖層沒有景點預測。" />;
  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 10 }}>
        <ChipRow>{dates.map((x) => <Chip key={x} label={dayLabel(x, today)} active={x === d} onPress={() => setDate(x)} />)}</ChipRow>
        <ChipRow>
          <Chip label="夕陽" icon="partly-sunny-outline" active={layer === 'sunset'} onPress={() => { setLayer('sunset'); setSel(null); }} accent={T.sunset} />
          <Chip label="日出" icon="sunny-outline" active={layer === 'sunrise'} onPress={() => { setLayer('sunrise'); setSel(null); }} accent={T.sunrise} />
          <Chip label="雲海" icon="layers-outline" active={layer === 'clouds'} onPress={() => { setLayer('clouds'); setSel(null); }} accent={T.quality} />
          <Chip label="星空 · 即將推出" icon="star-outline" disabled />
        </ChipRow>
      </View>
      <Grid wide={wide} ratio={[6, 5]}>{[map, info]}</Grid>
    </View>
  );
}

function openMaps(x: Spot) {
  Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${x.lat},${x.lon}`);
}

/* ---------------- 觀測計畫 ---------------- */
export function Plan({ nav, wide }: { nav: Nav; wide: boolean }) {
  const { favs, findSpot, prefs, today, now } = useApp();
  const items = favs.map((id) => findSpot(id)).filter(Boolean) as Spot[];
  // 依提醒門檻找出未來值得出門的時段（真實預測，非推播）
  const hits = items.flatMap((x) => x.forecasts.filter((f) => !isPast(f, now) && f.score >= prefs.threshold && prefs.events[f.event]).map((f) => ({ x, f })))
    .sort((a, b) => (a.f.date + a.f.time).localeCompare(b.f.date + b.f.time));
  const left = (
    <>
      <Card>
        <SectionTitle icon="notifications-outline" title={`達到 ${prefs.threshold} 分的時段`} />
        {items.length === 0 ? <Text style={ds.body}>先收藏景點，這裡會列出它們未來 5 天達到門檻的日出夕陽。</Text>
          : hits.length === 0 ? <Text style={ds.body}>收藏的景點未來 5 天都沒有達到 {prefs.threshold} 分。可以到「我的」調低門檻。</Text>
          : hits.map(({ x, f }) => <SpotRow key={x.id + f.date + f.event} x={x} f={f} today={today} onPress={() => nav.openSpot(x.id, f.event, f.date)} />)}
        <View style={{ marginTop: 10 }}><Pending text="推播通知待串接：目前只在打開 App 時顯示，不會主動通知" /></View>
      </Card>
    </>
  );
  const right = (
    <>
      {items.length === 0 && (
        <Empty icon="bookmark-outline" title="還沒有收藏的景點" text="在景點詳細頁按「加入觀測計畫」，就能在這裡追蹤未來 5 天的預測。">
          <Button label="去看景點排行" icon="trophy-outline" onPress={() => nav.go({ tab: 'rank' })} style={{ marginTop: 6 }} />
        </Empty>
      )}
      {items.map((x) => (
        <Card key={x.id} onPress={() => nav.openSpot(x.id)} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name="bookmark" size={16} color={T.sunrise} />
            <Text style={[st.cardTitle, { flex: 1 }]}>{x.name}</Text>
            <Text style={ds.small}>{x.region}</Text>
          </View>
          <MiniWeek fs={x.forecasts} today={today} now={now} onPress={(f) => nav.openSpot(x.id, f.event, f.date)} />
        </Card>
      ))}
    </>
  );
  return <Grid wide={wide} ratio={[5, 6]}>{[left, right]}</Grid>;
}

/* ---------------- 我的 ---------------- */
const HELP: [string, string][] = [
  ['分數', '0–100。30 以上不錯、60 以上很美、80 以上火燒雲。'],
  ['很美機率', 'ECMWF 51 個系集成員裡，有幾成算出 60 分以上。火燒雲機率是 80 分以上。'],
  ['被雲遮住', '系集成員裡，太陽方向低雲太厚、把光擋住的比例。'],
  ['光路低雲', '往太陽方向 25–300 公里的低雲，越低越好，太多會擋光。'],
  ['色調', '高雲多偏粉紫、中雲多偏橘紅、空氣混濁偏暗紅。畫面上的漸層就是預測色調。'],
  ['雲海', '高山景點腳下低雲夠厚、山頂在雲層之上時判斷為成立。'],
];

export function Me({ nav, wide }: { nav: Nav; wide: boolean }) {
  const { my, prefs, setPrefs, favs, sp } = useApp();
  const left = (
    <>
      <Card style={{ gap: 14 }}>
        <SectionTitle icon="options-outline" title="偏好設定" />
        <Row label="預設位置" value={my.loc ? my.loc.label : '—'} action={<Pressable onPress={my.locate} hitSlop={8}><Text style={st.link}>重新定位</Text></Pressable>} />
        <View style={{ gap: 8 }}>
          <Text style={st.rowLbl}>提醒門檻</Text>
          <ChipRow>{[30, 60, 80].map((v) => <Chip key={v} label={`${v} 分以上`} active={prefs.threshold === v} onPress={() => setPrefs({ threshold: v })} accent={gradeColor(v)} />)}</ChipRow>
        </View>
        <View style={{ gap: 8 }}>
          <Text style={st.rowLbl}>關心的事件</Text>
          <ChipRow>
            <Chip label="日出" icon="sunny-outline" active={prefs.events.sunrise} onPress={() => setPrefs({ events: { ...prefs.events, sunrise: !prefs.events.sunrise } })} accent={T.sunrise} />
            <Chip label="夕陽" icon="partly-sunny-outline" active={prefs.events.sunset} onPress={() => setPrefs({ events: { ...prefs.events, sunset: !prefs.events.sunset } })} accent={T.sunset} />
          </ChipRow>
        </View>
        <Text style={[ds.small, { color: T.dim }]}>設定只存在這台裝置上，用來篩選「觀測計畫」的時段。</Text>
      </Card>
      <Card style={{ gap: 12 }}>
        <SectionTitle icon="notifications-outline" title="通知" />
        <Row label="推播通知" value="尚未開放" />
        <Pending text="需要推播服務與通知權限，待串接" />
      </Card>
      <Card style={{ gap: 12 }}>
        <SectionTitle icon="bookmark-outline" title="收藏" />
        <Row label="已收藏景點" value={`${favs.length} 個`} action={<Pressable onPress={() => nav.go({ tab: 'plan' })} hitSlop={8}><Text style={st.link}>前往觀測計畫</Text></Pressable>} />
        <Row label="帳號同步" value="尚未開放" />
        <Pending text="收藏目前只存在這台裝置，跨裝置同步需要帳號系統" />
      </Card>
    </>
  );
  const right = (
    <>
      <Card style={{ gap: 10 }}>
        <SectionTitle icon="help-circle-outline" title="怎麼看預測" />
        {HELP.map(([h, t]) => <Text key={h} style={ds.body}><Text style={{ color: T.fg, fontWeight: '700' }}>{h}　</Text>{t}</Text>)}
      </Card>
      <GradeLegend />
      <Card style={{ gap: 8 }}>
        <SectionTitle icon="server-outline" title="資料來源" />
        <Text style={ds.body}>Open-Meteo（ECMWF IFS 0.25°、ECMWF 51 成員系集、CAMS 空氣品質）。景點每 6 小時更新，你所在位置由裝置即時計算。</Text>
        {sp.data && <Text style={ds.small}>景點更新時間 {sp.data.generated_at.slice(0, 16).replace('T', ' ')} · 模型 {sp.data.model}</Text>}
        <Text style={ds.small}>天際 SkyGlow v0.2.0</Text>
      </Card>
    </>
  );
  return <Grid wide={wide}>{[left, right]}</Grid>;
}

function Row({ label, value, action }: { label: string; value: string; action?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Text style={[st.rowLbl, { flex: 1 }]}>{label}</Text>
      <Text style={ds.small}>{value}</Text>
      {action}
    </View>
  );
}

/* ---------------- 景點詳細頁 ---------------- */
export function Detail({ id, event, date, nav, wide }: { id: string; event?: 'sunrise' | 'sunset'; date?: string; nav: Nav; wide: boolean }) {
  const { findSpot, favs, toggleFav, today, now } = useApp();
  const x = findSpot(id);
  const [ev, setEv] = useState<'sunrise' | 'sunset' | undefined>(event);
  const [d, setD] = useState<string | undefined>(date);
  if (!x) return <Empty icon="alert-circle-outline" title="找不到這個景點" text="資料可能還在載入，請稍後再試。"><Button label="返回" onPress={nav.back} /></Empty>;
  const events = x.events.filter((e) => x.forecasts.some((f) => f.event === e));
  const e = ev && events.includes(ev) ? ev : (x.forecasts.find((f) => !isPast(f, now))?.event ?? events[0]);
  const series = x.forecasts.filter((f) => f.event === e).sort((a, b) => a.date.localeCompare(b.date));
  const f = series.find((g) => g.date === d) ?? series.find((g) => !isPast(g, now)) ?? series[0];
  if (!f) return null;
  const fav = favs.includes(x.id);
  const mountain = isMountain(x);
  const hero = (
    <SkyScene colors={f.colors} height={wide ? 280 : 240}>
      <View style={{ gap: 6 }}>
        <Text style={st.heroKicker}>{x.region} · {x.type}{x.elev >= 500 ? ` · 海拔 ${x.elev} m` : ''}</Text>
        <Text style={[st.heroTitle, { fontSize: 28 }]}>{x.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View>
            <Text style={st.heroSub}>{dayLabel(f.date, today)} {evName(f.event)} {f.time} · 方位 {f.azimuth}°</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'center' }}>
              <GradePill score={f.score} grade={f.grade} />
              <Text style={st.heroSub}>{f.palette}</Text>
            </View>
          </View>
          <Score value={f.score} size={52} />
        </View>
      </View>
    </SkyScene>
  );
  const left = (
    <>
      {hero}
      {events.length > 1 && (
        <ChipRow>
          {events.map((k) => <Chip key={k} label={evName(k)} icon={evIcon(k)} active={k === e} onPress={() => setEv(k)} accent={evColor(k)} />)}
        </ChipRow>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button kind={fav ? 'ghost' : 'primary'} label={fav ? '已加入觀測計畫' : '加入觀測計畫'} icon={fav ? 'bookmark' : 'bookmark-outline'} onPress={() => toggleFav(x.id)} style={{ flex: 1 }} />
        <Button kind="ghost" label="導航前往" icon="navigate-outline" onPress={() => openMaps(x)} style={{ flex: 1 }} />
      </View>
      <Card>
        <SectionTitle icon="chatbubble-ellipses-outline" title="預測摘要" right={<PeakNote f={f} />} />
        <Reasons f={f} />
      </Card>
      <Card>
        <SectionTitle icon="analytics-outline" title="觀賞機率" />
        <ProbTiles f={f} mountain={mountain} />
      </Card>
    </>
  );
  const right = (
    <>
      <Card>
        <SectionTitle icon="trending-up-outline" title={`未來 5 日${evName(e)}趨勢`} />
        <TrendChart fs={series} today={today} selected={f.date} onSelect={setD} />
        <ChipRow>{series.map((g) => <Chip key={g.date} label={dayLabel(g.date, today, false)} active={g.date === f.date} onPress={() => setD(g.date)} />)}</ChipRow>
      </Card>
      <Card>
        <SectionTitle icon="partly-sunny-outline" title="觀賞條件" />
        <Conditions f={f} />
      </Card>
      <Card>
        <SectionTitle icon="navigate-circle-outline" title="往太陽方向的低雲" />
        <PathProfile f={f} />
      </Card>
    </>
  );
  return <Grid wide={wide} ratio={[6, 5]}>{[left, right]}</Grid>;
}

export function PageTitle({ title, sub, onBack, right }: { title: string; sub?: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 }}>
      {onBack && (
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="返回" style={st.back} hitSlop={8}>
          <Icon name="chevron-back" size={20} color={T.fg} />
        </Pressable>
      )}
      <View style={{ flex: 1 }}>
        <H1 style={onBack ? { fontSize: 20 } : undefined}>{title}</H1>
        {sub && <Text style={[ds.small, { marginTop: 2 }]}>{sub}</Text>}
      </View>
      {right}
    </View>
  );
}

const st = StyleSheet.create({
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locTxt: { color: T.muted, fontSize: 13, flex: 1 },
  link: { color: T.sunrise, fontSize: 13, fontWeight: '600' },
  heroKicker: { color: 'rgba(238,242,248,0.8)', fontSize: 12.5, fontWeight: '600', marginBottom: 4 },
  heroTitle: { color: T.fg, fontSize: 22, fontWeight: '800' },
  heroSub: { color: 'rgba(238,242,248,0.78)', fontSize: 13 },
  cardTitle: { color: T.fg, fontSize: 17, fontWeight: '800' },
  rowLbl: { color: T.fg, fontSize: 14, fontWeight: '600' },
  mwHead: { flex: 1, textAlign: 'center', color: T.muted, fontSize: 11.5 },
  mwCell: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  back: { width: 38, height: 38, borderRadius: 12, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.line },
});
