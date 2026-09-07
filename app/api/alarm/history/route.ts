import { NextResponse } from "next/server";
import { HISTORY_RESULT_PATH, readJsonSafe } from "@/lib/alarmFiles";
import type { AlarmResult } from "@/types";

export const dynamic = "force-dynamic";

/** GET /api/alarm/history —— 豆包告警分析历史（新 → 旧，由 doubao 服务封顶 50 条） */
export async function GET() {
  const items = await readJsonSafe<AlarmResult[]>(HISTORY_RESULT_PATH, []);
  return NextResponse.json({ items });
}
