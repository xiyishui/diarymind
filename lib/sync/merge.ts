import { openText, sealText, type VaultMeta } from "@/lib/crypto/vault";
import type { Analysis, DiaryRow } from "@/lib/types";

/** 云端 diary_rows 的一行（见 docs/supabase/schema.sql） */
export interface RemoteDiaryRow {
  user_id: string;
  id: string;
  entry_date: string;
  content_cipher: string;
  content_iv: string;
  word_count: number;
  created_at: number;
  updated_at: number;
}

/** 远端比本地新（或本地还没有）才覆盖本地 */
export function shouldApplyRemote(
  local: { updatedAt: number } | undefined,
  remote: { updated_at: number },
): boolean {
  if (!local) return true;
  return remote.updated_at > local.updatedAt;
}

/** 云端行 → 本地 DiaryRow（去掉旧版明文字段，只保留密文） */
export function toLocalDiaryRow(remote: RemoteDiaryRow): DiaryRow {
  return {
    id: remote.id,
    entryDate: remote.entry_date,
    createdAt: remote.created_at,
    updatedAt: remote.updated_at,
    wordCount: remote.word_count,
    contentCipher: remote.content_cipher,
    contentIv: remote.content_iv,
  };
}

export interface RemoteVaultRow {
  user_id: string;
  salt: string;
  iterations: number;
  verifier_iv: string;
  verifier_cipher: string;
  created_at: number;
}

/** 云端 vault 行 → 本地 VaultMeta；可用于新设备恢复主密码（只是盐与校验块，不含密码） */
export function toVaultMeta(remote: RemoteVaultRow): VaultMeta {
  return {
    id: "vault",
    salt: remote.salt,
    iterations: remote.iterations,
    verifierIv: remote.verifier_iv,
    verifierCipher: remote.verifier_cipher,
    createdAt: remote.created_at,
  };
}
