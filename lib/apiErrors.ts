/**
 * 把中枢调用错误统一映射为 Next.js API 的 HTTP 响应。
 *
 * - 网络/超时：503 hub_unreachable
 * - 中枢 401/403：502 hub_rejected（通常说明 Next 与 Hub 的 INTERNAL_SECRET 不一致）
 * - 中枢其它非 2xx：保留可识别的业务错误（如 MediaMTX 的 502 mediamtx_unreachable），
 *   否则统一返回 502 hub_rejected。
 */
import { NextResponse } from "next/server";
import { HubRequestError, HubUnreachableError } from "@/lib/hubClient";

export function hubFailureResponse(err: unknown): NextResponse | null {
  if (err instanceof HubUnreachableError) {
    return NextResponse.json(
      { error: "hub_unreachable", message: "中枢服务不可用，请确认 ws 中枢已启动" },
      { status: 503 }
    );
  }

  if (err instanceof HubRequestError) {
    const data = (err.data && typeof err.data === "object" ? err.data : {}) as Record<string, unknown>;
    const upstreamError = typeof data.error === "string" ? data.error : "";
    const upstreamMessage = typeof data.message === "string" ? data.message : "";

    // 保留 MediaMTX 切换失败等明确业务错误，避免把 502 mediamtx_unreachable 误报成 hub_rejected。
    if (upstreamError === "mediamtx_unreachable" || upstreamError === "invalid_source" || upstreamError === "invalid_mode") {
      const status = upstreamError === "mediamtx_unreachable" ? 502 : 400;
      return NextResponse.json(
        {
          error: upstreamError,
          message: upstreamMessage || "中枢业务错误",
        },
        { status }
      );
    }

    if (err.status === 401 || err.status === 403) {
      return NextResponse.json(
        {
          error: "hub_rejected",
          message: "中枢鉴权失败，请检查 Next.js 与 WS 中枢的 INTERNAL_SECRET 是否一致",
        },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        error: "hub_rejected",
        message: `中枢服务返回异常（HTTP ${err.status}）${upstreamMessage ? `：${upstreamMessage}` : ""}`,
      },
      { status: 502 }
    );
  }

  return null;
}
