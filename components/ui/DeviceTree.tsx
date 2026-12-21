"use client";
/**
 * 通用分类树（控制中心 / 设备管理右侧设备列表、地图管理右侧地图列表共用）。
 * 结构：全部{分类1{设备1,设备2},分类2{...}}；父节点可折叠，叶子可选中。
 * 数据来源于数据库（当前 /api/devices、/api/maps 文件持久化仓储）。
 */
import { useState } from "react";
import type { Device, MapInfo } from "@/lib/repo/types";

export interface TreeNode {
  id: string;
  label: string;
  count?: number;
  children?: TreeNode[];
}

/** 设备列表 → 树：全部 → 机器狗 / 无人车 / 无人机 → 设备 */
export function buildDeviceTree(devices: Device[]): TreeNode {
  const buckets = new Map<string, Device[]>();
  for (const d of devices) {
    const list = buckets.get(d.category) ?? [];
    list.push(d);
    buckets.set(d.category, list);
  }
  // 分类顺序固定；未知分类（数据异常）兜底放最后
  const order = ["机器狗", "无人车", "无人机"];
  const keys = [...order, ...[...buckets.keys()].filter((k) => !order.includes(k))];
  const children = keys
    .filter((k) => buckets.has(k))
    .map((k) => ({
      id: `cat:${k}`,
      label: k,
      count: buckets.get(k)!.length,
      children: buckets.get(k)!.map((d) => ({ id: d.id, label: d.name })),
    }));
  return { id: "all", label: "全部", count: devices.length, children };
}

/** 地图列表 → 树：全部 → 地图 */
export function buildMapTree(maps: MapInfo[]): TreeNode {
  return {
    id: "all",
    label: "全部",
    count: maps.length,
    children: maps.map((m) => ({ id: m.id, label: m.name })),
  };
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
    >
      <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DeviceTree({
  root,
  selectedId,
  onSelect,
  checkedIds,
  onToggleCheck,
}: {
  root: TreeNode;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** 提供后叶子节点显示复选框（设备管理批量操作模式） */
  checkedIds?: ReadonlySet<string>;
  onToggleCheck?: (id: string) => void;
}) {
  // 折叠状态集合（缺省 = 展开）
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const checkable = !!onToggleCheck;

  const renderNode = (node: TreeNode, depth: number) => {
    const hasChildren = !!node.children && node.children.length > 0;
    const isLeaf = !node.children;
    const isCollapsed = collapsed.has(node.id);
    const selected = selectedId === node.id;
    return (
      <div key={node.id}>
        <button
          onClick={() => {
            if (isLeaf) {
              onSelect(node.id);
              return;
            }
            setCollapsed((prev) => {
              const next = new Set(prev);
              if (next.has(node.id)) next.delete(node.id);
              else next.add(node.id);
              return next;
            });
          }}
          className={`flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
            selected
              ? "bg-accent/10 font-medium text-accent"
              : "text-ink hover:bg-surface-2"
          }`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          {hasChildren && <Chevron open={!isCollapsed} />}
          {isLeaf && checkable && (
            <input
              type="checkbox"
              checked={checkedIds?.has(node.id) ?? false}
              onChange={() => onToggleCheck?.(node.id)}
              onClick={(e) => e.stopPropagation()} // 复选框不触发选中
              className="size-3.5 shrink-0 accent-(--color-accent)"
              aria-label={`选择 ${node.label}`}
            />
          )}
          {isLeaf && (
            <span
              className={`led led-muted ${checkable ? "" : "ml-3.5"}`}
              style={{ width: 6, height: 6 }}
            />
          )}
          <span className="truncate">{node.label}</span>
          {node.count !== undefined && (
            <span className="num ml-auto shrink-0 text-xs text-ink-muted">{node.count}</span>
          )}
        </button>
        {hasChildren && !isCollapsed && (
          <div>{node.children!.map((c) => renderNode(c, depth + 1))}</div>
        )}
      </div>
    );
  };

  return <div className="flex flex-col gap-0.5">{renderNode(root, 0)}</div>;
}
