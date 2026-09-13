import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { saveSnapshotImage } from "@/lib/alarmFiles";

export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024; // 2MB 上限

/**
 * POST /api/alarm/snapshot —— 机器狗端 置信度超阈值时上传标注帧 JPEG
 * （与推流视频、检测元数据同源同帧），服务器存入 yolo/image/ 供
 * 报警页右窗口与 doubao 智能体轮询消费。body 为原始 JPEG 字节。
 * 契约详见 docs/box-detection-protocol.md。
 */
export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("image/jpeg")) {
    return NextResponse.json(
      { error: "unsupported_media_type", message: "Content-Type 必须是 image/jpeg（原始 JPEG 字节）" },
      { status: 415 }
    );
  }

  // 流式读取并限流，防超大 body 打爆内存
  const reader = request.body?.getReader();
  if (!reader) {
    return NextResponse.json(
      { error: "empty_body", message: "请求体为空" },
      { status: 400 }
    );
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (; ;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return NextResponse.json(
        { error: "body_too_large", message: "图片最大 2MB" },
        { status: 413 }
      );
    }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  if (bytes.length === 0) {
    return NextResponse.json(
      { error: "empty_body", message: "请求体为空" },
      { status: 400 }
    );
  }

  // JPEG 魔数校验（SOI: FF D8 FF）
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return NextResponse.json(
      { error: "invalid_jpeg", message: "图片必须是 JPEG 格式（FF D8 FF 开头）" },
      { status: 400 }
    );
  }

  const name = await saveSnapshotImage(bytes);
  return NextResponse.json({ ok: true, image: name });
}
