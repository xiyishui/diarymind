/**
 * 本地密钥与加密：主密码 → PBKDF2 → AES-GCM 主密钥 → 正文密文。
 * 密钥只存在于内存与本机，不上传、不入库（《开发文档》4.1.2 / 4.7.1）。
 */

/** PBKDF2 迭代次数：与文档一致，310000 次 */
export const PBKDF2_ITERATIONS = 310_000;

/** 用来验证主密码是否正确的固定串，加密后存进本地库 */
const VERIFIER_TEXT = "diarymind-vault-v1";

export interface VaultMeta {
  id: "vault";
  /** base64 随机盐 */
  salt: string;
  /** 校验块的随机 iv（base64） */
  verifierIv: string;
  /** 校验块密文（base64） */
  verifierCipher: string;
  iterations: number;
  createdAt: number;
}

export interface Sealed {
  cipher: string;
  iv: string;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super("主密码不正确");
    this.name = "WrongPassphraseError";
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}

export function randomBytes(size = 16): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(size));
}

/** 主密码 + 盐 → AES-GCM 256 主密钥（不可导出） */
export async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase) as BufferSource,
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** 加密一段文本，返回 base64 的密文与随机 iv */
export async function sealText(key: CryptoKey, plain: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const buf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    enc.encode(plain) as BufferSource,
  );
  return { cipher: toBase64(new Uint8Array(buf)), iv: toBase64(iv) };
}

/** 解密；密码不对或数据被改动时会抛错 */
export async function openText(key: CryptoKey, sealed: Sealed): Promise<string> {
  const buf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(sealed.iv) as BufferSource },
    key,
    fromBase64(sealed.cipher) as BufferSource,
  );
  return dec.decode(buf);
}

/** 首次设置主密码：生成盐与校验块 */
export async function createVault(
  passphrase: string,
): Promise<{ meta: VaultMeta; key: CryptoKey }> {
  const salt = randomBytes(16);
  const key = await deriveKey(passphrase, salt);
  const verifier = await sealText(key, VERIFIER_TEXT);
  const meta: VaultMeta = {
    id: "vault",
    salt: toBase64(salt),
    verifierIv: verifier.iv,
    verifierCipher: verifier.cipher,
    iterations: PBKDF2_ITERATIONS,
    createdAt: Date.now(),
  };
  return { meta, key };
}

/** 解锁：派生密钥并用校验块验证，密码错抛 WrongPassphraseError */
export async function unlockVault(meta: VaultMeta, passphrase: string): Promise<CryptoKey> {
  const key = await deriveKey(passphrase, fromBase64(meta.salt), meta.iterations);
  try {
    const text = await openText(key, { cipher: meta.verifierCipher, iv: meta.verifierIv });
    if (text !== VERIFIER_TEXT) throw new WrongPassphraseError();
  } catch {
    throw new WrongPassphraseError();
  }
  return key;
}
