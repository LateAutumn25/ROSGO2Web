import { NextResponse } from "next/server";
import { hubFetch } from "@/lib/hubClient";
import { hubFailureResponse } from "@/lib/apiErrors";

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
    const failure = hubFailureResponse(err);
    if (failure) return failure;
    throw err;
  }
}
