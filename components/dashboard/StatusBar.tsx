"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { formatAgo, formatTime } from "@/lib/format";

const WS_INFO: Record<string, [string, string]> = {
  connecting: ["led-warn", "服务器WS连接中"],
  open: ["led-ok", "服务器WS已连接"],
  closed: ["led-critical", "服务器WS已断开"],
};

const STREAM_INFO: Record<string, [string, string]> = {
  up: ["led-ok", "视频流在线"],
  down: ["led-muted", "视频流无源"],
  restarting: ["led-warn", "视频流切换中"],
  unknown: ["led-muted", "视频流未知"],
};

function StatusItem({ led, label, sub }: { led: string; label: string; sub?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={`led ${led}`} />
      <span className="text-ink">{label}</span>
      {sub !== undefined && <span className="num text-xs text-ink-muted">{sub}</span>}
    </div>
  );
}

export function StatusBar({
  robotOnline,
  robotId,
  lastHeartbeatAt,
  lastSensorAt,
  wsStatus,
  streamState,
  streamMode,
}: {
  robotOnline: boolean;
  robotId: string | null;
  lastHeartbeatAt: number | null;
  lastSensorAt: number | null;
  wsStatus: "connecting" | "open" | "closed";
  streamState: string | null | undefined;
  streamMode: "publish" | "pull" | null | undefined;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const wsInfo = WS_INFO[wsStatus] ?? WS_INFO.closed;
  const streamInfo = STREAM_INFO[streamState ?? "unknown"] ?? STREAM_INFO.unknown;

  return (
    <header className="panel bg-surface border border-border rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
      <div className="flex items-center gap-2">
        <h1 className="text-lg font-semibold tracking-wide">GO2 控制台</h1>
        <span className="num border border-border rounded px-1.5 py-0.5 text-xs text-ink-muted">
          {robotId ?? "未连接"}
        </span>
      </div>
      <StatusItem
        led={robotOnline ? "led-ok" : "led-critical"}
        label={robotOnline ? "机器狗控制在线" : "机器狗控制离线"}
        sub={`心跳 ${formatAgo(lastHeartbeatAt, now)}`}
      />
      <StatusItem led={wsInfo[0]} label={wsInfo[1]} />
      <StatusItem
        led={streamInfo[0]}
        label={streamInfo[1]}
        sub={streamMode === "publish" ? "推流" : streamMode === "pull" ? "拉流" : undefined}
      />
      <StatusItem
        led={lastSensorAt !== null ? "led-ok" : "led-muted"}
        label="传感器数据"
        sub={formatAgo(lastSensorAt, now)}
      />
      <div className="ml-auto flex items-center gap-4">
        <Link
          href="/docs"
          className="text-xs text-ink-muted hover:text-accent transition-colors"
          title="OpenAPI / Swagger UI 接口文档"
        >
          API 文档
        </Link>
        <div className="num text-lg text-ink">{formatTime(now)}</div>
      </div>
    </header>
  );
}
