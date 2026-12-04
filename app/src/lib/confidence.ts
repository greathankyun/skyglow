// 預測信心：和「景觀分數」「機率」是不同的東西。
// 分數＝預測的景色好不好；機率＝51 組系集預報裡有幾組達標（未校正）；
// 信心＝這次預測有多可靠，依預報時效（幾天後）與系集分歧程度（分數範圍 p10–p90 的寬度）判斷。
// 門檻依 2026-12-05 的實際資料校準：2 天內的預報範圍寬度中位數約 57，前 10% 約 38、後 25% 約 66。
import type { Forecast } from './model';

export type ConfLevel = 'high' | 'mid' | 'low';
export type Confidence = { level: ConfLevel; label: string; why: string };

const LABEL: Record<ConfLevel, string> = { high: '信心高', mid: '信心中', low: '信心低' };

/** 兩個 YYYY-MM-DD 之間差幾天 */
export function leadDays(date: string, today: string): number {
  return Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400e3);
}

export function confidence(f: Forecast, today: string): Confidence {
  const lead = Math.max(0, leadDays(f.date, today));
  const lo = f.range?.[0], hi = f.range?.[1];
  const spread = lo != null && hi != null && f.members >= 10 ? hi - lo : null;
  const leadTxt = lead === 0 ? '今天的預報' : `${lead} 天後的預報`;
  const spreadTxt = spread == null ? '沒有系集資料可以比對' : spread <= 35 ? `各組預報很一致（分數範圍 ${lo}–${hi}）` : spread < 65 ? `各組預報有些分歧（分數範圍 ${lo}–${hi}）` : `各組預報差很多（分數範圍 ${lo}–${hi}）`;
  let level: ConfLevel;
  if (lead >= 5 || (spread != null && spread >= 65)) level = 'low';
  else if (spread == null) level = lead >= 3 ? 'low' : 'mid';
  else if (lead <= 2 && spread <= 35) level = 'high';
  else level = 'mid';
  return { level, label: LABEL[level], why: `${leadTxt}，${spreadTxt}` };
}
