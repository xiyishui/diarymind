import { describe, expect, it } from "vitest";
import { detectRisk } from "@/lib/analysis/risk";
import { analyzeText } from "@/lib/analysis/analyze";
import { generateSuggestions, isUnsafe } from "@/lib/suggestion/generate";
import { EMOTION_LABEL, type Emotion } from "@/lib/types";

describe("风险识别", () => {
  it("明确的自伤表述判为 high", () => {
    expect(detectRisk("最近真的不想活了")).toBe("high");
    expect(detectRisk("有时候会想自杀")).toBe("high");
  });

  it("否定语境不算高风险", () => {
    expect(detectRisk("我不会自杀，只是很难过")).not.toBe("high");
  });

  it("绝望类表述判为 watch", () => {
    expect(detectRisk("感觉看不到希望")).toBe("watch");
  });

  it("普通日记判为 none", () => {
    expect(detectRisk("今天加班到九点，吃了碗面")).toBe("none");
  });

  it("规则分析会把风险等级带出来", () => {
    expect(analyzeText("活着没意思，不想活了").riskLevel).toBe("high");
    expect(analyzeText("今天有点累").riskLevel).toBe("none");
  });
});

describe("情绪建议", () => {
  const emotions: Emotion[] = ["joy", "calm", "anxiety", "sadness", "anger", "fatigue"];

  it("六类情绪都能给出建议", () => {
    for (const emotion of emotions) {
      const list = generateSuggestions({ emotion, intensity: 3 });
      expect(list.length).toBeGreaterThan(0);
      expect(list[0].text.length).toBeGreaterThan(4);
      assertSafe(list.map((s) => s.text), emotion);
    }
  });

  it("强度高时给两条，低时给一条", () => {
    expect(generateSuggestions({ emotion: "fatigue", intensity: 5 })).toHaveLength(2);
    expect(generateSuggestions({ emotion: "fatigue", intensity: 2 })).toHaveLength(1);
  });

  it("高风险时只给求助路径，不给普通建议", () => {
    const list = generateSuggestions({ emotion: "sadness", intensity: 5, riskLevel: "high" });
    const joined = list.map((s) => s.text).join("");
    expect(joined).toContain("12356");
    expect(joined).toContain("120");
    expect(joined).not.toContain("早点睡");
    expect(list.every((s) => s.kind === "risk")).toBe(true);
  });

  it("安全过滤能识别诊断与用药表述", () => {
    expect(isUnsafe("你可能是抑郁症，建议吃药")).toBe(true);
    expect(isUnsafe("今晚提前半小时放下手机")).toBe(false);
  });
});

/** 建议里不能出现诊断/用药/绝对化表述 */
function assertSafe(texts: string[], emotion: Emotion) {
  for (const t of texts) {
    expect(isUnsafe(t), `${EMOTION_LABEL[emotion]} 的建议不安全：${t}`).toBe(false);
  }
}
