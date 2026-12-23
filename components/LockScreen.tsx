"use client";

import { useState, type FormEvent } from "react";

interface Props {
  mode: "create" | "unlock";
  busy: boolean;
  error: string;
  onSubmit: (passphrase: string) => Promise<void>;
  /** 新设备：用云端账号登录后，以同一主密码恢复本地库 */
  onRestore?: (input: { email: string; cloudPassword: string; passphrase: string }) => Promise<void>;
}

const MIN_LENGTH = 6;

export default function LockScreen({ mode, busy, error, onSubmit, onRestore }: Props) {
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [email, setEmail] = useState("");
  const [cloudPassword, setCloudPassword] = useState("");
  const [restore, setRestore] = useState(false);
  const [localError, setLocalError] = useState("");

  const creating = mode === "create";
  const restoring = creating && restore && Boolean(onRestore);
  const message = localError || error;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError("");

    if (pass.length < MIN_LENGTH) {
      setLocalError(`主密码至少 ${MIN_LENGTH} 位`);
      return;
    }

    if (restoring && onRestore) {
      if (!email.trim()) {
        setLocalError("请填写云端账号邮箱");
        return;
      }
      if (!cloudPassword) {
        setLocalError("请填写云端账号密码");
        return;
      }
      await onRestore({ email: email.trim(), cloudPassword, passphrase: pass });
      return;
    }

    if (creating && pass !== confirm) {
      setLocalError("两次输入不一致");
      return;
    }
    await onSubmit(pass);
  }

  return (
    <div className="lock">
      <div className="lock-card">
        <h1>心迹 DiaryMind</h1>
        <p className="lock-sub">
          {restoring
            ? "从云端恢复：用注册过云同步的邮箱登录，再输入当时设置的主密码。云端只有密文，主密码是唯一钥匙。"
            : creating
              ? "第一次使用，先给日记加一把锁。主密码只保存在这台设备上，用来加密正文。"
              : "输入主密码解锁。日记以密文存放，没有密码任何人都读不出来。"}
        </p>

        <form onSubmit={handleSubmit} className="lock-form">
          {restoring && (
            <>
              <label>
                <span>云同步账号邮箱</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="注册云同步时用的邮箱"
                  autoComplete="username"
                />
              </label>
              <label>
                <span>云同步账号密码</span>
                <input
                  type="password"
                  value={cloudPassword}
                  onChange={(e) => setCloudPassword(e.target.value)}
                  placeholder="在 App 注册云同步时设的密码"
                  autoComplete="current-password"
                />
              </label>
            </>
          )}

          <label>
            <span>{creating ? "设置主密码" : "主密码"}</span>
            <input
              type="password"
              value={pass}
              autoFocus
              onChange={(e) => setPass(e.target.value)}
              placeholder={creating ? `至少 ${MIN_LENGTH} 位` : "请输入"}
            />
          </label>

          {creating && !restoring && (
            <label>
              <span>再输一次</span>
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="确认主密码"
              />
            </label>
          )}

          {message && <p className="lock-error">{message}</p>}

          <button type="submit" disabled={busy || !pass}>
            {busy
              ? "处理中…"
              : restoring
                ? "从云端恢复并解锁"
                : creating
                  ? "创建并开始"
                  : "解锁"}
          </button>

          {creating && onRestore && (
            <button
              type="button"
              className="link lock-switch"
              onClick={() => {
                setRestore((v) => !v);
                setLocalError("");
              }}
            >
              {restoring ? "← 返回创建主密码" : "已有云端备份？从云端恢复"}
            </button>
          )}
        </form>

        {restoring ? (
          <p className="lock-tip">
            提示：这里的账号是在 App 里注册的云同步账号，不是 GitHub / Supabase
            控制台账号；主密码输错将无法解密云端数据。
          </p>
        ) : (
          creating && (
            <p className="lock-tip">
              提醒：忘记主密码后，密文无法恢复。请自行记牢，或先导出一份备份。
            </p>
          )
        )}
      </div>
    </div>
  );
}
