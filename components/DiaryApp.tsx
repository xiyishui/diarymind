"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { analyzeText } from "@/lib/analysis/analyze";
import {
  addAnalysisForDiary,
  clearAllData,
  createDiary,
  deleteDiary,
  encryptExistingDiaries,
  getVaultMeta,
  listAnalyses,
  listDiaries,
  restoreBackup,
  saveVault,
  todayKey,
  updateDiary,
} from "@/lib/db/repository";
import { createVault, unlockVault, WrongPassphraseError } from "@/lib/crypto/vault";
import { analyzeWithAI } from "@/lib/ai/client";
import { backupFileName, buildBackup, parseBackup, toMarkdown } from "@/lib/export/backup";
import { fetchRemoteVault, pullAll } from "@/lib/sync/sync";
import { getSupabaseConfig, saveSession, signIn } from "@/lib/sync/supabase";
import { EMPTY_FILTERS, collectTriggers, filterDiaries, type Filters } from "@/lib/search";
import { dailySeries, monthGrid } from "@/lib/aggregate";
import { EMOTION_COLOR, EMOTION_LABEL, type Analysis, type Emotion } from "@/lib/types";
import DiaryItem from "@/components/DiaryItem";
import Heatmap from "@/components/Heatmap";
import LockScreen from "@/components/LockScreen";
import SearchBar from "@/components/SearchBar";
import SyncPanel from "@/components/SyncPanel";
import TrendChart from "@/components/TrendChart";

const ORDER: Emotion[] = ["joy", "calm", "anxiety", "sadness", "anger", "fatigue"];

export default function DiaryApp() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // 本地库只在浏览器可用：挂载前不渲染业务组件，避免服务端渲染报错
  if (!mounted) {
    return <p className="hint">正在打开本地库…</p>;
  }
  return <VaultGate />;
}

