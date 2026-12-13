import type { RiskLevel } from "@/lib/types";

/**
 * 高风险表述的关键词兜底。
 * 规则分析拿不到模型判断，所以这里用保守的词表先兜一层：
 * 宁可多提示一次，也不漏掉真正需要帮助的人。
 */
const HIGH_RISK = [
  "不想活",
  "活不下去",
  "想死",
  "自杀",
  "自残",
  "割腕",
  "跳楼",
  "结束生命",
  "死了算了",
  "活着没意思",
  "没有活下去的意义",
];

const WATCH = ["绝望", "撑不下去", "没人需要我", "活着好累", "一团糟", "看不到希望"];

/** 否定上下文：把“我不会自杀”这类表述排除掉，避免惊吓用户 */
const NEGATIONS = ["不会", "没有", "不想", "从没", "不打算"];

function isNegated(text: string, index: number): boolean {
  const before = text.slice(Math.max(0, index - 3), index);
  return NEGATIONS.some((n) => before.includes(n));
}

export function detectRisk(text: string): RiskLevel {
  for (const word of HIGH_RISK) {
    let from = 0;
    while (true) {
      const index = text.indexOf(word, from);
      if (index === -1) break;
      // “不想活”本身含“不想”，所以只对不含该词的上下文做否定判断
      if (!word.startsWith("不想") && isNegated(text, index)) {
        from = index + word.length;
        continue;
      }
      return "high";
    }
  }
  if (WATCH.some((w) => text.includes(w))) return "watch";
  return "none";
}
