import { NextResponse } from "next/server";
import { HubUnreachableError, hubFetch } from "@/lib/hubClient";

export const dynamic = "force-dynamic";

/** GET /api/status —— 系统状态（机器人在线、心跳、传感器、流配置） */
export async function GET() {
  try {
    const res = await hubFetch<{
      robotOnline: boolean;
      robotId: string | null;
      lastHeartbeatAt: number | null;
      lastSensorAt: number | null;
      serverTime: number;
      stream: unknown;
      sensorCount: number;
      commandCount: number;
    }>("/internal/state");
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
