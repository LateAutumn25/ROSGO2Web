"use client";
/**
 * WHIP 发布器：把本地摄像头（getUserMedia）发布到 MediaMTX 的 local/test 路径，
 * 用于无机器人时验证整条 RTC 链路（本机摄像头 → MediaMTX → WHEP 拉回画面）。
 */
import { useEffect, useState } from "react";
import { closeSession, patchCandidate, postOffer, PostOfferError } from "@/lib/webrtcSignaling";
import type { SignalingSession } from "@/lib/webrtcSignaling";

export function useWhipPublisher(whipUrl: string | null, enabled: boolean) {
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !whipUrl) {
      setPublishing(false);
      return;
    }
    let disposed = false;
    let pc: RTCPeerConnection | null = null;
    let session: SignalingSession | null = null;
    let stream: MediaStream | null = null;

    (async () => {
      try {
        setPublishing(true);
        setError(null);
        if (!window.isSecureContext) {
          // 非 HTTPS 且非 localhost 时浏览器禁止摄像头，常见于用局域网 IP 访问
          throw new Error("当前页面非安全上下文（浏览器仅允许 localhost 或 HTTPS 页面使用摄像头），请用 http://127.0.0.1:3000 访问或配置 HTTPS");
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        });
        if (disposed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        pc = new RTCPeerConnection({ iceServers: [] });
        for (const track of stream.getTracks()) pc.addTrack(track, stream);
        pc.onicecandidate = (ev) => {
          if (ev.candidate && session) void patchCandidate(session, ev.candidate);
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        session = await postOffer(whipUrl, pc);
      } catch (err) {
        if (disposed) return;
        setPublishing(false);
        if (err instanceof DOMException && err.name === "NotAllowedError") {
          setError("摄像头权限被拒绝，请点击地址栏的摄像头图标允许访问，并在系统设置中放行应用使用摄像头");
        } else if (err instanceof DOMException && err.name === "NotFoundError") {
          setError("未找到可用摄像头");
        } else if (err instanceof PostOfferError) {
          setError(`视频桥接服务（MediaMTX）拒绝发布（HTTP ${err.status}），请重启视频服务后重试`);
        } else if (err instanceof TypeError) {
          // fetch 网络层失败（连接拒绝等）：MediaMTX 未运行
          setError("无法连接视频桥接服务 MediaMTX（:8889）——请双击 start.cmd 启动（或运行 mediamtx.exe mediamtx.yml）");
        } else {
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    })();

    return () => {
      disposed = true;
      void closeSession(session);
      if (pc) {
        try {
          pc.close();
        } catch {
          /* 忽略 */
        }
      }
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [whipUrl, enabled]);

  return { publishing, error };
}
