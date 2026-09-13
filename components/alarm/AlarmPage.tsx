"use client";
/**
 * 报警页组合根：
 *   状态条 —— BOX 检测端（推流 + 检测元数据新鲜度）/ 豆包智能体在线状态
 *   第一行 —— 左：BOX 端标注实时视频（RTSP 推流 → MediaMTX → WHEP）；右：告警抓帧图片
 *   第二行 —— 豆包告警 JSON 的 CSS 美化展示
 */
import { useCallback, useEffect, useState } from "react";
import type { AlarmResult } from "@/types";
import { usePolling } from "@/hooks/usePolling";
import { useDashboardSocket } from "@/hooks/useDashboardSocket";
import { AlarmVideo } from "./AlarmVideo";
import { AlarmResultPanel } from "./AlarmResultPanel";
import { DetectionDataPanel } from "./DetectionDataPanel";

const POLL_REFRESH_MS = 3000; // 豆包最新分析轮询间隔
const SNAPSHOT_REFRESH_MS = 10000; // 抓帧画面窗口刷新间隔（与检测端抓帧节流一致）
const DETECTION_STALE_MS = 3000; // 检测元数据超过该时长视为检测端离线

export function AlarmPage() {
  // 豆包最新告警分析（404 = 暂无数据，返回 null 不算错误）
  const fetchLatest = useCallback(async (): Promise<AlarmResult | null> => {
    const res = await fetch("/api/alarm/latest", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as AlarmResult;
  }, []);
  const { data: latest, error: latestError, updatedAt: latestAt } = usePolling(fetchLatest, POLL_REFRESH_MS);

  // BOX 检测端状态：中枢 WS 推送的检测元数据（时间戳/坐标/置信度，与标注流同帧同步）
  const dashboard = useDashboardSocket();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const detection = dashboard.detection;
  const detectionFresh =
    detection !== null && now - detection.receivedAt < DETECTION_STALE_MS;

  // 抓帧窗口：每 10s 更新一次 cache-buster（与检测端抓帧节流一致）
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), SNAPSHOT_REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [tick]);

  const hubOnline = dashboard.wsStatus === "open";
  const doubaoOnline = latestAt !== null; // 能读到分析文件即视为智能体已产出过结果

  return (
    <div className="mx-auto w-full space-y-4 p-4">
      {/* 状态条 */}
      <header className="panel bg-surface border border-border rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold tracking-wide">报警监控</h1>
          <span className="text-xs text-ink-muted">BOX 端识别 + 豆包多模态告警</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span
            className={`led ${!hubOnline ? "led-critical" : detectionFresh ? "led-ok" : "led-warn"}`}
          />
          <span className="text-ink">
            {!hubOnline
              ? "与中枢断开"
              : detectionFresh
                ? "检测端在线"
                : "检测端离线/未上报"}
          </span>
          {detection && detectionFresh && (
            <span className="num text-xs text-ink-muted">
              置信度 {detection.data.max_conf.toFixed(2)} · 检测框 {detection.data.boxes.length}
              {detection.data.width > 0 && ` · ${detection.data.width}×${detection.data.height}`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className={`led ${doubaoOnline ? "led-ok" : "led-muted"}`} />
          <span className="text-ink">{doubaoOnline ? "智能体分析已产出" : "等待智能体分析"}</span>
          {latest?.analyzed_at && <span className="num text-xs text-ink-muted">{latest.analyzed_at}</span>}
        </div>
      </header>

      {/* 第一行：标注视频 + 告警截图 */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <AlarmVideo detection={detection} wsOnline={hubOnline} />

        <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-muted tracking-wide">告警抓帧画面</h2>
            <span className="text-xs text-ink-muted">置信度持续超过阈值时每 10 秒更新</span>
          </header>
          <div className="relative w-full aspect-video overflow-hidden rounded-md border border-border bg-black">
            {!imgFailed ? (
              // eslint-disable-next-line @next/next/no-img-element -- 轮询刷新截图需 cache-buster，next/image 不适用
              <img
                src={`/api/alarm/image?t=${tick}`}
                alt="告警抓帧"
                className="h-full w-full object-contain"
                onLoad={() => setImgFailed(false)}
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-bg/85 text-center">
                <span className="led led-muted" />
                <p className="text-sm font-medium text-ink">暂无告警截图</p>
                <p className="text-xs text-ink-muted">当检测端置信度超过阈值时自动抓帧上传</p>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>当前图片：{latest?.image ?? "—"}</span>
            {latest?.created_at && <span className="num">拍摄时间 {latest.created_at}</span>}
          </div>
        </section>
      </div>

      {/* 第二行：告警 JSON 美化展示 */}
      <AlarmResultPanel result={latest} error={latestError} />

      {/* 第三行：检测端上传数据小面板（时间戳 / 置信度 / 坐标） */}
      <DetectionDataPanel detection={detection} fresh={detectionFresh} />
    </div>
  );
}
