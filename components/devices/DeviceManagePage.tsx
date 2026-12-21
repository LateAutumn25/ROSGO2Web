"use client";
/**
 * 设备管理：页面上部工具栏（添加设备 / 全选 / 删除），
 * 右侧设备列表（与控制中心同设计，叶子带复选框批量操作），选择设备后中间展示设备信息。
 *   设备名称（醒目黑体）→ 选项卡：基本信息 | 查看轨迹 | 设备设置
 *   查看轨迹 → 悬浮板显示设备启用地图预览（后序完善轨迹数据）；
 *   设备设置 → 悬浮板编辑 设备名称/设备编号/设备类型/IP地址。
 * 数据来源数据库（当前 /api/devices 文件持久化仓储）。
 */
import { useEffect, useState } from "react";
import { useDevices } from "@/hooks/useDevices";
import { useMaps } from "@/hooks/useMaps";
import { DeviceTree, buildDeviceTree } from "@/components/ui/DeviceTree";
import { EmptyState } from "@/components/ui/EmptyState";
import { Modal } from "@/components/ui/Modal";
import { SidePanel } from "@/components/ui/SidePanel";
import { DeviceFormModal } from "./DeviceFormModal";
import type { Device, DeviceCategory } from "@/lib/repo/types";

const toolBtn =
  "rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink transition-colors hover:bg-accent/10 disabled:opacity-40";

/** 分类占位图标（无设备图片时显示） */
function CategoryIcon({ category, className }: { category: DeviceCategory; className: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className={className}>
      {category === "机器狗" && (
        <>
          <rect x="8" y="10" width="8" height="8" rx="1.5" />
          <path d="M10 10V8.5A2.5 2.5 0 0 1 12.5 6h0A2.5 2.5 0 0 1 15 8.5V10" />
          <path d="M9 18h6" />
        </>
      )}
      {category === "无人车" && (
        <>
          <rect x="5" y="11" width="14" height="7" rx="2" />
          <circle cx="9" cy="18" r="1.5" />
          <circle cx="15" cy="18" r="1.5" />
          <path d="M5 14H3v3h2M19 14h2v3h-2" />
        </>
      )}
      {category === "无人机" && (
        <>
          <circle cx="12" cy="12" r="2" />
          <path d="M12 10V4M12 20v-6M10 4h4M4 12l3-2 3 2-3 2-3-2ZM20 12l-3-2-3 2 3 2 3-2Z" />
        </>
      )}
    </svg>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-3 py-2.5 last:border-b-0">
      <span className="text-sm text-ink-muted">{label}</span>
      <span className="text-sm font-medium text-ink">{value}</span>
    </div>
  );
}

type Tab = "basic" | "track" | "settings";

