"use client";
/**
 * 通用轮询 hook：按固定间隔调用 fetcher，返回 { data, error, updatedAt }。
 * - fetcher 返回 null 表示"暂无数据"（不视为错误，如 404 → 无告警）
 * - fetcher 抛错记录到 error（如网络失败），下一轮自动重试
 * - 组件卸载 / fetcher 变化时清理定时器；默认每次请求 5s 超时由 fetcher 自行控制
 */
import { useEffect, useRef, useState } from "react";

export interface PollingState<T> {
  data: T | null;
  error: string | null;
  /** 最近一次成功时间（ms），用于计算数据新鲜度 */
  updatedAt: number | null;
}

export function usePolling<T>(
  fetcher: (() => Promise<T | null>) | null,
  intervalMs: number
): PollingState<T> {
  const [state, setState] = useState<PollingState<T>>({ data: null, error: null, updatedAt: null });
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!fetcher) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      try {
        const data = await fetcherRef.current!();
        if (!disposed) {
          setState({ data, error: null, updatedAt: Date.now() });
        }
      } catch (err) {
        if (!disposed) {
          setState((s) => ({ ...s, error: err instanceof Error ? err.message : String(err) }));
        }
      } finally {
        if (!disposed) timer = setTimeout(() => void tick(), intervalMs);
      }
    };

    void tick();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
    };
  }, [fetcher, intervalMs]);

  return state;
}
