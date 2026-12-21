"use client";
/**
 * 首页地图列表：右上角「+ 新增」按钮导入地图图片（数据来源数据库，当前文件持久化仓储）。
 */
import { useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { MapImportModal } from "@/components/maps/MapImportModal";
import { formatTime } from "@/lib/format";
import type { MapInfo } from "@/lib/repo/types";

export function MapListPanel({
  maps,
  onImported,
}: {
  maps: MapInfo[];
  /** 导入成功后回调（父组件触发列表重拉） */
  onImported: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
      <header className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">地图列表</h2>
        <div className="flex items-center gap-2">
          <Link href="/maps" className="text-xs text-accent hover:underline">
            地图管理 →
          </Link>
          <button
            onClick={() => setOpen(true)}
            className="flex items-center gap-1 rounded-md border border-accent/60 bg-accent/10 px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/20"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
            新增
          </button>
        </div>
      </header>

      {maps.length === 0 ? (
        <EmptyState title="暂无地图" hint="点击右上角「新增」导入地图图片，数据将存入数据库" />
      ) : (
        <ul className="flex max-h-64 flex-col divide-y divide-border overflow-y-auto">
          {maps.map((m) => (
            <li key={m.id} className="flex items-center gap-2 py-2">
              <span className="led led-muted" style={{ width: 6, height: 6 }} />
              <span className="truncate text-sm text-ink">{m.name}</span>
              <span
                className={`shrink-0 rounded border px-1.5 py-0.5 text-xs ${
                  m.mapType === "3D激光点云"
                    ? "border-accent/40 bg-accent/10 text-accent"
                    : "border-border bg-surface-2/40 text-ink-muted"
                }`}
              >
                {m.mapType}
              </span>
              <span className="num ml-auto shrink-0 text-xs text-ink-muted">
                导入于 {formatTime(m.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <MapImportModal open={open} onClose={() => setOpen(false)} onImported={onImported} />
    </section>
  );
}
