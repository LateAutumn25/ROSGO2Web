"use client";
/**
 * 智能体窗口：豆包 miniv2 多模态对话（文字 + 可选图片）+ yolo 截图分析历史。
 * 聊天经 POST /api/agent/chat 由服务端调豆包（API key 不出浏览器）；
 * 历史来自 /api/alarm/history（doubao 智能体对 yolo 截图的自动分析记录）。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { AlarmResult } from "@/types";
import { usePolling } from "@/hooks/usePolling";

interface ChatMsg {
  role: "user" | "assistant";
  text: string;
  imageDataUrl?: string; // 仅用户消息
}

const MAX_IMAGE_BYTES = 6 * 1024 * 1024; // 6MB

const LEVEL_CHIP: Record<AlarmResult["alert_level"], string> = {
  绿: "border-ok/40 bg-ok/10 text-ok",
  黄: "border-warn/40 bg-warn/10 text-warn",
  红: "border-critical/40 bg-critical/10 text-critical",
  紫: "border-violet/40 bg-violet/10 text-violet",
};

const WELCOME: ChatMsg = {
  role: "assistant",
  text: "你好，我是 Go2 巡逻监控智能助手（豆包 miniv2 多模态）。可以向我提问，或上传监控画面图片，我会给出警报等级（绿/黄/红/紫）、内容描述与建议操作。",
};

export function AgentPage() {
  const [messages, setMessages] = useState<ChatMsg[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [mockMode, setMockMode] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const chatBoxRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 自动滚动到底部
  useEffect(() => {
    const box = chatBoxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages, sending]);

  // 分析历史轮询
  const fetchHistory = useCallback(async (): Promise<AlarmResult[]> => {
    const res = await fetch("/api/alarm/history", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { items: AlarmResult[] };
    return data.items;
  }, []);
  const { data: history, error: historyError } = usePolling(fetchHistory, 5000);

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
    const history = [...messages.map(({ role, text: t }) => ({ role, text: t })), { role: "user" as const, text: userMsg.text }].slice(-10);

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
    <div className="mx-auto w-full space-y-4 p-4">
      <header className="panel bg-surface border border-border rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold tracking-wide">智能体窗口</h1>
          <span className="text-xs text-ink-muted">豆包 miniv2 多模态</span>
        </div>
        {mockMode && (
          <span className="rounded border border-warn/40 bg-warn/10 px-2 py-0.5 text-xs text-warn">
            模拟模式（未配置 DOUBAO_API_KEY）
          </span>
        )}
        {history && history.length > 0 && (
          <span className="text-xs text-ink-muted">累计自动分析 {history.length} 条</span>
        )}
      </header>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
        {/* 左：聊天对话 */}
        <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3 xl:col-span-7">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-muted tracking-wide">与智能体对话</h2>
            <button
              onClick={() => setMessages([WELCOME])}
              className="text-xs text-ink-muted hover:text-accent transition-colors"
            >
              清空对话
            </button>
          </header>

          {/* 消息区 */}
          <div ref={chatBoxRef} className="flex h-[420px] flex-col gap-3 overflow-y-auto rounded-md border border-border bg-surface-2/40 p-3">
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
              className="shrink-0 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm text-ink hover:bg-accent/10 transition-colors"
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

        {/* 右：分析历史 */}
        <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3 xl:col-span-5">
          <header className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-muted tracking-wide">yolo 截图分析历史</h2>
            <span className="text-xs text-ink-muted">自动识别 → 豆包分析</span>
          </header>

          <div className="flex max-h-[560px] flex-col gap-2 overflow-y-auto">
            {historyError ? (
              <p className="text-xs text-critical">历史读取失败：{historyError}</p>
            ) : !history || history.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border bg-surface-2/40 py-8 text-center">
                <span className="led led-muted" />
                <p className="text-sm text-ink-muted">暂无分析记录 —— yolo 抓帧触发豆包分析后会显示在这里</p>
              </div>
            ) : (
              history.map((item, i) => (
                <button
                  key={item.image + item.analyzed_at}
                  onClick={() => setExpanded(expanded === i ? null : i)}
                  className="rounded-md border border-border bg-surface-2/40 p-3 text-left transition-colors hover:bg-accent/5"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`shrink-0 rounded border px-2 py-0.5 text-xs font-bold ${LEVEL_CHIP[item.alert_level]}`}
                    >
                      {item.alert_level}
                    </span>
                    <span className="num truncate text-xs text-ink-muted">{item.image}</span>
                    {item.analyzed_at && (
                      <span className="num ml-auto shrink-0 text-xs text-ink-muted">{item.analyzed_at}</span>
                    )}
                  </div>
                  <p className={`mt-2 text-sm leading-5 text-ink ${expanded === i ? "" : "line-clamp-2"}`}>
                    {item.description}
                  </p>
                  {expanded === i && (
                    <div className="mt-2 rounded bg-surface px-3 py-2 text-xs text-ink-muted leading-5">
                      <p>
                        <span className="font-semibold text-ink">建议操作：</span>
                        {item.suggestion}
                      </p>
                      {item.created_at && (
                        <p className="mt-1">
                          <span className="font-semibold text-ink">截图时间：</span>
                          {item.created_at}
                        </p>
                      )}
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
