import { DEGREE_DOWN, DEGREE_UP, LEXICON, NEGATIONS } from "./lexicon";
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
 * 本地规则分析：词典匹配 + 否定修正 + 程度修正 + 取最高分。
 * 输出与 AI 结果同构，source 由调用方标记为 local。
 */
export function analyzeText(text: string): LocalAnalysis {
  const scores: Record<Emotion, number> = { ...ZERO };
  const hitWords: string[] = [];
  let degreeUp = false;
  let degreeDown = false;
  let negated = 0;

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
    if (NEGATIONS.some((n) => before.includes(n))) {
      negated += 1;
    } else {
      scores[matched.emotion] += 1;
      if (!hitWords.includes(matched.word)) hitWords.push(matched.word);
      if (DEGREE_UP.some((d) => before.includes(d))) degreeUp = true;
      if (DEGREE_DOWN.some((d) => before.includes(d))) degreeDown = true;
    }
    i += matched.word.length;
  }

  const entries = Object.entries(scores) as Array<[Emotion, number]>;
  entries.sort((a, b) => b[1] - a[1]);
  const [topEmotion, topScore] = entries[0];

  // 没有任何命中：判为平静，置信度低
  if (topScore === 0) {
    return {
      emotion: "calm",
      intensity: 2,
      keywords: [],
      triggers: [],
      confidence: 0.5,
    };
  }

  let intensity = 3;
  if (degreeUp) intensity += 1;
  if (degreeDown) intensity -= 1;
  if (topScore >= 4) intensity += 1;
  intensity = Math.max(1, Math.min(5, intensity));

  return {
    emotion: topEmotion,
    intensity,
    keywords: hitWords.slice(0, 3),
    triggers: [],
    confidence: 0.5,
  };
}
