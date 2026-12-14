"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  addEvalItems,
  clearEvalItems,
  deleteEvalItem,
  listEvalItems,
  saveEvalItem,
} from "@/lib/db/evalRepo";
import { importCsv, toCsv, type EvalItem } from "@/lib/eval/csv";
import { progressOf, TARGET_PER_EMOTION, TARGET_TOTAL } from "@/lib/eval/quota";
import { EMOTION_COLOR, EMOTION_LABEL, type Emotion, type RiskLevel } from "@/lib/types";

const ORDER: Emotion[] = ["joy", "calm", "anxiety", "sadness", "anger", "fatigue"];

export default function AnnotateApp() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <p className="hint">正在打开本地库…</p>;
  }
  return <Annotator />;
}

function Annotator() {
  const items = useLiveQuery(() => listEvalItems(), []) ?? [];
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EvalItem | null>(null);
  const [paste, setPaste] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const current = useMemo(() => {
    if (items.length === 0) return null;
    return items.find((i) => i.id === currentId) ?? items.find((i) => !i.emotion) ?? items[0];
  }, [items, currentId]);

  // 切换条目时把草稿同步成当前条目
  useEffect(() => {
    if (current) setDraft({ ...current });
  }, [current]);

  const progress = useMemo(() => progressOf(items), [items]);
  const index = current ? items.findIndex((i) => i.id === current.id) : -1;

  function step(delta: number) {
    if (items.length === 0 || !current) return;
    const nextIndex = (index + delta + items.length) % items.length;
    setCurrentId(items[nextIndex].id);
  }

  async function saveAndNext() {
    if (!draft) return;
    if (!draft.emotion) {
      setNotice("先选一个主情绪再保存");
      return;
    }
    const next: EvalItem = { ...draft, done: true };
    await saveEvalItem(next);
    setNotice("");

    const idx = items.findIndex((i) => i.id === next.id);
    const after = [
      ...items.filter((it, i) => i > idx && !it.emotion),
      ...items.filter((it, i) => i < idx && !it.emotion),
    ];
    const target = after[0] ?? items[(idx + 1) % items.length];
    if (target && target.id !== next.id) setCurrentId(target.id);
  }

  async function doImport(text: string) {
    const { items: incoming, errors: errs } = importCsv(text);
    if (incoming.length === 0) {
      setErrors(errs.length > 0 ? errs : ["没有可导入的条目"]);
      return;
    }
    const n = await addEvalItems(incoming);
    setErrors(errs);
    setNotice(`已导入 ${n} 条`);
    setPaste("");
  }

  async function handleFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    const text = await file.text();
    await doImport(text);
  }

  async function handleImportText() {
    if (!paste.trim()) return;
    await doImport(paste);
  }

  function download() {
    const csv = toCsv(items);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
      d.getDate(),
    ).padStart(2, "0")}`;
    a.href = url;
    a.download = `eval-${stamp}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function clearAll() {
    if (!window.confirm("清空全部评估集条目？此操作不可恢复。")) return;
    await clearEvalItems();
    setCurrentId(null);
    setDraft(null);
    setNotice("已清空");
  }

  // 键盘：1—6 选情绪，s 保存并下一条，j / k 翻页
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;

      if (e.key >= "1" && e.key <= "6") {
        const emo = ORDER[Number(e.key) - 1];
        setDraft((d) => (d ? { ...d, emotion: emo } : d));
      } else if (e.key === "s") {
        void saveAndNext();
      } else if (e.key === "j") {
        step(1);
      } else if (e.key === "k") {
        step(-1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="wrap">
      <header className="topbar">
        <div>
          <h1>评估集标注</h1>
          <p className="sub">本地标注、自动保存到本机；导出 CSV 后可交给复核人</p>
        </div>
        <a className="link" href="/">
          ← 返回日记
        </a>
      </header>

      <section className="card">
        <div className="stat-head">
          <h2>进度</h2>
          <span className="hint">
            共 {progress.total} 条 · 已标注 {progress.done} / {TARGET_TOTAL}
            {progress.needMost
              ? ` · 建议先补「${EMOTION_LABEL[progress.needMost]}」`
              : ""}
          </span>
        </div>
        <div className="quota">
          {ORDER.map((e) => (
            <span key={e} className="quota-item" style={{ color: EMOTION_COLOR[e] }}>
              {EMOTION_LABEL[e]} {progress.byEmotion[e]}/{TARGET_PER_EMOTION}
            </span>
          ))}
        </div>
      </section>

      {current && draft ? (
        <section className="card">
          <div className="anno-head">
            <span className="date">
              {current.id}
              {current.date ? ` · ${current.date}` : ""}
              {current.source ? ` · ${current.source}` : ""}
            </span>
            <span className="hint">
              第 {index + 1} / {items.length} 条
            </span>
          </div>

          <p className="anno-text">{current.text}</p>

          <div className="anno-row">
            <span className="anno-label">主情绪</span>
            <div className="anno-btns">
              {ORDER.map((e, i) => (
                <button
                  key={e}
                  className={draft.emotion === e ? "emo on" : "emo"}
                  style={{ color: EMOTION_COLOR[e] }}
                  onClick={() => setDraft({ ...draft, emotion: e })}
                >
                  {i + 1} {EMOTION_LABEL[e]}
                </button>
              ))}
            </div>
          </div>

          <div className="anno-row">
            <span className="anno-label">强度</span>
            <div className="anno-btns">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  className={draft.intensity === n ? "num on" : "num"}
                  onClick={() => setDraft({ ...draft, intensity: n })}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="anno-row">
            <span className="anno-label">事件</span>
            <input
              value={draft.triggers ?? ""}
              onChange={(e) => setDraft({ ...draft, triggers: e.target.value })}
              placeholder="用、分隔，最多 3 个"
            />
          </div>

          <div className="anno-row">
            <span className="anno-label">风险</span>
            <select
              value={draft.risk ?? "none"}
              onChange={(e) => setDraft({ ...draft, risk: e.target.value as RiskLevel })}
            >
              <option value="none">none 正常</option>
              <option value="watch">watch 留意</option>
              <option value="high">high 高危</option>
            </select>
          </div>

          <div className="anno-row">
            <span className="anno-label">备注</span>
            <input
              value={draft.note ?? ""}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              placeholder="可争议 / 边界样本说明"
            />
          </div>

          <div className="anno-foot">
            <button className="btn-ghost" onClick={() => step(-1)}>
              上一条 (k)
            </button>
            <button className="btn-ghost" onClick={() => step(1)}>
              下一条 (j)
            </button>
            <span className="hint">快捷键：1—6 选情绪，s 保存并下一条</span>
            <span className="spacer" />
            <button className="btn-ghost" onClick={() => deleteEvalItem(current.id)}>
              删除此条
            </button>
            <button onClick={saveAndNext} disabled={!draft.emotion}>
              保存并下一条 (s)
            </button>
          </div>
          {notice && <p className="hint">{notice}</p>}
        </section>
      ) : (
        <section className="card">
          <p className="empty">还没有评估集条目。把日记正文粘贴到下面，或选择 CSV 文件导入。</p>
        </section>
      )}

      <section className="card">
        <h2>导入</h2>
        <p className="hint">
          每行一条正文；或选择带表头的 CSV（列名同 docs/annotation/template.csv）。不会覆盖已有条目。
        </p>
        <textarea
          rows={4}
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          placeholder="每行一条日记正文……"
        />
        <div className="editor-foot">
          <span className="hint">
            {paste.trim() ? `${paste.trim().split(/\n/).length} 行` : "等待粘贴"}
          </span>
          <div className="actions">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => {
                void handleFile(e.target.files);
                e.target.value = "";
              }}
            />
            <button className="btn-ghost" onClick={() => fileRef.current?.click()}>
              选择 CSV
            </button>
            <button onClick={handleImportText} disabled={!paste.trim()}>
              导入文本
            </button>
          </div>
        </div>
        {errors.length > 0 && (
          <div className="notice">
            {errors.slice(0, 3).join("；")}
            {errors.length > 3 ? ` 等 ${errors.length} 条` : ""}
          </div>
        )}
      </section>

      <section className="card">
        <div className="stat-head">
          <h2>导出与清理</h2>
          <span className="hint">导出的 CSV 带 BOM，Excel 可直接打开</span>
        </div>
        <div className="actions">
          <button onClick={download} disabled={items.length === 0}>
            导出 CSV（{items.length} 条）
          </button>
          <button className="btn-ghost" onClick={clearAll} disabled={items.length === 0}>
            清空全部
          </button>
        </div>
      </section>
    </div>
  );
}
