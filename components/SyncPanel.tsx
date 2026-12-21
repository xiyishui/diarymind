"use client";

import { useEffect, useState } from "react";
import { getVaultMeta } from "@/lib/db/repository";
import {
  ensureFreshSession,
  getSupabaseConfig,
  loadSession,
  saveSession,
  signIn,
  signOutRemote,
  signUp,
  type Session,
} from "@/lib/sync/supabase";
import { syncAll } from "@/lib/sync/sync";

export default function SyncPanel({ encKey }: { encKey: CryptoKey }) {
  const cfg = getSupabaseConfig();
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setSession(loadSession());
  }, []);

  if (!cfg) {
    return (
      <section className="card">
        <div className="stat-head">
          <h2>云同步</h2>
          <span className="hint">未配置</span>
        </div>
        <p className="hint">
          在 <code>.env.local</code> 填写 <code>NEXT_PUBLIC_SUPABASE_URL</code> 与{" "}
          <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> 后重启；建表脚本见{" "}
          <code>docs/supabase/schema.sql</code>。
        </p>
      </section>
    );
  }

  async function handleAuth(kind: "in" | "up") {
    if (!email.trim()) {
      setMessage("请填写邮箱");
      return;
    }
    if (password.length < 6) {
      setMessage("密码至少 6 位");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const s = kind === "in" ? await signIn(email.trim(), password) : await signUp(email.trim(), password);
      if (!s) {
        setMessage("注册成功，请先去邮箱点确认链接，再回来点「登录」");
      } else {
        saveSession(s);
        setSession(s);
        setMessage(kind === "in" ? "已登录" : "注册并登录成功");
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "操作失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function handleSync() {
    if (!session || !cfg) return;
    setBusy(true);
    setMessage("");
    try {
      const fresh = await ensureFreshSession(session);
      saveSession(fresh);
      setSession(fresh);
      const meta = await getVaultMeta();
      if (!meta) throw new Error("本地还没有主密码信息，无法同步");
      const r = await syncAll(cfg, fresh, encKey, meta);
      setMessage(
        `同步完成：上传 ${r.pushed.diaries} 篇日记、${r.pushed.analyses} 条分析；` +
          `拉取 ${r.pulled.diaries} 篇、${r.pulled.analyses} 条分析；删除 ${r.pulled.deleted} 篇。` +
          "云端只有密文。",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "同步失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    if (session) await signOutRemote(session);
    saveSession(null);
    setSession(null);
    setMessage("");
  }

  return (
    <section className="card">
      <div className="stat-head">
        <h2>云同步</h2>
        <span className="hint">正文与分析只以密文上传，云端读不到明文</span>
      </div>

      {!session ? (
        <>
          <div className="sync-row">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="邮箱"
              autoComplete="username"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="密码（至少 6 位）"
              autoComplete="current-password"
            />
          </div>
          <div className="actions sync-actions">
            <button onClick={() => handleAuth("in")} disabled={busy}>
              登录
            </button>
            <button className="btn-ghost" onClick={() => handleAuth("up")} disabled={busy}>
              注册
            </button>
          </div>
          <p className="hint">
            同一账号 + 同一主密码可在新设备恢复：在锁屏页点「已有云端备份？从云端恢复」。
          </p>
        </>
      ) : (
        <>
          <p className="hint">已登录：{session.user.email ?? session.user.id}</p>
          <div className="actions sync-actions">
            <button onClick={handleSync} disabled={busy}>
              {busy ? "同步中…" : "立即同步"}
            </button>
            <button className="btn-ghost" onClick={handleSignOut} disabled={busy}>
              退出登录
            </button>
          </div>
        </>
      )}

      {message && <p className="hint">{message}</p>}
    </section>
  );
}
