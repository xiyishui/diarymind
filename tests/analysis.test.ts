import { describe, expect, it } from "vitest";
import { analyzeText, extractTriggers } from "@/lib/analysis/analyze";

describe("本地规则分析", () => {
  it("识别喜悦", () => {
    const r = analyzeText("今天特别开心，事情都很顺利，挺满足的");
    expect(r.emotion).toBe("joy");
    expect(r.intensity).toBeGreaterThanOrEqual(3);
  });

  it("识别疲惫并给出强度", () => {
    expect(analyzeText("今天很累").emotion).toBe("fatigue");
    expect(analyzeText("今天有点累").intensity).toBeLessThan(
      analyzeText("今天非常累，快撑不住了").intensity,
    );
  });

  it("识别焦虑与悲伤", () => {
    expect(analyzeText("明天要交论文，我好担心来不及").emotion).toBe("anxiety");
    expect(analyzeText("她走了，心里空落落的，想哭").emotion).toBe("sadness");
  });

  it("否定词翻转极性：不开心 不算 喜悦", () => {
    const r = analyzeText("今天不开心");
    expect(r.emotion).not.toBe("joy");
  });

  it("没有命中任何情绪词时判为平静", () => {
    const r = analyzeText("早上八点起床，坐地铁到公司，中午吃了面");
    expect(r.emotion).toBe("calm");
    expect(r.keywords).toHaveLength(0);
  });

  it("强度始终落在 1—5", () => {
    for (const t of ["累", "非常非常非常累", "有点困", ""]) {
      const r = analyzeText(t);
      expect(r.intensity).toBeGreaterThanOrEqual(1);
      expect(r.intensity).toBeLessThanOrEqual(5);
    }
  });

  it("关键词最多三个且不重复", () => {
    const r = analyzeText("累，很累，特别累，加班到很晚，困");
    expect(r.keywords.length).toBeLessThanOrEqual(3);
    expect(new Set(r.keywords).size).toBe(r.keywords.length);
  });
});

describe("事件抽取", () => {
  it("抽取因果与伴随线索后的事件", () => {
    expect(extractTriggers("因为加班所以很累")).toContain("加班");
    expect(extractTriggers("和室友吵架了")[0]).toContain("室友");
  });

  it("最多三个，且不重复", () => {
    const t = extractTriggers("因为加班，和室友吵架，被领导批评，因为加班");
    expect(t.length).toBeLessThanOrEqual(3);
    expect(new Set(t).size).toBe(t.length);
  });

  it("没有线索词时为空", () => {
    expect(extractTriggers("今天天气不错")).toEqual([]);
  });
});
