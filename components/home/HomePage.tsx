"use client";
/**
 * 首页（3000 端口根路径）：ROSGO2 智能巡检平台总览。
 *   1. 顶部四个统计框（全部设备 / 全部地图 / 在线设备 / 作业中，信息展示 + 超链接）
 *   2. 告警面板（原报警页功能：标注视频 + 抓帧 + 豆包分析，告警记录存入数据中心）
 *   3. 设备列表 / 地图列表（「+ 新增」录入，数据来源数据库，当前内存仓储）
 *   4. 在线设备 / 作业中设备（心跳 + RTSP 推流判定，无则自动为空）
 */
import { useDashboardSocket } from "@/hooks/useDashboardSocket";
import { useDevices } from "@/hooks/useDevices";
import { useMaps } from "@/hooks/useMaps";
import { StatCard } from "./StatCard";
import { AlarmPanel } from "./AlarmPanel";
import { DeviceListPanel } from "./DeviceListPanel";
import { MapListPanel } from "./MapListPanel";
import { OnlineDevicesPanel, type OnlineEntry } from "./OnlineDevicesPanel";

function icon(path: React.ReactNode) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-4">{path}</svg>;
}

export function HomePage() {
  const state = useDashboardSocket();
  const { items: devices, refresh: refreshDevices } = useDevices();
  const { items: maps, refresh: refreshMaps } = useMaps();

  // 在线：心跳正常（robotId 与设备编号匹配；未登记也有心跳 → 显示 robotId 本身）
  const online: OnlineEntry[] = [];
  if (state.robotOnline && state.robotId) {
    const matched = devices.find((d) => d.code === state.robotId);
    online.push({
      label: matched ? matched.name : state.robotId,
      sublabel: matched ? `${matched.code} · ${matched.ip}` : "设备库中未登记此编号",
      registered: !!matched,
    });
  }
  // 作业中：在线 + RTSP 推流正常（推流模式下 MediaMTX 检测到 publisher）
  const rtspUp = state.stream?.mode === "publish" && state.stream?.state === "up";
  const working = rtspUp ? online : [];

  return (
    <div className="mx-auto w-full space-y-4 p-4">
      {/* 1. 统计框（信息展示 + 超链接） */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard
          label="全部设备"
          value={devices.length}
          href="/devices"
          icon={icon(
            <>
              <rect x="8" y="10" width="8" height="8" rx="1.5" />
              <path d="M10 10V8.5A2.5 2.5 0 0 1 12.5 6h0A2.5 2.5 0 0 1 15 8.5V10" />
              <path d="M9 18h6" />
            </>
          )}
        />
        <StatCard
          label="全部地图"
          value={maps.length}
          href="/maps"
          icon={icon(
            <>
              <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z" />
              <path d="M9 3v15M15 6v15" />
            </>
          )}
        />
        <StatCard
          label="在线设备"
          value={online.length}
          href="/devices"
          icon={icon(
            <>
              <path d="M12 3a5 5 0 0 1 5 5v3a5 5 0 0 0 4 4.9V16a7 7 0 0 1-14 0v-.1A5 5 0 0 0 11 11V8a5 5 0 0 1 1-5Z" />
              <path d="M4 11a8 8 0 0 1 16 0" />
            </>
          )}
        />
        <StatCard
          label="作业中"
          value={working.length}
          href="/control"
          icon={icon(
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 3" strokeLinecap="round" />
            </>
          )}
        />
      </div>

      {/* 2. 告警面板（原报警页功能移植） */}
      <AlarmPanel detection={state.detection} wsOnline={state.wsStatus === "open"} />

      {/* 3. 设备列表 / 地图列表（「+ 新增」录入数据库） */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <DeviceListPanel devices={devices} maps={maps} onSaved={refreshDevices} />
        <MapListPanel maps={maps} onImported={refreshMaps} />
      </div>

      {/* 4. 在线设备 / 作业中设备（心跳 + RTSP 判定） */}
      <OnlineDevicesPanel online={online} working={working} />
    </div>
  );
}
