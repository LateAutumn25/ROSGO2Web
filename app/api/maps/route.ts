import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { formatIssues } from "@/types";
import { mapCreateSchema } from "@/lib/repo/types";
import { createMap, deleteMaps, listMaps } from "@/lib/repo/store";

export const dynamic = "force-dynamic";

/**
 * 地图列表接口（数据库接口预留）。
 * TODO(MySQL)：数据当前存于 lib/repo/store.ts 文件持久化仓储，数据库建成后
 * 由仓储层替换为 SQL 查询，本路由契约保持不变。
 */

/** GET /api/maps —— 地图列表（新 → 旧） */
export async function GET() {
  return NextResponse.json({ items: listMaps() });
}

/** POST /api/maps —— 导入地图（首页「+ 新增」/ 地图管理「添加」表单提交） */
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

  const parsed = mapCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_map", details: formatIssues(parsed.error.issues) },
      { status: 400 }
    );
  }

  const result = createMap({
    ...parsed.data,
    image: parsed.data.image ?? null,
    pointCloudFile: parsed.data.pointCloudFile ?? null,
    lineLength: parsed.data.lineLength ?? null,
    pointCount: parsed.data.pointCount ?? null,
    pointDensity: parsed.data.pointDensity ?? null,
    area: parsed.data.area ?? null,
    buildTime: parsed.data.buildTime ?? null,
  });
  if (!result.ok) {
    return NextResponse.json({ error: "create_failed", message: "地图导入失败" }, { status: 500 });
  }
  return NextResponse.json({ item: result.data }, { status: 201 });
}

/** DELETE /api/maps?ids=a,b —— 批量删除地图 */
export async function DELETE(request: NextRequest) {
  const ids = (request.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    return NextResponse.json({ error: "invalid_request", message: "缺少 ids 参数" }, { status: 400 });
  }
  return NextResponse.json({ deleted: deleteMaps(ids) });
}
