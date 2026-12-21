import { NextResponse } from "next/server";
import { hubFetch } from "@/lib/hubClient";
import { hubFailureResponse } from "@/lib/apiErrors";
import type { StreamInfo } from "@/types";

export const dynamic = "force-dynamic";

/** GET /api/stream —— 视频流信息（WHEP/WHIP 地址、RTSP 源、运行状态） */
export async function GET() {
  try {
    const res = await hubFetch<StreamInfo>("/internal/stream");
    return NextResponse.json(res.data);
  } catch (err) {
    const failure = hubFailureResponse(err);
    if (failure) return failure;
    throw err;
  }
}
