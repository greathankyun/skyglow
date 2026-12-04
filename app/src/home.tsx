// 首頁（依 UI Kit desktop_final_reference 排版）
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { Forecast, Spot } from './lib/model';
import { useApp, isPast, isMountain, pickForecast, MY_ID } from './data';
import { T, ds, Card, GradePill, Icon, Meter, evColor, evName, gradeColor, dayLabel, sceneFor, spotImage, type IconName } from './theme';
import { evIcon, PeakNote } from './parts';
import { ScoreRing, TrendLine, RecoCard, RankLine, StateCard, CardHead, LinkBtn, Segment } from './widgets';
import { SmartMap } from './map';
import { untilText } from './extras';
import { TonightCard, SeasonCard, LiveHubCard } from './unique';
import { ConfidencePill } from './confidence';
import type { Nav } from './screens';

export type Size = 'xl' | 'lg' | 'md' | 'sm';
type Ev = 'sunrise' | 'sunset';
/** 資料還沒到（載入中）、載入失敗、或真的沒有：三種情況分開顯示，不要一律寫「資料不足」 */
type Load = { loading: boolean; err: string | null; retry?: () => void };
function Missing({ load, empty }: { load: Load; empty: string }) {
  if (load.loading) return <StateCard kind="loading" text="載入預測中…" />;
  // 錯誤訊息與重試鈕已在頁首顯示一次，卡片內只簡短說明，避免整頁重複
  if (load.err) return <Text style={[ds.body, { color: T.dim }]}>暫時取不到資料，可按上方「重試」。</Text>;
  return <Text style={[ds.body, { color: T.dim }]}>{empty}</Text>;
}

/** 依日期取各景點某事件的排行（已過的排在後面） */
export function useDayRanking(date: string, event?: Ev) {
  const { spots, now } = useApp();
  return useMemo(() => spots
    .map((x) => ({ x, f: pickForecast(x, date, event) }))
    .filter((r): r is { x: Spot; f: Forecast } => !!r.f)
    .sort((a, b) => Number(isPast(a.f, now)) - Number(isPast(b.f, now)) || b.f.score - a.f.score), [spots, date, event, now]);
}

