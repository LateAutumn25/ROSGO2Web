"use client";
/**
 * 看板组合根：WS 状态 → 视频（左 7 列）+ 控制（右 5 列）+ 遥测（左 7 列）+ 命令日志（右 5 列）。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ControlCommand } from "@/types";
import { useDashboardSocket } from "@/hooks/useDashboardSocket";
import { StatusBar } from "./StatusBar";
import { VideoPanel } from "./VideoPanel";
import { ControlPad } from "./ControlPad";
import { TelemetryPanel } from "./TelemetryPanel";
import { CommandLog } from "./CommandLog";

export default function Dashboard() {
  const state = useDashboardSocket();
  const [toast, setToast] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const showToast = useCallback((kind: "error" | "info", text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const onCommand = useCallback(
    async (cmd: ControlCommand) => {
      try {
        const res = await fetch("/api/control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cmd),
        });
        const data: unknown = await res.json();
        if (!res.ok) {
          const msg =
            typeof data === "object" && data !== null && "message" in data
              ? String((data as { message: unknown }).message)
              : "命令发送失败";
          showToast("error", msg);
        }
      } catch {
        showToast("error", "命令发送失败（网络错误）");
      }
    },
    [showToast],
  );

  const onSourceChange = useCallback(async (url: string) => {
    try {
      const res = await fetch("/api/stream/source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "pull", sourceUrl: url }),
      });
      const data: unknown = await res.json();
      const msg =
        typeof data === "object" && data !== null && "message" in data
          ? String((data as { message: unknown }).message)
          : undefined;
      if (res.ok) return { ok: true as const, message: msg ?? "信号源已更新" };
      return { ok: false as const, message: msg ?? "更新失败" };
    } catch {
      return { ok: false as const, message: "网络错误，请稍后重试" };
    }
  }, []);

  const onModeChange = useCallback(async (mode: "publish" | "pull") => {
    try {
      const res = await fetch("/api/stream/source", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data: unknown = await res.json();
      const msg =
        typeof data === "object" && data !== null && "message" in data
          ? String((data as { message: unknown }).message)
          : undefined;
      if (res.ok) return { ok: true as const, message: msg ?? "模式已切换" };
      return { ok: false as const, message: msg ?? "切换失败" };
    } catch {
      return { ok: false as const, message: "网络错误，请稍后重试" };
    }
  }, []);

  return (
    /* 侧栏（layout）已占左侧宽度，内容区自适应剩余空间 */
    <div className="mx-auto min-h-screen w-full space-y-4 p-4">
      <StatusBar
        robotOnline={state.robotOnline}
        robotId={state.robotId}
        lastHeartbeatAt={state.lastHeartbeatAt}
        lastSensorAt={state.lastSensorAt}
        wsStatus={state.wsStatus}
        streamState={state.stream?.state}
        streamMode={state.stream?.mode}
      />
      <main className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* 左列：实时视频 + 传感器数据（IMU 曲线 / 电池 / 时间戳） */}
        <div className="xl:col-span-7 space-y-4">
          <VideoPanel stream={state.stream} onSourceChange={onSourceChange} onModeChange={onModeChange} />
          <TelemetryPanel sensor={state.sensor} />
        </div>
        {/* 右列：远程遥控 + 命令日志 */}
        <div className="xl:col-span-5 space-y-4">
          <ControlPad robotOnline={state.robotOnline} onCommand={onCommand} />
          <CommandLog events={state.commands} />
        </div>
      </main>

      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg border bg-bg px-4 py-2 text-sm shadow-lg ${
            toast.kind === "error" ? "border-critical/60 text-critical" : "border-accent/60 text-accent"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
