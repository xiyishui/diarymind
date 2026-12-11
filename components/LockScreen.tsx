"use client";

import { useState, type FormEvent } from "react";

interface Props {
  mode: "create" | "unlock";
  busy: boolean;
  error: string;
  onSubmit: (passphrase: string) => Promise<void>;
}

const MIN_LENGTH = 6;

export default function LockScreen({ mode, busy, error, onSubmit }: Props) {
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [localError, setLocalError] = useState("");

  const creating = mode === "create";
  const message = localError || error;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError("");

    if (pass.length < MIN_LENGTH) {
      setLocalError(`主密码至少 ${MIN_LENGTH} 位`);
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
          {creating
            ? "第一次使用，先给日记加一把锁。主密码只保存在这台设备上，用来加密正文。"
            : "输入主密码解锁。日记以密文存放，没有密码任何人都读不出来。"}
        </p>

        <form onSubmit={handleSubmit} className="lock-form">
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

          {creating && (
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
            {busy ? "处理中…" : creating ? "创建并开始" : "解锁"}
          </button>
        </form>

        {creating && (
          <p className="lock-tip">
            提醒：忘记主密码后，密文无法恢复。请自行记牢，或先导出一份备份。
          </p>
        )}
      </div>
    </div>
  );
}
