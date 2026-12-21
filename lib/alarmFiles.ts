/**
 * 报警相关文件路径与安全读写（仅服务端 API 路由使用）。
 * 所有路径基于 process.cwd()（npm scripts 均从项目根启动，Windows/Linux 一致），
 * 告警截图由 BOX 端检测服务经 POST /api/alarm/snapshot 上传，
 * 分析结果由 doubaominiv2 智能体轮询截图后产出。
 */
import { randomBytes } from "node:crypto";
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

/**
 * 保存 BOX 端上传的告警截图（字节已做 JPEG 魔数校验）。
 * 命名与 yolo_service.save_snapshot 同约定：YYYYMMDD_HHMMSS.jpg（服务器时钟），
 * 同秒碰撞加 _xxx 后缀（仍碰撞则 _001.._999 递增重试）。
 * 并发安全：先写唯一临时文件，再用硬链接原子占名（EEXIST = 名字已被占用，换后缀），
 * 读方（/api/alarm/image、doubao 轮询）永远看不到半截图；同秒并发互不覆盖。
 * latest.jpg 同样用唯一 tmp + rename 原子更新（Windows EBUSY 时重试一次）。
 */
export async function saveSnapshotImage(bytes: Buffer): Promise<string> {
  await fs.mkdir(YOLO_IMAGE_DIR, { recursive: true });
  const stamp = () => {
    const d = new Date();
    const pad = (n: number, w = 2) => String(n).padStart(w, "0");
    return (
      `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
      `_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
    );
  };

  // 唯一临时文件（每次请求独立，互不截断；.tmp 后缀不会被 *.jpg 轮询扫到）
  const tmp = path.join(
    YOLO_IMAGE_DIR,
    `.snap-${process.pid}-${randomBytes(4).toString("hex")}.tmp`
  );
  await fs.writeFile(tmp, bytes);

  // 原子占名：硬链接保证名字出现即内容完整；EEXIST 说明并发请求已占名，换后缀重试
  const base = stamp(); // 只取一次，避免循环内跨秒漂移
  let name = "";
  let linked = false;
  for (let i = -1; i <= 1000; i++) {
    name =
      i < 0
        ? `${base}.jpg`
        : `${base}_${String(i === 0 ? Math.floor(Date.now() / 100) % 1000 : i - 1).padStart(3, "0")}.jpg`;
    try {
      await fs.link(tmp, path.join(YOLO_IMAGE_DIR, name));
      linked = true;
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") {
        await fs.rm(tmp, { force: true }).catch(() => {});
        throw err;
      }
    }
  }
  await fs.rm(tmp, { force: true }).catch(() => {});
  if (!linked) throw new Error("同秒快照超过 1000 张，写入失败");

  // latest.jpg 原子更新：唯一 tmp + rename（覆盖正名是本意）
  const latestTmp = path.join(
    YOLO_IMAGE_DIR,
    `.latest-${process.pid}-${randomBytes(4).toString("hex")}.tmp`
  );
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.writeFile(latestTmp, bytes);
      await fs.rename(latestTmp, LATEST_IMAGE_PATH);
      break;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (attempt === 0 && (code === "EBUSY" || code === "EPERM" || code === "EAGAIN")) {
        await new Promise((r) => setTimeout(r, 150));
        continue;
      }
      await fs.rm(latestTmp, { force: true }).catch(() => {});
      throw err;
    }
  }
  return name;
}
