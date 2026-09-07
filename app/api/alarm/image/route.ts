import { NextResponse } from "next/server";
import path from "node:path";
import { isValidImageName, readImageWithRetry } from "@/lib/alarmFiles";

export const dynamic = "force-dynamic";

/**
 * GET /api/alarm/image?name=latest —— 返回 yolo 截图（默认最新一张）。
 * 文件名白名单校验防路径穿越；no-store 保证轮询每次拿到新帧。
 */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("name") ?? "latest";
  // 允许省略 .jpg 后缀（前端默认传 latest）
  const name = raw.toLowerCase().endsWith(".jpg") ? raw : `${raw}.jpg`;
  if (!isValidImageName(name)) {
    return NextResponse.json(
      { error: "invalid_image_name", message: "图片名格式非法（仅支持 latest 或 yyyyMMdd_HHmmss 时间命名）" },
      { status: 400 }
    );
  }
  const buffer = await readImageWithRetry(path.join(process.cwd(), "yolo", "image", name));
  if (buffer === null) {
    return NextResponse.json(
      { error: "image_not_found", message: "暂无告警截图（置信度超过阈值后由 YOLO 服务自动抓取）" },
      { status: 404 }
    );
  }
  return new NextResponse(new Uint8Array(buffer), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
  });
}
