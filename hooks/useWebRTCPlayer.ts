"use client";
/**
 * WHEP 播放器：原生 RTCPeerConnection 订阅 MediaMTX 的 WebRTC 流。
 * 流程：createOffer → POST whepUrl → 201 answer → trickle ICE PATCH → ontrack 上屏。
 * 404（源未就绪）视为"等待视频流"持续重试；断连/失败自动重连（退避封顶 30s）。
 */
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { PostOfferError, closeSession, patchCandidate, postOffer } from "@/lib/webrtcSignaling";
import type { SignalingSession } from "@/lib/webrtcSignaling";

export type PlayerPhase =
  | "idle"
  | "connecting"
  | "playing"
  | "waiting"
  | "reconnecting"
  | "failed";

const RETRY_404_MS = 2000; // 等待视频流重试
const RETRY_FAILED_MS = 5000; // 一般失败重试
const DISCONNECT_GRACE_MS = 4000; // disconnected 宽限期（网络抖动）

export function useWebRTCPlayer(
  whepUrl: string | null,
  enabled: boolean,
  videoRef: RefObject<HTMLVideoElement | null>
) {
  const [phase, setPhase] = useState<PlayerPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState<{ w: number; h: number } | null>(null);
  const attemptRef = useRef(0);

  useEffect(() => {
    if (!enabled || !whepUrl) {
      setPhase("idle");
      return;
    }
    let disposed = false;
    let pc: RTCPeerConnection | null = null;
    let session: SignalingSession | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;

    const teardown = () => {
      if (retryTimer) clearTimeout(retryTimer);
      if (graceTimer) clearTimeout(graceTimer);
      retryTimer = null;
      graceTimer = null;
      void closeSession(session);
      session = null;
      if (pc) {
        try {
          pc.close();
        } catch {
          /* 忽略 */
        }
        pc = null;
      }
    };

    const scheduleReconnect = (base: number) => {
      if (disposed) return;
      if (retryTimer) clearTimeout(retryTimer);
      const delay = Math.min(base * (1 + attemptRef.current * 0.5), 30000);
      retryTimer = setTimeout(() => {
        void connect();
      }, delay);
    };

    const connect = async () => {
      if (disposed) return;
      teardown();
      setPhase((p) => (p === "playing" ? "reconnecting" : "connecting"));
      attemptRef.current += 1;

      pc = new RTCPeerConnection({ iceServers: [] });
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.onicecandidate = (ev) => {
        if (ev.candidate && session) void patchCandidate(session, ev.candidate);
      };
      pc.ontrack = (ev) => {
        const stream = ev.streams[0];
        if (stream && videoRef.current) {
          videoRef.current.srcObject = stream;
          const settings = ev.track.getSettings();
          if (settings.width && settings.height) {
            setResolution({ w: settings.width, h: settings.height });
          }
        }
        setPhase("playing");
      };
      pc.onconnectionstatechange = () => {
        if (!pc) return;
        const st = pc.connectionState;
        if (st === "connected") {
          setPhase("playing");
        } else if (st === "failed") {
          scheduleReconnect(1000);
        } else if (st === "disconnected") {
          // 短暂断开可能是网络抖动，宽限期后仍未恢复则重连
          if (graceTimer) clearTimeout(graceTimer);
          graceTimer = setTimeout(() => {
            if (pc?.connectionState === "disconnected") scheduleReconnect(500);
          }, DISCONNECT_GRACE_MS);
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        session = await postOffer(whepUrl, pc);
        setError(null);
      } catch (err) {
        if (disposed) return;
        if (err instanceof PostOfferError && err.status === 404) {
          // 源未就绪：MediaMTX 无推流时返回 404，视为"等待视频流"
          setPhase("waiting");
          setError(null);
          scheduleReconnect(RETRY_404_MS);
        } else if (err instanceof PostOfferError && err.status === 409) {
          // 会话冲突：稍后重试
          setPhase("waiting");
          setError(null);
          scheduleReconnect(RETRY_404_MS);
        } else {
          setPhase("failed");
          setError(err instanceof Error ? err.message : String(err));
          scheduleReconnect(RETRY_FAILED_MS);
        }
      }
    };

    void connect();
    return () => {
      disposed = true;
      teardown();
    };
  }, [whepUrl, enabled, videoRef]);

  return { phase, error, resolution };
}
