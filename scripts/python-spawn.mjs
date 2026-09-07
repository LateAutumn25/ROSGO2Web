/**
 * 跨平台 Python 启动助手：自动探测 python3 → python（可用 PYTHON_BIN 覆盖），
 * cwd 固定为项目根（与 npm scripts 的启动位置一致，保证 .env 加载路径统一），
 * 设置 PYTHONUTF8=1 避免 Windows 控制台中文日志乱码。
 */
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function findPython() {
  const candidates = [process.env.PYTHON_BIN, "python3", "python"].filter(Boolean);
  for (const bin of candidates) {
    const probe = spawnSync(bin, ["--version"], { stdio: "ignore" });
    if (probe.error === undefined && probe.status === 0) return bin;
  }
  return null;
}

/** 启动 <scriptRel>（相对项目根），转发退出码与信号。 */
export function spawnPython(scriptRel, label) {
  const bin = findPython();
  if (!bin) {
    console.error(`[错误] 未找到 Python 解释器（python3 / python）。请安装 Python 3.10+ 后重试。`);
    process.exit(1);
  }
  console.log(`[${label}] 使用解释器 ${bin}，工作目录 ${ROOT}`);
  const child = spawn(bin, [path.join(ROOT, scriptRel)], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, PYTHONUTF8: "1" },
  });
  child.on("error", (err) => {
    console.error(`[错误] 启动 ${label} 失败：${err.message}`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
}