function SunCard({ f, event, spot, today, past, onPress, tall, load }: { load: Load; f?: Forecast; event: Ev; spot: Spot | null; today: string; past?: boolean; onPress?: () => void; tall?: boolean }) {
  const { now } = useApp();
  const c = evColor(event);
  const label = event === 'sunrise' ? '日出預測' : '夕陽預測';
  if (!f) {
    return (
      <Card style={[st.sun, { justifyContent: 'center' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name={evIcon(event)} size={26} color={c} />
          <Text style={st.sunLbl}>{label}</Text>
        </View>
        <View style={{ marginTop: 10 }}>
          {spot && !spot.events.includes(event)
            ? <Text style={ds.body}>{`${spot.name}不在${evName(event)}觀賞方向，沒有這項預測。`}</Text>
            : <Missing load={load} empty={`這一天還沒有${evName(event)}預測，可以換一天看看。`} />}
        </View>
      </Card>
    );
  }
  const cs = (f.colors.length >= 2 ? f.colors : [f.colors[0], f.colors[0]]) as [string, string, ...string[]];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label} ${f.time} ${f.score} 分 ${f.grade}`}
      style={({ hovered }: any) => [st.sun, { minHeight: tall ? 210 : 176 }, hovered && { borderColor: 'rgba(170,190,235,0.45)' }, past && { opacity: 0.6 }]}>
      <Image source={spotImage(event, spot).src} style={[StyleSheet.absoluteFill, { width: "100%", height: "100%" }]} resizeMode="cover" />
      <LinearGradient colors={cs.map((c) => c + '40') as any} start={{ x: 0, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(9,13,24,0.10)', 'rgba(9,13,24,0.70)']} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <Icon name={event === 'sunrise' ? 'sunny' : 'partly-sunny'} size={34} color={c} />
        <View style={{ flex: 1 }}>
          <Text style={st.sunLbl}>{label}</Text>
          <Text style={st.sunTime}>{f.time}</Text>
          <Text style={st.sunMeta} numberOfLines={1}>{f.palette}{f.p_good != null ? ` · 很美機率 ${f.p_good}%` : ''}</Text>
          <View style={{ marginTop: 6 }}><ConfidencePill f={f} today={today} /></View>
        </View>
        <Text style={st.sunTag}>{dayLabel(f.date, today, false)}{past ? ' · 已過' : untilText(f, now) ? ` · ${untilText(f, now)}` : ''}</Text>
      </View>
      <View style={{ flex: 1 }} />
      <View style={st.sunFoot}>
        <Text style={st.sunScore}>{f.score}<Text style={{ fontSize: 15, fontWeight: '600' }}> 分</Text></Text>
        <GradePill score={f.score} grade={f.grade} />
        <View style={{ flex: 1 }} />
        <Text style={st.sunMeta} numberOfLines={1}>方位 {f.azimuth}°</Text>
      </View>
    </Pressable>
  );
}

function BestCard({ rise, set, onOpen, title, load, today }: { load: Load; rise?: Forecast; set?: Forecast; onOpen: (f: Forecast) => void; title: string; today: string }) {
  const best = [rise, set].filter(Boolean).sort((a, b) => b!.score - a!.score)[0];
  return (
    <Card style={{ flex: 1, minHeight: 176 }}>
      <CardHead icon="speedometer-outline" title={title} />
      {!best ? <Missing load={load} empty="這一天還沒有預測分數。" /> : (
        <Pressable onPress={() => onOpen(best)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <ScoreRing score={best.score} size={112} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: gradeColor(best.score), fontSize: 26, fontWeight: '800' }}>{best.grade}</Text>
            <Text style={ds.body}>{evName(best.event)} {best.time} · {best.palette}</Text>
            <ConfidencePill f={best} today={today} />
            <Text style={[ds.small, { color: T.dim }]}>取當天日出與夕陽中分數較高者</Text>
          </View>
        </Pressable>
      )}
    </Card>
  );
}

function ProbCard({ f, spot, load, today }: { f?: Forecast; spot: Spot | null; load: Load; today: string }) {
  const mountain = spot ? isMountain(spot) : false;
  // 系集資料暫缺時該格不顯示，而不是寫「資料不足」
  const tiles = (f ? [
    f.p_good != null && { icon: 'star-outline', label: '很美機率', v: `${f.p_good}%`, color: T.sunrise },
    f.p_fire != null && { icon: 'flame-outline', label: '火燒雲機率', v: `${f.p_fire}%`, color: T.sunset },
    mountain
      ? { icon: 'layers-outline', label: '雲海指數', v: f.sea_score != null ? `${f.sea_score}` : f.sea_of_clouds ? '條件成立' : '條件不足', color: T.quality }
      : f.p_blocked != null && { icon: 'cloud-outline', label: '被雲遮住', v: `${f.p_blocked}%`, color: T.muted },
  ] : []).filter(Boolean) as { icon: IconName; label: string; v: string; color: string }[];
  return (
    <Card style={{ flex: 1 }}>
      <CardHead icon="star" title={f ? `${evName(f.event)}機率與信心` : '機率與信心'} />
      {!f ? <Missing load={load} empty="這一天還沒有機率資料。" /> : (
        <>
          <View style={{ marginBottom: 10 }}><ConfidencePill f={f} today={today} withWhy /></View>
          {tiles.length === 0 ? <Text style={[ds.body, { color: T.dim }]}>機率要等系集預報更新後才算得出來，分數仍可參考。</Text> :
          <View style={st.probRow}>
            {tiles.map((t, i) => (
              <View key={t.label} style={[st.prob, i > 0 && st.probSep]}>
                <Icon name={t.icon} size={22} color={t.color} />
                <Text style={ds.small}>{t.label}</Text>
                <Text style={[st.probVal, t.v.length > 4 && { fontSize: 17 }]}>{t.v}</Text>
              </View>
            ))}
          </View>}
          <Text style={[ds.small, { color: T.dim, marginTop: 10 }]}>
            {f.members ? `機率＝ECMWF ${f.members} 組系集預報中達標的比例，還沒有用實際觀測校正` : '系集資料暫缺'}{mountain ? '。雲海指數依低雲量與山頂濕度估算，不是機率' : ''}
          </Text>
        </>
      )}
    </Card>
  );
}

function CondCard({ f, load }: { f?: Forecast; load: Load }) {
  return (
    <Card style={{ flex: 1 }}>
      <CardHead icon="cloudy" title="氣象條件分析" />
      {!f ? <Missing load={load} empty="這一天還沒有氣象資料。" /> : (
        <View style={{ gap: 2 }}>
          <Meter icon="cloudy-outline" label="高雲" value={f.clouds.high} display={`${f.clouds.high}%`} color={T.accent} />
          <Meter icon="cloud-outline" label="中雲" value={f.clouds.mid} display={`${f.clouds.mid}%`} color={T.accent} />
          <Meter icon="cloud-outline" label="本地低雲" value={f.clouds.low} display={`${f.clouds.low}%`} color={T.muted} />
          <Meter icon="navigate-outline" label="光路低雲" value={f.clouds.path_low} display={`${f.clouds.path_low}%`} color={f.clouds.path_low >= 60 ? T.danger : T.quality} />
          {f.visibility_km != null && <Meter icon="eye-outline" label="能見度" value={Math.min(100, f.visibility_km * 2)} display={`${f.visibility_km} km`} color={T.quality} />}
          <Meter icon="leaf-outline" label="空氣 AOD" value={Math.min(100, f.aod * 125)} display={`${f.aod.toFixed(2)}${f.pm25 != null ? ` · PM2.5 ${f.pm25}` : ''}`} color={f.aod >= 0.4 ? T.danger : f.aod <= 0.2 ? T.quality : T.sunrise} />
          <Meter icon="water-outline" label="濕度" value={f.rh} display={`${f.rh}%`} color={T.muted} />
          {f.temp != null && <Meter icon="thermometer-outline" label="氣溫" value={Math.max(0, Math.min(100, (f.temp + 5) * 2.5))} display={`${f.temp}°C`} color={T.sunrise} />}
          <View style={{ marginTop: 8 }}><PeakNote f={f} /></View>
        </View>
      )}
    </Card>
  );
}

function TrendCard({ spot, today, onOpen, load }: { load: Load; spot: Spot | null; today: string; onOpen: (f: Forecast) => void }) {
  const evs = (spot?.events ?? ['sunset', 'sunrise']) as Ev[];
  const [ev, setEv] = useState<Ev>(evs.includes('sunset') ? 'sunset' : evs[0]);
  const e = evs.includes(ev) ? ev : evs[0];
  const fs = (spot?.forecasts ?? []).filter((f) => f.event === e).sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Card style={{ flex: 1.45 }}>
      <CardHead icon="bar-chart" title={fs.length ? `未來 ${fs.length} 日預測趨勢` : "預測趨勢"} right={evs.length > 1 ? (
        <Segment items={[{ key: 'sunset' as Ev, label: '夕陽', color: T.sunset }, { key: 'sunrise' as Ev, label: '日出', color: T.sunrise }]} value={e} onChange={setEv} />
      ) : undefined} />
      {fs.length === 0 ? <Missing load={load} empty="目前沒有這個地點的趨勢資料。" /> : <TrendLine fs={fs} today={today} onOpen={onOpen} />}
    </Card>
  );
}

export function Home({ nav, size }: { nav: Nav; size: Size }) {
  const app = useApp();
  const { placeSpot: spot, date, today, now, my, sp, spots, favs, toggleFav } = app;
  const fs = spot?.forecasts ?? [];
  const rise = fs.find((f) => f.date === date && f.event === 'sunrise');
  const set = fs.find((f) => f.date === date && f.event === 'sunset');
  const focus = [rise, set].filter(Boolean).find((f) => !isPast(f!, now)) ?? set ?? rise;
  const [rankEv, setRankEv] = useState<Ev>('sunset');
  const ranking = useDayRanking(date, rankEv);
  const allDay = useDayRanking(date);
  const upcoming3 = allDay.filter((r) => !isPast(r.f, now)).slice(0, 3);
  const top3All = upcoming3.length ? upcoming3 : allDay.slice(0, 3);
  const open = (f: Forecast) => nav.openSpot(spot?.id ?? MY_ID, f.event, f.date);
  const openSpot = (x: Spot, f: Forecast) => nav.openSpot(x.id, f.event, f.date);
  const mapPts = useMemo(() => spots.map((x) => ({ x, f: pickForecast(x, date) })), [spots, date]);

  const loading = !spot && (app.place === MY_ID ? !my.err : !sp.err);
  const errorTxt = !spot ? (app.place === MY_ID ? my.err : sp.err) : null;
  const load: Load = { loading: loading || (app.place === MY_ID && my.busy && !spot), err: errorTxt ?? null, retry: app.place === MY_ID ? my.reload : sp.reload };

  const sunrise = <SunCard f={rise} event="sunrise" spot={spot} today={today} past={!!rise && isPast(rise, now)} onPress={rise ? () => open(rise) : undefined} tall={size === 'xl'} load={load} />;
  const sunset = <SunCard f={set} event="sunset" spot={spot} today={today} past={!!set && isPast(set, now)} onPress={set ? () => open(set) : undefined} tall={size === 'xl'} load={load} />;
  const best = <BestCard rise={rise} set={set} onOpen={open} title={`${dayLabel(date, today, false)}最高分`} load={load} today={today} />;
  const prob = <ProbCard f={focus} spot={spot} load={load} today={today} />;
  const reco = (
    <Card style={{ flex: 1.7 }}>
      <CardHead icon="trophy" title={`${dayLabel(date, today, false)}推薦景點`} extra="Top 3" right={<LinkBtn label="查看排行" onPress={() => nav.go({ tab: 'rank' })} />} />
      {sp.err && !sp.data ? <StateCard kind="error" text={sp.err} onRetry={sp.reload} /> : !sp.data ? <StateCard kind="loading" text="載入景點預測中…" /> : (
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: size === 'sm' ? 'wrap' : 'nowrap' }}>
          {top3All.map((r, i) => <RecoCard key={r.x.id} rank={i + 1} x={r.x} f={r.f} onPress={() => openSpot(r.x, r.f)} style={size === 'sm' ? { flexBasis: '100%' } : undefined} />)}
        </View>
      )}
    </Card>
  );
  const mapCard = (
    <Card style={{ flex: 1 }}>
      <CardHead icon="map" title="台灣景點地圖" right={<LinkBtn label="地圖探索" onPress={() => nav.go({ tab: 'map' })} />} />
      <SmartMap points={mapPts} online={app.online} onSelect={(id) => { const p = mapPts.find((m) => m.x.id === id); if (p?.f) openSpot(p.x, p.f); }} height={size === 'xl' ? 340 : 300} compact />
      <Text style={[ds.small, { color: T.dim, marginTop: 8 }]}>數字為{dayLabel(date, today, false)}各景點最高分，點標記看詳細</Text>
    </Card>
  );
  const cond = <CondCard f={focus} load={load} />;
  const openView = (x: Spot, d: string) => nav.openSpot(x.id, undefined, d);
  const tonight = <View style={{ flex: 1, minWidth: 0 }}><TonightCard onOpen={openView} /></View>;
  const live = <View style={{ flex: 1, minWidth: 0 }}><LiveHubCard onOpen={(x) => nav.openSpot(x.id, undefined, date)} /></View>;
  const season = <View style={{ flex: 1, minWidth: 0 }}><SeasonCard onOpen={openView} /></View>;
  const trend = <TrendCard key={spot?.id} spot={spot} today={today} onOpen={open} load={load} />;
  const rank = (
    <Card style={{ flex: 1.25 }}>
      <CardHead icon="podium" title="景點排行" extra={`${dayLabel(date, today, false)} · ${evName(rankEv)}`} right={<LinkBtn label="查看全部" onPress={() => nav.go({ tab: 'rank' })} />} />
      <View style={{ marginBottom: 6 }}>
        <Segment items={[{ key: 'sunset' as Ev, label: '夕陽', color: T.sunset }, { key: 'sunrise' as Ev, label: '日出', color: T.sunrise }]} value={rankEv} onChange={setRankEv} />
      </View>
      {!sp.data ? <StateCard kind={sp.err ? 'error' : 'loading'} text={sp.err ?? '載入中…'} onRetry={sp.err ? sp.reload : undefined} /> :
        ranking.length === 0 ? <StateCard kind="empty" text="這一天沒有景點預測。" /> :
        ranking.slice(0, 5).map((r, i) => (
          <RankLine key={r.x.id} rank={i + 1} x={r.x} f={r.f} today={today} fav={favs.includes(r.x.id)} onFav={() => toggleFav(r.x.id)} onPress={() => openSpot(r.x, r.f)} />
        ))}
    </Card>
  );

  const G = size === 'xl' ? 20 : size === 'sm' ? 12 : 16;
  // 位置名稱：已經知道位置（含拒絕定位時的「台北（預設位置）」）就直接顯示，不要停在「取得位置中」
  const placeName = spot ? `${spot.name}${spot.id === MY_ID ? '' : ` · ${spot.region}`}`
    : app.place === MY_ID ? (my.loc ? (my.loc.label === '目前位置' ? '我的位置' : my.loc.label) : '取得位置中') : '景點';
  const head = (
    <View style={{ marginBottom: G }}>
      <Text style={[st.title, size === 'sm' && { fontSize: 26 }]}>{date === today ? '今日' : dayLabel(date, today, false)}，迎接最美的天空</Text>
      <Text style={st.subtitle}>
        {placeName} · 日出、夕陽與雲彩預測，為你找到最佳觀賞時機
      </Text>
    </View>
  );
  const status = (
    <>
      {!app.online && <StateCard kind="offline" text="目前離線，顯示的是上次下載的預測。" />}
      {loading && <StateCard kind="loading" text={app.place === MY_ID ? '正在計算你所在位置的日出與夕陽…' : '載入景點預測中…'} />}
      {errorTxt && <StateCard kind="error" text={errorTxt} onRetry={app.refresh} />}
    </>
  );

  // 這個地點的預測載入失敗：不要留下一排空卡片，只保留一張狀態卡和不依賴這個地點的內容
  if (!spot && errorTxt) {
    const rest = [sp.data ? reco : null, live, sp.data ? tonight : null, sp.data ? rank : null, season, sp.data ? mapCard : null].filter(Boolean) as React.ReactElement[];
    const pairs = size === 'sm' || size === 'md' ? rest.map((c) => [c]) : rest.reduce<React.ReactElement[][]>((a, c, i) => (i % 2 ? a[a.length - 1].push(c) : a.push([c]), a), []);
    return (
      <View style={{ gap: G }}>
        {head}{status}
        {pairs.map((p, i) => <View key={i} style={{ flexDirection: 'row', gap: G, alignItems: 'flex-start' }}>{p.map((c, j) => <React.Fragment key={j}>{c}</React.Fragment>)}</View>)}
      </View>
    );
  }

  if (size === 'xl') {
    return (
      <View style={{ gap: G }}>
        {head}{status}
        <View style={{ flexDirection: 'row', gap: G }}>
          <View style={{ flex: 3.1, gap: G, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', gap: G }}>{sunrise}{sunset}{best}</View>
            <View style={{ flexDirection: 'row', gap: G }}>{prob}{reco}</View>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>{mapCard}</View>
        </View>
        <View style={{ flexDirection: 'row', gap: G, alignItems: 'flex-start' }}>{live}{tonight}</View>
        <View style={{ flexDirection: 'row', gap: G, alignItems: 'flex-start' }}>{cond}{trend}{rank}</View>
        <View style={{ flexDirection: 'row', gap: G, alignItems: 'flex-start' }}>{season}</View>
      </View>
    );
  }
  if (size === 'lg') {
    return (
      <View style={{ gap: G }}>
        {head}{status}
        <View style={{ flexDirection: 'row', gap: G }}>{sunrise}{sunset}</View>
        <View style={{ flexDirection: 'row', gap: G }}>{best}{prob}</View>
        <View style={{ flexDirection: 'row', gap: G }}>{reco}</View>
        <View style={{ flexDirection: 'row', gap: G, alignItems: 'flex-start' }}>{live}</View>
        <View style={{ flexDirection: 'row', gap: G, alignItems: 'flex-start' }}>{trend}{cond}</View>
        <View style={{ flexDirection: 'row', gap: G, alignItems: 'flex-start' }}>{rank}{mapCard}</View>
        <View style={{ flexDirection: 'row', gap: G, alignItems: 'flex-start' }}>{tonight}{season}</View>
      </View>
    );
  }
  return (
    <View style={{ gap: G }}>
      {head}{status}
      {size === 'sm' ? <><Row>{sunrise}</Row><Row>{sunset}</Row></> : <Row g={G}>{sunrise}{sunset}</Row>}
      <Row>{prob}</Row><Row>{best}</Row><Row>{live}</Row><Row>{tonight}</Row><Row>{cond}</Row><Row>{reco}</Row><Row>{trend}</Row><Row>{rank}</Row><Row>{season}</Row><Row>{mapCard}</Row>
    </View>
  );
}

/** 讓卡片的 flex:1 只作用在水平方向，避免直向排列時被拉高 */
function Row({ children, g = 0 }: { children: React.ReactNode; g?: number }) {
  return <View style={{ flexDirection: 'row', gap: g }}>{children}</View>;
}

const st = StyleSheet.create({
  title: { color: T.fg, fontSize: 34, fontWeight: '800', letterSpacing: 0.5 },
  subtitle: { color: 'rgba(245,247,255,0.78)', fontSize: 15, marginTop: 6 },
  sun: { flex: 1, minWidth: 0, minHeight: 176, borderRadius: T.r.lg, overflow: 'hidden', padding: 18, borderWidth: 1, borderColor: 'rgba(170,190,235,0.22)', backgroundColor: T.cardSolid },
  sunLbl: { color: T.fg, fontSize: 16, fontWeight: '700' },
  sunTime: { color: T.fg, fontSize: 34, fontWeight: '800', fontVariant: ['tabular-nums'], marginTop: 2 },
  sunTag: { color: 'rgba(245,247,255,0.8)', fontSize: 12.5, backgroundColor: 'rgba(9,13,24,0.35)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  sunFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(9,13,24,0.45)', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, marginTop: 14 },
  sunScore: { color: T.fg, fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sunMeta: { color: 'rgba(245,247,255,0.8)', fontSize: 12.5, flexShrink: 1 },
  probRow: { flexDirection: 'row' },
  prob: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 6 },
  probSep: { borderLeftWidth: 1, borderLeftColor: T.line },
  probVal: { color: T.fg, fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
