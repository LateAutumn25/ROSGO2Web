"use client";
/**
 * YOLO 标注视频窗口：MJPEG <img> 直连 yolo 服务。
 * MJPEG 中途断开时 <img> 不触发 onerror（画面冻结在最后一帧），
 * 故由父组件轮询 /yolo/status 心跳兜底：离线显示遮罩，恢复时带 cache-buster 重设 src。
 */
import { useEffect, useRef, useState } from "react";

const MJPEG_URL = process.env.NEXT_PUBLIC_YOLO_MJPEG_URL ?? "http://localhost:8000/yolo/annotated";

/** yolo 服务 /yolo/status 响应（父组件 AlarmPage 轮询后传入） */
export interface YoloStatus {
  service: string;
  source: string;
  source_connected: boolean;
  last_frame_at: number | null;
  max_conf: number;
  box_count: number;
  conf_threshold: number;
  snapshot_interval: number;
  last_snapshot: string | null;
  last_snapshot_at: number | null;
}

export function AlarmVideo({ status, offline }: { status: YoloStatus | null; offline: boolean }) {
  const [src, setSrc] = useState(MJPEG_URL);
  const [imgFailed, setImgFailed] = useState(false);
  const wasOffline = useRef(offline);

  // 离线 → 在线：cache-buster 重设 src，强制重建 MJPEG 连接
  useEffect(() => {
    if (!offline && wasOffline.current) {
      setSrc(`${MJPEG_URL}${MJPEG_URL.includes("?") ? "&" : "?"}t=${Date.now()}`);
      setImgFailed(false);
    }
    wasOffline.current = offline;
  }, [offline]);

  // 服务在线但 <img> 加载失败：周期性自动重试
  useEffect(() => {
    if (!imgFailed || offline) return;
    const t = setInterval(() => {
      setSrc(`${MJPEG_URL}${MJPEG_URL.includes("?") ? "&" : "?"}t=${Date.now()}`);
    }, 3000);
    return () => clearInterval(t);
  }, [imgFailed, offline]);

  const showOverlay = offline || imgFailed;

  return (
    <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
      <header className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">YOLOv8 实时标注视频</h2>
        {status && !offline && (
          <span className="num text-xs text-ink-muted">
            置信度 {status.max_conf.toFixed(2)} · {status.box_count} 个目标
          </span>
        )}
      </header>

      {/* 16:9 视频舞台 */}
      <div className="relative w-full aspect-video overflow-hidden rounded-md border border-border bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element -- MJPEG 流必须 <img>，next/image 不支持流式 multipart */}
        <img
          src={src}
          alt="YOLO 标注视频流"
          className="h-full w-full object-contain"
          onLoad={() => setImgFailed(false)}
          onError={() => setImgFailed(true)}
        />

        {showOverlay && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-bg/85 text-center">
            <span className={`led ${offline ? "led-critical" : "led-warn"}`} />
            <p className="text-sm font-medium text-ink">{offline ? "识别服务离线" : "视频连接中断，自动重连中…"}</p>
            <p className="text-xs text-ink-muted">
              {offline ? "请确认 yolo 服务已启动（npm run yolo）且拉流地址可达" : "正在重试 MJPEG 连接"}
            </p>
          </div>
        )}

        {/* 运行信息角标 */}
        {!showOverlay && status && status.last_snapshot && (
          <div className="absolute top-2 right-2 rounded bg-bg/80 px-2 py-1 text-xs text-ink-muted">
            最近截图 {status.last_snapshot}
          </div>
        )}
      </div>

      <p className="text-xs text-ink-muted">
        视频与 Go2 控制台同源（MediaMTX robot/cam），经 YOLOv8 推理后绘制标注框；置信度持续超过{" "}
        {status?.conf_threshold ?? 0.6} 时每 {status?.snapshot_interval ?? 10} 秒自动抓帧。
      </p>
    </section>
  );
}
