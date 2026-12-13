import type { Analysis, Diary, Emotion } from "@/lib/types";

export interface DayPoint {
  /** YYYY-MM-DD */
  date: string;
  /** 图上显示的短标签，如 12/13 */
  label: string;
  count: number;
  /** 当天平均强度，没有记录时为 0 */
  avgIntensity: number;
  /** 当天主导情绪，没有记录时为 null */
  emotion: Emotion | null;
}

export function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 从今天往前推 n 天（含今天），升序返回 */
export function lastNDays(n: number, today = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    out.push(dateKey(d));
  }
  return out;
}

/** 取主导情绪：出现次数最多的；并列时取强度更高的 */
export function dominantEmotion(list: Analysis[]): Emotion | null {
  if (list.length === 0) return null;
  const score = new Map<Emotion, { n: number; maxIntensity: number }>();
  for (const a of list) {
    const cur = score.get(a.emotion) ?? { n: 0, maxIntensity: 0 };
    score.set(a.emotion, { n: cur.n + 1, maxIntensity: Math.max(cur.maxIntensity, a.intensity) });
  }
  let best: Emotion | null = null;
  let bestKey = { n: -1, maxIntensity: -1 };
  for (const [emotion, v] of score) {
    if (v.n > bestKey.n || (v.n === bestKey.n && v.maxIntensity > bestKey.maxIntensity)) {
      best = emotion;
      bestKey = v;
    }
  }
  return best;
}

/** 最近 n 天的情绪序列，供趋势图使用 */
export function dailySeries(
  diaries: Diary[],
  latest: Map<string, Analysis>,
  n = 14,
  today = new Date(),
): DayPoint[] {
  const byDate = new Map<string, { diaries: Diary[]; analyses: Analysis[] }>();
  for (const d of diaries) {
    const bucket = byDate.get(d.entryDate) ?? { diaries: [], analyses: [] };
    bucket.diaries.push(d);
    const a = latest.get(d.id);
    if (a) bucket.analyses.push(a);
    byDate.set(d.entryDate, bucket);
  }

  return lastNDays(n, today).map((date) => {
    const bucket = byDate.get(date);
    const analyses = bucket?.analyses ?? [];
    const avg = analyses.length
      ? analyses.reduce((sum, a) => sum + a.intensity, 0) / analyses.length
      : 0;
    const [, m, d] = date.split("-");
    return {
      date,
      label: `${Number(m)}/${Number(d)}`,
      count: bucket?.diaries.length ?? 0,
      avgIntensity: Math.round(avg * 10) / 10,
      emotion: dominantEmotion(analyses),
    };
  });
}

export interface MonthCell {
  date: string;
  day: number;
  count: number;
  avgIntensity: number;
  emotion: Emotion | null;
}

export interface MonthGrid {
  year: number;
  month: number;
  /** 1 号是周几（0 = 周一） */
  leading: number;
  cells: MonthCell[];
}

/** 某个月的日历格，周一为第一天 */
export function monthGrid(
  year: number,
  month: number,
  diaries: Diary[],
  latest: Map<string, Analysis>,
): MonthGrid {
  const first = new Date(year, month, 1);
  const leading = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: MonthCell[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = dateKey(new Date(year, month, day));
    const list = diaries.filter((d) => d.entryDate === date);
    const analyses = list.map((d) => latest.get(d.id)).filter((a): a is Analysis => Boolean(a));
    const avg = analyses.length
      ? analyses.reduce((sum, a) => sum + a.intensity, 0) / analyses.length
      : 0;
    cells.push({
      date,
      day,
      count: list.length,
      avgIntensity: Math.round(avg * 10) / 10,
      emotion: dominantEmotion(analyses),
    });
  }

  return { year, month, leading, cells };
}
