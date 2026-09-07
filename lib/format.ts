/** 展示格式化与中文标签映射（前端专用） */
import type { ControlCommand } from "@/types";

const pad = (n: number, l = 2) => String(n).padStart(l, "0");

/** HH:mm:ss.SSS */
export function formatClock(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/** HH:mm:ss */
export function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** "12 秒前" / "--" */
export function formatAgo(ts: number | null, now = Date.now()): string {
  if (ts === null || ts === undefined) return "--";
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 60) return `${s} 秒前`;
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  return `${Math.floor(s / 3600)} 小时前`;
}

/** 数字 → 固定小数位字符串，空值显示 "--" */
export function fmt(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "--";
  return v.toFixed(digits);
}

export const ROBOT_STATE_LABELS: Record<string, string> = {
  idle: "待机",
  standing: "站立",
  sitting: "趴下",
  walking: "行走",
  trotting: "小跑",
  error: "故障",
  estop: "急停",
};

export const BATTERY_STATUS_LABELS: Record<string, string> = {
  charging: "充电中",
  discharging: "放电中",
  idle: "空闲",
  fault: "故障",
};

export const COMMAND_STATUS_LABELS: Record<string, string> = {
  queued: "已排队",
  sent: "已发送",
  accepted: "已接受",
  rejected: "已拒绝",
  started: "已开始",
  completed: "完成",
  failed: "失败",
  timeout: "超时",
  dropped: "已丢弃",
};

export const MODE_LABELS: Record<string, string> = {
  walk: "行走",
  trot: "小跑",
  run: "奔跑",
  stand: "站立",
  stair: "爬楼梯",
};

const MOTOR_NAMES: Record<string, string> = {
  FR_0: "右前髋", FR_1: "右前大腿", FR_2: "右前小腿",
  FL_0: "左前髋", FL_1: "左前大腿", FL_2: "左前小腿",
  RR_0: "右后髋", RR_1: "右后大腿", RR_2: "右后小腿",
  RL_0: "左后髋", RL_1: "左后大腿", RL_2: "左后小腿",
};

export function motorName(motor: { id: string; name?: string }): string {
  return motor.name ?? MOTOR_NAMES[motor.id] ?? motor.id;
}

/** 命令 → 中文描述（如 "前进 0.50 m/s · 2.0s"） */
export function commandLabel(cmd: ControlCommand): string {
  switch (cmd.type) {
    case "move": {
      const { vx, vy, wz, duration } = cmd.params;
      const parts: string[] = [];
      if (Math.abs(vx) >= Math.abs(vy) && Math.abs(vx) >= Math.abs(wz)) {
        if (vx > 0.001) parts.push(`前进 ${vx.toFixed(2)} m/s`);
        else if (vx < -0.001) parts.push(`后退 ${(-vx).toFixed(2)} m/s`);
        else parts.push("原地停止");
      } else if (Math.abs(vy) >= Math.abs(wz)) {
        parts.push(vy > 0 ? `左移 ${vy.toFixed(2)} m/s` : `右移 ${(-vy).toFixed(2)} m/s`);
      } else {
        parts.push(wz > 0 ? `左转 ${wz.toFixed(2)} rad/s` : `右转 ${(-wz).toFixed(2)} rad/s`);
      }
      if (duration > 0) parts.push(`${duration.toFixed(1)}s`);
      return parts.join(" · ");
    }
    case "stop":
      return "停止";
    case "stand":
      return "站立";
    case "sit":
      return "趴下";
    case "estop":
      return "急停";
    case "mode":
      return `模式切换: ${MODE_LABELS[cmd.params.mode] ?? cmd.params.mode}${
        cmd.params.speedLevel ? ` (${cmd.params.speedLevel} 档)` : ""
      }`;
  }
}
