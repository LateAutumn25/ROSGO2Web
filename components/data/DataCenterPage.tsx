"use client";
/**
 * 数据中心：异常图片 / 异常视频的检索管理页（视频 App 样式网格）。
 * 顶部筛选面板（数据类型 / 采集时间 / 设备名称 / 地图名称，横向铺开）→
 * 工具条（删除 / 全选 / 批量下载 / 取消 / 翻页）→ 数据卡片网格。
 * 数据来源：告警记录（当前豆包分析历史经 /api/datacenter 提供），
 * 数据库接口预留（筛选参数即未来 SQL WHERE 条件）。
 */
import { useEffect, useMemo, useState } from "react";
import { useDevices } from "@/hooks/useDevices";
import { useMaps } from "@/hooks/useMaps";
import { EmptyState } from "@/components/ui/EmptyState";
import { DataCard } from "./DataCard";
import type { DataItem, PageResponse } from "@/lib/repo/types";

const selectCls =
  "rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-sm text-ink focus:outline-none focus:border-accent";

/** 采集时间下拉的年份范围（2020 → 今年）；TODO(数据库)：改为按数据实际范围生成 */
function yearOptions(): string[] {
  const current = new Date().getFullYear();
  const years: string[] = [];
  for (let y = current; y >= 2020; y--) years.push(String(y));
  return years;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0"));

export function DataCenterPage() {
  const { items: devices } = useDevices();
  const { items: maps } = useMaps();

  // 筛选状态
  const [type, setType] = useState("all");
  const [year, setYear] = useState("");
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");
  const [device, setDevice] = useState("");
  const [map, setMap] = useState("");
  const [page, setPage] = useState(1);

  // 结果与选择
  const [result, setResult] = useState<PageResponse<DataItem> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [downloading, setDownloading] = useState(false);
  const [tick, setTick] = useState(0); // 手动刷新（删除后立即重拉）

  // 查询参数（字符串形式，作为 effect 依赖）
  const paramsStr = useMemo(() => {
    const p = new URLSearchParams();
    if (type !== "all") p.set("type", type);
    if (year) p.set("year", year);
    if (month) p.set("month", month);
    if (day) p.set("day", day);
    if (device) p.set("device", device);
    if (map) p.set("map", map);
    p.set("page", String(page));
    p.set("pageSize", "12");
    return p.toString();
  }, [type, year, month, day, device, map, page]);

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    fetch(`/api/datacenter?${paramsStr}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as PageResponse<DataItem>;
      })
      .then((data) => {
        if (!disposed) {
          setResult(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (!disposed) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [paramsStr, tick]);

  const items = result?.items ?? [];
  const total = result?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 12));

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const it of items) next.add(it.id);
      return next;
    });
  };

  const removeSelected = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    try {
      await fetch(`/api/datacenter?ids=${encodeURIComponent(ids.join(","))}`, {
        method: "DELETE",
      });
      setSelected(new Set());
      setTick((v) => v + 1);
    } catch {
      /* 删除失败静默，下一次操作可重试 */
    }
  };

  const downloadSelected = async () => {
    const targets = items.filter((it) => selected.has(it.id) && it.type === "image" && it.imageName);
    if (targets.length === 0) return;
    setDownloading(true);
    try {
      for (const item of targets) {
        try {
          const res = await fetch(`/api/alarm/image?name=${encodeURIComponent(item.imageName!)}`);
          if (!res.ok) continue;
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${item.name}.jpg`;
          a.click();
          URL.revokeObjectURL(url);
        } catch {
          /* 单条下载失败跳过，继续其余 */
        }
      }
    } finally {
      setDownloading(false);
    }
  };

  const toolBtn =
    "rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink transition-colors hover:bg-accent/10 disabled:opacity-40 disabled:hover:bg-surface-2";

  return (
    <div className="mx-auto w-full space-y-4 p-4">
      {/* 筛选面板（横向铺开） */}
      <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">数据类型</span>
          <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className={selectCls}>
            <option value="all">全部</option>
            <option value="image">图片</option>
            <option value="video">视频（预留）</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">采集时间</span>
          <div className="flex items-center gap-1.5">
            <select
              value={year}
              onChange={(e) => { setYear(e.target.value); setPage(1); }}
              className={selectCls}
            >
              <option value="">年</option>
              {yearOptions().map((y) => (
                <option key={y} value={y}>{y}年</option>
              ))}
            </select>
            <select
              value={month}
              onChange={(e) => { setMonth(e.target.value); setPage(1); }}
              className={selectCls}
            >
              <option value="">月</option>
              {MONTHS.map((m) => (
                <option key={m} value={m}>{m}月</option>
              ))}
            </select>
            <select
              value={day}
              onChange={(e) => { setDay(e.target.value); setPage(1); }}
              className={selectCls}
            >
              <option value="">日</option>
              {DAYS.map((d) => (
                <option key={d} value={d}>{d}日</option>
              ))}
            </select>
          </div>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">设备名称</span>
          <select value={device} onChange={(e) => { setDevice(e.target.value); setPage(1); }} className={selectCls}>
            <option value="">全部设备</option>
            {devices.map((d) => (
              <option key={d.id} value={d.name}>{d.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">地图名称</span>
          <select value={map} onChange={(e) => { setMap(e.target.value); setPage(1); }} className={selectCls}>
            <option value="">全部地图</option>
            {maps.map((m) => (
              <option key={m.id} value={m.name}>{m.name}</option>
            ))}
          </select>
        </label>
      </section>

      {/* 工具条：删除 / 全选 / 批量下载 / 取消 / 翻页 */}
      <section className="panel bg-surface border border-border rounded-lg px-4 py-3 flex flex-wrap items-center gap-2">
        <button onClick={() => void removeSelected()} disabled={selected.size === 0} className={toolBtn}>
          删除（{selected.size}）
        </button>
        <button onClick={selectAll} disabled={items.length === 0} className={toolBtn}>
          全选
        </button>
        <button onClick={() => void downloadSelected()} disabled={downloading || selected.size === 0} className={toolBtn}>
          {downloading ? "下载中…" : "批量下载"}
        </button>
        <button onClick={() => setSelected(new Set())} disabled={selected.size === 0} className={toolBtn}>
          取消
        </button>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className={toolBtn}
          >
            上一页
          </button>
          <span className="num text-sm text-ink-muted">
            第 {page} / {totalPages} 页 · 共 {total} 条
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className={toolBtn}
          >
            下一页
          </button>
        </div>
      </section>

      {/* 数据网格 */}
      {error ? (
        <EmptyState title={`数据读取失败：${error}`} hint="请确认服务已启动后刷新页面" />
      ) : loading && !result ? (
        <EmptyState title="加载中…" />
      ) : items.length === 0 ? (
        <EmptyState
          title="暂无数据"
          hint="检测端告警分析记录会显示在这里（告警信息存入数据中心）"
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((it) => (
            <DataCard key={it.id} item={it} checked={selected.has(it.id)} onToggle={() => toggle(it.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
