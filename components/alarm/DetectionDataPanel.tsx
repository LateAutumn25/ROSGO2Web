"use client";
/**
 * 检测端上传数据小面板（报警页底部）：展示机器狗端 POST /api/detection 的
 * 最新一帧元数据 —— 帧时间戳、置信度、各目标坐标（与标注视频同帧同步）。
 * 数据经中枢 WS 广播由 AlarmPage 传入。
 */
import type { DetectionRecord } from "@/types";
import { formatClock } from "@/lib/format";

export function DetectionDataPanel({
  detection,
  fresh,
}: {
  detection: DetectionRecord | null;
  fresh: boolean;
}) {
  return (
    <section className="panel bg-surface border border-border rounded-lg p-3 flex flex-col gap-2">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">检测端上传数据</h2>
        {detection && (
          <span className="num text-xs text-ink-muted">
            帧时间 {formatClock(detection.data.timestamp ?? detection.receivedAt)}
            {detection.data.timestamp !== undefined && (
              <> · 收到 {formatClock(detection.receivedAt)}</>
            )}
            {!fresh && <span className="text-warn"> · 已停止上报</span>}
          </span>
        )}
      </header>

      {detection ? (
        <>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
            <span>
              置信度 <span className="num text-ink">{detection.data.max_conf.toFixed(3)}</span>
            </span>
            <span>
              目标 <span className="num text-ink">{detection.data.boxes.length}</span> 个
            </span>
            <span>
              分辨率{" "}
              <span className="num text-ink">
                {detection.data.width}×{detection.data.height}
              </span>
            </span>
          </div>

          {detection.data.boxes.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {detection.data.boxes.map((b, i) => (
                <span
                  key={i}
                  className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-xs text-ink"
                >
                  {b.label ?? `cls ${b.cls}`} <span className="num">{b.conf.toFixed(2)}</span>
                  <span className="text-ink-muted">
                    {" "}
                    ({Math.round(b.x1)},{Math.round(b.y1)})–({Math.round(b.x2)},{Math.round(b.y2)})
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-ink-muted">本帧未检测到目标</p>
          )}
        </>
      ) : (
        <p className="text-xs text-ink-muted">等待检测端上报…</p>
      )}
    </section>
  );
}
