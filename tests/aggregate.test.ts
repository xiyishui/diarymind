import { describe, expect, it } from "vitest";
import { dailySeries, dominantEmotion, lastNDays, monthGrid } from "@/lib/aggregate";
import type { Analysis, Diary, Emotion } from "@/lib/types";

function diary(id: string, entryDate: string): Diary {
  return { id, entryDate, content: "x", createdAt: 0, updatedAt: 0, wordCount: 1 };
}

function analysis(diaryId: string, emotion: Emotion, intensity: number): Analysis {
  return {
    id: `a-${diaryId}`,
    diaryId,
    emotion,
    intensity,
    keywords: [],
    triggers: [],
    source: "local",
    confidence: 0.5,
    createdAt: 0,
  };
}

const TODAY = new Date(2026, 11, 13); // 2026-12-13

describe("日期序列", () => {
  it("返回 n 天且升序，最后一天是今天", () => {
    const days = lastNDays(3, TODAY);
    expect(days).toEqual(["2026-12-11", "2026-12-12", "2026-12-13"]);
  });

  it("跨月也能连续", () => {
    const days = lastNDays(3, new Date(2026, 11, 1));
    expect(days).toEqual(["2026-11-29", "2026-11-30", "2026-12-01"]);
  });
});

describe("主导情绪", () => {
  it("取出现次数最多的", () => {
    expect(
      dominantEmotion([analysis("1", "joy", 3), analysis("2", "joy", 4), analysis("3", "anger", 5)]),
    ).toBe("joy");
  });

  it("次数相同时取强度更高的一类", () => {
    expect(dominantEmotion([analysis("1", "joy", 2), analysis("2", "anger", 5)])).toBe("anger");
  });

  it("空数组返回 null", () => {
    expect(dominantEmotion([])).toBeNull();
  });
});

describe("趋势序列", () => {
  const diaries = [diary("1", "2026-12-13"), diary("2", "2026-12-13"), diary("3", "2026-12-11")];
  const latest = new Map<string, Analysis>([
    ["1", analysis("1", "fatigue", 4)],
    ["2", analysis("2", "fatigue", 2)],
    ["3", analysis("3", "joy", 5)],
  ]);

  it("按天聚合平均强度与主导情绪", () => {
    const series = dailySeries(diaries, latest, 3, TODAY);
    expect(series).toHaveLength(3);

    const last = series[2];
    expect(last.date).toBe("2026-12-13");
    expect(last.count).toBe(2);
    expect(last.avgIntensity).toBe(3);
    expect(last.emotion).toBe("fatigue");

    const first = series[0];
    expect(first.date).toBe("2026-12-11");
    expect(first.avgIntensity).toBe(5);
    expect(first.emotion).toBe("joy");
  });

  it("没有记录的天强度为 0、情绪为 null", () => {
    const series = dailySeries(diaries, latest, 3, TODAY);
    const middle = series[1];
    expect(middle.count).toBe(0);
    expect(middle.avgIntensity).toBe(0);
    expect(middle.emotion).toBeNull();
  });
});

describe("日历格", () => {
  it("2026 年 12 月 1 日是周二，前面空一格", () => {
    const grid = monthGrid(2026, 11, [], new Map());
    expect(grid.leading).toBe(1);
    expect(grid.cells).toHaveLength(31);
    expect(grid.cells[0].date).toBe("2026-12-01");
  });

  it("按日期填入情绪与强度", () => {
    const grid = monthGrid(
      2026,
      11,
      [diary("1", "2026-12-05")],
      new Map([["1", analysis("1", "anxiety", 4)]]),
    );
    const cell = grid.cells.find((c) => c.date === "2026-12-05");
    expect(cell?.emotion).toBe("anxiety");
    expect(cell?.avgIntensity).toBe(4);
    expect(cell?.count).toBe(1);
  });
});
