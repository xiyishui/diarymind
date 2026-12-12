/**
 * 脱敏：在内容离开设备、发往模型之前，替换掉可识别个人身份的信息。
 * 规则与《开发文档》4.7.3 一致；替换为占位符而不是删除，保留上下文语义。
 *
 * 两个坑：
 * 1. 必须“先长后短”——18 位身份证里含 11 位手机号形状的子串，先匹配手机号会把身份证切碎；
 * 2. 数字类规则要加数字边界，否则会从一长串数字中间截一段。
 */
export const REDACTION_RULES: Array<[RegExp, string]> = [
  [/(?<!\d)(?:\d{17}[\dXx]|\d{15})(?!\d)/g, "[ID]"],
  [/(?<!\d)\d{16,19}(?!\d)/g, "[CARD]"],
  [/(?<!\d)1[3-9]\d{9}(?!\d)/g, "[PHONE]"],
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, "[EMAIL]"],
  [/https?:\/\/\S+/g, "[URL]"],
];

export interface RedactionResult {
  text: string;
  /** 命中次数，用于判断是否需要提示用户 */
  hits: number;
}

export function redact(input: string): RedactionResult {
  let hits = 0;
  let text = input;
  for (const [pattern, tag] of REDACTION_RULES) {
    text = text.replace(pattern, () => {
      hits += 1;
      return tag;
    });
  }
  return { text, hits };
}

/** 兜底检查：明显像手机号/证件号的数字串还在，就不该发出去 */
export function stillLooksSensitive(text: string): boolean {
  return /(?<!\d)1[3-9]\d{9}(?!\d)/.test(text) || /(?<!\d)\d{17}[\dXx](?!\d)/.test(text);
}
