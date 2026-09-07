"use client";
/**
 * IMU 实时曲线图：roll / pitch / yaw 三路滚动时间序列（最近 30 秒）。
 * dataviz 形态启发：随时间变化 → 折线图（change-over-time）；categorical 三路固定顺序配色。
 * 状态色板不用于系列色；文字走文字令牌；线条 2px、网格/坐标轴退隐、图例常驻。
 */
import { useEffect, useMemo, useRef, useState } from "react";

export type ImuPoint = { t: number; roll: number; pitch: number; yaw: number };

const WINDOW_MS = 30_000; // 显示最近 30 秒
const MAX_POINTS = 600; // 30s @20Hz
const SERIES = [
  { key: "roll" as const, label: "横滚 roll", color: "#0284c7" }, // accent
  { key: "pitch" as const, label: "俯仰 pitch", color: "#7c3aed" }, // 紫
  { key: "yaw" as const, label: "偏航 yaw", color: "#ea580c" }, // 橙
];

// SVG 内部坐标（viewBox 缩放）
const W = 720;
const H = 200;
const PAD = { top: 14, right: 52, bottom: 26, left: 44 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

function clampY(v: number) {
  const c = Math.max(-180, Math.min(180, v));
  return PAD.top + PLOT_H - ((c + 180) / 360) * PLOT_H;
}

export function ImuChart({ points }: { points: ImuPoint[] }) {
  const now = points.length > 0 ? points[points.length - 1].t : Date.now();
  const t0 = now - WINDOW_MS;

  const visible = useMemo(() => points.filter((p) => p.t >= t0), [points, t0]);

  const x = (t: number) => PAD.left + ((t - t0) / WINDOW_MS) * PLOT_W;

  const paths = useMemo(() => {
    return SERIES.map((s) => {
      let d = "";
      let prev: ImuPoint | null = null;
      for (const p of visible) {
        const v = p[s.key];
        const px = x(p.t);
        const py = clampY(v);
        // yaw 环绕跳变（-180↔180）时断线，避免横跨画布
        if (prev && s.key === "yaw" && Math.abs(v - prev.yaw) > 340) {
          d += ` M${px.toFixed(1)},${py.toFixed(1)}`;
        } else {
          d += prev === null ? `M${px.toFixed(1)},${py.toFixed(1)}` : ` L${px.toFixed(1)},${py.toFixed(1)}`;
        }
        prev = p;
      }
      return { ...s, d };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, t0]);

  const latest = visible[visible.length - 1];
  const yTicks = [-180, -90, 0, 90, 180];

  return (
    <div className="rounded-md border border-border bg-surface-2/40 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold text-ink-muted tracking-wide">IMU 姿态曲线（最近 30 秒）</h3>
        <span className="num text-xs text-ink-muted">
          {latest
            ? `roll ${latest.roll.toFixed(1)}° · pitch ${latest.pitch.toFixed(1)}° · yaw ${latest.yaw.toFixed(1)}°`
            : "等待数据…"}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="IMU 姿态实时曲线">
        {/* 横向网格 + Y 轴刻度 */}
        {yTicks.map((v) => {
          const yy = clampY(v);
          return (
            <g key={v}>
              <line
                x1={PAD.left}
                y1={yy}
                x2={W - PAD.right}
                y2={yy}
                stroke="var(--color-border)"
                strokeWidth={v === 0 ? 1.5 : 1}
                strokeDasharray={v === 0 ? "none" : "3 4"}
                opacity={0.6}
              />
              <text
                x={PAD.left - 6}
                y={yy + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--color-ink-muted)"
                className="num"
              >
                {v}°
              </text>
            </g>
          );
        })}
        {/* X 轴时间刻度 */}
        {[30, 20, 10, 0].map((s) => {
          const tt = now - s * 1000;
          const xx = x(tt);
          return (
            <text
              key={s}
              x={xx}
              y={H - 8}
              textAnchor="middle"
              fontSize="10"
              fill="var(--color-ink-muted)"
              className="num"
            >
              {s === 0 ? "现在" : `-${s}s`}
            </text>
          );
        })}
        {/* 三条曲线 */}
        {paths.map((p) => (
          <path
            key={p.key}
            d={p.d}
            fill="none"
            stroke={p.color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </svg>
      {/* 图例（常驻，色块+文字） */}
      <div className="mt-1 flex items-center gap-4 text-xs">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5 text-ink-muted">
            <span className="inline-block h-0.5 w-4 rounded" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
        <span className="ml-auto text-ink-muted">单位：度（°）</span>
      </div>
    </div>
  );
}

/** 在组件外维护的滚动缓冲（避免每次渲染重建数组） */
export function useImuBuffer() {
  const ref = useRef<ImuPoint[]>([]);
  const push = (t: number, roll: number, pitch: number, yaw: number) => {
    const arr = ref.current;
    if (arr.length > 0 && arr[arr.length - 1].t === t) return; // 同一 snapshot 去重
    arr.push({ t, roll, pitch, yaw });
    if (arr.length > MAX_POINTS) arr.splice(0, arr.length - MAX_POINTS);
  };
  return { ref, push };
}

/** 定时器触发重渲染（让曲线随时间右移，即使数据不更新） */
export function useChartTicker(intervalMs = 500) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
}
