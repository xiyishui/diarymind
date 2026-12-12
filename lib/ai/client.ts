import { redact } from "@/lib/privacy/redact";
import type { AIResult } from "@/lib/ai/schema";

export interface AIMeta {
  model: string;
  promptVersion: string;
  latencyMs: number;
  retried: boolean;
  redactedHits: number;
}

export type AIOutcome =
  | { kind: "ok"; result: AIResult; meta: AIMeta }
  | { kind: "degraded"; reason: string; code?: string };

/** 错误码 → 给用户看的一句话（《开发文档》4.5.5） */
export const ERROR_REASON: Record<string, string> = {
  AI_NOT_CONFIGURED: "尚未配置模型密钥",
  AI_SCHEMA: "模型输出格式异常",
  AI_AUTH: "模型密钥无效",
  RATE_LIMITED: "调用过于频繁",
  AI_UPSTREAM: "上游模型异常",
  AI_TIMEOUT: "模型响应超时",
  TEXT_TOO_LONG: "正文过长",
  PRIVACY_BLOCKED: "内容未通过脱敏检查",
  BAD_REQUEST: "请求不合法",
};

/**
 * 调用 AI 分析。任何失败都返回 degraded，由界面保留本地规则结果，
 * 不把错误抛给用户（《开发文档》4.9 的降级路径）。
 */
export async function analyzeWithAI(text: string): Promise<AIOutcome> {
  const cleaned = redact(text);

  let res: Response;
  try {
    res = await fetch("/api/ai/analyze", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: cleaned.text }),
    });
  } catch {
    return { kind: "degraded", reason: "网络不可用" };
  }

  const data: unknown = await res.json().catch(() => null);

  if (!res.ok) {
    const code = typeof (data as { code?: unknown })?.code === "string"
      ? ((data as { code: string }).code)
      : undefined;
    return {
      kind: "degraded",
      reason: (code && ERROR_REASON[code]) || "AI 暂不可用",
      code,
    };
  }

  const payload = data as { ok?: unknown; result?: unknown; meta?: unknown };
  if (payload?.ok !== true || !payload.result) {
    return { kind: "degraded", reason: "返回结构异常" };
  }

  return {
    kind: "ok",
    result: payload.result as AIResult,
    meta: payload.meta as AIMeta,
  };
}
