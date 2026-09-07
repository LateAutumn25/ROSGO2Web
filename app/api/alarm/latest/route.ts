import { NextResponse } from "next/server";
import { LATEST_RESULT_PATH, readJsonSafe } from "@/lib/alarmFiles";
import type { AlarmResult } from "@/types";

export const dynamic = "force-dynamic";

/** GET /api/alarm/latest —— 最新一条豆包告警分析结果（报警页第二行展示） */
export async function GET() {
  const result = await readJsonSafe<AlarmResult | null>(LATEST_RESULT_PATH, null);
  if (!result) {
    return NextResponse.json(
      { error: "alarm_unavailable", message: "YOLO 识别服务尚未产出告警数据，请确认 yolo / doubao 服务已启动" },
      { status: 404 }
    );
  }
  return NextResponse.json(result);
}
