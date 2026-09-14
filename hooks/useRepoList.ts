"use client";
/**
 * 列表轮询 hook（设备 / 地图等仓储列表共用，数据库接口预留）。
 * 语义同 usePolling（固定间隔轮询 + 错误自动重试），额外提供 refresh()
 * 供表单提交成功后立即重拉，不必等下一个轮询周期。
 * TODO(MySQL)：数据库建成后 /api/* 返回真实数据，本 hook 无需改动。
 */
import { useCallback, useEffect, useState } from "react";

export interface RepoListState<T> {
  items: T[];
  error: string | null;
  /** 手动刷新：立即重拉一次（并重启轮询周期） */
  refresh: () => void;
}

export function useRepoList<T>(url: string, intervalMs = 5000): RepoListState<T> {
  const [items, setItems] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;

    const load = async () => {
      if (running) return;
      running = true;
      try {
        const res = await fetch(url, {
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { items: T[] };
        if (!disposed) {
          setItems(data.items);
          setError(null);
        }
      } catch (err) {
        if (!disposed) setError(err instanceof Error ? err.message : String(err));
      } finally {
        running = false;
        if (!disposed) timer = setTimeout(() => void load(), intervalMs);
      }
    };

    void load();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
    };
  }, [url, intervalMs, tick]);

  const refresh = useCallback(() => setTick((v) => v + 1), []);
  return { items, error, refresh };
}
