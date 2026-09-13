"use client";
/**
 * 视频面板：WHEP 播放器 + RTSP 源编辑 + 本地摄像头测试（WHIP 发布到 local/test）。
 * 本地摄像头测试用于无机器人时验证整条链路：本机摄像头 → MediaMTX → WHEP 拉回。
 */
import { useEffect, useRef, useState } from "react";
import type { StreamInfo, StreamMode } from "@/types";
import { useWebRTCPlayer, type PlayerPhase } from "@/hooks/useWebRTCPlayer";
import { useWhipPublisher } from "@/hooks/useWhipPublisher";

const WHEP_BASE = process.env.NEXT_PUBLIC_WHEP_BASE ?? "http://localhost:8889";
const TEST_PATH = "local/test"; // mediamtx.yml 中的本地摄像头测试通道

/** 播放相位文案/颜色映射（AlarmVideo 复用同一套展示） */
export const PHASE_LABEL: Record<PlayerPhase, string> = {
  idle: "已停止",
  connecting: "连接中…",
  playing: "播放中",
  waiting: "等待视频流…",
  reconnecting: "重连中…",
  failed: "连接失败",
};

export const PHASE_COLOR: Record<PlayerPhase, string> = {
  idle: "var(--color-ink-muted)",
  connecting: "var(--color-accent)",
  playing: "var(--color-ok)",
  waiting: "var(--color-warn)",
  reconnecting: "var(--color-warn)",
  failed: "var(--color-critical)",
};