/** 负责“有没有主密码、有没有解锁”这两件事 */
function VaultGate() {
  const vault = useLiveQuery(async () => (await getVaultMeta()) ?? null, []);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(passphrase: string) {
    setBusy(true);
    setError("");
    try {
      if (vault) {
        setKey(await unlockVault(vault, passphrase));
      } else {
        const { meta, key: newKey } = await createVault(passphrase);
        await saveVault(meta);
        await encryptExistingDiaries(newKey);
        setKey(newKey);
      }
    } catch (e) {
      setError(
        e instanceof WrongPassphraseError
          ? "主密码不正确"
          : e instanceof Error
            ? e.message
            : "操作失败，请重试",
      );
    } finally {
      setBusy(false);
    }
  }

  /** 新设备恢复：云端账号登录 → 取回盐与校验块 → 用主密码派生密钥 → 拉取密文并解密 */
  async function handleRestore(input: { email: string; cloudPassword: string; passphrase: string }) {
    setBusy(true);
    setError("");
    try {
      const cfg = getSupabaseConfig();
      if (!cfg) throw new Error("云同步未配置：缺少 Supabase 环境变量");

      const session = await signIn(input.email, input.cloudPassword);
      const meta = await fetchRemoteVault(cfg, session);
      if (!meta) throw new Error("这个账号还没有云端备份");

      const newKey = await unlockVault(meta, input.passphrase);
      await saveVault(meta);
      await pullAll(cfg, session, newKey);
      saveSession(session);
      setKey(newKey);
    } catch (e) {
      setError(e instanceof Error ? e.message : "从云端恢复失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  if (vault === undefined) {
    return <p className="hint">正在读取密钥信息…</p>;
  }

  if (!key) {
    return (
      <LockScreen
        mode={vault ? "unlock" : "create"}
        busy={busy}
        error={error}
        onSubmit={handleSubmit}
        onRestore={handleRestore}
      />
    );
  }

  return <DiaryHome encKey={key} onLock={() => setKey(null)} />;
}

function DiaryHome({ encKey, onLock }: { encKey: CryptoKey; onLock: () => void }) {
  const diaries = useLiveQuery(() => listDiaries(encKey), [encKey]) ?? [];
  const analyses = useLiveQuery(() => listAnalyses(), []) ?? [];
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [notice, setNotice] = useState("");
  const backupRef = useRef<HTMLInputElement>(null);

  /** 每篇日记取最新一次分析 */
  const latest = useMemo(() => {
    const map = new Map<string, Analysis>();
    for (const a of analyses) {
      const prev = map.get(a.diaryId);
      if (!prev || a.createdAt > prev.createdAt) map.set(a.diaryId, a);
    }
    return map;
  }, [analyses]);

  /** 每篇日记最新一次「本地规则」结果，用于和 AI 结果做对照 */
  const latestLocal = useMemo(() => {
    const map = new Map<string, Analysis>();
    for (const a of analyses) {
      if (a.source !== "local") continue;
      const prev = map.get(a.diaryId);
      if (!prev || a.createdAt > prev.createdAt) map.set(a.diaryId, a);
    }
    return map;
  }, [analyses]);

  const triggers = useMemo(() => collectTriggers(analyses), [analyses]);
  const visible = useMemo(() => filterDiaries(diaries, latest, filters), [diaries, latest, filters]);
  const series = useMemo(() => dailySeries(diaries, latest, 14), [diaries, latest]);
  const grid = useMemo(() => {
    const now = new Date();
    return monthGrid(now.getFullYear(), now.getMonth(), diaries, latest);
  }, [diaries, latest]);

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
      await createDiary(
        text,
        {
          id: crypto.randomUUID(),
          diaryId: "",
          createdAt: Date.now(),
          source: "local",
          ...result,
        },
        encKey,
      );
      setDraft("");
    } finally {
      setSaving(false);
    }
  }

  async function handleEdit(id: string, content: string) {
    const result = analyzeText(content);
    await updateDiary(
      id,
      content,
      {
        id: crypto.randomUUID(),
        diaryId: id,
        createdAt: Date.now(),
        source: "local",
        ...result,
      },
      encKey,
    );
  }

  /** AI 增强：成功则追加一条 source=ai 的分析；失败保留本地结果并提示基础模式 */
  async function handleEnhance(id: string, content: string) {
    setNotice("");
    const outcome = await analyzeWithAI(content);
    if (outcome.kind === "degraded") {
      setNotice(`AI 未启用或失败：${outcome.reason}。已保留本地规则结果，当前为基础模式。`);
      return;
    }
    const r = outcome.result;
    await addAnalysisForDiary(id, {
      id: crypto.randomUUID(),
      diaryId: id,
      createdAt: Date.now(),
      source: "ai",
      emotion: r.emotion,
      intensity: r.intensity,
      keywords: [],
      triggers: r.triggers,
      riskLevel: r.riskLevel,
      summary: r.summary,
      evidence: r.evidence,
      model: outcome.meta.model,
      latencyMs: outcome.meta.latencyMs,
      confidence: r.confidence,
    });
    setNotice(
      `AI 分析完成（${outcome.meta.model}，${Math.round(outcome.meta.latencyMs / 100) / 10} s），详情见这条日记的「AI 分析」`,
    );
  }

  function downloadFile(name: string, content: string, type: string) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportJson() {
    const data = buildBackup(diaries, analyses);
    downloadFile(backupFileName(), JSON.stringify(data, null, 2), "application/json");
    setNotice("已导出 JSON 备份（明文，请妥善保管）");
  }

  function handleExportMarkdown() {
    const name = backupFileName().replace(/\.json$/, ".md");
    downloadFile(name, toMarkdown(diaries, analyses), "text/markdown");
    setNotice("已导出 Markdown（明文，请妥善保管）");
  }

  async function handleImportBackup(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const backup = parseBackup(text);
      const r = await restoreBackup(backup.diaries, backup.analyses, encKey);
      setNotice(`已从备份恢复 ${r.diaries} 篇日记、${r.analyses} 条分析`);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "导入失败");
    }
  }

  async function handleClearAll() {
    if (!window.confirm("将删除全部日记与分析，并清除主密码。确定继续？")) return;
    if (!window.confirm("此操作不可恢复。再确认一次：删除全部数据？")) return;
    await clearAllData();
    window.location.reload();
  }

  return (
    <div className="wrap">
      <header className="topbar">
        <div>
          <h1>心迹 DiaryMind</h1>
          <p className="sub">本地优先 · 日记情感分析</p>
        </div>
        <div className="top-actions">
          <span className="badge">本地模式 · 已加密</span>
          <button className="link" onClick={onLock}>
            锁定
          </button>
        </div>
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
            {draft.trim() ? `${draft.replace(/\s/g, "").length} 字` : "保存后以密文写入本机"}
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
            <h2>情绪看板</h2>
            <span className="hint">柱高为当天平均强度，颜色为主导情绪</span>
          </div>
          <TrendChart points={series} />
          <Heatmap grid={grid} />
        </section>
      )}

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

      {notice && <p className="notice">{notice}</p>}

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
            localAnalysis={latestLocal.get(d.id)}
            onSave={handleEdit}
            onDelete={deleteDiary}
            onEnhance={handleEnhance}
          />
        ))}
      </section>

      <section className="card">
        <div className="stat-head">
          <h2>数据与备份</h2>
          <span className="hint">导出的文件为明文，请妥善保管</span>
        </div>
        <div className="actions backup-actions">
          <button onClick={handleExportJson} disabled={stats.total === 0}>
            导出 JSON
          </button>
          <button className="btn-ghost" onClick={handleExportMarkdown} disabled={stats.total === 0}>
            导出 Markdown
          </button>
          <input
            ref={backupRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              void handleImportBackup(e.target.files);
              e.target.value = "";
            }}
          />
          <button className="btn-ghost" onClick={() => backupRef.current?.click()}>
            从备份恢复
          </button>
          <button className="btn-ghost danger" onClick={handleClearAll}>
            清空全部数据
          </button>
        </div>
      </section>

      <SyncPanel encKey={encKey} />

      <footer className="foot">
        正文以 AES-GCM 密文存放，密钥只在本机内存；联网并开启 AI 后由大模型增强，失败自动回退。
        {" · "}
        <a className="link" href="/annotate">
          评估集标注
        </a>
      </footer>
    </div>
  );
}
