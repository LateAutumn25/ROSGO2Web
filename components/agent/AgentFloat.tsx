"use client";
/**
 * 全局悬浮智能助手（右下角气泡，所有页面可用，挂载于 app/layout.tsx）。
 * 由原「智能体窗口」页重构而来：豆包 miniv2 多模态对话（文字 + 可选图片），
 * 聊天经 POST /api/agent/chat 由服务端调豆包（API key 不出浏览器）。
 * 原「检测截图分析历史」区块已移入数据中心页，不再展示。
 */
import { useEffect, useRef, useState } from "react";

interface ChatMsg {
  role: "user" | "assistant";
  text: string;
  imageDataUrl?: string; // 仅用户消息（会话内展示，不持久化）
  hadImage?: boolean; // 从历史恢复的消息曾附图片（显示占位提示）
}

const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6MB

const WELCOME: ChatMsg = {
  role: "assistant",
  text: "你好，我是 ROSGO2 智能助手（豆包 miniv2 多模态）。可以向我提问，或上传监控画面图片，我会给出警报等级（绿/黄/红/紫）、内容描述与建议操作。",
};

// ─── 对话历史持久化（localStorage，刷新页面后保留）────────────────────
// 图片 dataURL 不入 localStorage（6MB 图片会超出配额），只保留文字，
// 曾附图片的用户消息显示「已附图片」占位提示。
const STORAGE_KEY = "rosgo2-agent-chat";
const MAX_STORED = 30; // 最多保留最近 30 条，防止超配额

interface StoredMsg {
  role: "user" | "assistant";
  text: string;
  hadImage?: boolean;
}

function loadStoredMessages(): StoredMsg[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as StoredMsg[];
    if (!Array.isArray(stored) || stored.length === 0) return null;
    return stored.filter((m) => m && typeof m.text === "string");
  } catch {
    return null;
  }
}

