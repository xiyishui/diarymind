import { getDB } from "@/lib/db/schema";
import type { Analysis, Diary } from "@/lib/types";

function uid(): string {
  return crypto.randomUUID();
}

export function todayKey(d = new Date()): string {
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function countWords(text: string): number {
  return text.replace(/\s/g, "").length;
}

/** 新建日记：正文与本地分析写在同一个事务里，避免只存了一半 */
export async function createDiary(content: string, analysis: Analysis | null) {
  const db = getDB();
  const now = Date.now();
  const diary: Diary = {
    id: uid(),
    content,
    entryDate: todayKey(),
    createdAt: now,
    updatedAt: now,
    wordCount: countWords(content),
  };

  await db.transaction("rw", db.diaries, db.analyses, async () => {
    await db.diaries.add(diary);
    if (analysis) await db.analyses.add({ ...analysis, diaryId: diary.id });
  });

  return diary;
}

/**
 * 编辑日记：正文更新后重跑本地分析，替换旧的本地结果。
 * AI 结果保留（它对应的是修改前的正文，删掉会丢证据）。
 */
export async function updateDiary(id: string, content: string, analysis: Analysis | null) {
  const db = getDB();
  await db.transaction("rw", db.diaries, db.analyses, async () => {
    const diary = await db.diaries.get(id);
    if (!diary) throw new Error("日记不存在或已删除");

    await db.diaries.update(id, {
      content,
      wordCount: countWords(content),
      updatedAt: Date.now(),
    });

    if (analysis) {
      const olds = await db.analyses.where("diaryId").equals(id).toArray();
      const localIds = olds.filter((a) => a.source === "local").map((a) => a.id);
      if (localIds.length > 0) await db.analyses.bulkDelete(localIds);
      await db.analyses.add({ ...analysis, diaryId: id });
    }
  });
}

export async function deleteDiary(id: string) {
  const db = getDB();
  await db.transaction("rw", db.diaries, db.analyses, async () => {
    await db.analyses.where("diaryId").equals(id).delete();
    await db.diaries.delete(id);
  });
}

export function listDiaries(): Promise<Diary[]> {
  return getDB().diaries.orderBy("createdAt").reverse().toArray();
}

export function listAnalyses(): Promise<Analysis[]> {
  return getDB().analyses.toArray();
}

export async function countAll(): Promise<number> {
  return getDB().diaries.count();
}
