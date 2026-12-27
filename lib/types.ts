/** 情绪类别：与开发文档 4.6 节一致，六类互斥 */
export type Emotion =
  | "joy"
  | "calm"
  | "anxiety"
  | "sadness"
  | "anger"
  | "fatigue";

export const EMOTION_LABEL: Record<Emotion, string> = {
  joy: "喜悦",
  calm: "平静",
  anxiety: "焦虑",
  sadness: "悲伤",
  anger: "愤怒",
  fatigue: "疲惫",
};

export const EMOTION_COLOR: Record<Emotion, string> = {
  joy: "#d97706",
  calm: "#0f766e",
  anxiety: "#b91c1c",
  sadness: "#4b5563",
  anger: "#9a3412",
  fatigue: "#6d28d9",
};

/** 风险等级：none 正常 / watch 值得留意 / high 需要立即支持 */
export type RiskLevel = "none" | "watch" | "high";

/**
 * 落库的日记行：正文以密文存放。
 * `content` 仅在没有设置主密码之前存在（历史数据），设置后会被加密并清空。
 */
export interface DiaryRow {
  id: string;
  entryDate: string;
  createdAt: number;
  updatedAt: number;
  wordCount: number;
  contentCipher?: string;
  contentIv?: string;
  /** 兼容未加密的历史数据，迁移后应为 undefined */
  content?: string;
}

/** 内存中的日记：正文已解密，只在解锁后存在于内存 */
export interface Diary {
  id: string;
  content: string;
  /** YYYY-MM-DD，按本地时区计算 */
  entryDate: string;
  createdAt: number;
  updatedAt: number;
  wordCount: number;
}

/** 一次情绪分析结果：本地规则或 AI，字段同构 */
export interface Analysis {
  id: string;
  diaryId: string;
  emotion: Emotion;
  /** 1—5 */
  intensity: number;
  keywords: string[];
  triggers: string[];
  source: "local" | "ai";
  confidence: number;
  /** AI 或规则给出的风险等级；历史数据可能没有 */
  riskLevel?: RiskLevel;
  /** AI 的一句话摘要（仅 source=ai 时可能有） */
  summary?: string;
  /** AI 给出的原文依据，已校验为原文子串（仅 source=ai 时可能有） */
  evidence?: string;
  /** 产出这条分析的模型名 */
  model?: string;
  /** 这次分析耗时（毫秒） */
  latencyMs?: number;
  createdAt: number;
}

/** 本地软删除标记：同步时上传，保证多设备删除一致 */
export interface Tombstone {
  /** 日记 id */
  id: string;
  diaryId: string;
  deletedAt: number;
}