export function DeviceManagePage() {
  const { items: devices, refresh: refreshDevices } = useDevices();
  const { items: maps } = useMaps();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("basic");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  // 批量操作：右侧树叶子复选框勾选集合
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  const selected: Device | null = devices.find((d) => d.id === selectedId) ?? null;
  const tree = buildDeviceTree(devices);

  // 设备被删除后清除选中与勾选
  useEffect(() => {
    if (selectedId && !devices.some((d) => d.id === selectedId)) setSelectedId(null);
    setChecked((prev) => {
      const ids = new Set(devices.map((d) => d.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [devices, selectedId]);

  // 切换设备时回到基本信息页
  const selectDevice = (id: string) => {
    setSelectedId(id);
    setTab("basic");
  };

  const toggleCheck = (id: string) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 全选：全部已勾选时点击取消全选，否则全选
  const toggleSelectAll = () => {
    setChecked((prev) => {
      if (prev.size === devices.length && devices.length > 0) return new Set();
      return new Set(devices.map((d) => d.id));
    });
  };

  const removeChecked = async () => {
    if (checked.size === 0 || deleting) return;
    setDeleting(true);
    try {
      await fetch(`/api/devices?ids=${encodeURIComponent([...checked].join(","))}`, { method: "DELETE" });
      setChecked(new Set());
      refreshDevices();
    } catch {
      /* 删除失败静默，可重试 */
    } finally {
      setDeleting(false);
    }
  };

  const selectedMap = selected?.mapId ? maps.find((m) => m.id === selected.mapId) ?? null : null;

  return (
    <div className="flex min-h-screen">
      {/* 中间：工具栏 + 设备信息 */}
      <div className="mx-auto w-full max-w-4xl min-w-0 flex-1 space-y-4 p-4">
        {/* 页面上部工具栏：添加设备 / 全选 / 删除 */}
        <header className="panel bg-surface border border-border rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-wide">设备管理</h1>
            <span className="text-xs text-ink-muted">共 {devices.length} 台设备</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => setAddOpen(true)} className={toolBtn}>
              添加设备
            </button>
            <button onClick={toggleSelectAll} disabled={devices.length === 0} className={toolBtn}>
              全选
            </button>
            <button onClick={() => void removeChecked()} disabled={checked.size === 0 || deleting} className={toolBtn}>
              {deleting ? "删除中…" : `删除（${checked.size}）`}
            </button>
          </div>
        </header>

        {!selected ? (
          <EmptyState
            title={devices.length === 0 ? "暂无设备" : "请从右侧选择设备"}
            hint="点击上方「添加设备」录入设备，勾选右侧设备可批量删除（数据来源数据库）"
            className="mt-4"
          />
        ) : (
          <>
            {/* 设备名称（醒目黑体） */}
            <header className="panel bg-surface border border-border rounded-lg px-4 py-3 flex items-center gap-3">
              {selected.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- 本地 data URL 预览
                <img src={selected.image} alt={selected.name} className="max-h-12 rounded object-contain" />
              ) : (
                <span className="flex size-12 items-center justify-center rounded-md border border-border bg-surface-2 text-ink-muted">
                  <CategoryIcon category={selected.category} className="size-7" />
                </span>
              )}
              <div>
                <h1 className="text-lg font-bold tracking-wide text-ink">{selected.name}</h1>
                <p className="num text-xs text-ink-muted">{selected.code} · {selected.ip}</p>
              </div>
            </header>

            {/* 选项卡：基本信息 | 查看轨迹 | 设备设置 */}
            <nav className="flex items-center gap-4 border-b border-border px-1 text-sm" aria-label="设备信息选项卡">
              {(
                [
                  ["basic", "基本信息"],
                  ["track", "查看轨迹"],
                  ["settings", "设备设置"],
                ] as [Tab, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => {
                    if (key === "track") setTrackOpen(true);
                    else if (key === "settings") setSettingsOpen(true);
                    setTab(key);
                  }}
                  className={`-mb-px border-b-2 px-2 py-2 font-medium transition-colors ${
                    tab === key
                      ? "border-accent text-accent"
                      : "border-transparent text-ink-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>

            {/* 基本信息 */}
            {tab === "basic" && (
              <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
                <h2 className="text-sm font-semibold text-ink-muted tracking-wide">基本信息</h2>
                <div className="overflow-hidden rounded-md border border-border">
                  <InfoRow label="设备类型" value={selected.type} />
                  <InfoRow
                    label="设备图片"
                    value={
                      selected.image ? (
                        // eslint-disable-next-line @next/next/no-img-element -- 本地 data URL 预览
                        <img src={selected.image} alt={selected.name} className="max-h-24 rounded object-contain" />
                      ) : (
                        <span className="flex items-center gap-2 text-ink-muted">
                          <CategoryIcon category={selected.category} className="size-5" />
                          {selected.category}（占位图标）
                        </span>
                      )
                    }
                  />
                  <InfoRow label="设备名称" value={selected.name} />
                  <InfoRow label="IP 地址" value={<span className="num">{selected.ip}</span>} />
                  <InfoRow label="设备编号" value={<span className="num">{selected.code}</span>} />
                  <InfoRow label="设备分类" value={selected.category} />
                  <InfoRow label="绑定地图" value={selectedMap ? selectedMap.name : "--"} />
                </div>
              </section>
            )}

            {tab === "track" && (
              <EmptyState
                title="轨迹查看（后序完善）"
                hint="点击上方「查看轨迹」按钮打开悬浮板，查看设备启用地图与轨迹数据"
              />
            )}
            {tab === "settings" && (
              <EmptyState
                title="设备设置"
                hint="点击上方「设备设置」按钮打开悬浮板，编辑设备名称/编号/类型/IP 地址"
              />
            )}
          </>
        )}
      </div>

      {/* 右：设备列表（与控制中心同设计，叶子带复选框） */}
      <SidePanel title="设备列表" collapsed={panelCollapsed} onCollapseChange={setPanelCollapsed}>
        {devices.length === 0 ? (
          <EmptyState
            title="暂无设备"
            hint="点击「添加设备」录入后，按分类显示在这里（数据来源数据库）"
            className="mt-2 py-6"
          />
        ) : (
          <DeviceTree
            root={tree}
            selectedId={selectedId}
            onSelect={selectDevice}
            checkedIds={checked}
            onToggleCheck={toggleCheck}
          />
        )}
      </SidePanel>

      {/* 查看轨迹：悬浮板（设备启用地图预览，后序完善） */}
      <Modal open={trackOpen} onClose={() => setTrackOpen(false)} title={`查看轨迹：${selected?.name ?? ""}`} wide>
        {selectedMap && selectedMap.image ? (
          <div className="relative overflow-hidden rounded-md border border-border bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element -- 导入地图为本地 data URL 预览 */}
            <img src={selectedMap.image} alt={selectedMap.name} className="max-h-72 w-full object-contain" />
            <div className="absolute bottom-2 left-2 rounded bg-bg/80 px-2 py-1 text-xs text-ink">
              {selectedMap.name}
            </div>
          </div>
        ) : (
          <EmptyState
            title="暂无轨迹地图"
            hint={
              selected?.mapId
                ? "设备绑定的地图图片缺失"
                : "设备未绑定地图（可在设备设置中绑定，后序完善轨迹数据）"
            }
          />
        )}
        <p className="text-xs text-ink-muted">
          TODO(数据库)：轨迹数据（路线点/行进路径）接入后在此展示，当前仅显示设备启用的地图预览。
        </p>
      </Modal>

      {/* 设备设置：悬浮板（编辑设备信息） */}
      <DeviceFormModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        device={selected}
        onSaved={refreshDevices}
        maps={maps}
      />

      {/* 添加设备（工具栏） */}
      <DeviceFormModal open={addOpen} onClose={() => setAddOpen(false)} onSaved={refreshDevices} maps={maps} />
    </div>
  );
}
