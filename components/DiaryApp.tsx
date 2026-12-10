"use client";

import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { analyzeText } from "@/lib/analysis/analyze";
import {
  createDiary,
  deleteDiary,
  listAnalyses,
  listDiaries,
  todayKey,
  updateDiary,
} from "@/lib/db/repository";
import { EMPTY_FILTERS, collectTriggers, filterDiaries, type Filters } from "@/lib/search";
import { EMOTION_COLOR, EMOTION_LABEL, type Analysis, type Emotion } from "@/lib/types";
import DiaryItem from "@/components/DiaryItem";
import SearchBar from "@/components/SearchBar";

const ORDER: Emotion[] = ["joy", "calm", "anxiety", "sadness", "anger", "fatigue"];

export default function DiaryApp() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // 本地库只在浏览器可用：挂载前不渲染业务组件，避免服务端渲染报错
  if (!mounted) {
    return <p className="hint">正在打开本地库…</p>;
  }
  return <DiaryHome />;
}

function DiaryHome() {
  const diaries = useLiveQuery(() => listDiaries(), []) ?? [];
  const analyses = useLiveQuery(() => listAnalyses(), []) ?? [];
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  /** 每篇日记取最新一次分析 */
  const latest = useMemo(() => {
    const map = new Map<string, Analysis>();
    for (const a of analyses) {
      const prev = map.get(a.diaryId);
      if (!prev || a.createdAt > prev.createdAt) map.set(a.diaryId, a);
    }
    return map;
  }, [analyses]);

  const triggers = useMemo(() => collectTriggers(analyses), [analyses]);
  const visible = useMemo(() => filterDiaries(diaries, latest, filters), [diaries, latest, filters]);

  const today = todayKey();
  const stats = useMemo(() => {
    const dist: Record<Emotion, number> = {
      joy: 0, calm: 0, anxiety: 0, sadness: 0, anger: 0, fatigue: 0,
    };
    for (const d of diaries) {
      const a = latest.get(d.id);
      if (a) dist[a.emotion] += 1;
    }
    return {
      total: diaries.length,
      today: diaries.filter((d) => d.entryDate === today).length,
      dist,
    };
  }, [diaries, latest, today]);

  const preview = draft.trim() ? analyzeText(draft) : null;
  const max = Math.max(1, ...ORDER.map((e) => stats.dist[e]));

  async function handleSave() {
    const text = draft.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      const result = analyzeText(text);
      await createDiary(text, {
        id: crypto.randomUUID(),
        diaryId: "",
        createdAt: Date.now(),
        source: "local",
        ...result,
      });
      setDraft("");
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit(id: string, content: string) {
    const result = analyzeText(content);
    await updateDiary(id, content, {
      id: crypto.randomUUID(),
      diaryId: id,
      createdAt: Date.now(),
      source: "local",
      ...result,
    });
  }

  return (
    <div className="wrap">
      <header className="topbar">
        <div>
          <h1>心迹 DiaryMind</h1>
          <p className="sub">本地优先 · 日记情感分析</p>
        </div>
        <span className="badge">本地模式</span>
      </header>

      <section className="card">
        <h2>写点什么</h2>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="今天……"
          rows={5}
          maxLength={2000}
        />
        <div className="editor-foot">
          <span className="hint">
            {draft.trim() ? `${draft.replace(/\s/g, "").length} 字` : "内容只存在这台设备上"}
          </span>
          <div className="actions">
            {preview && (
              <span className="chip" style={{ color: EMOTION_COLOR[preview.emotion] }}>
                预判：{EMOTION_LABEL[preview.emotion]} · 强度 {preview.intensity}
              </span>
            )}
            <button onClick={handleSave} disabled={!draft.trim() || saving}>
              {saving ? "保存中…" : "保存并分析"}
            </button>
          </div>
        </div>
      </section>

      <SearchBar
        filters={filters}
        triggers={triggers}
        onChange={setFilters}
        total={stats.total}
        shown={visible.length}
      />

      {stats.total > 0 && (
        <section className="card">
          <div className="stat-head">
            <h2>情绪分布</h2>
            <span className="hint">
              共 {stats.total} 篇 · 今日 {stats.today} 篇
            </span>
          </div>
          <div className="bars">
            {ORDER.map((e) => (
              <div className="bar-row" key={e}>
                <span className="bar-label">{EMOTION_LABEL[e]}</span>
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{
                      width: `${(stats.dist[e] / max) * 100}%`,
                      background: EMOTION_COLOR[e],
                    }}
                  />
                </span>
                <span className="bar-num">{stats.dist[e]}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="list">
        {stats.total === 0 && (
          <p className="empty">还没有日记。写下第一句，就会在这里看到它和它的情绪。</p>
        )}
        {stats.total > 0 && visible.length === 0 && (
          <p className="empty">没有符合条件的日记，试着放宽筛选条件。</p>
        )}
        {visible.map((d) => (
          <DiaryItem
            key={d.id}
            diary={d}
            analysis={latest.get(d.id)}
            onSave={handleEdit}
            onDelete={deleteDiary}
          />
        ))}
      </section>

      <footer className="foot">
        当前为本地规则分析（离线可用）；联网并开启 AI 后由大模型增强，失败自动回退。
      </footer>
    </div>
  );
}
