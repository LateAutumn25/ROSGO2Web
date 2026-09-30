/**
 * WS 协议常量与消息构造器。
 * 机器人端对接请以 README「机器人端对接文档」为准，本文件是实现的同一份协议。
 */
import { WebSocket } from "ws";
import type {
  AlarmRecord,
  CommandEvent,
  ControlCommand,
  DashboardWelcomeMsg,
  DetectionRecord,
  LogEntry,
  RobotCommandMsg,
  RobotWelcomeMsg,
  SensorRecord,
  StreamInfo,
} from "../types";

export const PROTOCOL_VERSION = 1;

export function sendJson(ws: WebSocket, obj: unknown): boolean {
  if (ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(obj));
  return true;
}

/** 机器人连接成功即下发 */
export function buildRobotWelcome(serverTime: number): RobotWelcomeMsg {
  return { type: "welcome", protocolVersion: PROTOCOL_VERSION, serverTime };
}

/** 推送给机器人的控制命令 */
export function buildRobotCommand(
  commandId: string,
  timestamp: number,
  command: ControlCommand
): RobotCommandMsg {
  return { type: "command", commandId, timestamp, command };
}

/** 看板连接建立时一次性下发全量状态（重连自愈） */
export function buildDashboardWelcome(p: {
  robotOnline: boolean;
  robotId: string | null;
  lastHeartbeatAt: number | null;
  lastSensorAt: number | null;
  stream: StreamInfo | null;
  detection: DetectionRecord | null;
  alarm: AlarmRecord | null;
  commands: CommandEvent[];
  logs: LogEntry[];
}): DashboardWelcomeMsg {
  return { type: "welcome", protocolVersion: PROTOCOL_VERSION, ...p };
}

export function buildSnapshotMsg(record: SensorRecord) {
  return { type: "snapshot" as const, data: record.data, receivedAt: record.receivedAt };
}

export function buildDetectionMsg(record: DetectionRecord) {
  return { type: "detection" as const, data: record.data, receivedAt: record.receivedAt };
}

export function buildAlarmMsg(record: AlarmRecord) {
  return { type: "alarm" as const, result: record.result, receivedAt: record.receivedAt };
}

export function buildRobotStatusMsg(p: {
  robotOnline: boolean;
  robotId: string | null;
  lastHeartbeatAt: number | null;
  reason: "connected" | "heartbeat_timeout" | "disconnected";
}) {
  return { type: "robotStatus" as const, ...p };
}

export function buildCommandEventMsg(event: CommandEvent) {
  return { type: "commandEvent" as const, event };
}

export function buildLogMsg(entry: LogEntry) {
  return { type: "log" as const, ...entry };
}

export function buildStreamMsg(stream: StreamInfo) {
  return { type: "stream" as const, stream };
}
