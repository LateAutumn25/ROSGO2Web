import { NextResponse } from "next/server";
import { HubUnreachableError, hubFetch } from "@/lib/hubClient";
import type { StreamInfo } from "@/types";

export const dynamic = "force-dynamic";

/** GET /api/stream —— 视频流信息（WHEP/WHIP 地址、RTSP 源、运行状态） */
export async function GET() {
  try {
    const res = await hubFetch<StreamInfo>("/internal/stream");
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
