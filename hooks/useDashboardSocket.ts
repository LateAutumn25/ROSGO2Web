"use client";
/**
 * 看板 WS 客户端：连接 /ws/dashboard，自动重连（指数退避 + 抖动）。
 * welcome 消息会一次性下发全量状态，因此重连后状态可自愈。
 * Dashboard / 报警页各持有本 hook 的一个实例，状态向下传递（无组件内独立连接）。
 */
import { useEffect, useState } from "react";
import type {
  AlarmRecord,
  CommandEvent,
  DashboardMsg,
  DetectionRecord,
  LogEntry,
  SensorRecord,
  StreamInfo,
} from "@/types";

export interface DashboardState {
  wsStatus: "connecting" | "open" | "closed";
  robotOnline: boolean;
  robotId: string | null;
  lastHeartbeatAt: number | null;
  lastSensorAt: number | null;
  sensor: SensorRecord | null;
  detection: DetectionRecord | null;
  alarm: AlarmRecord | null;
  commands: CommandEvent[];
  stream: StreamInfo | null;
  logs: LogEntry[];
}

const initialState: DashboardState = {
  wsStatus: "connecting",
  robotOnline: false,
  robotId: null,
  lastHeartbeatAt: null,
  lastSensorAt: null,
  sensor: null,
  detection: null,
  alarm: null,
  commands: [],
  stream: null,
  logs: [],
};

function reduce(s: DashboardState, msg: DashboardMsg): DashboardState {
  switch (msg.type) {
    case "welcome":
      return {
        ...s,
        robotOnline: msg.robotOnline,
        robotId: msg.robotId,
        lastHeartbeatAt: msg.lastHeartbeatAt,
        lastSensorAt: msg.lastSensorAt,
        stream: msg.stream,
        detection: msg.detection ?? null,
        // ?? null 兼容老中枢（未升级时不下发 alarm 字段）
        alarm: msg.alarm ?? null,
        commands: msg.commands,
        logs: msg.logs.slice(-200),
      };
    case "snapshot":
      return {
        ...s,
        sensor: { data: msg.data, receivedAt: msg.receivedAt },
        lastSensorAt: msg.receivedAt,
      };
    case "detection":
      return {
        ...s,
        detection: { data: msg.data, receivedAt: msg.receivedAt },
      };
    case "alarm":
      return {
        ...s,
        alarm: { result: msg.result, receivedAt: msg.receivedAt },
      };
    case "robotStatus":
      return {
        ...s,
        robotOnline: msg.robotOnline,
        robotId: msg.robotId,
        lastHeartbeatAt: msg.lastHeartbeatAt,
      };
    case "commandEvent": {
      const commands = [
        msg.event,
        ...s.commands.filter((c) => c.commandId !== msg.event.commandId),
      ].slice(0, 200);
      return { ...s, commands };
    }
    case "log":
      return { ...s, logs: [...s.logs, msg].slice(-200) };
    case "stream":
      return { ...s, stream: msg.stream };
    default: {
      // 运行时兜底：老中枢广播未知消息类型时保持原状态不崩；
      // never 断言保留 TS 穷尽性检查（DashboardMsg 新增成员时此处编译报错）。
      const _exhaustive: never = msg;
      void _exhaustive;
      return s;
    }
  }
}

export function useDashboardSocket(): DashboardState {
  const [state, setState] = useState<DashboardState>(initialState);

  useEffect(() => {
    let disposed = false;
    let ws: WebSocket | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const url = `${process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:3001"}/ws/dashboard`;

    const connect = () => {
      if (disposed) return;
      setState((s) => ({ ...s, wsStatus: "connecting" }));
      ws = new WebSocket(url);
      ws.onopen = () => {
        retry = 0;
        setState((s) => ({ ...s, wsStatus: "open" }));
      };
      ws.onmessage = (ev) => {
        let msg: DashboardMsg;
        try {
          msg = JSON.parse(ev.data as string) as DashboardMsg;
        } catch {
          return;
        }
        setState((s) => reduce(s, msg));
      };
      ws.onclose = () => {
        if (disposed) return;
        setState((s) => ({ ...s, wsStatus: "closed" }));
        const delays = [1000, 2000, 4000, 8000, 10000];
        const delay = delays[Math.min(retry, delays.length - 1)] + Math.random() * 1000;
        retry += 1;
        timer = setTimeout(connect, delay);
      };
      ws.onerror = () => {
        try {
          ws?.close();
        } catch {
          /* onclose 会处理重连 */
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        /* 忽略 */
      }
    };
  }, []);

  return state;
}
