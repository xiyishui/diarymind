import Dexie, { type Table } from "dexie";
import type { Analysis, Diary } from "@/lib/types";

/**
 * 本地库：浏览器 IndexedDB，是系统的主存储。
 * 云端只做备份与多设备同步（第 2 周实现），因此这里不依赖任何网络。
 */
export class DiaryDB extends Dexie {
  diaries!: Table<Diary, string>;
  analyses!: Table<Analysis, string>;

  constructor() {
    super("diarymind");
    this.version(1).stores({
      diaries: "id, entryDate, createdAt",
      analyses: "id, diaryId, createdAt, emotion",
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
