import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { HubUnreachableError, hubFetch } from "@/lib/hubClient";
import type { StreamInfo } from "@/types";

export const dynamic = "force-dynamic";

/**
 * POST /api/stream/source —— 切换推流/拉流模式
 * 经中枢调用 MediaMTX Control API 更新路径配置；切换后视频会短暂断开。
 * body: { mode: "publish" } 一键切回推流；{ mode: "pull", sourceUrl } 切拉流；
 * 只传 sourceUrl 等价于 mode: "pull"（兼容旧调用）。
 */
export async function POST(request: NextRequest) {
  let body: { mode?: "publish" | "pull"; sourceUrl?: string; path?: string };
  try {
    body = (await request.json()) as { mode?: "publish" | "pull"; sourceUrl?: string; path?: string };
  } catch {
    return NextResponse.json(
      { error: "bad_json", message: "请求体必须是合法 JSON" },
      { status: 400 }
    );
  }

  if (body.mode !== undefined && body.mode !== "publish" && body.mode !== "pull") {
    return NextResponse.json(
      { error: "invalid_mode", message: "mode 必须是 publish 或 pull" },
      { status: 400 }
    );
  }

  // 拉流才校验 RTSP 源；推流无需 sourceUrl
  if (body.mode !== "publish" && (!body.sourceUrl || !/^rtsp:\/\//i.test(body.sourceUrl) || body.sourceUrl.length > 500)) {
    return NextResponse.json(
      { error: "invalid_source", message: "必须是 rtsp:// 开头的地址（长度不超过 500）" },
      { status: 400 }
    );
  }

  try {
    const res = await hubFetch<StreamInfo & { message?: string }>("/internal/stream/source", {
      method: "POST",
      body: { mode: body.mode ?? "pull", sourceUrl: body.sourceUrl, path: body.path },
      timeoutMs: 10000,
    });
    if (res.status === 502) {
      return NextResponse.json(res.data, { status: 502 });
    }
    return NextResponse.json(res.data);
  } catch (err) {
    if (err instanceof HubUnreachableError) {
      return NextResponse.json(
        { error: "hub_unreachable", message: "中枢服务不可用，请确认 ws 中枢已启动" },
        { status: 503 }
      );
    }
    throw err;
  }
}
