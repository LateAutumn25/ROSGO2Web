"use client";
/**
 * 地图管理：地图添加（导入地图）/ 删除 + 地图视窗 + 右侧地图列表（与控制中心设备列表同设计）。
 * 结构：全部{地图1,地图2,…}；底部地图信息面板（线路长度/建图时间/点数量/点密度/面积，
 * 横向排列，无则显示 "--"）。
 * 支持两种地图类型：普通图片地图（直接渲染图片）/ 3D激光点云雷达图（渲染预留，当前展示占位）。
 * 数据来源数据库（当前 /api/maps 文件持久化仓储）。
 */
import { useState } from "react";
import { useMaps } from "@/hooks/useMaps";
import { DeviceTree, buildMapTree } from "@/components/ui/DeviceTree";
import { EmptyState } from "@/components/ui/EmptyState";
import { SidePanel } from "@/components/ui/SidePanel";
import { MapImportModal } from "./MapImportModal";
import type { MapInfo } from "@/lib/repo/types";

const toolBtn =
  "rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink transition-colors hover:bg-accent/10 disabled:opacity-40";

/** 地图信息单元格（横向排列）：标签 + 数值，无数据显示 "--" */
function InfoCell({ label, value, num = false }: { label: string; value: string; num?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-md border border-border bg-surface-2/40 px-3 py-2">
      <span className="truncate text-xs text-ink-muted">{label}</span>
      <span className={`truncate text-sm font-medium text-ink ${num ? "num" : ""}`} title={value}>
        {value}
      </span>
    </div>
  );
}

export function MapManagePage() {
  const { items: maps, refresh: refreshMaps } = useMaps();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);

  const selected: MapInfo | null = maps.find((m) => m.id === selectedId) ?? null;
  const tree = buildMapTree(maps);

  const removeSelected = async () => {
    if (!selected || deleting) return;
    setDeleting(true);
    try {
      await fetch(`/api/maps?ids=${encodeURIComponent(selected.id)}`, { method: "DELETE" });
      setSelectedId(null);
      refreshMaps();
    } catch {
      /* 删除失败静默，可重试 */
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* 左：视窗 + 工具条 + 地图信息 */}
      <div className="mx-auto w-full max-w-4xl min-w-0 flex-1 space-y-4 p-4">
        <header className="panel bg-surface border border-border rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-wide">地图管理</h1>
            <span className="text-xs text-ink-muted">共 {maps.length} 张地图</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setImportOpen(true)} className={toolBtn}>
              添加（导入地图）
            </button>
            <button onClick={() => void removeSelected()} disabled={!selected || deleting} className={toolBtn}>
              {deleting ? "删除中…" : "删除选中地图"}
            </button>
          </div>
        </header>

        {/* 地图视窗：按地图类型渲染 */}
        <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-ink-muted tracking-wide">地图视窗</h2>
          {!selected ? (
            <EmptyState
              title={maps.length === 0 ? "暂无地图" : "请从右侧选择地图"}
              hint="点击上方「添加」导入地图（支持普通图片与 3D 激光点云），数据将存入数据库"
              className="min-h-[280px] justify-center"
            />
          ) : selected.mapType === "3D激光点云" ? (
            /* 3D 激光点云雷达图：渲染预留（TODO：接入 three.js 等点云渲染后展示真实点云） */
            <div className="relative flex min-h-[280px] w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-md border border-border bg-black">
              <span className="led led-muted" />
              <p className="text-sm font-medium text-ink-muted">3D 激光点云（渲染预留）</p>
              <p className="num text-xs text-ink-muted">
                {selected.pointCloudFile ? `已导入点云文件：${selected.pointCloudFile}` : "暂无点云文件"}
              </p>
              <p className="text-xs text-ink-muted">TODO(3D)：点云渲染接入后在此展示可旋转/缩放的雷达图</p>
              <div className="absolute bottom-2 left-2 rounded bg-bg/80 px-2 py-1 text-xs text-ink">
                {selected.name} · 3D激光点云
              </div>
            </div>
          ) : (
            <div className="relative w-full overflow-hidden rounded-md border border-border bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element -- 导入地图为本地 data URL 预览 */}
              <img
                src={selected.image ?? undefined}
                alt={selected.name}
                className="max-h-[420px] w-full object-contain"
              />
              <div className="absolute bottom-2 left-2 rounded bg-bg/80 px-2 py-1 text-xs text-ink">
                {selected.name}
              </div>
            </div>
          )}
        </section>

        {/* 地图信息（横向排列，无信息显示 --） */}
        <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-ink-muted tracking-wide">
            地图信息{selected ? `：${selected.name}` : ""}
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            <InfoCell
              label="线路长度"
              value={selected?.lineLength != null ? `${selected.lineLength} m` : "--"}
              num={selected?.lineLength != null}
            />
            <InfoCell label="建图时间" value={selected?.buildTime ?? "--"} />
            <InfoCell
              label="点数量"
              value={selected?.pointCount != null ? `${selected.pointCount} 个` : "--"}
              num={selected?.pointCount != null}
            />
            <InfoCell
              label="点密度"
              value={selected?.pointDensity != null ? `${selected.pointDensity} 个/m` : "--"}
              num={selected?.pointDensity != null}
            />
            <InfoCell
              label="面积"
              value={selected?.area != null ? `${selected.area} m²` : "--"}
              num={selected?.area != null}
            />
          </div>
        </section>
      </div>

      {/* 右：地图列表（与控制中心设备列表同设计：全部{地图1,地图2}） */}
      <SidePanel title="地图列表" collapsed={panelCollapsed} onCollapseChange={setPanelCollapsed}>
        {maps.length === 0 ? (
          <EmptyState
            title="暂无地图"
            hint="点击「添加」导入地图（数据来源数据库）"
            className="mt-2 py-6"
          />
        ) : (
          <DeviceTree root={tree} selectedId={selectedId} onSelect={setSelectedId} />
        )}
      </SidePanel>

      <MapImportModal open={importOpen} onClose={() => setImportOpen(false)} onImported={refreshMaps} />
    </div>
  );
}
