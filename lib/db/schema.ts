import Dexie, { type Table } from "dexie";
import type { Analysis, DiaryRow, Tombstone } from "@/lib/types";
import type { VaultMeta } from "@/lib/crypto/vault";
import type { EvalItem } from "@/lib/eval/csv";

/**
 * 本地库：浏览器 IndexedDB，是系统的主存储。
 * v2 起新增 `vault`（主密码盐与校验块），日记正文改为密文列。
 */
export class DiaryDB extends Dexie {
  diaries!: Table<DiaryRow, string>;
  analyses!: Table<Analysis, string>;
  vault!: Table<VaultMeta, string>;
  evals!: Table<EvalItem, string>;
  tombstones!: Table<Tombstone, string>;

  constructor() {
    super("diarymind");
    this.version(1).stores({
      diaries: "id, entryDate, createdAt",
      analyses: "id, diaryId, createdAt, emotion",
    });
    this.version(2).stores({
      diaries: "id, entryDate, createdAt",
      analyses: "id, diaryId, createdAt, emotion",
      vault: "id",
    });
    this.version(3).stores({
      diaries: "id, entryDate, createdAt",
      analyses: "id, diaryId, createdAt, emotion",
      vault: "id",
      evals: "id, createdAt",
    });
    this.version(4).stores({
      diaries: "id, entryDate, createdAt",
      analyses: "id, diaryId, createdAt, emotion",
      vault: "id",
      evals: "id, createdAt",
      tombstones: "id, deletedAt",
    });
  }
}

let instance: DiaryDB | null = null;

/** 只在浏览器侧初始化，避免服务端渲染时没有 indexedDB 而报错 */
export function getDB(): DiaryDB {
  if (typeof window === "undefined") {
    throw new Error("本地库只能在浏览器中使用");
  }
  if (!instance) instance = new DiaryDB();
  return instance;
}
