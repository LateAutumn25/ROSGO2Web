import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { formatIssues } from "@/types";
import { deviceCreateSchema, deviceUpdateSchema } from "@/lib/repo/types";
import {
  createDevice,
  deleteDevices,
  listDevices,
  updateDevice,
} from "@/lib/repo/store";

export const dynamic = "force-dynamic";

/**
 * 设备列表接口（数据库接口预留）。
 * TODO(MySQL)：数据当前存于 lib/repo/store.ts 文件持久化仓储，数据库建成后
 * 由仓储层替换为 SQL 查询，本路由契约保持不变。
 */

/** GET /api/devices —— 设备列表（新 → 旧） */
export async function GET() {
  return NextResponse.json({ items: listDevices() });
}

/** POST /api/devices —— 新增设备录入（首页「+ 新增」表单提交） */
export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "bad_json", message: "请求体必须是合法 JSON" },
      { status: 400 }
    );
  }

  const parsed = deviceCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_device", details: formatIssues(parsed.error.issues) },
      { status: 400 }
    );
  }

  const result = createDevice({
    ...parsed.data,
    image: parsed.data.image ?? null,
    mapId: parsed.data.mapId ?? null,
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: "duplicate_code", message: `设备编号 ${parsed.data.code} 已存在，请更换编号` },
      { status: 409 }
    );
  }
  return NextResponse.json({ item: result.data }, { status: 201 });
}

/** PUT /api/devices —— 更新设备（设备设置表单提交） */
export async function PUT(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "bad_json", message: "请求体必须是合法 JSON" },
      { status: 400 }
    );
  }

  const parsed = deviceUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_device", details: formatIssues(parsed.error.issues) },
      { status: 400 }
    );
  }

  const { id, ...patch } = parsed.data;
  const result = updateDevice(id, patch);
  if (!result.ok) {
    if (result.error === "not_found") {
      return NextResponse.json({ error: "not_found", message: "设备不存在或已被删除" }, { status: 404 });
    }
    return NextResponse.json(
      { error: "duplicate_code", message: `设备编号 ${patch.code} 已存在，请更换编号` },
      { status: 409 }
    );
  }
  return NextResponse.json({ item: result.data });
}

/** DELETE /api/devices?ids=a,b —— 批量删除设备 */
export async function DELETE(request: NextRequest) {
  const ids = (request.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    return NextResponse.json({ error: "invalid_request", message: "缺少 ids 参数" }, { status: 400 });
  }
  return NextResponse.json({ deleted: deleteDevices(ids) });
}
