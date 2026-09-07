import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { controlCommandSchema, formatIssues } from "@/types";
import type { CommandEvent } from "@/types";
import { HubUnreachableError, hubFetch } from "@/lib/hubClient";

export const dynamic = "force-dynamic";

/**
 * POST /api/control —— 看板提交控制命令（HTTP JSON）
 * 命令经中枢推送给通过 WS 订阅的机器狗；机器人离线时返回 409。
 * 命令格式见 README「机器人端对接文档」。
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

  const parsed = controlCommandSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_command", details: formatIssues(parsed.error.issues) },
      { status: 400 }
    );
  }

  const commandId = crypto.randomUUID();
  try {
    const res = await hubFetch<{ delivered: boolean; robotOnline: boolean; status: string }>(
      "/internal/control",
      { method: "POST", body: { commandId, command: parsed.data } }
    );
    if (!res.data.delivered) {
      return NextResponse.json(
        {
          error: "robot_offline",
          commandId,
          status: "dropped",
          message: "机器人离线，命令已记录但未发送",
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ commandId, status: "queued", robotOnline: true });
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

/** GET /api/control —— 命令历史（新 → 旧） */
export async function GET() {
  try {
    const res = await hubFetch<{ commands: CommandEvent[] }>("/internal/commands");
    return NextResponse.json({ commands: res.data.commands });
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
