/**
 * 平台数据模型（前端页面与 API 路由共享，客户端可安全 import）。
 *
 * 数据库尚未搭建：当前数据由 lib/repo/store.ts 文件持久化仓储暂存（全部初始为空），
 * 页面通过 /api/devices、/api/maps、/api/datacenter 读写，预留数据库接口。
 * MySQL 建成后（见 mysql/init/001_schema.sql），仓储层替换为 SQL 查询，
 * 本文件类型与建表字段保持一致即可，前端无需改动。
 */
import { z } from "zod";
import { ALERT_LEVELS } from "@/types";
import type { AlertLevel } from "@/types";

// ─── 设备（devices 表）──────────────────────────────────────────────

/** 设备分类（设备树一级分组：全部 → 分类 → 设备） */
export const DEVICE_CATEGORIES = ["机器狗", "无人车", "无人机"] as const;
export type DeviceCategory = (typeof DEVICE_CATEGORIES)[number];

export interface Device {
  id: string;
  /** 设备名称，如「测试1号狗」 */
  name: string;
  /** 设备编号（唯一）。机器狗 hello 消息的 robotId 与之匹配，用于判定在线/作业中 */
  code: string;
  /** 分类：机器狗 / 无人车 / 无人机 */
  category: DeviceCategory;
  /** 设备类型（细分），如 四足机器人 / 轮式无人车 / 多旋翼无人机 */
  type: string;
  /** IP 地址 */
  ip: string;
  /** 设备图片 dataURL（jpeg/png/webp ≤2MB），无则前端显示分类占位图标 */
  image: string | null;
  /** 绑定地图 id（查看轨迹时显示该地图预览） */
  mapId: string | null;
  /** 录入时间（ms 时间戳） */
  createdAt: number;
}

/** 设备图片 dataURL（与 agentChatSchema 同款校验，上限 2MB） */
const imageDataUrlSchema = z
  .string()
  .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, {
    error: "图片必须是 data:image/(jpeg|png|webp);base64 格式",
  })
  .max(2_800_000, { error: "图片最大 2MB" });

export const deviceCreateSchema = z.object({
  name: z.string().min(1, { error: "设备名称不能为空" }).max(64, { error: "设备名称最长 64 字" }),
  code: z.string().min(1, { error: "设备编号不能为空" }).max(64, { error: "设备编号最长 64 字" }),
  category: z.enum(DEVICE_CATEGORIES, { error: "分类必须是 机器狗/无人车/无人机 之一" }),
  type: z.string().min(1, { error: "设备类型不能为空" }).max(64, { error: "设备类型最长 64 字" }),
  ip: z.string().min(1, { error: "IP 地址不能为空" }).max(64, { error: "IP 地址最长 64 字" }),
  image: imageDataUrlSchema.optional(),
  mapId: z.string().max(64).optional(),
});

export const deviceUpdateSchema = z.object({
  id: z.string().min(1, { error: "缺少设备 id" }),
  name: deviceCreateSchema.shape.name.optional(),
  code: deviceCreateSchema.shape.code.optional(),
  category: deviceCreateSchema.shape.category.optional(),
  type: deviceCreateSchema.shape.type.optional(),
  ip: deviceCreateSchema.shape.ip.optional(),
  image: imageDataUrlSchema.nullable().optional(),
  mapId: z.string().max(64).nullable().optional(),
});

// ─── 地图（maps 表）──────────────────────────────────────────────────

/** 地图类型：普通图片地图 / 3D 激光点云雷达图 */
export const MAP_TYPES = ["普通图片", "3D激光点云"] as const;
export type MapType = (typeof MAP_TYPES)[number];

export interface MapInfo {
  id: string;
  /** 地图名称，如「车间A平面图」 */
  name: string;
  /** 地图类型：普通图片 / 3D激光点云 */
  mapType: MapType;
  /** 地图图片 dataURL（普通图片地图必填；点云地图可传预览图，jpeg/png/webp ≤2MB） */
  image: string | null;
  /** 点云文件信息（.pcd/.ply/.las，当前仅记录文件名，渲染预留） */
  pointCloudFile: string | null;
  /** 线路长度（m），未知为 null（前端显示 "--"） */
  lineLength: number | null;
  /** 点数量，未知为 null */
  pointCount: number | null;
  /** 点密度（个/m），未知为 null */
  pointDensity: number | null;
  /** 面积（m²），未知为 null */
  area: number | null;
  /** 建图时间，未知为 null */
  buildTime: string | null;
  /** 导入时间（ms 时间戳） */
  createdAt: number;
}

export const mapCreateSchema = z
  .object({
    name: z.string().min(1, { error: "地图名称不能为空" }).max(64, { error: "地图名称最长 64 字" }),
    mapType: z.enum(MAP_TYPES, { error: "地图类型必须是 普通图片/3D激光点云 之一" }),
    image: imageDataUrlSchema.optional(),
    pointCloudFile: z.string().max(128).optional(),
    lineLength: z.number().min(0).max(1_000_000).optional(),
    pointCount: z.number().int().min(0).max(100_000_000).optional(),
    pointDensity: z.number().min(0).max(100_000).optional(),
    area: z.number().min(0).max(100_000_000).optional(),
    buildTime: z.string().max(64).optional(),
  })
  .superRefine((m, ctx) => {
    // 普通图片地图必须导入图片；点云地图图片可选（可传预览图）
    if (m.mapType === "普通图片" && !m.image) {
      ctx.addIssue({ path: ["image"], code: "custom", message: "普通图片地图必须选择地图图片" });
    }
  });

// ─── 数据中心条目（data_items 表）─────────────────────────────────────

export type DataItemType = "image" | "video";

export interface DataItem {
  id: string;
  /** 名字：格式 + 纯数字日期，如 JPG_20260906_143022（由告警截图文件名推导） */
  name: string;
  /** 数据类型：异常图片 / 异常视频（视频暂未产生，预留） */
  type: DataItemType;
  /** 说明：内容描述（来自豆包分析） */
  description: string;
  /** 来源设备名称（告警尚未携带，数据库接入后填充，前端显示 "--"） */
  deviceName: string | null;
  /** 来源地图名称（同上） */
  mapName: string | null;
  /** 采集时间（归一化 "2026-09-06 14:30:22"，字符串排序即时间排序） */
  capturedAt: string;
  /** 警报等级：绿 < 黄 < 红 < 紫 */
  level: AlertLevel | null;
  /** 告警截图文件名（图片类型用于预览与下载，如 20260906_143022.jpg） */
  imageName: string | null;
}

export type { AlertLevel };
export { ALERT_LEVELS };

// ─── 列表 / 分页响应包装 ─────────────────────────────────────────────

export interface ListResponse<T> {
  items: T[];
}

export interface PageResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
