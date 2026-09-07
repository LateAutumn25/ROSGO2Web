"use client";
/**
 * 控制面板：3×3 方向盘 + 急停 + 步态模式 + 速度滑条 + 键盘控制。
 * 按压方向键 = 持续 move（duration:0），松开 = stop；急停单次触发。
 */
import { useMemo, useRef, useState } from "react";
import type { ControlCommand } from "@/types";
import {
  DIRECTIONS,
  buildMove,
  speedToMaxAng,
  speedToMaxLin,
  type DirectionSpec,
} from "@/lib/controlMappings";
import { useKeyboardControl } from "@/hooks/useKeyboardControl";

const PAD_LAYOUT = [
  ["turnLeft", "forward", "turnRight"],
  ["left", "stop", "right"],
  ["stand", "back", "sit"],
] as const;

const GAITS = [
  { id: "walk", label: "行走" },
  { id: "trot", label: "小跑" },
] as const;

export function ControlPad({
  robotOnline,
  onCommand,
}: {
  robotOnline: boolean;
  onCommand: (cmd: ControlCommand) => void;
}) {
  const [speedLevel, setSpeedLevel] = useState(60); // 0–100，默认 60
  const [gait, setGait] = useState<"walk" | "trot">("walk");
  const heldDir = useRef<string | null>(null);

  const maxLin = useMemo(() => speedToMaxLin(speedLevel), [speedLevel]);
  const maxAng = useMemo(() => speedToMaxAng(maxLin), [maxLin]);

  useKeyboardControl({ enabled: robotOnline, maxLin, maxAng, onCommand });

  const startMove = (d: DirectionSpec) => {
    if (!robotOnline) return;
    heldDir.current = d.id;
    onCommand(buildMove(d, maxLin, maxAng));
  };

  const releaseMove = (id: string) => {
    // 只对当前按住的键发一次 stop（pointerup 与 lostpointercapture 会先后触发）
    if (heldDir.current !== id) return;
    heldDir.current = null;
    onCommand({ type: "stop", params: {} });
  };

  const directionById = (id: string) => DIRECTIONS.find((x) => x.id === id)!;

  return (
    <section className="relative panel bg-surface border border-border rounded-lg p-4">
      <header className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">运动控制</h2>
        <span className="num text-xs text-ink-muted">
          最大速度 {maxLin.toFixed(2)} m/s · 转向 {maxAng.toFixed(2)} rad/s
        </span>
      </header>

      {/* 3×3 方向盘 */}
      <div className="grid grid-cols-3 gap-2">
        {PAD_LAYOUT.flat().map((id) => {
          if (id === "stop" || id === "stand" || id === "sit") {
            // 姿态命令：单次点击触发
            return (
              <button
                key={id}
                disabled={!robotOnline}
                onClick={() => onCommand({ type: id, params: {} })}
                className="h-14 select-none touch-none rounded-md border border-border bg-surface-2 text-ink font-medium transition-colors hover:bg-accent/15 active:bg-accent/25 disabled:opacity-40"
              >
                {id === "stop" ? "停止" : id === "stand" ? "站立" : "趴下"}
              </button>
            );
          }
          const d = directionById(id);
          return (
            <button
              key={d.id}
              disabled={!robotOnline}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                startMove(d);
              }}
              onPointerUp={() => releaseMove(d.id)}
              onPointerCancel={() => releaseMove(d.id)}
              onLostPointerCapture={() => releaseMove(d.id)}
              onContextMenu={(e) => e.preventDefault()}
              className="h-14 select-none touch-none rounded-md border border-border bg-surface-2 text-ink font-medium transition-colors hover:bg-accent/15 active:bg-accent/25 disabled:opacity-40"
            >
              {d.label}
            </button>
          );
        })}
      </div>

      {/* 急停 + 步态 */}
      <div className="mt-4 flex items-center gap-4">
        <button
          disabled={!robotOnline}
          onClick={() => onCommand({ type: "estop", params: {} })}
          className="h-20 w-20 shrink-0 select-none rounded-full border-2 border-critical bg-critical/15 text-critical text-sm font-bold leading-tight transition-all hover:bg-critical/25 active:scale-95 disabled:opacity-40"
          title="紧急停止（快捷键 X）"
        >
          急停
        </button>
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            {GAITS.map((g) => (
              <button
                key={g.id}
                disabled={!robotOnline}
                onClick={() => {
                  setGait(g.id);
                  onCommand({ type: "mode", params: { mode: g.id } });
                }}
                className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-40 ${
                  gait === g.id
                    ? "border-accent bg-accent/15 text-accent"
                    : "border-border bg-surface-2 text-ink hover:bg-accent/10"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-muted">步态切换：行走 / 小跑</p>
        </div>
      </div>

      {/* 速度滑条 */}
      <div className="mt-4">
        <div className="mb-1 flex justify-between text-xs text-ink-muted">
          <span>速度</span>
          <span className="num">{speedLevel}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={speedLevel}
          disabled={!robotOnline}
          onChange={(e) => setSpeedLevel(Number(e.target.value))}
          className="w-full accent-[var(--color-accent)] disabled:opacity-40"
        />
      </div>

      <p className="mt-3 border-t border-border/60 pt-2 text-xs text-ink-muted">
        WASD / 方向键 移动 · Q / E 转向 · X 急停 · 按住按钮持续移动，松开停止
      </p>

      {/* 离线灰罩 */}
      {!robotOnline && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-bg/70 backdrop-blur-[1px]">
          <p className="rounded border border-border bg-surface px-3 py-1.5 text-sm text-ink-muted">
            机器人离线，控制已禁用
          </p>
        </div>
      )}
    </section>
  );
}
