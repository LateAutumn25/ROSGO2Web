import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { alarmResultSchema, formatIssues } from "@/types";
import { HubUnreachableError, hubFetch } from "@/lib/hubClient";

export const dynamic = "force-dynamic";

/**
 * POST /api/alarm/ingest —— 豆包智能体分析完成后推送告警结果，
 * 校验后转交中枢广播 type:"alarm" 给所有看板（触发全站告警弹窗：红/紫中央弹窗、黄右上角卡片、绿仅留档）。
 * 调用方是 doubaominiv2/agent.py（best-effort：失败不影响 results/*.json 落盘，
 * 前端仍可经 /api/alarm/latest 轮询读取）。
 * 鉴权与 /api/alarm/snapshot 一致：当前无鉴权（面向局域网部署，已知取舍）。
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

  const parsed = alarmResultSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_alarm_data", details: formatIssues(parsed.error.issues) },
      { status: 400 }
    );
  }

  const receivedAt = Date.now();
  try {
    // timeoutMs 须小于 Python 端 ALARM_PUSH_TIMEOUT_SEC（默认 3s），保证路由先返回自己的错误响应
    const res = await hubFetch<{ robotOnline: boolean }>("/internal/broadcast", {
      method: "POST",
      timeoutMs: 2000,
      body: { message: { type: "alarm", result: parsed.data, receivedAt } },
    });
    if (res.status !== 200) {
      return NextResponse.json(
        { error: "hub_rejected", message: "中枢服务拒绝接收（告警未广播），请检查 INTERNAL_SECRET 与中枢状态" },
        { status: 502 }
      );
    }
    return NextResponse.json({ ok: true, receivedAt, robotOnline: res.data.robotOnline });
  } catch (err) {
    if (err instanceof HubUnreachableError) {
      return NextResponse.json(
        { error: "hub_unreachable", message: "中枢服务不可用，请确认 ws 中枢已启动（分析结果已落盘，可经轮询读取）" },
        { status: 503 }
      );
    }
    throw err;
  }
}
