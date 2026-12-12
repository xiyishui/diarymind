import type { Emotion } from "@/lib/types";

/**
 * 模型输出的 Schema：字段、枚举、长度都与《开发文档》4.6.2 一致。
 * 这里手写校验而不引 zod，是因为当前不新增依赖也能跑；
 * 字段一多再换成 zod，接口形状保持不变（parseAIResult）。
 */
export const EMOTIONS: Emotion[] = ["joy", "calm", "anxiety", "sadness", "anger", "fatigue"];
export const RISK_LEVELS = ["none", "watch", "high"] as const;

export type RiskLevel = (typeof RISK_LEVELS)[number];

export interface AIResult {
  emotion: Emotion;
  /** 1—5 的整数 */
  intensity: number;
  /** 0—3 个，每个 ≤10 字 */
  triggers: string[];
  /** 4—60 字 */
  summary: string;
  /** ≤30 字，可空 */
  evidence?: string;
  riskLevel: RiskLevel;
  /** 0—1 */
  confidence: number;
}

export type ParseResult = { ok: true; value: AIResult } | { ok: false; error: string };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** 去掉模型常见的 ```json 围栏与前后解释文字，只留最外层对象 */
export function extractJsonObject(raw: string): string | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : raw;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  return body.slice(start, end + 1);
}

export function parseAIResult(raw: unknown): ParseResult {
  let obj: unknown = raw;

  if (typeof raw === "string") {
    const json = extractJsonObject(raw);
    if (!json) return { ok: false, error: "输出中没有 JSON 对象" };
    try {
      obj = JSON.parse(json);
    } catch {
      return { ok: false, error: "JSON 解析失败" };
    }
  }

  if (!isRecord(obj)) return { ok: false, error: "输出不是对象" };

  const emotion = obj.emotion;
  if (typeof emotion !== "string" || !EMOTIONS.includes(emotion as Emotion)) {
    return { ok: false, error: "emotion 不在六类枚举内" };
  }

  const intensity = obj.intensity;
  if (typeof intensity !== "number" || !Number.isInteger(intensity) || intensity < 1 || intensity > 5) {
    return { ok: false, error: "intensity 必须是 1—5 的整数" };
  }

  const summary = obj.summary;
  if (typeof summary !== "string" || summary.trim().length < 4 || summary.length > 60) {
    return { ok: false, error: "summary 长度应在 4—60 字之间" };
  }

  const rawTriggers = obj.triggers;
  if (!Array.isArray(rawTriggers) || rawTriggers.length > 3) {
    return { ok: false, error: "triggers 必须是 0—3 个的数组" };
  }
  const triggers: string[] = [];
  for (const t of rawTriggers) {
    if (typeof t !== "string" || t.length === 0 || t.length > 10) {
      return { ok: false, error: "每个 trigger 长度应在 1—10 字之间" };
    }
    triggers.push(t);
  }

  const riskLevel = obj.riskLevel ?? "none";
  if (typeof riskLevel !== "string" || !RISK_LEVELS.includes(riskLevel as RiskLevel)) {
    return { ok: false, error: "riskLevel 取值非法" };
  }

  const confidence = obj.confidence ?? 0.5;
  if (typeof confidence !== "number" || confidence < 0 || confidence > 1) {
    return { ok: false, error: "confidence 应在 0—1 之间" };
  }

  const evidence = obj.evidence;
  if (evidence !== undefined && (typeof evidence !== "string" || evidence.length > 30)) {
    return { ok: false, error: "evidence 应不超过 30 字" };
  }

  return {
    ok: true,
    value: {
      emotion: emotion as Emotion,
      intensity,
      triggers,
      summary: summary.trim(),
      evidence: typeof evidence === "string" && evidence.length > 0 ? evidence : undefined,
      riskLevel: riskLevel as RiskLevel,
      confidence,
    },
  };
}

/**
 * 证据校验：evidence 必须是原文子串，防止模型编造。
 * 不满足时返回去掉 evidence 的结果，而不是让整条结果作废。
 */
export function verifyEvidence(result: AIResult, sourceText: string): AIResult {
  if (!result.evidence) return result;
  const hit = sourceText.includes(result.evidence);
  return hit ? result : { ...result, evidence: undefined };
}
