import type { Analysis, Diary, Emotion } from "@/lib/types";

export interface Filters {
  /** 正文关键词 */
  q: string;
  /** 起始日期 YYYY-MM-DD（含） */
  from: string;
  /** 结束日期 YYYY-MM-DD（含） */
  to: string;
  emotion: Emotion | "all";
  /** 事件标签 */
  trigger: string | "all";
}

export const EMPTY_FILTERS: Filters = {
  q: "",
  from: "",
  to: "",
  emotion: "all",
  trigger: "all",
};

/** 四维筛选：关键词 + 日期区间 + 情绪类别 + 事件标签 */
export function filterDiaries(
  diaries: Diary[],
  latest: Map<string, Analysis>,
  f: Filters,
): Diary[] {
  const q = f.q.trim().toLowerCase();
  return diaries.filter((d) => {
    if (q && !d.content.toLowerCase().includes(q)) return false;
    if (f.from && d.entryDate < f.from) return false;
    if (f.to && d.entryDate > f.to) return false;

    const a = latest.get(d.id);
    if (f.emotion !== "all" && (!a || a.emotion !== f.emotion)) return false;
    if (f.trigger !== "all" && (!a || !a.triggers.includes(f.trigger))) return false;
    return true;
  });
}

/** 当前生效的筛选维度个数，用于提示“已筛选” */
export function activeFilterCount(f: Filters): number {
  let n = 0;
  if (f.q.trim()) n += 1;
  if (f.from || f.to) n += 1;
  if (f.emotion !== "all") n += 1;
  if (f.trigger !== "all") n += 1;
  return n;
}

/** 从全部分析里收集出现过的事件标签，供下拉选择 */
export function collectTriggers(analyses: Analysis[]): string[] {
  const set = new Set<string>();
  for (const a of analyses) for (const t of a.triggers) set.add(t);
  return [...set].sort();
}
