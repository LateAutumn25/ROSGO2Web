import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { AlarmResult } from "@/types";
import { HISTORY_RESULT_PATH, readJsonSafe } from "@/lib/alarmFiles";
import type { DataItem, DataItemType } from "@/lib/repo/types";
import { hideDataItems, isDataHidden } from "@/lib/repo/store";

export const dynamic = "force-dynamic";

/**
 * 数据中心接口（数据库接口预留）。
 * 数据来源：豆包告警分析历史（doubaominiv2/results/history.json，告警信息存入数据中心）。
 * TODO(MySQL)：数据库建成后改为查询 data_items 表：
 *   SELECT * FROM data_items WHERE is_deleted=0
 *     AND (type 筛选) AND (YEAR/MONTH/DAY(captured_at) 筛选)
 *     AND device_name=? AND map_name=?
 *     ORDER BY captured_at DESC LIMIT ? OFFSET ?
 * 告警写入方（doubao 智能体产出）届时改为写入 data_items 表，
 * 并携带设备名称/地图名称（当前告警不含来源信息，deviceName/mapName 为空 → 前端显示 "--"）。
 */

/** 告警截图文件名（20260906_143022[.jpg]/20260906_143022_123.jpg）→ 名字：格式 + 纯数字日期 */
const IMAGE_NAME_RE = /^(\d{8}_\d{6})(?:_\d{3})?\.jpg$/;

function deriveName(image: string): string {
  const m = IMAGE_NAME_RE.exec(image);
  if (m) return `JPG_${m[1]}`;
  // 兜底：非预期命名时保留原名主体，绝不因脏数据崩溃
  const dot = image.lastIndexOf(".");
  const base = dot > 0 ? image.slice(0, dot) : image;
  const ext = dot > 0 ? image.slice(dot + 1).toUpperCase() : "JPG";
  return `${ext}_${base}`;
}

/** "20260906_143022" → "2026-09-06 14:30:22"（字符串排序即时间排序） */
function deriveCapturedAt(stamp: string | undefined, image: string): string {
  if (stamp) return stamp;
  const m = /^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/.exec(image);
  return m
    ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`
    : new Date(0).toISOString().slice(0, 19).replace("T", " ");
}

/** 告警历史 → 数据中心条目 */
function toDataItem(alarm: AlarmResult): DataItem {
  return {
    id: alarm.image, // 文件名即稳定 id（隐藏与批量下载共用）
    name: deriveName(alarm.image),
    type: "image" as DataItemType, // 视频类型预留：检测端产出异常视频后接入
    description: alarm.description,
    deviceName: null, // TODO(MySQL)：告警携带来源设备后填充
    mapName: null, // TODO(MySQL)：告警携带来源地图后填充
    capturedAt: deriveCapturedAt(alarm.created_at, alarm.image),
    level: alarm.alert_level,
    imageName: alarm.image,
  };
}

function clampInt(raw: string | null, min: number, max: number, fallback: number): number {
  if (raw === null || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** GET /api/datacenter —— 数据列表（筛选 + 分页）/ 单条定位
 *  列表模式：?type=all|image|video（默认 all）
 *   &year=&month=&day= 采集时间（年/月/日，缺省不筛）
 *   &device= &map= 设备名称/地图名称（精确匹配）
 *   &page=1 &pageSize=12
 *  定位模式（告警弹窗「查看告警详情」跳转用）：?id=<条目id> → {item, index, total}
 *   index = 该条在未隐藏全量列表（无筛选）中的序号，前端据此计算页码并高亮；
 *   带 id 时忽略其余筛选参数。TODO(MySQL)：SELECT COUNT(*) FROM data_items
 *   WHERE is_deleted=0 AND captured_at > ? 同理。
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const type = sp.get("type") ?? "all";
  const year = sp.get("year");
  const month = sp.get("month");
  const day = sp.get("day");
  const device = sp.get("device")?.trim() || null;
  const map = sp.get("map")?.trim() || null;
  const page = clampInt(sp.get("page"), 1, 1_000_000, 1);
  const pageSize = clampInt(sp.get("pageSize"), 1, 100, 12);

  // 数据源：豆包告警历史（新 → 旧，doubao 服务封顶 50 条）
  const history = await readJsonSafe<AlarmResult[]>(HISTORY_RESULT_PATH, []);
  let items = history.map(toDataItem).filter((it) => !isDataHidden(it.id));

  // 定位模式：?id= 返回单条及其在未隐藏全量列表中的序号
  const id = sp.get("id");
  if (id) {
    const idx = items.findIndex((it) => it.id === id);
    if (idx < 0) {
      return NextResponse.json(
        { error: "data_not_found", message: "该告警记录已不在数据中心（可能已被删除或超出历史保留条数）" },
        { status: 404 }
      );
    }
    return NextResponse.json({ item: items[idx], index: idx, total: items.length });
  }

  if (type === "image") items = items.filter((it) => it.type === "image");
  else if (type === "video") items = items.filter((it) => it.type === "video");
  if (year) items = items.filter((it) => it.capturedAt.startsWith(`${year}-`));
  if (month) items = items.filter((it) => it.capturedAt.startsWith(`${year ?? ""}-${month}-`) || (!year && it.capturedAt.slice(5, 7) === month));
  if (day) items = items.filter((it) => it.capturedAt.slice(8, 10) === day);
  if (device) items = items.filter((it) => it.deviceName === device);
  if (map) items = items.filter((it) => it.mapName === map);

  const total = items.length;
  const start = (page - 1) * pageSize;
  return NextResponse.json({ items: items.slice(start, start + pageSize), total, page, pageSize });
}

/** DELETE /api/datacenter?ids=a,b —— 删除数据（软删除：仅从列表隐藏） */
export async function DELETE(request: NextRequest) {
  const ids = (request.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    return NextResponse.json({ error: "invalid_request", message: "缺少 ids 参数" }, { status: 400 });
  }
  return NextResponse.json({ deleted: hideDataItems(ids) });
}
