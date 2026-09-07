"use client";
/**
 * 报警页组合根：
 *   状态条 —— yolo 识别服务 / 豆包智能体在线状态
 *   第一行 —— 左：YOLOv8 标注实时视频（MJPEG）；右：置信度 > 阈值抓取的视频帧图片
 *   第二行 —— 豆包告警 JSON 的 CSS 美化展示
 */
import { useCallback, useEffect, useState } from "react";
import type { AlarmResult } from "@/types";
import { usePolling } from "@/hooks/usePolling";
import { AlarmVideo, type YoloStatus } from "./AlarmVideo";
import { AlarmResultPanel } from "./AlarmResultPanel";

const STATUS_URL = process.env.NEXT_PUBLIC_YOLO_STATUS_URL ?? "http://localhost:8000/yolo/status";
const POLL_REFRESH_MS = 3000; // 状态 / 最新分析轮询间隔
const SNAPSHOT_REFRESH_MS = 10000; // 抓帧画面窗口刷新间隔（与 yolo 截图节流 10s 一致）

export function AlarmPage() {
  // 豆包最新告警分析（404 = 暂无数据，返回 null 不算错误）
  const fetchLatest = useCallback(async (): Promise<AlarmResult | null> => {
    const res = await fetch("/api/alarm/latest", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as AlarmResult;
  }, []);
  const { data: latest, error: latestError, updatedAt: latestAt } = usePolling(fetchLatest, POLL_REFRESH_MS);

  // yolo 服务心跳（断流检测 + 运行指标）
  const fetchStatus = useCallback(async (): Promise<YoloStatus | null> => {
    const res = await fetch(STATUS_URL, { cache: "no-store", signal: AbortSignal.timeout(2000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as YoloStatus;
  }, []);
  const { data: yoloStatus, error: yoloStatusError } = usePolling(fetchStatus, POLL_REFRESH_MS);

  // 抓帧窗口：每 10s 更新一次 cache-buster（与 yolo 截图节流一致）
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), SNAPSHOT_REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [tick]);

  const yoloOnline = yoloStatus !== null && yoloStatus.source_connected && yoloStatusError === null;
  const doubaoOnline = latestAt !== null; // 能读到分析文件即视为智能体已产出过结果

  return (
    <div className="mx-auto w-full space-y-4 p-4">
      {/* 状态条 */}
      <header className="panel bg-surface border border-border rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold tracking-wide">报警监控</h1>
          <span className="text-xs text-ink-muted">YOLOv8 识别 + 豆包多模态告警</span>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className={`led ${yoloOnline ? "led-ok" : "led-critical"}`} />
          <span className="text-ink">{yoloOnline ? "识别服务在线" : "识别服务离线"}</span>
          {yoloStatus && (
            <span className="num text-xs text-ink-muted">
              置信度 {yoloStatus.max_conf.toFixed(2)} · 检测框 {yoloStatus.box_count}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className={`led ${doubaoOnline ? "led-ok" : "led-muted"}`} />
          <span className="text-ink">{doubaoOnline ? "智能体分析已产出" : "等待智能体分析"}</span>
          {latest?.analyzed_at && <span className="num text-xs text-ink-muted">{latest.analyzed_at}</span>}
        </div>
        {yoloStatusError && <span className="text-xs text-critical">yolo 服务不可达：{yoloStatusError}</span>}
      </header>

      {/* 第一行：标注视频 + 告警截图 */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <AlarmVideo status={yoloStatus} offline={!yoloOnline} />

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
                <p className="text-xs text-ink-muted">当 YOLO 置信度超过阈值时自动抓帧</p>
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
    </div>
  );
}
