import { afterEach, describe, expect, it, vi } from "vitest";
import { extractJsonObject, parseAIResult, verifyEvidence, type AIResult } from "@/lib/ai/schema";
import { redact, stillLooksSensitive } from "@/lib/privacy/redact";
import { analyzeWithAI } from "@/lib/ai/client";

const VALID: AIResult = {
  emotion: "fatigue",
  intensity: 4,
  triggers: ["加班"],
  summary: "长时间工作后身心耗尽",
  evidence: "吃完突然不想说话",
  riskLevel: "none",
  confidence: 0.78,
};

describe("模型输出校验", () => {
  it("合法结果通过", () => {
    const r = parseAIResult(VALID);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.emotion).toBe("fatigue");
  });

  it("剥离 ```json 围栏后仍能解析", () => {
    const raw = "```json\n" + JSON.stringify(VALID) + "\n```";
    const r = parseAIResult(raw);
    expect(r.ok).toBe(true);
  });

  it("夹带解释文字时只取最外层对象", () => {
    const raw = `好的，结果如下：${JSON.stringify(VALID)} 希望有帮助`;
    expect(parseAIResult(raw).ok).toBe(true);
  });

  it("缺少字段被拒", () => {
    const { summary, ...rest } = VALID;
    expect(parseAIResult(rest).ok).toBe(false);
    expect(summary).toBeTruthy();
  });

  it("枚举非法被拒", () => {
    expect(parseAIResult({ ...VALID, emotion: "happy" }).ok).toBe(false);
  });

  it("强度越界或非整数被拒", () => {
    expect(parseAIResult({ ...VALID, intensity: 6 }).ok).toBe(false);
    expect(parseAIResult({ ...VALID, intensity: 3.5 }).ok).toBe(false);
    expect(parseAIResult({ ...VALID, intensity: "4" }).ok).toBe(false);
  });

  it("事件超过 3 个被拒", () => {
    expect(parseAIResult({ ...VALID, triggers: ["a", "b", "c", "d"] }).ok).toBe(false);
  });

  it("风险等级缺省为 none", () => {
    const { riskLevel, ...rest } = VALID;
    const r = parseAIResult(rest);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.riskLevel).toBe("none");
    expect(riskLevel).toBe("none");
  });

  it("完全没有 JSON 时给出错误", () => {
    const r = parseAIResult("今天心情不错");
    expect(r.ok).toBe(false);
    expect(extractJsonObject("今天心情不错")).toBeNull();
  });
});

describe("证据校验", () => {
  it("证据在原文中则保留", () => {
    expect(verifyEvidence(VALID, "今天加班到很晚，吃完突然不想说话").evidence).toBe(
      "吃完突然不想说话",
    );
  });

  it("证据不在原文中则丢弃，其余字段保留", () => {
    const out = verifyEvidence(VALID, "完全无关的正文");
    expect(out.evidence).toBeUndefined();
    expect(out.emotion).toBe("fatigue");
  });
});

describe("脱敏", () => {
  it("替换手机号、邮箱、链接并计数", () => {
    const r = redact("打 13812345678 或发 a.b@qq.com，见 https://x.com/a");
    expect(r.text).not.toContain("13812345678");
    expect(r.text).toContain("[PHONE]");
    expect(r.text).toContain("[EMAIL]");
    expect(r.text).toContain("[URL]");
    expect(r.hits).toBe(3);
  });

  it("身份证号被替换", () => {
    expect(redact("身份证 110101199003071234").text).toContain("[ID]");
  });

  it("身份证不会被手机号规则切走中间一段", () => {
    const out = redact("身份证 110101199003071234").text;
    expect(out).toBe("身份证 [ID]");
  });

  it("19 位银行卡号被替换为 [CARD]", () => {
    expect(redact("卡号 6222021234567890123").text).toContain("[CARD]");
  });

  it("普通文本不动", () => {
    const s = "今天很累，想早点睡";
    const r = redact(s);
    expect(r.text).toBe(s);
    expect(r.hits).toBe(0);
  });

  it("兜底检查能识别残留的手机号", () => {
    expect(stillLooksSensitive("我的号 13812345678")).toBe(true);
    expect(stillLooksSensitive("今天很累")).toBe(false);
  });
});

describe("客户端调用与降级", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("成功时返回结构化结果", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            result: VALID,
            meta: { model: "deepseek-chat", promptVersion: "xji-v1.2", latencyMs: 1200, retried: false, redactedHits: 0 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    const out = await analyzeWithAI("今天很累");
    expect(out.kind).toBe("ok");
    if (out.kind === "ok") expect(out.result.intensity).toBe(4);
  });

  it("未配置密钥时降级并给出人话原因", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ ok: false, code: "AI_NOT_CONFIGURED" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        }),
      ),
    );

    const out = await analyzeWithAI("今天很累");
    expect(out.kind).toBe("degraded");
    if (out.kind === "degraded") {
      expect(out.code).toBe("AI_NOT_CONFIGURED");
      expect(out.reason).toBe("尚未配置模型密钥");
    }
  });

  it("网络异常时降级而不是抛错", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("offline");
    }));

    const out = await analyzeWithAI("今天很累");
    expect(out.kind).toBe("degraded");
    if (out.kind === "degraded") expect(out.reason).toBe("网络不可用");
  });

  it("发出去之前先脱敏", async () => {
    let sent = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        sent = String(init?.body ?? "");
        return new Response(JSON.stringify({ ok: false, code: "AI_NOT_CONFIGURED" }), {
          status: 503,
          headers: { "content-type": "application/json" },
        });
      }),
    );

    await analyzeWithAI("打给我 13812345678");
    expect(sent).not.toContain("13812345678");
    expect(sent).toContain("[PHONE]");
  });
});
