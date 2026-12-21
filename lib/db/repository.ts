import { getDB } from "@/lib/db/schema";
import { openText, sealText, type VaultMeta } from "@/lib/crypto/vault";
import type { Analysis, Diary, DiaryRow } from "@/lib/types";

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

/** Dexie 的事务在网络/加密 await 处会失活，所以一律先加密、再开事务写 */
function toRowBase(entryDate: string, content: string, now: number) {
  return { entryDate, createdAt: now, updatedAt: now, wordCount: countWords(content) };
}

/* ---------------------------------- 主密码 ---------------------------------- */

export function getVaultMeta(): Promise<VaultMeta | undefined> {
  return getDB().vault.get("vault");
}

export async function saveVault(meta: VaultMeta): Promise<void> {
  await getDB().vault.put(meta);
}

/**
 * 首次设置主密码后，把历史明文行加密并清空明文。
 * 加密在事务外完成，事务里只做写入。
 */
export async function encryptExistingDiaries(key: CryptoKey): Promise<number> {
  const db = getDB();
  const rows = await db.diaries.toArray();
  const pending: Array<{ id: string; cipher: string; iv: string }> = [];

  for (const row of rows) {
    if (row.contentCipher) continue;
    if (typeof row.content !== "string") continue;
    const sealed = await sealText(key, row.content);
    pending.push({ id: row.id, cipher: sealed.cipher, iv: sealed.iv });
  }

  if (pending.length === 0) return 0;

  await db.transaction("rw", db.diaries, async () => {
    for (const p of pending) {
      await db.diaries
        .where("id")
        .equals(p.id)
        .modify((d: DiaryRow) => {
          d.contentCipher = p.cipher;
          d.contentIv = p.iv;
          delete d.content;
          d.updatedAt = Date.now();
        });
    }
  });

  return pending.length;
}

/* ---------------------------------- 读 ---------------------------------- */

export async function listDiaries(key: CryptoKey): Promise<Diary[]> {
  const rows = await getDB().diaries.orderBy("createdAt").reverse().toArray();
  return Promise.all(
    rows.map(async (r) => {
      let content = "";
      if (r.contentCipher && r.contentIv) {
        content = await openText(key, { cipher: r.contentCipher, iv: r.contentIv });
      } else if (typeof r.content === "string") {
        content = r.content;
      }
      return {
        id: r.id,
        content,
        entryDate: r.entryDate,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        wordCount: r.wordCount,
      };
    }),
  );
}

export function listAnalyses(): Promise<Analysis[]> {
  return getDB().analyses.toArray();
}

/** 追加一次分析结果（当前用于 AI 增强，与本地结果并存） */
export async function addAnalysisForDiary(diaryId: string, analysis: Analysis): Promise<void> {
  await getDB().analyses.add({ ...analysis, diaryId });
}

export async function countAll(): Promise<number> {
  return getDB().diaries.count();
}

/* ---------------------------------- 写 ---------------------------------- */

/** 新建日记：先加密，正文与分析在一个事务里写入 */
export async function createDiary(
  content: string,
  analysis: Analysis | null,
  key: CryptoKey,
): Promise<void> {
  const db = getDB();
  const now = Date.now();
  const sealed = await sealText(key, content);

  const row: DiaryRow = {
    id: uid(),
    ...toRowBase(todayKey(), content, now),
    contentCipher: sealed.cipher,
    contentIv: sealed.iv,
  };

  await db.transaction("rw", db.diaries, db.analyses, async () => {
    await db.diaries.add(row);
    if (analysis) await db.analyses.add({ ...analysis, diaryId: row.id });
  });
}

/** 编辑日记：重新加密正文，替换本地分析结果（AI 结果保留） */
export async function updateDiary(
  id: string,
  content: string,
  analysis: Analysis | null,
  key: CryptoKey,
): Promise<void> {
  const db = getDB();
  const sealed = await sealText(key, content);

  await db.transaction("rw", db.diaries, db.analyses, async () => {
    const row = await db.diaries.get(id);
    if (!row) throw new Error("日记不存在或已删除");

    await db.diaries
      .where("id")
      .equals(id)
      .modify((d: DiaryRow) => {
        d.contentCipher = sealed.cipher;
        d.contentIv = sealed.iv;
        d.wordCount = countWords(content);
        d.updatedAt = Date.now();
        delete d.content;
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
  await db.transaction("rw", db.diaries, db.analyses, db.tombstones, async () => {
    await db.analyses.where("diaryId").equals(id).delete();
    await db.diaries.delete(id);
    // 记一条删除标记，云同步时上传，保证其他设备也删掉
    await db.tombstones.put({ id, diaryId: id, deletedAt: Date.now() });
  });
}

/**
 * 从备份恢复：正文重新加密后写入，按 id 覆盖（同一条日记以备份为准）。
 * 不涉及主密码本身，所以恢复前必须已经解锁。
 */
export async function restoreBackup(
  diaries: Diary[],
  analyses: Analysis[],
  key: CryptoKey,
): Promise<{ diaries: number; analyses: number }> {
  const db = getDB();
  const now = Date.now();
  const rows: DiaryRow[] = [];

  for (const d of diaries) {
    const sealed = await sealText(key, d.content);
    rows.push({
      id: d.id,
      entryDate: d.entryDate,
      createdAt: d.createdAt ?? now,
      updatedAt: now,
      wordCount: countWords(d.content),
      contentCipher: sealed.cipher,
      contentIv: sealed.iv,
    });
  }

  await db.transaction("rw", db.diaries, db.analyses, async () => {
    await db.diaries.bulkPut(rows);
    if (analyses.length > 0) await db.analyses.bulkPut(analyses);
  });

  return { diaries: rows.length, analyses: analyses.length };
}

/**
 * 清空全部数据：日记、分析、主密码一起删除（“彻底删除”）。
 * 评估集标注台的数据在另一张表，不受影响。
 */
export async function clearAllData(): Promise<void> {
  const db = getDB();
  await db.transaction("rw", db.diaries, db.analyses, db.vault, db.tombstones, async () => {
    await db.diaries.clear();
    await db.analyses.clear();
    await db.vault.clear();
    await db.tombstones.clear();
  });
}
