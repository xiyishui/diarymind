import type { EvalItem } from "@/lib/eval/csv";
import type { Emotion } from "@/lib/types";

export const TARGET_TOTAL = 300;
export const TARGET_PER_EMOTION = 50;

const ORDER: Emotion[] = ["joy", "calm", "anxiety", "sadness", "anger", "fatigue"];

export interface EvalProgress {
  total: number;
  done: number;
  /** 各类已标注数量 */
  byEmotion: Record<Emotion, number>;
  /** 缺得最多的那一类（用于提醒先补哪类） */
  needMost: Emotion | null;
}

/** 统计标注进度：总数、已标注数、各类配额完成度 */
export function progressOf(items: EvalItem[]): EvalProgress {
  const byEmotion = { joy: 0, calm: 0, anxiety: 0, sadness: 0, anger: 0, fatigue: 0 } as Record<
    Emotion,
    number
  >;
  let done = 0;

  for (const it of items) {
    if (it.emotion) {
      byEmotion[it.emotion] += 1;
      done += 1;
    }
  }

  let needMost: Emotion | null = null;
  let fewest = Number.POSITIVE_INFINITY;
  for (const e of ORDER) {
    if (byEmotion[e] < fewest) {
      fewest = byEmotion[e];
      needMost = e;
    }
  }

  return { total: items.length, done, byEmotion, needMost };
}