export function VideoPanel({
  stream,
  onSourceChange,
  onModeChange,
}: {
  stream: StreamInfo | null;
  onSourceChange: (url: string) => Promise<{ ok: boolean; message?: string }>;
  onModeChange: (mode: "publish" | "pull") => Promise<{ ok: boolean; message?: string }>;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [testMode, setTestMode] = useState(false);
  const [sourceInput, setSourceInput] = useState("");
  const [sourceMsg, setSourceMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [applying, setApplying] = useState(false);
  const [pendingMode, setPendingMode] = useState<StreamMode | null>(null);

  // 服务器真相（WS 广播）变化时丢弃本地 pending（切换成功或别的看板操作都会触发）
  useEffect(() => {
    setPendingMode(null);
  }, [stream?.mode]);

  // 显示模式：本地 pending 优先，其次服务器快照，无快照时回落推流（与中枢启动真相一致）
  const mode: StreamMode = pendingMode ?? stream?.mode ?? "publish";

  // 流配置加载后同步到输入框（publish 时 sourceUrl 是上次拉流地址记忆，正好用于预填）
  useEffect(() => {
    if (stream && !sourceInput) setSourceInput(stream.sourceUrl);
  }, [stream, sourceInput]);

  const playerTarget = testMode ? `${WHEP_BASE}/${TEST_PATH}/whep` : stream?.whepUrl ?? null;
  const { phase, error: playerError, resolution } = useWebRTCPlayer(playerTarget, true, videoRef);
  const { publishing, error: whipError } = useWhipPublisher(
    testMode ? `${WHEP_BASE}/${TEST_PATH}/whip` : null,
    testMode,
  );

  const applySource = async () => {
    const url = sourceInput.trim();
    if (!url) return;
    setApplying(true);
    setSourceMsg(null);
    const res = await onSourceChange(url);
    setSourceMsg({ kind: res.ok ? "ok" : "error", text: res.message ?? (res.ok ? "已更新" : "更新失败") });
    setApplying(false);
  };

  // 一键切回推流模式；无论成败都清空 pending 回到服务器真相（成功等 WS 广播同步，失败回弹）
  const applyPublish = async () => {
    setApplying(true);
    setSourceMsg(null);
    const res = await onModeChange("publish");
    setPendingMode(null);
    setSourceMsg({
      kind: res.ok ? "ok" : "error",
      text: res.message ?? (res.ok ? "已切换为推流模式" : "切换失败"),
    });
    setApplying(false);
  };

  const msg = sourceMsg ?? (whipError ? { kind: "error" as const, text: whipError } : null);

  return (
    <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
      <header className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">视频视图</h2>
        {resolution && phase === "playing" && (
          <span className="num text-xs text-ink-muted">
            {resolution.w}×{resolution.h}
          </span>
        )}
      </header>

      {/* 16:9 视频舞台 */}
      <div className="relative w-full aspect-video overflow-hidden rounded-md border border-border bg-black">
        <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-contain" />
        <div
          className="absolute top-2 left-2 flex items-center gap-2 rounded bg-bg/80 px-2 py-1 text-xs"
          style={{ color: PHASE_COLOR[phase] }}
        >
          <span
            className="led"
            style={{ background: PHASE_COLOR[phase], boxShadow: `0 0 6px ${PHASE_COLOR[phase]}` }}
          />
          {PHASE_LABEL[phase]}
        </div>
        {testMode && publishing && (
          <div className="absolute top-2 right-2 rounded bg-warn px-2 py-1 text-xs font-medium text-bg">
            本地摄像头测试中
          </div>
        )}
        {playerError && phase === "failed" && (
          <div className="absolute bottom-2 left-2 rounded bg-bg/80 px-2 py-1 text-xs text-critical">
            {playerError}
          </div>
        )}
      </div>

      {/* 推流/拉流模式切换 + 信号源编辑 */}
      <div className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-md border border-border" role="group" aria-label="推流/拉流模式">
            <button
              onClick={() => void applyPublish()}
              disabled={applying || testMode || mode === "publish"}
              className={`px-3 py-1.5 font-medium transition-colors disabled:opacity-40 ${
                mode === "publish" ? "bg-accent/15 text-accent" : "bg-surface-2 text-ink-muted hover:bg-accent/10"
              }`}
            >
              推流模式
            </button>
            <button
              onClick={() => {
                setSourceMsg(null);
                setPendingMode("pull");
              }}
              disabled={applying || testMode || mode === "pull"}
              className={`border-l border-border px-3 py-1.5 font-medium transition-colors disabled:opacity-40 ${
                mode === "pull" ? "bg-accent/15 text-accent" : "bg-surface-2 text-ink-muted hover:bg-accent/10"
              }`}
            >
              拉流模式
            </button>
          </div>
          <button
            onClick={() => setTestMode((v) => !v)}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
              testMode
                ? "border-warn bg-warn/15 text-warn"
                : "border-border bg-surface-2 text-ink hover:bg-accent/10"
            }`}
          >
            {testMode ? "关闭本地摄像头测试" : "本地摄像头测试"}
          </button>
        </div>

        {mode === "pull" ? (
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={sourceInput}
              onChange={(e) => setSourceInput(e.target.value)}
              placeholder="rtsp://192.168.123.161:8554/cam"
              disabled={testMode}
              className="min-w-56 flex-1 rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent disabled:opacity-40"
            />
            <button
              onClick={() => void applySource()}
              disabled={applying || testMode || !sourceInput.trim()}
              className="rounded-md border border-accent/60 bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/20 disabled:opacity-40"
            >
              {applying ? "应用中…" : "应用 RTSP 源"}
            </button>
          </div>
        ) : (
          <p className="text-xs text-ink-muted">
            推流模式：由机器人推流到 <span className="num">{stream?.path ?? "robot/cam"}</span>
            {stream && (
              <>（RTSP: rtsp://主机IP:8554/{stream.path} · WebRTC WHIP: {stream.whipUrl}）</>
            )}
          </p>
        )}
      </div>

      {msg && (
        <p className={`text-xs ${msg.kind === "error" ? "text-critical" : "text-ok"}`}>{msg.text}</p>
      )}
      <p className="text-xs text-ink-muted">
        {mode === "pull"
          ? "拉流模式：服务器按需从上游 RTSP 拉流，切换后视频会短暂断开并自动重连。"
          : "推流模式：机器人主动推流；误切拉流后可随时点「推流模式」一键恢复。本地摄像头测试用于无机器人时验证视频链路。"}
      </p>
    </section>
  );
}
