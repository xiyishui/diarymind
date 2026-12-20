import { EMOTION_LABEL, type Emotion } from "@/lib/types";

/** 与 docs/annotation/template.csv 列顺序一致 */
export const CSV_HEADERS = [
  "编号",
  "日期",
  "来源",
  "正文",
  "主情绪",
  "强度",
  "事件标签",
  "风险等级",
  "标注人",
  "复核人",
  "备注",
] as const;

export interface EvalItem {
  /** 编号，如 E001 */
  id: string;
  text: string;
  date?: string;
  source?: string;
  emotion?: Emotion;
  intensity?: number;
  /** 事件标签，用“、”连接存一个字符串，便于 CSV */
  triggers?: string;
  risk?: "none" | "watch" | "high";
  annotator?: string;
  reviewer?: string;
  note?: string;
  /** 是否已标注（选了主情绪） */
  done?: boolean;
  createdAt?: number;
}

/** 把中文标签映射回六类 key */
const LABEL_TO_KEY: Record<string, Emotion> = Object.fromEntries(
  (Object.keys(EMOTION_LABEL) as Emotion[]).map((k) => [EMOTION_LABEL[k], k]),
);

/** 最小可用的 CSV 解析：支持引号、引号内逗号、"" 转义与换行 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function splitTriggers(raw: string): string {
  return raw
    .split(/[、,，;；]/)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join("、");
}

/**
 * 导入 CSV：
 * - 有表头（含“正文”）时按列名映射；
 * - 没有表头时把每行第一列当正文，自动编号。
 * 返回错误清单，方便提示用户哪几行不对。
 */
export function importCsv(text: string): { items: EvalItem[]; errors: string[] } {
  const rows = parseCsv(text);
  const errors: string[] = [];
  if (rows.length === 0) return { items: [], errors: ["文件是空的"] };

  const first = rows[0];
  // 同时兼容本项目的模板列名与外部数据集的列名（如“日记正文”“情绪标签”）
  const hasHeader = first.some((h) => ["正文", "日记正文"].includes(h.trim()));
  const header = hasHeader ? first.map((h) => h.trim()) : null;
  const body = hasHeader ? rows.slice(1) : rows;
  const col = (...names: string[]): number => {
    if (!header) return -1;
    for (const name of names) {
      const i = header.indexOf(name);
      if (i >= 0) return i;
    }
    return -1;
  };

  const iId = col("编号");
  const iText = col("正文", "日记正文");
  const iDate = col("日期");
  const iSource = col("来源");
  const iEmotion = col("主情绪", "情绪标签");
  const iIntensity = col("强度", "强度（1-5）", "强度(1-5)");
  const iTriggers = col("事件标签", "事件");
  const iRisk = col("风险等级", "风险");
  const iAnnotator = col("标注人");
  const iReviewer = col("复核人");
  const iNote = col("备注");

  const items: EvalItem[] = [];
  const used = new Set<string>();
  let seq = 1;

  body.forEach((row, idx) => {
    const text = (header ? (row[iText] ?? "") : (row[0] ?? "")).trim();
    if (!text) return;

    let id = (header && iId >= 0 ? row[iId] : "")?.trim() || "";
    if (!id) id = `E${String(seq).padStart(3, "0")}`;
    seq += 1;
    while (used.has(id)) id = `${id}-${Math.floor(Math.random() * 1000)}`;
    used.add(id);

    const emotionLabel = (header && iEmotion >= 0 ? row[iEmotion] : "")?.trim() || "";
    const emotion = LABEL_TO_KEY[emotionLabel];

    const intensityRaw = (header && iIntensity >= 0 ? row[iIntensity] : "")?.trim() || "";
    const intensityNum = Number(intensityRaw);
    const intensity =
      Number.isFinite(intensityNum) && intensityNum >= 1 && intensityNum <= 5
        ? Math.round(intensityNum)
        : undefined;

    const riskRaw = (header && iRisk >= 0 ? row[iRisk] : "")?.trim() || "";
    const risk = riskRaw === "watch" || riskRaw === "high" ? riskRaw : "none";

    if (!emotion && emotionLabel) {
      errors.push(`第 ${idx + (hasHeader ? 2 : 1)} 行：主情绪“${emotionLabel}”不在六类里`);
    }

    items.push({
      id,
      text,
      date: (header && iDate >= 0 ? row[iDate] : "")?.trim() || undefined,
      source: (header && iSource >= 0 ? row[iSource] : "")?.trim() || undefined,
      emotion,
      intensity,
      triggers: splitTriggers((header && iTriggers >= 0 ? row[iTriggers] : "")?.trim() || ""),
      risk,
      annotator: (header && iAnnotator >= 0 ? row[iAnnotator] : "")?.trim() || undefined,
      reviewer: (header && iReviewer >= 0 ? row[iReviewer] : "")?.trim() || undefined,
      note: (header && iNote >= 0 ? row[iNote] : "")?.trim() || undefined,
      // 只有情绪和强度都标了才算“已标注”，只带情绪标签的外部数据还需要补强度
      done: Boolean(emotion && intensity),
      createdAt: Date.now(),
    });
  });

  return { items, errors };
}

/** 导出为 CSV 文本（UTF-8，带 BOM 方便 Excel 直接打开） */
export function toCsv(items: EvalItem[]): string {
  const lines: string[] = [CSV_HEADERS.join(",")];
  for (const it of items) {
    const row = [
      it.id,
      it.date ?? "",
      it.source ?? "",
      it.text,
      it.emotion ? EMOTION_LABEL[it.emotion] : "",
      it.intensity ? String(it.intensity) : "",
      it.triggers ?? "",
      it.risk ?? "none",
      it.annotator ?? "",
      it.reviewer ?? "",
      it.note ?? "",
    ];
    lines.push(row.map((c) => csvEscape(c)).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
