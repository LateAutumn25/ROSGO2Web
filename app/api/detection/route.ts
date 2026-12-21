import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { detectionSchema, formatIssues } from "@/types";
import { hubFetch } from "@/lib/hubClient";
import { hubFailureResponse } from "@/lib/apiErrors";

export const dynamic = "force-dynamic";

/**
 * POST /api/detection —— BOX 板上传每帧检测元数据（时间戳 / 坐标 / 置信度），
 * 校验后转交中枢广播给看板（报警页 HUD 实时展示，与 RTSP 标注流同帧同步）。
 * 契约详见 docs/box-detection-protocol.md。
 */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "bad_json", message: "请求体必须是合法 JSON" },
      { status: 400 }
    );
  }

  const parsed = detectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_detection_data", details: formatIssues(parsed.error.issues) },
      { status: 400 }
    );
  }

  const receivedAt = Date.now();
  try {
    const res = await hubFetch<{ robotOnline: boolean }>("/internal/broadcast", {
      method: "POST",
      body: { message: { type: "detection", data: parsed.data, receivedAt } },
    });
    return NextResponse.json({ ok: true, receivedAt, robotOnline: res.data.robotOnline });
  } catch (err) {
    const failure = hubFailureResponse(err);
    if (failure) return failure;
    throw err;
  }
}

/** GET /api/detection —— 最新一条检测元数据（非 WS 客户端轮询兜底） */
export async function GET() {
  try {
    const res = await hubFetch<{ data: unknown; receivedAt: number | null }>(
      "/internal/detection"
    );
    return NextResponse.json(res.data);
  } catch (err) {
    const failure = hubFailureResponse(err);
    if (failure) return failure;
    throw err;
  }
}
