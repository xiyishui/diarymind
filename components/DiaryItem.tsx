"use client";

import { useState } from "react";
import { analyzeText } from "@/lib/analysis/analyze";
import { generateSuggestions } from "@/lib/suggestion/generate";
import { EMOTION_COLOR, EMOTION_LABEL, type Analysis, type Diary } from "@/lib/types";

interface Props {
  diary: Diary;
  analysis?: Analysis;
  /** 该日记住最近一次「本地规则」分析，用来和 AI 结果对照 */
  localAnalysis?: Analysis;
  onSave: (id: string, content: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onEnhance?: (id: string, content: string) => Promise<void>;
}

export default function DiaryItem({
  diary,
  analysis,
  localAnalysis,
  onSave,
  onDelete,
  onEnhance,
}: Props) {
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

  /** 把 AI 给出的依据在正文里高亮出来（依据已由服务端校验为原文子串） */
  function renderContent() {
    const text = diary.content;
    const ev = isAI ? (analysis?.evidence ?? "") : "";
    if (!ev || !text.includes(ev)) return text;
    const i = text.indexOf(ev);
    return (
      <>
        {text.slice(0, i)}
        <mark className="evidence-mark">{ev}</mark>
        {text.slice(i + ev.length)}
      </>
    );
  }

  const next = editing && draft.trim() ? analyzeText(draft) : null;
  const isAI = analysis?.source === "ai";
  const isRisk = analysis?.riskLevel === "high";
  const changed =
    Boolean(isAI && analysis && localAnalysis) &&
    (localAnalysis!.emotion !== analysis!.emotion ||
      localAnalysis!.intensity !== analysis!.intensity);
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
              {onEnhance && (
                <button className="link" onClick={enhance} disabled={enhancing}>
                  {enhancing ? "AI 分析中…" : isAI ? "重新分析" : "AI 深度分析"}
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
        <p className="content">{renderContent()}</p>
      )}

      {!editing && isAI && analysis && (
        <div className="ai-panel">
          <div className="ai-head">
            <span className="ai-badge">AI 分析</span>
            {analysis.model && (
              <span className="hint">
                {analysis.model}
                {analysis.latencyMs ? ` · ${(analysis.latencyMs / 1000).toFixed(1)} s` : ""}
              </span>
            )}
            {analysis.riskLevel && analysis.riskLevel !== "none" && (
              <span className={analysis.riskLevel === "high" ? "ai-risk high" : "ai-risk"}>
                {analysis.riskLevel === "high" ? "高风险" : "需留意"}
              </span>
            )}
          </div>

          {analysis.summary && <p className="ai-summary">{analysis.summary}</p>}

          {analysis.evidence && (
            <p className="ai-evidence">
              <span className="ai-evidence-label">依据</span>
              <span>“{analysis.evidence}”</span>
            </p>
          )}

          {localAnalysis && (
            <p className="ai-compare">
              <span className="ai-evidence-label">对比本地规则</span>
              <span>
                {EMOTION_LABEL[localAnalysis.emotion]} · {localAnalysis.intensity}
                {" → "}
                <strong>
                  {EMOTION_LABEL[analysis.emotion]} · {analysis.intensity}
                </strong>
                {changed ? "（判断有变化）" : "（一致）"}
              </span>
            </p>
          )}
        </div>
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
