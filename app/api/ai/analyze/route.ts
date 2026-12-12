import { NextResponse } from "next/server";
import { getAIConfig, MAX_TEXT_LENGTH, type AIConfig } from "@/lib/ai/config";
import {
  PROMPT_VERSION,
  buildMessages,
  repairMessages,
  type ChatMessage,
} from "@/lib/ai/prompt";
import { parseAIResult, verifyEvidence } from "@/lib/ai/schema";
import { redact, stillLooksSensitive } from "@/lib/privacy/redact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

class TimeoutError extends Error {
  constructor() {
    super("模型响应超时");
    this.name = "TimeoutError";
  }
}

class UpstreamError extends Error {
  constructor(readonly status: number) {
    super(`上游返回 ${status}`);
    this.name = "UpstreamError";
  }
}

function fail(status: number, code: string, message: string) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

function pickContent(data: unknown): string {
  if (typeof data !== "object" || data === null) return "";
  const choices = (data as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const message = (choices[0] as { message?: { content?: unknown } }).message;
  const content = message?.content;
  return typeof content === "string" ? content : "";
}

async function callModel(
  cfg: AIConfig,
  messages: ChatMessage[],
  signal: AbortSignal,
): Promise<string> {
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      temperature: cfg.temperature,
      max_tokens: cfg.maxTokens,
      response_format: { type: "json_object" },
      stream: false,
    }),
    signal,
  });

  if (!res.ok) throw new UpstreamError(res.status);
  return pickContent(await res.json());
}

/** 单次调用加超时，超时抛 TimeoutError（与《开发文档》4.9 一致） */
async function withTimeout<T>(cfg: AIConfig, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  try {
    return await run(controller.signal);
  } catch (error) {
    if ((error as Error).name === "AbortError") throw new TimeoutError();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  const startedAt = Date.now();

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return fail(400, "BAD_REQUEST", "请求体不是合法 JSON");
  }

  const text = typeof (payload as { text?: unknown })?.text === "string"
    ? ((payload as { text: string }).text)
    : "";
  if (!text.trim()) return fail(400, "BAD_REQUEST", "text 不能为空");
  if (text.length > MAX_TEXT_LENGTH) {
    return fail(413, "TEXT_TOO_LONG", `正文超过 ${MAX_TEXT_LENGTH} 字，请分段后再试`);
  }

  // 服务端二次脱敏：客户端漏掉的，这里兜住（《开发文档》4.7.3）
  const cleaned = redact(text);
  if (stillLooksSensitive(cleaned.text)) {
    return fail(422, "PRIVACY_BLOCKED", "仍检测到未脱敏的个人信息，已拒绝转发");
  }

  const cfg = getAIConfig();
  if (!cfg) {
    return fail(503, "AI_NOT_CONFIGURED", "尚未配置模型密钥，使用本地规则分析");
  }

  let lastError = "";

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const messages = attempt === 0
      ? buildMessages(cleaned.text)
      : repairMessages(cleaned.text);

    try {
      const raw = await withTimeout(cfg, (signal) => callModel(cfg, messages, signal));
      const parsed = parseAIResult(raw);

      if (parsed.ok) {
        const result = verifyEvidence(parsed.value, text);
        return NextResponse.json({
          ok: true,
          degraded: false,
          result,
          meta: {
            model: cfg.model,
            promptVersion: PROMPT_VERSION,
            latencyMs: Date.now() - startedAt,
            retried: attempt > 0,
            redactedHits: cleaned.hits,
          },
        });
      }

      lastError = parsed.error;
    } catch (error) {
      if (error instanceof TimeoutError) {
        lastError = "模型响应超时";
      } else if (error instanceof UpstreamError) {
        // 鉴权/限流/上游故障不值得重试，直接给出明确错误码
        if (error.status === 401 || error.status === 403) {
          return fail(502, "AI_AUTH", "模型密钥无效或无权限");
        }
        if (error.status === 429) {
          return fail(429, "RATE_LIMITED", "调用过于频繁，请稍后再试");
        }
        return fail(502, "AI_UPSTREAM", `上游模型返回 ${error.status}`);
      } else {
        lastError = "调用失败";
      }
    }
  }

  return fail(422, "AI_SCHEMA", lastError || "输出不符合格式要求");
}
