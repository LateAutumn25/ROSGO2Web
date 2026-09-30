/**
 * 共享类型定义 —— Next.js 前端/API 与 WS 中枢共同使用。
 * 传感器与命令的 zod schema 见 ./schemas.ts（同时是机器人端对接文档的依据）。
 */
import type { AlarmResult, ControlCommand, DetectionData, SensorData } from "./schemas";

export * from "./schemas";

// ─── 命令事件（服务器侧生命周期记录）───────────────────────────────

export interface CommandEvent {
  commandId: string; // UUID v4，由 Next.js 生成
  timestamp: number; // 创建时间（服务器 ms）
  sentAt?: number; // 推送给机器人的时间（服务器 ms）
  command: ControlCommand;
  status:
    | "queued"
    | "sent"
    | "accepted"
    | "rejected"
    | "started"
    | "completed"
    | "failed"
    | "timeout"
    | "dropped";
  detail?: string;
}

// ─── 传感器记录 ────────────────────────────────────────────────────

export interface SensorRecord {
  data: SensorData;
  receivedAt: number; // 服务器收到时间 ms
}

// ─── 检测记录（BOX 端推理，POST /api/detection 上报）─────────────────

export interface DetectionRecord {
  data: DetectionData;
  receivedAt: number; // 服务器收到时间 ms
}

// ─── 告警记录（豆包分析结果，POST /api/alarm/ingest 上报 → 广播弹窗）──

export interface AlarmRecord {
  result: AlarmResult;
  receivedAt: number; // 服务器收到时间 ms（弹窗新鲜度判定用）
}

// ─── 日志 ──────────────────────────────────────────────────────────

export interface LogEntry {
  source: "robot" | "server";
  level: "info" | "warn" | "error";
  message: string;
  timestamp: number;
}

// ─── 视频流信息 ────────────────────────────────────────────────────

export type StreamMode = "publish" | "pull";

export interface StreamInfo {
  path: string; // MediaMTX 路径名，如 robot/cam
  mode: StreamMode; // publish=机器人推流到该路径；pull=MediaMTX 按需拉上游 RTSP
  sourceUrl: string; // pull 时=当前拉流源；publish 时=记忆的上次拉流地址（用于预填）
  state: "up" | "down" | "restarting" | "unknown";
  checkedAt?: number | null;
  whepUrl: string; // 浏览器 WHEP 订阅地址
  whipUrl: string; // WHIP 发布地址
}

// ─── /ws/dashboard 消息（服务器 → 浏览器）──────────────────────────

export interface DashboardWelcomeMsg {
  type: "welcome";
  protocolVersion: number;
  robotOnline: boolean;
  robotId: string | null;
  lastHeartbeatAt: number | null;
  lastSensorAt: number | null;
  stream: StreamInfo | null;
  detection: DetectionRecord | null; // 最新 BOX 检测（WS 重连自愈）
  alarm: AlarmRecord | null; // 最新告警（含 receivedAt，前端按新鲜度决定是否弹窗补报）
  commands: CommandEvent[]; // 新 → 旧
  logs: LogEntry[];
}

export interface SnapshotMsg {
  type: "snapshot";
  data: SensorData;
  receivedAt: number;
}

export interface DetectionMsg {
  type: "detection";
  data: DetectionData;
  receivedAt: number;
}

export interface AlarmMsg {
  type: "alarm";
  result: AlarmResult;
  receivedAt: number;
}

export interface RobotStatusMsg {
  type: "robotStatus";
  robotOnline: boolean;
  robotId: string | null;
  lastHeartbeatAt: number | null;
  reason: "connected" | "heartbeat_timeout" | "disconnected";
}

export interface CommandEventMsg {
  type: "commandEvent";
  event: CommandEvent;
}

export interface LogMsg {
  type: "log";
  source: "robot" | "server";
  level: "info" | "warn" | "error";
  message: string;
  timestamp: number;
}

export interface StreamMsg {
  type: "stream";
  stream: StreamInfo;
}

export type DashboardMsg =
  | DashboardWelcomeMsg
  | SnapshotMsg
  | DetectionMsg
  | AlarmMsg
  | RobotStatusMsg
  | CommandEventMsg
  | LogMsg
  | StreamMsg;

// ─── /ws/robot 消息（服务器 → 机器人）──────────────────────────────

export interface RobotWelcomeMsg {
  type: "welcome";
  protocolVersion: number;
  serverTime: number;
}

export interface RobotCommandMsg {
  type: "command";
  commandId: string;
  timestamp: number;
  command: ControlCommand;
}

export type RobotServerMsg = RobotWelcomeMsg | RobotCommandMsg;
