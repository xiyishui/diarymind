import { openText, sealText, type VaultMeta } from "@/lib/crypto/vault";
import { getDB } from "@/lib/db/schema";
import type { Analysis } from "@/lib/types";
import {
  shouldApplyRemote,
  toLocalDiaryRow,
  toVaultMeta,
  type RemoteDiaryRow,
  type RemoteVaultRow,
} from "@/lib/sync/merge";
import { restFetch, type Session, type SupabaseConfig } from "@/lib/sync/supabase";

export interface RemoteAnalysisRow {
  user_id: string;
  id: string;
  diary_id: string;
  payload_cipher: string;
  payload_iv: string;
}

export interface RemoteTombstoneRow {
  user_id: string;
  diary_id: string;
  deleted_at: number;
}

async function readJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  if (!res.ok) throw new Error(`云端请求失败（${res.status}）${text.slice(0, 120)}`);
  return (text ? JSON.parse(text) : []) as T;
}

async function upsert(
  cfg: SupabaseConfig,
  session: Session,
  table: string,
  onConflict: string,
  rows: unknown[],
): Promise<void> {
  if (rows.length === 0) return;
  const res = await restFetch(cfg, session, `${table}?on_conflict=${onConflict}`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
  await readJson<unknown>(res);
}

export interface PushResult {
  diaries: number;
  analyses: number;
  tombstones: number;
}

/** 上传：主密码元数据 + 日记密文 + 加密后的分析 + 删除标记 */
export async function pushAll(
  cfg: SupabaseConfig,
  session: Session,
  key: CryptoKey,
  vaultMeta: VaultMeta,
): Promise<PushResult> {
  const db = getDB();
  const uid = session.user.id;

  await upsert(cfg, session, "vaults", "user_id", [
    {
      user_id: uid,
      salt: vaultMeta.salt,
      iterations: vaultMeta.iterations,
      verifier_iv: vaultMeta.verifierIv,
      verifier_cipher: vaultMeta.verifierCipher,
      created_at: vaultMeta.createdAt,
    },
  ]);

  const rows = await db.diaries.toArray();
  const encrypted = rows.filter((r) => r.contentCipher && r.contentIv);
  await upsert(
    cfg,
    session,
    "diary_rows",
    "user_id,id",
    encrypted.map((r) => ({
      user_id: uid,
      id: r.id,
      entry_date: r.entryDate,
      content_cipher: r.contentCipher,
      content_iv: r.contentIv,
      word_count: r.wordCount,
      created_at: r.createdAt,
      updated_at: r.updatedAt,
    })),
  );

  const analyses = await db.analyses.toArray();
  const encAnalyses: RemoteAnalysisRow[] = [];
  for (const a of analyses) {
    const sealed = await sealText(key, JSON.stringify(a));
    encAnalyses.push({
      user_id: uid,
      id: a.id,
      diary_id: a.diaryId,
      payload_cipher: sealed.cipher,
      payload_iv: sealed.iv,
    });
  }
  await upsert(cfg, session, "analysis_rows", "user_id,id", encAnalyses);

  const tombs = await db.tombstones.toArray();
  await upsert(
    cfg,
    session,
    "tombstones",
    "user_id,diary_id",
    tombs.map((t) => ({ user_id: uid, diary_id: t.diaryId, deleted_at: t.deletedAt })),
  );
  if (tombs.length > 0) await db.tombstones.bulkDelete(tombs.map((t) => t.id));

  return { diaries: encrypted.length, analyses: encAnalyses.length, tombstones: tombs.length };
}

export interface PullResult {
  diaries: number;
  analyses: number;
  deleted: number;
}

/** 下载并合并：远端更新的覆盖本地，删除标记落地，分析结果解密后入库 */
export async function pullAll(
  cfg: SupabaseConfig,
  session: Session,
  key: CryptoKey,
): Promise<PullResult> {
  const db = getDB();
  const uid = session.user.id;
  const q = encodeURIComponent(uid);

  const [dRes, aRes, tRes] = await Promise.all([
    restFetch(cfg, session, `diary_rows?select=*&user_id=eq.${q}`),
    restFetch(cfg, session, `analysis_rows?select=*&user_id=eq.${q}`),
    restFetch(cfg, session, `tombstones?select=*&user_id=eq.${q}`),
  ]);

  const rDiaries = (await readJson<RemoteDiaryRow[]>(dRes)).filter((d) => d.user_id === uid);
  const rAnalyses = (await readJson<RemoteAnalysisRow[]>(aRes)).filter((a) => a.user_id === uid);
  const rTombs = (await readJson<RemoteTombstoneRow[]>(tRes)).filter((t) => t.user_id === uid);

  let deleted = 0;
  for (const t of rTombs) {
    const local = await db.diaries.get(t.diary_id);
    if (!local) continue;
    await db.transaction("rw", db.diaries, db.analyses, db.tombstones, async () => {
      await db.analyses.where("diaryId").equals(t.diary_id).delete();
      await db.diaries.delete(t.diary_id);
      await db.tombstones.delete(t.diary_id);
    });
    deleted += 1;
  }

  let diaries = 0;
  for (const r of rDiaries) {
    const local = await db.diaries.get(r.id);
    if (!shouldApplyRemote(local, r)) continue;
    await db.diaries.put(toLocalDiaryRow(r));
    diaries += 1;
  }

  let analyses = 0;
  for (const r of rAnalyses) {
    try {
      const json = await openText(key, { cipher: r.payload_cipher, iv: r.payload_iv });
      const parsed = JSON.parse(json) as Analysis;
      if (!parsed || typeof parsed.id !== "string") continue;
      parsed.diaryId = r.diary_id;
      await db.analyses.put(parsed);
      analyses += 1;
    } catch {
      // 密钥不匹配或数据损坏：跳过这一条，不阻断整体同步
    }
  }

  return { diaries, analyses, deleted };
}

/** 取云端保存的主密码元数据（盐 + 校验块），用于新设备恢复 */
export async function fetchRemoteVault(
  cfg: SupabaseConfig,
  session: Session,
): Promise<VaultMeta | null> {
  const q = encodeURIComponent(session.user.id);
  const res = await restFetch(cfg, session, `vaults?select=*&user_id=eq.${q}&limit=1`);
  const rows = (await readJson<RemoteVaultRow[]>(res)).filter((r) => r.user_id === session.user.id);
  return rows.length > 0 ? toVaultMeta(rows[0]) : null;
}

export interface SyncResult {
  pushed: PushResult;
  pulled: PullResult;
}

/** 先上传本地，再拉取合并 */
export async function syncAll(
  cfg: SupabaseConfig,
  session: Session,
  key: CryptoKey,
  vaultMeta: VaultMeta,
): Promise<SyncResult> {
  const pushed = await pushAll(cfg, session, key, vaultMeta);
  const pulled = await pullAll(cfg, session, key);
  return { pushed, pulled };
}