export function AgentFloat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [mockMode, setMockMode] = useState(false);
  const chatBoxRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 自动滚动到底部
  useEffect(() => {
    const box = chatBoxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages, sending, open]);

  // 挂载后从 localStorage 恢复对话历史（避免 SSR 水合不一致，恢复放在 effect 中）
  useEffect(() => {
    const stored = loadStoredMessages();
    if (stored) {
      setMessages(
        stored.map((m) => ({
          role: m.role,
          text: m.text,
          hadImage: m.hadImage,
        }))
      );
    }
  }, []);

  // 对话变化时持久化历史（含图片的消息只存文字 + 占位标记）
  useEffect(() => {
    try {
      const stored: StoredMsg[] = messages
        .slice(-MAX_STORED)
        .map((m) => ({ role: m.role, text: m.text, ...(m.imageDataUrl ? { hadImage: true } : {}) }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      /* 存储失败（配额满等）静默，不影响聊天功能 */
    }
  }, [messages]);

  const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // 允许重复选择同一文件
    if (!file) return;
    setUploadError(null);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setUploadError("仅支持 jpeg / png / webp 图片");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError("图片不能超过 6MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageDataUrl(reader.result as string);
    reader.onerror = () => setUploadError("图片读取失败，请重试");
    reader.readAsDataURL(file);
  };

  const send = async () => {
    const text = input.trim();
    if ((!text && !imageDataUrl) || sending) return;
    const img = imageDataUrl;
    const userMsg: ChatMsg = { role: "user", text: text || "请分析这张图片", imageDataUrl: img ?? undefined };
    // 历史上下文只发文字（图片仅随最后一条用户消息发送），截取最近 10 条
    const history = [
      ...messages.map(({ role, text: t }) => ({ role, text: t })),
      { role: "user" as const, text: userMsg.text },
    ].slice(-10);

    setMessages((m) => [...m, userMsg]);
    setInput("");
    setImageDataUrl(null);
    setChatError(null);
    setSending(true);
    try {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.map(({ role, text: t }) => ({ role, text: t })),
          imageBase64: img ?? undefined,
        }),
      });
      const data: unknown = await res.json();
      if (!res.ok) {
        const msg =
          typeof data === "object" && data !== null && "message" in data
            ? String((data as { message: unknown }).message)
            : "智能体请求失败";
        throw new Error(msg);
      }
      const reply =
        typeof data === "object" && data !== null && "reply" in data
          ? String((data as { reply: unknown }).reply)
          : "（无回复）";
      setMessages((m) => [...m, { role: "assistant", text: reply }]);
      if (typeof data === "object" && data !== null && "mock" in data) {
        setMockMode(Boolean((data as { mock: unknown }).mock));
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <>
      {/* 悬浮气泡按钮 */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          aria-label="打开智能助手"
          title="ROSGO2 智能助手"
          className="fixed bottom-4 right-4 z-40 flex size-12 items-center justify-center rounded-full bg-accent text-white shadow-lg transition-transform hover:scale-105"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-6">
            <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3.5V6Z" />
            <path d="M12 10v.01M9 10v.01M15 10v.01" strokeLinecap="round" />
          </svg>
        </button>
      )}

      {/* 聊天面板
          注意：不能使用 .panel 类 —— 其 position: relative（非分层 CSS）会覆盖
          Tailwind 层的 fixed 工具类，导致面板落入文档流、跑到页面最底部。 */}
      {open && (
        <section className="fixed bottom-4 right-4 z-40 flex max-h-[75vh] w-[360px] flex-col gap-3 overflow-hidden rounded-lg border border-border bg-surface p-4 shadow-xl">
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold tracking-wide">ROSGO2 智能助手</h2>
              {mockMode && (
                <span className="rounded border border-warn/40 bg-warn/10 px-2 py-0.5 text-xs text-warn">
                  模拟模式
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setMessages([WELCOME])}
                className="text-xs text-ink-muted transition-colors hover:text-accent"
              >
                清空对话
              </button>
              <button
                onClick={() => setOpen(false)}
                aria-label="关闭智能助手"
                className="text-ink-muted transition-colors hover:text-ink"
              >
                ✕
              </button>
            </div>
          </header>

          {/* 消息区 */}
          <div
            ref={chatBoxRef}
            className="flex h-[320px] flex-col gap-3 overflow-y-auto rounded-md border border-border bg-surface-2/40 p-3"
          >
            {messages.map((msg, i) => (
              <div key={i} className={`flex flex-col gap-1 ${msg.role === "user" ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[85%] rounded-lg border px-3 py-2 text-sm leading-6 whitespace-pre-wrap ${
                    msg.role === "user"
                      ? "border-accent/40 bg-accent/10 text-ink"
                      : "border-border bg-surface text-ink"
                  }`}
                >
                  {msg.imageDataUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- 本地 data URL 预览
                    <img src={msg.imageDataUrl} alt="上传图片" className="mb-2 max-h-40 w-full rounded object-contain" />
                  )}
                  {msg.hadImage && !msg.imageDataUrl && (
                    <p className="mb-1 text-xs text-ink-muted">🖼 已附图片（历史恢复）</p>
                  )}
                  {msg.text}
                </div>
              </div>
            ))}
            {sending && <p className="text-xs text-ink-muted">智能体思考中…</p>}
          </div>

          {chatError && (
            <p className="rounded-md border border-critical/40 bg-critical/10 px-3 py-2 text-xs text-critical">
              {chatError}
            </p>
          )}

          {/* 图片预览 */}
          {imageDataUrl && (
            <div className="flex items-center gap-2 rounded-md border border-border bg-surface-2/40 px-3 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- 本地 data URL 预览 */}
              <img src={imageDataUrl} alt="待发送图片" className="max-h-16 rounded object-contain" />
              <span className="text-xs text-ink-muted">将随消息发送给智能体分析</span>
              <button
                onClick={() => setImageDataUrl(null)}
                className="ml-auto text-xs text-critical hover:underline"
              >
                移除
              </button>
            </div>
          )}
          {uploadError && <p className="text-xs text-critical">{uploadError}</p>}

          {/* 输入区 */}
          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={onPickImage}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              title="上传图片（≤6MB）"
              className="shrink-0 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-ink transition-colors hover:bg-accent/10"
            >
              🖼
            </button>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              rows={2}
              placeholder="向智能体提问，Enter 发送（Shift+Enter 换行）…"
              className="min-h-[52px] flex-1 resize-none rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
            />
            <button
              onClick={() => void send()}
              disabled={sending || (!input.trim() && !imageDataUrl)}
              className="shrink-0 rounded-md border border-accent/60 bg-accent/10 px-4 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent/20 disabled:opacity-40"
            >
              {sending ? "发送中…" : "发送"}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
