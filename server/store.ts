/**
 * 中枢内存状态（唯一权威存储）。
 * Next.js API 不持有状态，全部通过 /internal/* 端点读写这里。
 */
import { EventEmitter } from "node:events";
import type { WebSocket } from "ws";
import type {
  AlarmRecord,
  AlarmResult,
  CommandEvent,
  DetectionData,
  DetectionRecord,
  LogEntry,
  SensorData,
  SensorRecord,
  StreamInfo,
} from "../types";

const SENSOR_HISTORY_MAX = 500;
const COMMAND_HISTORY_MAX = 200;
const LOG_HISTORY_MAX = 200;
/** 传感器广播限流：最多 10Hz，且总是广播最新值 */
const SNAPSHOT_THROTTLE_MS = 100;
/** 检测广播限流：同上（与传感器节流各自独立） */
const DETECTION_THROTTLE_MS = 100;

/** 中枢事件总线：snapshot / detection / commandEvent / log / stream */
export const hubEvents = new EventEmitter();
hubEvents.setMaxListeners(0);

export const state = {
  sensor: null as SensorRecord | null,
  sensorHistory: [] as SensorRecord[],
  detection: null as DetectionRecord | null,
  alarm: null as AlarmRecord | null,
  commands: new Map<string, CommandEvent>(),
  commandOrder: [] as string[], // 新的在前
  robot: {
    online: false,
    robotId: null as string | null,
    connectedAt: null as number | null,
    lastHeartbeatAt: null as number | null,
    lastHeartbeatInfo: null as { state?: string; battery?: number } | null,
  },
  robotWs: null as WebSocket | null,
  stream: null as StreamInfo | null,
  logs: [] as LogEntry[],
};

let snapshotTimer: NodeJS.Timeout | null = null;
let detectionTimer: NodeJS.Timeout | null = null;

export function recordSensor(data: SensorData, receivedAt: number) {
  const record: SensorRecord = { data, receivedAt };
  state.sensor = record;
  state.sensorHistory.push(record);
  if (state.sensorHistory.length > SENSOR_HISTORY_MAX) {
    state.sensorHistory.splice(0, state.sensorHistory.length - SENSOR_HISTORY_MAX);
  }
  if (!snapshotTimer) {
    snapshotTimer = setTimeout(() => {
      snapshotTimer = null;
      if (state.sensor) hubEvents.emit("snapshot", state.sensor);
    }, SNAPSHOT_THROTTLE_MS);
  }
}

export function recordDetection(data: DetectionData, receivedAt: number) {
  const record: DetectionRecord = { data, receivedAt };
  state.detection = record; // 总是存最新
  if (!detectionTimer) {
    detectionTimer = setTimeout(() => {
      detectionTimer = null;
      if (state.detection) hubEvents.emit("detection", state.detection);
    }, DETECTION_THROTTLE_MS);
  }
}

/**
 * 记录告警（豆包分析结果）。告警是离散事件：不节流、不合并，收到即广播
 * （与 detection 的 100ms 节流刻意不同——节流会合并丢弃中间的告警）。
 */
export function recordAlarm(result: AlarmResult, receivedAt: number) {
  const record: AlarmRecord = { result, receivedAt };
  state.alarm = record; // 总是存最新（welcome 下发做重连自愈）
  hubEvents.emit("alarm", record);
}

export function recordCommandEvent(event: CommandEvent) {
  state.commands.set(event.commandId, event);
  state.commandOrder = [
    event.commandId,
    ...state.commandOrder.filter((id) => id !== event.commandId),
  ];
  if (state.commandOrder.length > COMMAND_HISTORY_MAX) {
    const removed = state.commandOrder.splice(COMMAND_HISTORY_MAX);
    for (const id of removed) state.commands.delete(id);
  }
  hubEvents.emit("commandEvent", event);
}

/** 命令历史，新 → 旧 */
export function commandList(): CommandEvent[] {
  return state.commandOrder
    .map((id) => state.commands.get(id))
    .filter((ev): ev is CommandEvent => ev !== undefined);
}

export function pushLog(entry: Omit<LogEntry, "timestamp"> & { timestamp?: number }) {
  const full: LogEntry = { timestamp: Date.now(), ...entry };
  state.logs.push(full);
  if (state.logs.length > LOG_HISTORY_MAX) {
    state.logs.splice(0, state.logs.length - LOG_HISTORY_MAX);
  }
  hubEvents.emit("log", full);
}

export function setStream(stream: StreamInfo) {
  state.stream = stream;
  hubEvents.emit("stream", stream);
}

export function clearSnapshotTimer() {
  if (snapshotTimer) {
    clearTimeout(snapshotTimer);
    snapshotTimer = null;
  }
  if (detectionTimer) {
    clearTimeout(detectionTimer);
    detectionTimer = null;
  }
}
