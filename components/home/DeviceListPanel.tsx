"use client";
/**
 * 首页设备列表：右上角「+ 新增」按钮录入设备（数据来源数据库，当前文件持久化仓储）。
 */
import { useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { DeviceFormModal } from "@/components/devices/DeviceFormModal";
import type { Device, MapInfo } from "@/lib/repo/types";

export function DeviceListPanel({
  devices,
  maps,
  onSaved,
}: {
  devices: Device[];
  /** 地图列表（新增设备时可选绑定地图） */
  maps: MapInfo[];
  /** 新增成功后回调（父组件触发列表重拉） */
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
      <header className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">设备列表</h2>
        <div className="flex items-center gap-2">
          <Link href="/devices" className="text-xs text-accent hover:underline">
            设备管理 →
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

      {devices.length === 0 ? (
        <EmptyState title="暂无设备" hint="点击右上角「新增」录入设备，数据将存入数据库" />
      ) : (
        <ul className="flex max-h-64 flex-col divide-y divide-border overflow-y-auto">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center gap-2 py-2">
              <span className="led led-muted" style={{ width: 6, height: 6 }} />
              <span className="truncate text-sm text-ink">{d.name}</span>
              <span className="num ml-auto shrink-0 text-xs text-ink-muted">
                {d.code} · {d.ip}
              </span>
            </li>
          ))}
        </ul>
      )}

      <DeviceFormModal open={open} onClose={() => setOpen(false)} onSaved={onSaved} maps={maps} />
    </section>
  );
}
