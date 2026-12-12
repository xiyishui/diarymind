/**
 * 模型接入配置。全部走环境变量，换供应商不改代码（《开发文档》4.2 / 7.1）。
 * 没配 key 时不报错，由调用方返回 AI_NOT_CONFIGURED，前端降级到本地规则。
 */
export interface AIConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs: number;
  temperature: number;
  maxTokens: number;
}

const DEFAULTS = {
  baseUrl: "https://api.deepseek.com",
  model: "deepseek-chat",
  timeoutMs: 8000,
  temperature: 0.3,
  maxTokens: 800,
};

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getAIConfig(): AIConfig | null {
  const apiKey = process.env.AI_API_KEY?.trim();
  if (!apiKey) return null;
  return {
    apiKey,
    baseUrl: (process.env.AI_BASE_URL?.trim() || DEFAULTS.baseUrl).replace(/\/+$/, ""),
    model: process.env.AI_MODEL?.trim() || DEFAULTS.model,
    timeoutMs: num(process.env.AI_TIMEOUT_MS, DEFAULTS.timeoutMs),
    temperature: num(process.env.AI_TEMPERATURE, DEFAULTS.temperature),
    maxTokens: num(process.env.AI_MAX_TOKENS, DEFAULTS.maxTokens),
  };
}

export const MAX_TEXT_LENGTH = 4000;
