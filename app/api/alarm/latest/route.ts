import { NextResponse } from "next/server";
import { LATEST_RESULT_PATH, readJsonSafe } from "@/lib/alarmFiles";
import { alarmResultSchema } from "@/types";

export const dynamic = "force-dynamic";

/** GET /api/alarm/latest —— 最新一条豆包告警分析结果（报警页第二行展示） */
export async function GET() {
  const raw = await readJsonSafe<unknown>(LATEST_RESULT_PATH, null);
  if (!raw) {
    return NextResponse.json(
      { error: "alarm_unavailable", message: "检测端尚未触发告警抓帧，请确认 机器狗 检测端推流上报与 doubao 服务已启动" },
      { status: 404 }
    );
  }
  // 豆包产出不受代码约束，接口边界校验兜底：异常 JSON 按「暂无数据」处理，防止前端白屏
  const parsed = alarmResultSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "alarm_unavailable", message: "豆包分析结果格式异常，等待下一次分析产出" },
      { status: 404 }
    );
  }
  return NextResponse.json(parsed.data);
}
