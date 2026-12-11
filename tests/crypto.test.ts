import { describe, expect, it } from "vitest";
import {
  PBKDF2_ITERATIONS,
  WrongPassphraseError,
  createVault,
  deriveKey,
  fromBase64,
  openText,
  randomBytes,
  sealText,
  toBase64,
  unlockVault,
} from "@/lib/crypto/vault";

describe("base64 编解码", () => {
  it("随机字节往返一致", () => {
    for (const size of [1, 12, 16, 100, 1000]) {
      const bytes = randomBytes(size);
      expect(Array.from(fromBase64(toBase64(bytes)))).toEqual(Array.from(bytes));
    }
  });
});

describe("AES-GCM 加解密", () => {
  it("密文可以解回原文，且密文中不含明文", async () => {
    const key = await deriveKey("correct horse", randomBytes(16), 1000);
    const sealed = await sealText(key, "今天很开心");
    expect(sealed.cipher).not.toContain("开心");
    expect(await openText(key, sealed)).toBe("今天很开心");
  });

  it("换一把密钥解不开", async () => {
    const salt = randomBytes(16);
    const k1 = await deriveKey("pass-a", salt, 1000);
    const k2 = await deriveKey("pass-b", salt, 1000);
    const sealed = await sealText(k1, "秘密");
    await expect(openText(k2, sealed)).rejects.toBeTruthy();
  });

  it("密文被篡改后解密失败", async () => {
    const key = await deriveKey("pass", randomBytes(16), 1000);
    const sealed = await sealText(key, "原始内容");
    const raw = fromBase64(sealed.cipher);
    raw[0] ^= 0xff;
    await expect(openText(key, { ...sealed, cipher: toBase64(raw) })).rejects.toBeTruthy();
  });

  it("相同明文两次加密得到不同密文（随机 iv）", async () => {
    const key = await deriveKey("pass", randomBytes(16), 1000);
    const a = await sealText(key, "同一句话");
    const b = await sealText(key, "同一句话");
    expect(a.cipher).not.toBe(b.cipher);
    expect(a.iv).not.toBe(b.iv);
  });
});

describe("主密码", () => {
  it("创建后可用同一密码解锁并解密密文", async () => {
    const { meta, key } = await createVault("my-pass-123");
    expect(meta.iterations).toBe(PBKDF2_ITERATIONS);
    expect(meta.id).toBe("vault");

    const unlocked = await unlockVault(meta, "my-pass-123");
    const sealed = await sealText(unlocked, "解锁后的正文");
    expect(await openText(unlocked, sealed)).toBe("解锁后的正文");
    expect(key).toBeTruthy();
  }, 30000);

  it("密码错误抛 WrongPassphraseError", async () => {
    const { meta } = await createVault("right-pass");
    await expect(unlockVault(meta, "wrong-pass")).rejects.toBeInstanceOf(WrongPassphraseError);
  }, 30000);

  it("两次创建使用不同的盐", async () => {
    const a = await createVault("same-pass");
    const b = await createVault("same-pass");
    expect(a.meta.salt).not.toBe(b.meta.salt);
    expect(a.meta.verifierCipher).not.toBe(b.meta.verifierCipher);
  }, 30000);
});
