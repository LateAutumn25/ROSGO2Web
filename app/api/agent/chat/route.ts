import { NextResponse } from "next/server";
import { agentChatSchema, formatIssues } from "@/types";
import {
  AGENT_SYSTEM_PROMPT,
  callDoubao,
  doubaoMockEnabled,
} from "@/lib/doubaoClient";

export const dynamic = "force-dynamic";

/**
 * POST /api/agent/chat —— 智能体聊天（服务端调豆包，API key 不出浏览器）。
 * 请求体：{ messages: [{role, text}]（最后一条为用户当前提问）, imageBase64?: data URL }
 * 响应：{ reply: string, mock: boolean }
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "请求体必须是合法 JSON" }, { status: 400 });
  }

  const parsed = agentChatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_request", details: formatIssues(parsed.error.issues) },
      { status: 400 }
    );
  }

  const { messages = [], imageBase64 } = parsed.data;
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user" || !last.text.trim()) {
    return NextResponse.json(
      { error: "empty_question", message: "请输入要提问的内容" },
      { status: 400 }
    );
  }

  // 组装文本：系统提示词 + 对话历史 + 当前提问（图片随同放在同一条消息里）
  const parts = [AGENT_SYSTEM_PROMPT];
  const history = messages.slice(0, -1);
  if (history.length) {
    parts.push("对话历史：");
    for (const m of history) parts.push(`${m.role === "user" ? "用户" : "助手"}：${m.text}`);
  }
  parts.push(`用户当前提问：${last.text.trim()}`);
  const userText = parts.join("\n");

  try {
    const reply = await callDoubao({ userText, imageDataUrl: imageBase64 });
    return NextResponse.json({ reply, mock: doubaoMockEnabled() });
  } catch (err) {
    return NextResponse.json(
      {
        error: "doubao_unavailable",
        message: err instanceof Error ? err.message : "豆包服务暂不可用，请稍后重试",
      },
      { status: 502 }
    );
  }
}
