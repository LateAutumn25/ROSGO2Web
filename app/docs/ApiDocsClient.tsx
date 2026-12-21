"use client";
/**
 * Swagger UI 渲染组件：使用 swagger-ui-dist 的自包含 SwaggerUIBundle。
 *
 * 两阶段加载 + 超时兜底：
 *   ① fetch /openapi.json（8s 超时）→ ② 动态 import 2.2MB 的 es-bundle（不阻塞页面水合）
 * 任何环节失败/卡死都会显示可见的中文诊断，而不是无限转圈。
 * 暗色模式由 Swagger UI 顶栏按钮切换。
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import "swagger-ui-dist/swagger-ui.css";
import { VideoProtocolsPanel } from "@/components/docs/VideoProtocolsPanel";
import { WebSocketProtocolsPanel } from "@/components/docs/WebSocketProtocolsPanel";

type Stage = "loading" | "ready" | "error";

export function ApiDocsClient() {
  const domRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage>("loading");
  const [statusText, setStatusText] = useState("正在加载接口定义…");
  const [error, setError] = useState("");
  // 已取到的接口定义（x-video-protocols 扩展块由 VideoProtocolsPanel 自行渲染，
  // Swagger UI 默认不显示自定义扩展）
  const [spec, setSpec] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    let cancelled = false;
    let instance: { unmount?: () => void } | null = null;
    let watchdog: ReturnType<typeof setTimeout> | null = null;

    const fail = (msg: string) => {
      if (cancelled) return;
      console.error("[docs] 接口文档加载失败:", msg);
      setError(msg);
      setStage("error");
    };

    (async () => {
      try {
        // 阶段 ①：取接口定义（超时转为可见错误）
        const res = await fetch("/openapi.json", { signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const specData = (await res.json()) as Record<string, unknown>;
        if (cancelled) return;
        setSpec(specData);

        // 阶段 ②：动态加载自包含 bundle（大 chunk 异步下载，不阻塞首屏水合）
        setStatusText("正在加载 Swagger UI 组件…");
        const mod = await import("swagger-ui-dist/swagger-ui-es-bundle.js");
        if (cancelled) return;
        const SwaggerUIBundle = mod.default;
        // 固定浅色主题：清除顶栏暗色切换的历史记录，避免上次的选择残留
        try {
          localStorage.removeItem("swagger-ui-theme");
        } catch {
          /* 忽略 */
        }
        if (!domRef.current) {
          fail("挂载节点丢失，请刷新页面重试");
          return;
        }
        instance = SwaggerUIBundle({
          domNode: domRef.current,
          spec: specData,
          docExpansion: "list",
          deepLinking: true,
        });
        setStage("ready");
      } catch (err) {
        fail(err instanceof Error ? err.message : String(err));
      }
    })();

    // 12s 兜底：任何环节卡死都给出可见提示（若稍后完成仍会正常显示）
    watchdog = setTimeout(() => {
      setStatusText("加载超时，请刷新页面（Ctrl+Shift+R）重试");
    }, 12000);

    return () => {
      cancelled = true;
      if (watchdog) clearTimeout(watchdog);
      try {
        instance?.unmount?.();
      } catch {
        /* 忽略 */
      }
      if (domRef.current) domRef.current.innerHTML = "";
    };
  }, []);

  return (
    <div className="min-h-screen bg-white p-4 text-gray-900">
      <div className="mx-auto mb-4 flex max-w-7xl items-center justify-between">
        <h1 className="text-lg font-semibold tracking-wide">API 接口文档</h1>
        <Link href="/" className="text-sm text-blue-600 hover:underline">
          ← 返回控制台
        </Link>
      </div>

      {/* WebSocket 与视频协议速览：渲染 openapi.json 的自定义 x-* 扩展 */}
      <WebSocketProtocolsPanel ext={spec?.["x-websocket-endpoints"]} />
      <VideoProtocolsPanel ext={spec?.["x-video-protocols"]} />

      {stage === "loading" && (
        <div className="mx-auto flex h-64 max-w-7xl items-center justify-center rounded-lg border border-gray-200 bg-white">
          <p className="text-sm text-gray-500">{statusText}</p>
        </div>
      )}
      {stage === "error" && (
        <div className="mx-auto flex h-64 max-w-7xl flex-col items-center justify-center gap-3 rounded-lg border border-red-300 bg-red-50">
          <p className="text-sm text-red-600">接口文档加载失败：{error}</p>
          <p className="text-xs text-gray-500">
            请确认开发服务器已启动（npm run dev）并检查 /openapi.json 是否可访问；
            若此前页面曾报错，请强制刷新（Ctrl+Shift+R）清除旧缓存。
          </p>
        </div>
      )}
      <div
        ref={domRef}
        className={`mx-auto max-w-7xl overflow-hidden rounded-lg border border-gray-200 bg-white ${
          stage !== "ready" ? "hidden" : ""
        }`}
      />

      <p className="mx-auto mt-4 max-w-7xl text-xs text-gray-500">
        提示：WebSocket 协议（/ws/robot 命令订阅、/ws/dashboard 看板推送）不在 Swagger 操作列表中，
        其说明显示在页面顶部「WebSocket 协议速览」；完整机器人端协议见机器狗端 API 对接文档。
      </p>
    </div>
  );
}
