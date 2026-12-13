"use client";

import { useState } from "react";
import { analyzeText } from "@/lib/analysis/analyze";
import { generateSuggestions } from "@/lib/suggestion/generate";
import { EMOTION_COLOR, EMOTION_LABEL, type Analysis, type Diary } from "@/lib/types";

interface Props {
  diary: Diary;
  analysis?: Analysis;
  onSave: (id: string, content: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onEnhance?: (id: string, content: string) => Promise<void>;
}

export default function DiaryItem({ diary, analysis, onSave, onDelete, onEnhance }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(diary.content);
  const [busy, setBusy] = useState(false);
  const [enhancing, setEnhancing] = useState(false);

  function startEdit() {
    setDraft(diary.content);
    setEditing(true);
  }

  function cancel() {
    setDraft(diary.content);
    setEditing(false);
  }

  async function save() {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      await onSave(diary.id, text);
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  async function enhance() {
    if (!onEnhance || enhancing) return;
    setEnhancing(true);
    try {
      await onEnhance(diary.id, diary.content);
    } finally {
      setEnhancing(false);
    }
  }

  const next = editing && draft.trim() ? analyzeText(draft) : null;
  const isAI = analysis?.source === "ai";
  const isRisk = analysis?.riskLevel === "high";
  const suggestions = analysis
    ? generateSuggestions({
        emotion: analysis.emotion,
        intensity: analysis.intensity,
        riskLevel: analysis.riskLevel,
      })
    : [];

  return (
    <article className="item">
      <div className="item-head">
        <span className="date">{diary.entryDate}</span>
        {analysis && (
          <>
            <span className="chip" style={{ color: EMOTION_COLOR[analysis.emotion] }}>
              {EMOTION_LABEL[analysis.emotion]} · {analysis.intensity}
            </span>
            <span className={isAI ? "tag tag-ai" : "tag"}>{isAI ? "AI" : "本地"}</span>
          </>
        )}
        <div className="item-actions">
          {editing ? (
            <>
              <button className="link" onClick={cancel} disabled={busy}>
                取消
              </button>
              <button className="link strong" onClick={save} disabled={busy || !draft.trim()}>
                {busy ? "保存中…" : "保存"}
              </button>
            </>
          ) : (
            <>
              {onEnhance && !isAI && (
                <button className="link" onClick={enhance} disabled={enhancing}>
                  {enhancing ? "AI 分析中…" : "AI 增强"}
                </button>
              )}
              <button className="link" onClick={startEdit}>
                编辑
              </button>
              <button className="link" onClick={() => onDelete(diary.id)}>
                删除
              </button>
            </>
          )}
        </div>
      </div>

      {editing ? (
        <>
          <textarea rows={4} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="edit-foot">
            {next && (
              <span className="chip" style={{ color: EMOTION_COLOR[next.emotion] }}>
                保存后：{EMOTION_LABEL[next.emotion]} · 强度 {next.intensity}
              </span>
            )}
            <span className="hint">修改后会重新跑一次本地分析</span>
          </div>
        </>
      ) : (
        <p className="content">{diary.content}</p>
      )}

      {!editing && analysis && (analysis.keywords.length > 0 || analysis.triggers.length > 0) && (
        <p className="keys">
          {analysis.keywords.length > 0 && <>关键词：{analysis.keywords.join("、")}</>}
          {analysis.keywords.length > 0 && analysis.triggers.length > 0 && " ｜ "}
          {analysis.triggers.length > 0 && <>事件：{analysis.triggers.join("、")}</>}
        </p>
      )}

      {!editing && suggestions.length > 0 && (
        <div className={isRisk ? "suggests risk" : "suggests"}>
          {isRisk && <p className="suggests-title">如果你现在很难受</p>}
          <ul>
            {suggestions.map((s) => (
              <li key={s.text}>{s.text}</li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
