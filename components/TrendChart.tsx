"use client";

import { EMOTION_COLOR, EMOTION_LABEL } from "@/lib/types";
import type { DayPoint } from "@/lib/aggregate";

/** 最近 N 天的情绪柱状图：柱高 = 当天平均强度，颜色 = 主导情绪 */
export default function TrendChart({ points }: { points: DayPoint[] }) {
  return (
    <div className="trend">
      {points.map((p) => {
        const has = p.count > 0 && p.emotion !== null;
        const height = has ? Math.max(10, Math.round((p.avgIntensity / 5) * 100)) : 4;
        const title = has
          ? `${p.label} ${EMOTION_LABEL[p.emotion!]} 强度 ${p.avgIntensity} · ${p.count} 篇`
          : `${p.label} 没有记录`;
        return (
          <div className="trend-col" key={p.date} title={title}>
            <div className="trend-track">
              <div
                className="trend-bar"
                style={{
                  height: `${height}%`,
                  background: has ? EMOTION_COLOR[p.emotion!] : "#e5e9f0",
                }}
              />
            </div>
            <span className="trend-label">{p.label}</span>
          </div>
        );
      })}
    </div>
  );
}
