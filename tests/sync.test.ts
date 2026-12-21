import { describe, expect, it } from "vitest";
import { shouldApplyRemote, toLocalDiaryRow, toVaultMeta } from "@/lib/sync/merge";

const remote = {
  user_id: "u1",
  id: "d1",
  entry_date: "2026-12-14",
  content_cipher: "cipher",
  content_iv: "iv",
  word_count: 12,
  created_at: 100,
  updated_at: 200,
};

describe("远端行合并规则", () => {
  it("本地没有这条时应用远端", () => {
    expect(shouldApplyRemote(undefined, { updated_at: 1 })).toBe(true);
  });

  it("远端时间更新才覆盖", () => {
    expect(shouldApplyRemote({ updatedAt: 100 }, { updated_at: 200 })).toBe(true);
  });

  it("远端时间相同或更旧时保留本地", () => {
    expect(shouldApplyRemote({ updatedAt: 200 }, { updated_at: 200 })).toBe(false);
    expect(shouldApplyRemote({ updatedAt: 300 }, { updated_at: 200 })).toBe(false);
  });
});

describe("云端行转换", () => {
  it("日记只保留密文与元数据，不带明文字段", () => {
    const row = toLocalDiaryRow(remote);
    expect(row.id).toBe("d1");
    expect(row.entryDate).toBe("2026-12-14");
    expect(row.contentCipher).toBe("cipher");
    expect(row.contentIv).toBe("iv");
    expect(row.updatedAt).toBe(200);
    expect("content" in row).toBe(false);
  });

  it("vault 行还原为本地 VaultMeta（只有盐与校验块）", () => {
    const meta = toVaultMeta({
      user_id: "u1",
      salt: "c2FsdA==",
      iterations: 310000,
      verifier_iv: "aXY=",
      verifier_cipher: "Y2lwaGVy",
      created_at: 123,
    });
    expect(meta.id).toBe("vault");
    expect(meta.salt).toBe("c2FsdA==");
    expect(meta.iterations).toBe(310000);
    expect(meta.verifierCipher).toBe("Y2lwaGVy");
    expect(meta.createdAt).toBe(123);
  });
});
