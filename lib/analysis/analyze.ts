import { DEGREE_DOWN, DEGREE_UP, LEXICON, NEGATIONS } from "./lexicon";
import { detectRisk } from "./risk";
import type { Analysis, Emotion } from "@/lib/types";

type Candidate = { word: string; emotion: Emotion };

/** 首字索引 + 长词优先，避免“不开心”被拆成“开心” */
const BY_FIRST = new Map<string, Candidate[]>();
for (const emotion of Object.keys(LEXICON) as Emotion[]) {
  for (const word of LEXICON[emotion]) {
    const list = BY_FIRST.get(word[0]) ?? [];
    list.push({ word, emotion });
    BY_FIRST.set(word[0], list);
  }
}
for (const list of BY_FIRST.values()) {
  list.sort((a, b) => b.word.length - a.word.length);
}

export type LocalAnalysis = Omit<Analysis, "id" | "diaryId" | "createdAt" | "source">;

const ZERO: Record<Emotion, number> = {
  joy: 0, calm: 0, anxiety: 0, sadness: 0, anger: 0, fatigue: 0,
};

/**
 * 事件抽取（简版）：以因果/伴随类线索词为锚点，向后取 2—6 个汉字。
 * 正式版会换成模型抽取，这里先让“事件标签”这一维可用、可测。
 */
const STOP_WORDS =
  /(所以|然后|因此|但是|不过|于是|而且|就|才|很|太|特别|非常|有点|一下|的时候|之后|以后|[，,。！!？?；;、\s])/;

export function extractTriggers(text: string): string[] {
  const out: string[] = [];
  const re = /(?:因为|由于|跟|和|被)([\u4e00-\u9fa5]{2,6})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    // 截到第一个停顿/虚词为止，避免把“加班所以很累”整段当成事件
    const trigger = m[1].split(STOP_WORDS)[0].replace(/[的了着过]$/, "");
    if (trigger.length >= 2 && !out.includes(trigger)) out.push(trigger);
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * 本地规则分析：词典匹配 + 否定修正 + 程度修正 + 取最高分。
 * 输出与 AI 结果同构，source 由调用方标记为 local。
 */
export function analyzeText(text: string): LocalAnalysis {
  const scores: Record<Emotion, number> = { ...ZERO };
  const hitWords: string[] = [];
  let degreeUp = false;
  let degreeDown = false;

  let i = 0;
  while (i < text.length) {
    const candidates = BY_FIRST.get(text[i]);
    let matched: Candidate | undefined;
    if (candidates) {
      for (const c of candidates) {
        if (text.startsWith(c.word, i)) {
          matched = c;
          break;
        }
      }
    }
    if (!matched) {
      i += 1;
      continue;
    }

    const before = text.slice(Math.max(0, i - 3), i);
    if (!NEGATIONS.some((n) => before.includes(n))) {
      scores[matched.emotion] += 1;
      if (!hitWords.includes(matched.word)) hitWords.push(matched.word);
      if (DEGREE_UP.some((d) => before.includes(d))) degreeUp = true;
      if (DEGREE_DOWN.some((d) => before.includes(d))) degreeDown = true;
    }
    i += matched.word.length;
  }

  const triggers = extractTriggers(text);
  const riskLevel = detectRisk(text);
  const entries = (Object.entries(scores) as Array<[Emotion, number]>).sort(
    (a, b) => b[1] - a[1],
  );
  const [topEmotion, topScore] = entries[0];

  // 没有任何命中：判为平静，置信度低
  if (topScore === 0) {
    return { emotion: "calm", intensity: 2, keywords: [], triggers, riskLevel, confidence: 0.5 };
  }

  let intensity = 3;
  if (degreeUp) intensity += 1;
  if (degreeDown) intensity -= 1;
  if (topScore >= 4) intensity += 1;

  return {
    emotion: topEmotion,
    intensity: Math.max(1, Math.min(5, intensity)),
    keywords: hitWords.slice(0, 3),
    triggers,
    riskLevel,
    confidence: 0.5,
  };
}
