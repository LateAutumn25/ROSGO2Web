"use client";
/**
 * BOX 端标注视频窗口：WHEP 播放 MediaMTX 的 robot/annotated 路径
 * （BOX 板推理画框后 RTSP 推流 → MediaMTX → WebRTC 上屏）。
 * 标注框与置信度由 BOX 画在帧内（画面天然同步），帧时间水印烧录在帧上；
 * 检测元数据（时间戳/坐标/置信度）经 POST /api/detection → 中枢 WS 广播，
 * HUD 显示最新一帧的帧时间/服务器收到/传输延迟，凭水印一一对应确认同步。
 * 视频通道（WHEP）与数据通道（WS）相互独立：中枢断开不影响画面，反之亦然。
 */
import { useEffect, useRef, useState } from "react";
import type { DetectionRecord } from "@/types";
import { useWebRTCPlayer } from "@/hooks/useWebRTCPlayer";
import { PHASE_COLOR, PHASE_LABEL } from "@/components/dashboard/VideoPanel";
import { formatClock } from "@/lib/format";

const WHEP_BASE = process.env.NEXT_PUBLIC_WHEP_BASE ?? "http://localhost:8889";
const ANNOTATED_PATH = process.env.NEXT_PUBLIC_ANNOTATED_STREAM_PATH ?? "robot/annotated";
const DETECTION_STALE_MS = 3000; // 检测元数据超过该时长视为停止上报

export function AlarmVideo({
  detection,
  wsOnline,
}: {
  detection: DetectionRecord | null;
  wsOnline: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { phase, error, resolution } = useWebRTCPlayer(
    `${WHEP_BASE}/${ANNOTATED_PATH}/whep`,
    true,
    videoRef
  );

  // 1s 心跳：驱动检测新鲜度判定与 HUD 刷新
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const detectionStale =
    detection === null || now - detection.receivedAt >= DETECTION_STALE_MS;
  const waitingPhase =
    phase === "waiting" || phase === "connecting" || phase === "reconnecting" || phase === "idle";

  // 传输延迟：BOX 时钟与服务器时钟未同步（或未带 timestamp）时显示占位
  const latencyText =
    detection && detection.data.timestamp !== undefined
      ? (() => {
          const latency = detection.receivedAt - detection.data.timestamp;
          return latency >= 0 ? `传输延迟 ≈${latency}ms` : "时钟未同步（BOX 需 NTP 对时）";
        })()
      : "时钟未同步（未上报 timestamp）";

  return (
    <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
      <header className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">BOX 端实时标注视频</h2>
        {detection && (
          <span className="num text-xs text-ink-muted">
            置信度 {detection.data.max_conf.toFixed(2)} · {detection.data.boxes.length} 个目标
            {detection.data.width > 0 && ` · ${detection.data.width}×${detection.data.height}`}
          </span>
        )}
      </header>

      {/* 16:9 视频舞台 */}
      <div className="relative w-full aspect-video overflow-hidden rounded-md border border-border bg-black">
        <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-contain" />

        {/* 左上角：播放相位 */}
        <div
          className="absolute top-2 left-2 flex items-center gap-2 rounded bg-bg/80 px-2 py-1 text-xs"
          style={{ color: PHASE_COLOR[phase] }}
        >
          <span
            className="led"
            style={{ background: PHASE_COLOR[phase], boxShadow: `0 0 6px ${PHASE_COLOR[phase]}` }}
          />
          {PHASE_LABEL[phase]}
          {resolution && phase === "playing" && (
            <span className="text-ink-muted">
              {resolution.w}×{resolution.h}
            </span>
          )}
        </div>

        {/* 右上角：最新一帧检测元数据（与帧上水印一一对应） */}
        {!detectionStale && detection && (
          <div className="absolute top-2 right-2 rounded bg-bg/80 px-2 py-1 text-right text-xs text-ink-muted">
            <p className="text-ink">
              帧时间 <span className="num">{formatClock(detection.data.timestamp ?? detection.receivedAt)}</span>
            </p>
            <p>
              服务器收到 <span className="num">{formatClock(detection.receivedAt)}</span>
            </p>
            <p>{latencyText}</p>
            <p>
              置信度 <span className="num">{detection.data.max_conf.toFixed(2)}</span> ·{" "}
              <span className="num">{detection.data.boxes.length}</span> 个目标
            </p>
          </div>
        )}

        {/* 连接失败：全屏遮罩 */}
        {phase === "failed" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-bg/85 text-center">
            <span className="led led-critical" />
            <p className="text-sm font-medium text-ink">视频连接失败，自动重连中…</p>
            {error && <p className="text-xs text-ink-muted">{error}</p>}
          </div>
        )}

        {/* 等待推流：全屏遮罩（MediaMTX 无 publisher 时 WHEP 返回 404，播放器自动重试） */}
        {waitingPhase && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-bg/85 text-center">
            <span className="led led-warn" />
            <p className="text-sm font-medium text-ink">等待检测端推流…</p>
            <p className="text-xs text-ink-muted">
              BOX 板需推流到 rtsp://主机IP:8554/{ANNOTATED_PATH}（H.264 无 B 帧，建议 720p30）
            </p>
          </div>
        )}

        {/* 播放中但检测数据停止上报：角标提示 */}
        {phase === "playing" && detectionStale && (
          <div className="absolute bottom-2 left-2 rounded bg-warn/90 px-2 py-1 text-xs font-medium text-bg">
            检测数据已停止上报（视频可能已冻结）
          </div>
        )}

        {/* 中枢断开：数据通道不可用，视频不受影响 */}
        {!wsOnline && (
          <div className="absolute bottom-2 right-2 rounded bg-bg/80 px-2 py-1 text-xs text-ink-muted">
            与中枢断开，检测数据不可用（视频不受影响）
          </div>
        )}
      </div>

      <p className="text-xs text-ink-muted">
        BOX 端 YOLO 推理并绘制标注框（含帧时间水印）→ RTSP 推流至 MediaMTX {ANNOTATED_PATH} →
        WHEP 播放；检测元数据经 POST /api/detection 实时下发，HUD 帧时间与画面水印一一对应。
      </p>
    </section>
  );
}
