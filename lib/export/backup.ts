import { EMOTION_LABEL, type Analysis, type Diary } from "@/lib/types";

export const BACKUP_VERSION = 1;
export const BACKUP_APP = "diarymind";

/**
 * 导出的 JSON 是**明文**（用户主动导出、在自己的设备上），
 * 所以界面要说清楚“导出的文件未加密”。本机上存储的仍然是密文。
 */
export interface BackupFile {
  app: "diarymind";
  version: number;
  exportedAt: string;
  diaries: Diary[];
  analyses: Analysis[];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function backupFileName(now = new Date()): string {
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate(),
  ).padStart(2, "0")}`;
  return `diarymind-backup-${stamp}.json`;
}

export function buildBackup(diaries: Diary[], analyses: Analysis[]): BackupFile {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    diaries,
    analyses,
  };
}

/** 读取并校验备份文件；不合法时抛错，错误信息直接给用户看 */
export function parseBackup(raw: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error("这不是一个合法的 JSON 文件");
  }
  if (!isRecord(data)) throw new Error("备份文件的内容格式不对");
  if (data.app !== BACKUP_APP) throw new Error("这不是本应用导出的备份文件");
  if (!Array.isArray(data.diaries)) throw new Error("备份文件里没有日记列表");

  const diaries: Diary[] = data.diaries.map((item, i) => {
    if (!isRecord(item)) throw new Error(`第 ${i + 1} 条日记格式不对`);
    const { id, content, entryDate } = item;
    if (typeof id !== "string" || id.length === 0) throw new Error(`第 ${i + 1} 条日记缺少 id`);
    if (typeof content !== "string") throw new Error(`第 ${i + 1} 条日记缺少正文`);
    if (typeof entryDate !== "string") throw new Error(`第 ${i + 1} 条日记缺少日期`);
    return {
      id,
      content,
      entryDate,
      createdAt: typeof item.createdAt === "number" ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : Date.now(),
      wordCount: typeof item.wordCount === "number" ? item.wordCount : content.length,
    };
  });

  const analyses: Analysis[] = Array.isArray(data.analyses)
    ? data.analyses.filter(
        (a): a is Analysis =>
          isRecord(a) &&
          typeof a.id === "string" &&
          typeof a.diaryId === "string" &&
          typeof a.emotion === "string" &&
          typeof a.intensity === "number",
      )
    : [];

  return {
    app: BACKUP_APP,
    version: typeof data.version === "number" ? data.version : BACKUP_VERSION,
    exportedAt: typeof data.exportedAt === "string" ? data.exportedAt : new Date().toISOString(),
    diaries,
    analyses,
  };
}

/** 导出为 Markdown，便于阅读或贴进论文/周报 */
export function toMarkdown(diaries: Diary[], analyses: Analysis[]): string {
  const latest = new Map<string, Analysis>();
  for (const a of analyses) {
    const prev = latest.get(a.diaryId);
    if (!prev || a.createdAt > prev.createdAt) latest.set(a.diaryId, a);
  }

  const lines: string[] = [
    "# 心迹 DiaryMind · 日记导出",
    "",
    `导出时间：${new Date().toLocaleString("zh-CN")}`,
    `日记数量：${diaries.length}`,
    "",
  ];

  const sorted = [...diaries].sort((a, b) => a.entryDate.localeCompare(b.entryDate));
  for (const d of sorted) {
    const a = latest.get(d.id);
    lines.push(
      `## ${d.entryDate}${a ? `　${EMOTION_LABEL[a.emotion]}（强度 ${a.intensity}）` : ""}`,
    );
    lines.push("");
    lines.push(d.content);
    lines.push("");
    if (a && a.keywords.length > 0) lines.push(`- 关键词：${a.keywords.join("、")}`);
    if (a && a.triggers.length > 0) lines.push(`- 事件：${a.triggers.join("、")}`);
    if (a) lines.push(`- 来源：${a.source === "ai" ? "AI" : "本地规则"}`);
    lines.push("");
  }

  return lines.join("\n");
}
