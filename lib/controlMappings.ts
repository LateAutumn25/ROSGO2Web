/**
 * 控制映射：方向键/键盘 → 速度命令（单一事实来源）。
 * 坐标系（宇树车体系）：vx 前进+、vy 左移+、wz 逆时针+（rad/s）。
 */
import type { ControlCommand } from "@/types";

export interface DirectionSpec {
  id: string;
  label: string;
  vx: number;
  vy: number;
  wz: number;
}

export const DIRECTIONS: DirectionSpec[] = [
  { id: "forward", label: "前进", vx: 1, vy: 0, wz: 0 },
  { id: "back", label: "后退", vx: -1, vy: 0, wz: 0 },
  { id: "left", label: "左移", vx: 0, vy: 1, wz: 0 },
  { id: "right", label: "右移", vx: 0, vy: -1, wz: 0 },
  { id: "turnLeft", label: "左转", vx: 0, vy: 0, wz: 1 },
  { id: "turnRight", label: "右转", vx: 0, vy: 0, wz: -1 },
];

export const KEY_TO_DIRECTION: Record<string, string> = {
  w: "forward",
  arrowup: "forward",
  s: "back",
  arrowdown: "back",
  a: "left",
  arrowleft: "left",
  d: "right",
  arrowright: "right",
  q: "turnLeft",
  e: "turnRight",
};

/** 急停快捷键 */
export const STOP_KEY = "x";

const r2 = (v: number) => Math.round(v * 100) / 100;

/** 构造持续移动命令（duration=0 表示持续执行，直到下一条 move/stop/estop） */
export function buildMove(d: DirectionSpec, maxLin: number, maxAng: number): ControlCommand {
  return {
    type: "move",
    params: {
      vx: r2(d.vx * maxLin),
      vy: r2(d.vy * maxLin),
      wz: r2(d.wz * maxAng),
      duration: 0,
    },
  };
}

/** 速度滑条 0-100 → 线速度 0.3-2.5 m/s（Go2 上限约 3.7 m/s，保守取值） */
export function speedToMaxLin(speedLevel: number): number {
  return 0.3 + (speedLevel / 100) * 2.2;
}

/** 角速度上限：maxLin / 2.5（单位 rad/s） */
export function speedToMaxAng(maxLin: number): number {
  return maxLin / 2.5;
}
