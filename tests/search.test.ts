import { describe, expect, it } from "vitest";
import { activeFilterCount, collectTriggers, filterDiaries, EMPTY_FILTERS } from "@/lib/search";
import type { Analysis, Diary } from "@/lib/types";

function diary(id: string, entryDate: string, content: string): Diary {
  return { id, entryDate, content, createdAt: 0, updatedAt: 0, wordCount: content.length };
}

function analysis(diaryId: string, emotion: Analysis["emotion"], triggers: string[]): Analysis {
  return {
    id: `a-${diaryId}`,
    diaryId,
    emotion,
    intensity: 3,
    keywords: [],
    triggers,
    source: "local",
    confidence: 0.5,
    createdAt: 0,
  };
}

const diaries = [
  diary("1", "2026-12-01", "因为加班到很晚，很累"),
  diary("2", "2026-12-05", "和室友吵架了，很生气"),
  diary("3", "2026-12-09", "论文写完了，特别开心"),
];

const latest = new Map<string, Analysis>([
  ["1", analysis("1", "fatigue", ["加班"])],
  ["2", analysis("2", "anger", ["室友"])],
  ["3", analysis("3", "joy", ["论文"])],
]);

describe("四维筛选", () => {
  it("不设条件时返回全部", () => {
    expect(filterDiaries(diaries, latest, EMPTY_FILTERS)).toHaveLength(3);
  });

  it("按正文关键词", () => {
    expect(filterDiaries(diaries, latest, { ...EMPTY_FILTERS, q: "加班" })).toHaveLength(1);
  });

  it("按日期区间（含边界）", () => {
    const r = filterDiaries(diaries, latest, { ...EMPTY_FILTERS, from: "2026-12-05", to: "2026-12-09" });
    expect(r.map((d) => d.id)).toEqual(["2", "3"]);
  });

  it("按情绪类别", () => {
    const r = filterDiaries(diaries, latest, { ...EMPTY_FILTERS, emotion: "anger" });
    expect(r.map((d) => d.id)).toEqual(["2"]);
  });

  it("按事件标签", () => {
    const r = filterDiaries(diaries, latest, { ...EMPTY_FILTERS, trigger: "论文" });
    expect(r.map((d) => d.id)).toEqual(["3"]);
  });

  it("多条件同时生效（AND）", () => {
    const r = filterDiaries(diaries, latest, {
      ...EMPTY_FILTERS,
      q: "很",
      from: "2026-12-01",
      to: "2026-12-05",
      emotion: "fatigue",
    });
    expect(r.map((d) => d.id)).toEqual(["1"]);
  });

  it("没有分析结果的日记在情绪筛选下被排除", () => {
    const noAnalysis = new Map(latest);
    noAnalysis.delete("1");
    const r = filterDiaries(diaries, noAnalysis, { ...EMPTY_FILTERS, emotion: "fatigue" });
    expect(r).toHaveLength(0);
  });
});

describe("辅助函数", () => {
  it("统计生效的筛选维度", () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...EMPTY_FILTERS, q: "x" })).toBe(1);
    expect(activeFilterCount({ ...EMPTY_FILTERS, q: "x", from: "2026-12-01" })).toBe(2);
  });

  it("收集并去重事件标签", () => {
    const list = collectTriggers([...latest.values()]);
    expect(list).toEqual(["加班", "室友", "论文"]);
  });
});
