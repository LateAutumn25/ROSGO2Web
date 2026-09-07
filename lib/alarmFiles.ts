/**
 * 报警相关文件路径与安全读取（仅服务端 API 路由使用）。
 * 所有路径基于 process.cwd()（npm scripts 均从项目根启动，Windows/Linux 一致），
 * 依赖的目录由 yolo / doubaominiv2 两个 Python 服务产出。
 */
import fs from "node:fs/promises";
import path from "node:path";

const YOLO_IMAGE_DIR = path.join(process.cwd(), "yolo", "image");
const DOUBAO_RESULTS_DIR = path.join(process.cwd(), "doubaominiv2", "results");

export const LATEST_IMAGE_PATH = path.join(YOLO_IMAGE_DIR, "latest.jpg");
export const LATEST_RESULT_PATH = path.join(DOUBAO_RESULTS_DIR, "latest.json");
export const HISTORY_RESULT_PATH = path.join(DOUBAO_RESULTS_DIR, "history.json");

/** 截图文件名白名单：latest 或时间命名（20260906_143022.jpg / 20260906_143022_123.jpg），防路径穿越 */
const IMAGE_NAME_RE = /^(?:latest|\d{8}_\d{6}(?:_\d{3})?)\.jpg$/;

export function isValidImageName(name: string): boolean {
  return IMAGE_NAME_RE.test(name);
}

/** 读取 JSON 文件：不存在 / 损坏返回 fallback（不抛错） */
export async function readJsonSafe<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** 读取图片字节：Windows 下 Python 原子写（tmp→replace）瞬间可能 EBUSY，失败重试一次 */
export async function readImageWithRetry(filePath: string): Promise<Buffer | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await fs.readFile(filePath);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "ENOENT") return null;
      if (attempt === 0 && (code === "EBUSY" || code === "EPERM" || code === "EAGAIN")) {
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      throw err;
    }
  }
  return null;
}
