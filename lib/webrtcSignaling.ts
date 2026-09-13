/**
 * WHEP / WHIP 共用的 HTTP 信令助手（原生 WebRTC，无第三方库）。
 *
 * WHEP（订阅播放）：POST offer → 201 返回 SDP answer + Location + ETag；
 * trickle ICE 通过 PATCH Location（If-Match: ETag）逐个发送候选者。
 * WHIP（发布）：同一套信令，方向相反。
 */

export interface SignalingSession {
  /** 会话地址（PATCH 候选者 / DELETE 结束会话），可能为相对路径，已解析为绝对 URL */
  location: string;
  etag: string;
}

export class PostOfferError extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.name = "PostOfferError";
    this.status = status;
  }
}

/** 信令请求超时：服务端挂起时 reject 并走重连分支，防播放器永久卡在 connecting */
const OFFER_TIMEOUT_MS = 8000;
const AUX_TIMEOUT_MS = 3000;

/** 发送 SDP offer 并设置远端 answer，返回会话信息 */
export async function postOffer(url: string, pc: RTCPeerConnection): Promise<SignalingSession> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/sdp" },
    body: pc.localDescription?.sdp,
    signal: AbortSignal.timeout(OFFER_TIMEOUT_MS),
  });
  if (!res.ok) throw new PostOfferError(res.status);

  const answerText = await res.text();
  await pc.setRemoteDescription({ type: "answer", sdp: answerText });

  const location = new URL(res.headers.get("location") ?? url, url).toString();
  const etag = res.headers.get("etag") ?? "*";
  return { location, etag };
}

/** trickle ICE：把本地候选者 PATCH 给会话地址（单个候选失败可忽略） */
export async function patchCandidate(session: SignalingSession, candidate: RTCIceCandidate) {
  try {
    await fetch(session.location, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/trickle-ice-sdpfrag",
        "If-Match": session.etag,
      },
      body: `a=${candidate.candidate}\r\n`,
      signal: AbortSignal.timeout(AUX_TIMEOUT_MS),
    });
  } catch {
    /* 连接仍可通过其他候选者建立 */
  }
}

/** 结束会话（尽力而为） */
export async function closeSession(session: SignalingSession | null) {
  if (!session) return;
  try {
    await fetch(session.location, {
      method: "DELETE",
      signal: AbortSignal.timeout(AUX_TIMEOUT_MS),
    });
  } catch {
    /* 忽略 */
  }
}
