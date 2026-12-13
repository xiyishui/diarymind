"use client";

import { EMOTION_COLOR, EMOTION_LABEL } from "@/lib/types";
import type { MonthGrid } from "@/lib/aggregate";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

/** 颜色按强度加透明度，浅 = 弱，深 = 强 */
function tint(hex: string, intensity: number): string {
  const ratio = 0.28 + (Math.min(intensity, 5) / 5) * 0.72;
  const alpha = Math.round(ratio * 255).toString(16).padStart(2, "0");
  return `${hex}${alpha}`;
}

export default function Heatmap({ grid }: { grid: MonthGrid }) {
  const blanks = Array.from({ length: grid.leading });
  const monthLabel = `${grid.year} 年 ${grid.month + 1} 月`;

  return (
    <div className="heat">
      <div className="heat-head">{monthLabel}</div>
      <div className="heat-week">
        {WEEKDAYS.map((w) => (
          <span key={w} className="heat-weekday">
            {w}
          </span>
        ))}
      </div>
      <div className="heat-grid">
        {blanks.map((_, i) => (
          <span key={`blank-${i}`} className="heat-cell blank" />
        ))}
        {grid.cells.map((c) => {
          const has = c.count > 0 && c.emotion !== null;
          return (
            <span
              key={c.date}
              className={has ? "heat-cell" : "heat-cell empty"}
              title={
                has
                  ? `${c.date} ${EMOTION_LABEL[c.emotion!]} 强度 ${c.avgIntensity} · ${c.count} 篇`
                  : `${c.date} 没有记录`
              }
              style={has ? { background: tint(EMOTION_COLOR[c.emotion!], c.avgIntensity) } : undefined}
            >
              {c.day}
            </span>
          );
        })}
      </div>
    </div>
  );
}
