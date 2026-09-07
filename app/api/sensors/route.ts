import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { formatIssues, sensorSchema } from "@/types";
import { HubUnreachableError, hubFetch } from "@/lib/hubClient";

export const dynamic = "force-dynamic";

/**
 * POST /api/sensors —— 机器狗上传传感器数据（校验后转交中枢广播给看板）
 * 请求体见 README「机器人端对接文档」，battery.percentage 必填。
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

  const parsed = sensorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_sensor_data", details: formatIssues(parsed.error.issues) },
      { status: 400 }
    );
  }

  const receivedAt = Date.now();
  try {
    const res = await hubFetch<{ robotOnline: boolean }>("/internal/broadcast", {
      method: "POST",
      body: { message: { type: "snapshot", data: parsed.data, receivedAt } },
    });
    return NextResponse.json({ ok: true, receivedAt, robotOnline: res.data.robotOnline });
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

/** GET /api/sensors —— 最新一条传感器快照 */
export async function GET() {
  try {
    const res = await hubFetch<{ data: unknown; receivedAt: number | null }>("/internal/sensor");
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
