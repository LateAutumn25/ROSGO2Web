/**
 * 数据仓储（内存版）—— 数据库未搭建前的临时实现。
 * ⚠️ 仅服务端使用：本模块只被 app/api/** 路由 import（依赖 node:crypto，客户端 import 会报错）。
 * 数据保存在进程内存中（全部初始为空），进程重启即清空，符合当前「暂无数据库、数据为空」的预期。
 *
 * TODO(MySQL)：MySQL 建成后（mysql/docker-compose.yml + mysql/init/001_schema.sql），
 * 本模块整体替换为连接池查询，函数签名保持不变，前端/路由无需改动：
 *   listDevices()     → SELECT * FROM devices ORDER BY created_at DESC
 *   createDevice()    → INSERT INTO devices ...（code 重复 → ER_DUP_ENTRY → duplicate_code）
 *   updateDevice()    → UPDATE devices SET ... WHERE id=?（affected=0 → not_found）
 *   deleteDevices()   → DELETE FROM devices WHERE id IN (?)
 *   listMaps()        → SELECT * FROM maps ORDER BY created_at DESC
 *   createMap()       → INSERT INTO maps ...（map_type/image/point_cloud_file 同列名）
 *   deleteMaps()      → DELETE FROM maps WHERE id IN (?)
 *   hideDataItems()   → UPDATE data_items SET is_deleted=1 WHERE id IN (?)
 *   isDataHidden()    → SELECT 1 FROM data_items WHERE id=? AND is_deleted=1
 * 建议连接配置环境变量：MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DATABASE。
 */
import { randomUUID } from "node:crypto";
import type { Device, MapInfo } from "./types";

interface RepoStore {
  devices: Device[];
  maps: MapInfo[];
  /** 数据中心已删除条目的 id（TODO(MySQL)：对应 data_items.is_deleted=1） */
  hiddenDataIds: Set<string>;
}

function createRepo(): RepoStore {
  return { devices: [], maps: [], hiddenDataIds: new Set() };
}

// 仓储对象锚定在 globalThis 上：next dev 热重载重新求值模块时不丢数据
// （进程重启仍会重置，见文件头说明）
const g = globalThis as typeof globalThis & { __go2Repo?: RepoStore };
export const repo: RepoStore = (g.__go2Repo ??= createRepo());

/** 仓储操作结果：ok 或业务错误码（由 API 路由映射为 HTTP 状态码） */
export type RepoResult<T> = { ok: true; data: T } | { ok: false; error: "duplicate_code" | "not_found" };

// ─── 设备 ────────────────────────────────────────────────────────────

/** 设备列表（新 → 旧） */
export function listDevices(): Device[] {
  return [...repo.devices].sort((a, b) => b.createdAt - a.createdAt);
}

/** 新增设备（设备编号 code 全局唯一，重复返回 duplicate_code） */
export function createDevice(input: Omit<Device, "id" | "createdAt">): RepoResult<Device> {
  const code = input.code.trim();
  if (repo.devices.some((d) => d.code === code)) return { ok: false, error: "duplicate_code" };
  const device: Device = {
    ...input,
    code,
    id: randomUUID(),
    createdAt: Date.now(),
  };
  repo.devices.push(device);
  return { ok: true, data: device };
}

/** 更新设备（编号与其他设备冲突返回 duplicate_code，id 不存在返回 not_found） */
export function updateDevice(id: string, patch: Partial<Omit<Device, "id" | "createdAt">>): RepoResult<Device> {
  const index = repo.devices.findIndex((d) => d.id === id);
  if (index < 0) return { ok: false, error: "not_found" };
  const code = patch.code?.trim();
  if (code !== undefined && repo.devices.some((d) => d.id !== id && d.code === code)) {
    return { ok: false, error: "duplicate_code" };
  }
  const next: Device = { ...repo.devices[index], ...patch, code: code ?? repo.devices[index].code };
  repo.devices[index] = next;
  return { ok: true, data: next };
}

/** 批量删除设备，返回删除数量 */
export function deleteDevices(ids: string[]): number {
  const set = new Set(ids);
  const before = repo.devices.length;
  repo.devices = repo.devices.filter((d) => !set.has(d.id));
  return before - repo.devices.length;
}

// ─── 地图 ────────────────────────────────────────────────────────────

/** 地图列表（新 → 旧） */
export function listMaps(): MapInfo[] {
  return [...repo.maps].sort((a, b) => b.createdAt - a.createdAt);
}

/** 导入地图 */
export function createMap(input: Omit<MapInfo, "id" | "createdAt">): RepoResult<MapInfo> {
  const map: MapInfo = {
    ...input,
    name: input.name.trim(),
    id: randomUUID(),
    createdAt: Date.now(),
  };
  repo.maps.push(map);
  return { ok: true, data: map };
}

/** 批量删除地图，返回删除数量 */
export function deleteMaps(ids: string[]): number {
  const set = new Set(ids);
  const before = repo.maps.length;
  repo.maps = repo.maps.filter((m) => !set.has(m.id));
  return before - repo.maps.length;
}

// ─── 数据中心条目（删除 = 隐藏，数据源见 /api/datacenter）─────────────

/** 隐藏条目（软删除），返回本次新隐藏的数量 */
export function hideDataItems(ids: string[]): number {
  let added = 0;
  for (const id of ids) {
    if (!repo.hiddenDataIds.has(id)) {
      repo.hiddenDataIds.add(id);
      added += 1;
    }
  }
  return added;
}

export function isDataHidden(id: string): boolean {
  return repo.hiddenDataIds.has(id);
}
