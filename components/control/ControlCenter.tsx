"use client";
/**
 * 控制中心：原 Go2 控制台重构。
 * 中间纵列 —— 视频推流（robot/cam）→ 控制按钮 → IMU 数据 → 命令日志（最下）；
 * 右侧 —— 设备列表（数据库分类树：全部{机器狗{...},无人车{...},无人机{...}}），
 *          可隐藏，隐藏后右下角圆形小按钮唤出。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ControlCommand } from "@/types";
import { useDashboardSocket } from "@/hooks/useDashboardSocket";
import { useDevices } from "@/hooks/useDevices";
import { StatusBar } from "@/components/dashboard/StatusBar";
import { VideoPanel } from "@/components/dashboard/VideoPanel";
import { ControlPad } from "@/components/dashboard/ControlPad";
import { TelemetryPanel } from "@/components/dashboard/TelemetryPanel";
import { CommandLog } from "@/components/dashboard/CommandLog";
import { DeviceTree, buildDeviceTree } from "@/components/ui/DeviceTree";
import { EmptyState } from "@/components/ui/EmptyState";
import { SidePanel } from "@/components/ui/SidePanel";

export function ControlCenter() {
  const state = useDashboardSocket();
  const { items: devices } = useDevices();
  const [toast, setToast] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [treeHidden, setTreeHidden] = useState(false);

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

  const tree = buildDeviceTree(devices);

  return (
    <div className="flex min-h-screen">
      {/* 中间：原 Go2 控制台纵列（视频 → 控制 → IMU → 日志） */}
      <div className="mx-auto w-full max-w-4xl min-w-0 flex-1 space-y-4 p-4">
        <StatusBar
          robotOnline={state.robotOnline}
          robotId={state.robotId}
          lastHeartbeatAt={state.lastHeartbeatAt}
          lastSensorAt={state.lastSensorAt}
          wsStatus={state.wsStatus}
          streamState={state.stream?.state}
          streamMode={state.stream?.mode}
        />
        <VideoPanel stream={state.stream} onSourceChange={onSourceChange} onModeChange={onModeChange} />
        <ControlPad robotOnline={state.robotOnline} onCommand={onCommand} />
        <TelemetryPanel sensor={state.sensor} />
        <CommandLog events={state.commands} />
      </div>

      {/* 右侧：设备列表（数据库分类树，可隐藏，与地图/设备管理页共用 SidePanel 保持设计一致） */}
      <SidePanel title="设备列表" collapsed={treeHidden} onCollapseChange={setTreeHidden}>
        {devices.length === 0 ? (
          <EmptyState
            title="暂无设备"
            hint="首页「设备列表」新增设备后，按分类显示在这里（数据来源数据库）"
            className="mt-2 py-6"
          />
        ) : (
          <DeviceTree root={tree} selectedId={null} onSelect={() => {}} />
        )}
      </SidePanel>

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
