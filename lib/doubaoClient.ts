/**
 * 豆包 miniv2 多模态客户端（仅服务端：Next API 路由使用）。
 * 与 doubaominiv2/doubao.py 保持同一解析规范：
 *   剥围栏 → 取第一个 { 到最后一个 } → 等级中英文归一化（绿黄红紫），全失败回退「黄 + 人工复核」。
 */
import { ALERT_LEVELS, type AlarmResult } from "@/types";

const BASE_URL = process.env.DOUBAO_BASE_URL ?? "https://ark.cn-beijing.volces.com/api/v3";
const MODEL = process.env.DOUBAO_MODEL ?? "doubao-seed-2-0-mini-260428";

const LEVEL_ALIASES: Record<string, (typeof ALERT_LEVELS)[number]> = {
  绿: "绿", 绿色: "绿", 正常: "绿", green: "绿",
  黄: "黄", 黄色: "黄", yellow: "黄",
  红: "红", 红色: "红", red: "红",
  紫: "紫", 紫色: "紫", purple: "紫",
};

function normalizeLevel(raw: unknown): (typeof ALERT_LEVELS)[number] | null {
  if (typeof raw !== "string") return null;
  const key = raw.trim();
  return LEVEL_ALIASES[key] ?? LEVEL_ALIASES[key.toLowerCase()] ?? null;
}

/** 三层容错解析模型输出为告警 JSON（与 Python 版同一规范） */
export function parseDoubaoReply(text: string): Omit<AlarmResult, "image"> {
  const cleaned = text.replace(/```(?:json)?/g, "").trim();

  let obj: unknown = null;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        obj = JSON.parse(m[0]);
      } catch {
        obj = null;
      }
    }
  }

  if (obj && typeof obj === "object") {
    const o = obj as Record<string, unknown>;
    const level = normalizeLevel(o.alert_level ?? o.level ?? o.等级);
    const description = (o.description ?? o.desc ?? o.内容描述 ?? o.图片内容描述) as unknown;
    const suggestion = (o.suggestion ?? o.action ?? o.建议操作) as unknown;
    if (level && typeof description === "string" && typeof suggestion === "string") {
      return {
        alert_level: level,
        description: description.trim() || "未识别出具体内容",
        suggestion: suggestion.trim() || "建议人工复核",
      };
    }
  }

  // 全失败兜底
  return {
    alert_level: "黄",
    description: text.trim().slice(0, 500) || "模型未返回有效内容",
    suggestion: "建议人工复核",
  };
}

/** 是否可用（key 缺失时前端/API 进入 mock 模式） */
export function doubaoConfigured(): boolean {
  return Boolean(process.env.DOUBAO_API_KEY);
}

export function doubaoMockEnabled(): boolean {
  return process.env.MOCK_DOUBAO === "1" || !doubaoConfigured();
}

/** responses API：拼接 output[] 中所有 output_text */
function extractOutputText(data: unknown): string {
  if (data && typeof data === "object") {
    const output = (data as Record<string, unknown>).output;
    if (Array.isArray(output)) {
      const texts: string[] = [];
      for (const item of output) {
        if (item && typeof item === "object") {
          const content = (item as Record<string, unknown>).content;
          if (Array.isArray(content)) {
            for (const c of content) {
              if (c && typeof c === "object") {
                const cc = c as Record<string, unknown>;
                if ((cc.type === "output_text" || cc.type === "text") && typeof cc.text === "string") {
                  texts.push(cc.text);
                }
              }
            }
          }
        }
      }
      if (texts.length) return texts.join("\n");
    }
    const d = data as Record<string, unknown>;
    for (const key of ["text", "content", "message"]) {
      if (typeof d[key] === "string") return d[key] as string;
    }
  }
  return JSON.stringify(data);
}

const MOCK_REPLIES = [
  "收到！我是 Go2 巡逻监控智能体，当前没有新的图片需要分析。你可以上传一张图片，我会识别其中的异常与风险并给出警报等级（绿/黄/红/紫）与建议操作。",
  "已收到你的消息。在真实部署中我会结合视频画面判断：人员摔倒（建议 120 救助）、火灾风险（建议 119 救援）、建筑倒塌等场景，并输出结构化告警 JSON。",
];

let mockCounter = 0;

/**
 * 调用豆包多模态分析。userText 可选；imageDataUrl 可选（data:image/...;base64,...）。
 * 输入结构照抄 Ark responses 示例：{model, input:[{role, content:[input_image|input_text]}]}
 */
export async function callDoubao({
  userText,
  imageDataUrl,
}: {
  userText?: string;
  imageDataUrl?: string;
}): Promise<string> {
  if (doubaoMockEnabled()) {
    return MOCK_REPLIES[mockCounter++ % MOCK_REPLIES.length];
  }

  const content: unknown[] = [];
  if (imageDataUrl) content.push({ type: "input_image", image_url: imageDataUrl });
  if (userText) content.push({ type: "input_text", text: userText });

  const url = `${BASE_URL.replace(/\/$/, "")}/responses`;
  const headers = {
    Authorization: `Bearer ${process.env.DOUBAO_API_KEY}`,
    "Content-Type": "application/json",
  };
  const body = JSON.stringify({ model: MODEL, input: [{ role: "user", content }] });

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(90_000),
        cache: "no-store",
      });
      if (res.ok) {
        const data: unknown = await res.json();
        return extractOutputText(data);
      }
      const text = (await res.text()).slice(0, 200);
      lastErr = new Error(`豆包 HTTP ${res.status}: ${text}`);
      if (![429, 500, 502, 503, 504].includes(res.status)) break; // 4xx 不重试
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  throw new Error(`豆包调用失败：${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
}

/** 聊天场景系统提示词（智能体窗口） */
export const AGENT_SYSTEM_PROMPT =
  "你是 Go2 机器狗巡逻监控智能助手（基于豆包多模态模型）。" +
  "回答使用中文，简洁专业；如果用户上传了监控画面图片，请按警报等级（绿/黄/红/紫，从低到高）、" +
  "图片内容描述、建议操作（如报警 110 / 人员救助 120 / 火灾救援 119）三部分给出分析。";
