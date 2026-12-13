import type { Emotion, RiskLevel } from "@/lib/types";

export interface Suggestion {
  text: string;
  kind: "template" | "risk";
}

/**
 * 六类情绪的安全建议。
 * 原则：不诊断、不劝用药、不做绝对化断言，只给“今天能做的一小步”。
 */
const SAFE: Record<Emotion, string[]> = {
  joy: [
    "把今天让你开心的事记下来，下次低落时翻出来看看",
    "趁状态好，安排一件期待已久的小事",
  ],
  calm: [
    "保持现在的节奏，隔几天回看一次就够",
    "可以多记一件具体的小事，帮自己留住细节",
  ],
  anxiety: [
    "把担心的事写成清单，只圈出今天能做的第一步",
    "做四轮 4-7-8 呼吸（吸 4 秒、憋 7 秒、呼 8 秒），再回来看这件事",
  ],
  sadness: [
    "允许自己难过一会儿，不用急着好起来",
    "找一个人说说话，哪怕只说一句",
  ],
  anger: [
    "先离开让你上火的场景几分钟，喝口水",
    "把想说的话写下来，明天再决定发不发送",
  ],
  fatigue: [
    "今晚提前半小时放下手机",
    "把明天要做的三件事写下来，其余的先不安排",
  ],
};

/** 高风险时的回应：先给求助路径，再给陪伴，不做任何分析 */
const HIGH_RISK: string[] = [
  "你写下的这些话很重要。如果现在很难受，可以先联系一个你信任的人，或拨打心理援助热线 12356（24 小时）。",
  "如果情况紧急，请直接拨打 120，或前往最近的医院急诊。",
  "我在这里陪你把情绪写下来，但我不能替代专业帮助。",
];

const BANNED = [
  /诊断/,
  /抑郁症/,
  /焦虑症/,
  /吃药/,
  /停药/,
  /药量/,
  /一定会/,
  /必须治好/,
  /你就是/,
];

/** 安全过滤：命中诊断/用药/绝对化表述即视为不安全，应整段替换为模板 */
export function isUnsafe(text: string): boolean {
  return BANNED.some((re) => re.test(text));
}

export function generateSuggestions(input: {
  emotion: Emotion;
  intensity: number;
  riskLevel?: RiskLevel;
}): Suggestion[] {
  if (input.riskLevel === "high") {
    return HIGH_RISK.map((text) => ({ text, kind: "risk" as const }));
  }

  const pool = SAFE[input.emotion] ?? [];
  // 强度高时给两条，低时给一条，避免文字压垮已经疲惫的人
  const picked = input.intensity >= 4 ? pool.slice(0, 2) : pool.slice(0, 1);
  return picked.map((text) => ({ text, kind: "template" as const }));
}
