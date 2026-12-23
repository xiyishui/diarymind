"use client";

import type { MouseEvent } from "react";
import { EMOTION_LABEL, type Emotion } from "@/lib/types";
import { EMPTY_FILTERS, activeFilterCount, type Filters } from "@/lib/search";

const ORDER: Emotion[] = ["joy", "calm", "anxiety", "sadness", "anger", "fatigue"];

interface Props {
  filters: Filters;
  triggers: string[];
  onChange: (next: Filters) => void;
  total: number;
  shown: number;
}

export default function SearchBar({ filters, triggers, onChange, total, shown }: Props) {
  const active = activeFilterCount(filters);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    onChange({ ...filters, [key]: value });

  /** 点日期框任意位置都弹出原生日历（Chromium 支持 showPicker） */
  function openPicker(e: MouseEvent<HTMLSpanElement>) {
    const input = e.currentTarget.querySelector<HTMLInputElement>('input[type="date"]');
    if (!input) return;
    const show = (input as HTMLInputElement & { showPicker?: () => void }).showPicker;
    if (show) {
      try {
        show.call(input);
        return;
      } catch {
        /* 不允许弹出时退回默认行为 */
      }
    }
    input.focus();
  }

  return (
    <section className="card search-card">
      <div className="search-head">
        <h2>检索</h2>
        <span className="hint">
          {active > 0 ? `已筛选 ${active} 个条件 · 命中 ${shown} / ${total}` : `共 ${total} 篇`}
          {active > 0 && (
            <button className="link reset" onClick={() => onChange(EMPTY_FILTERS)}>
              清除
            </button>
          )}
        </span>
      </div>

      <div className="search-grid">
        <input
          type="search"
          placeholder="正文关键词，如：加班"
          value={filters.q}
          onChange={(e) => set("q", e.target.value)}
        />
        <label className="field">
          <span>从</span>
          <span
            className={filters.from ? "date-wrap" : "date-wrap empty"}
            onClick={openPicker}
          >
            <input type="date" value={filters.from} onChange={(e) => set("from", e.target.value)} />
            {!filters.from && (
              <span className="date-ph" aria-hidden="true">
                年/月/日
              </span>
            )}
          </span>
        </label>
        <label className="field">
          <span>到</span>
          <span className={filters.to ? "date-wrap" : "date-wrap empty"} onClick={openPicker}>
            <input type="date" value={filters.to} onChange={(e) => set("to", e.target.value)} />
            {!filters.to && (
              <span className="date-ph" aria-hidden="true">
                年/月/日
              </span>
            )}
          </span>
        </label>
        <select
          value={filters.emotion}
          onChange={(e) => set("emotion", e.target.value as Filters["emotion"])}
        >
          <option value="all">全部情绪</option>
          {ORDER.map((e) => (
            <option key={e} value={e}>
              {EMOTION_LABEL[e]}
            </option>
          ))}
        </select>
        <select
          value={filters.trigger}
          onChange={(e) => set("trigger", e.target.value)}
          disabled={triggers.length === 0}
        >
          <option value="all">全部事件</option>
          {triggers.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
    </section>
  );
}
