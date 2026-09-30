"use client";
/**
 * 首页告警面板（原「报警」页功能移植于此）：
 *   BOX 端标注实时视频 + 告警抓帧画面 + 豆包告警分析结果。
 * 告警记录同时存入数据中心（/data 页）。数据来源于数据库（告警接口预留），
 * 当前由 BOX 检测端抓帧上传 + 豆包分析文件提供。
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { AlarmResult } from "@/types";
import { usePolling } from "@/hooks/usePolling";
import type { DetectionRecord } from "@/types";
import { AlarmVideo } from "@/components/alarm/AlarmVideo";
import { AlarmResultPanel } from "@/components/alarm/AlarmResultPanel";
import { subscribeLiveExpand, takePendingLiveExpand } from "@/lib/uiIntent";

const POLL_REFRESH_MS = 3000; // 豆包最新分析轮询间隔
const SNAPSHOT_REFRESH_MS = 10000; // 抓帧画面窗口刷新间隔（与检测端抓帧节流一致）
const DETECTION_STALE_MS = 3000; // 检测元数据超过该时长视为检测端离线

export function AlarmPanel({
  detection,
  wsOnline,
}: {
  detection: DetectionRecord | null;
  wsOnline: boolean;
}) {
  // 豆包最新告警分析（404 = 暂无数据，返回 null 不算错误）
  const fetchLatest = useCallback(async (): Promise<AlarmResult | null> => {
    const res = await fetch("/api/alarm/latest", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as AlarmResult;
  }, []);
  const { data: latest, error: latestError } = usePolling(fetchLatest, POLL_REFRESH_MS);

  // 检测新鲜度：1s 时钟
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const detectionFresh = detection !== null && now - detection.receivedAt < DETECTION_STALE_MS;

  // 抓帧窗口：每 10s 更新一次 cache-buster（与检测端抓帧节流一致）
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((v) => v + 1), SNAPSHOT_REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [tick]);

  // 实时画面（BOX 标注视频 + 抓帧）折叠状态：默认折叠，点击展开
  const [showLive, setShowLive] = useState(false);

  // 告警弹窗「查看实时画面」意图：展开实时画面（补领挂载前请求 + 订阅后续，可重复触发）
  useEffect(() => {
    const off = subscribeLiveExpand(() => setShowLive(true));
    if (takePendingLiveExpand()) setShowLive(true);
    return off;
  }, []);

  return (
    <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink-muted tracking-wide">告警面板</h2>
          <span className="text-xs text-ink-muted">BOX 端识别 + 豆包多模态告警</span>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm">
            <span
              className={`led ${!wsOnline ? "led-critical" : detectionFresh ? "led-ok" : "led-warn"}`}
            />
            <span className="text-ink">
              {!wsOnline ? "与中枢断开" : detectionFresh ? "检测端在线" : "检测端离线/未上报"}
            </span>
            {detection && detectionFresh && (
              <span className="num text-xs text-ink-muted">
                置信度 {detection.data.max_conf.toFixed(2)} · 检测框 {detection.data.boxes.length}
              </span>
            )}
          </div>
          <Link href="/data" className="text-xs text-accent hover:underline">
            查看全部 →
          </Link>
        </div>
      </header>

      {/* 智能告警分析（置顶） */}
      <AlarmResultPanel result={latest} error={latestError} />

      {/* 实时画面：BOX 端标注视频 + 告警抓帧（默认折叠，点击展开） */}
      <div className="flex flex-col gap-2">
        <button
          onClick={() => setShowLive((v) => !v)}
          className="flex items-center gap-1.5 text-sm font-medium text-ink transition-colors hover:text-accent"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className={`size-3.5 transition-transform ${showLive ? "rotate-90" : ""}`}
          >
            <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {showLive ? "收起实时画面" : "展开实时画面"}
          <span className="text-xs font-normal text-ink-muted">BOX 端标注视频 + 告警抓帧画面</span>
        </button>

        {showLive && (
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <AlarmVideo detection={detection} wsOnline={wsOnline} />

            <section className="flex flex-col gap-3">
              <header className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-ink-muted tracking-wide">告警抓帧画面</h3>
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
        )}
      </div>
    </section>
  );
}
