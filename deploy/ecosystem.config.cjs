/**
 * ROSGO2Web pm2 进程清单（Linux / 宝塔面板）。
 * 三个进程：Web 看板、豆包智能体、MediaMTX 视频桥。
 * （YOLO 识别已迁移至 BOX 开发板，服务端不再启动，见 docs/box-detection-protocol.md）
 *
 * 由 deploy/install.sh 的 `pm2 start deploy/ecosystem.config.cjs` 拉起；
 * Python 进程统一使用项目根 .venv（install.sh 创建）。
 */
const path = require("path");

// 项目根目录（deploy/ 的上一级）
const ROOT = path.join(__dirname, "..");

// Linux 下 Python 固定用 .venv；Windows 开发环境不需要本文件（用 start.cmd）
const PY = path.join(ROOT, ".venv", "bin", "python");

module.exports = {
  apps: [
    {
      name: "rosgo2-web",
      script: "npm",
      args: "run start",
      cwd: ROOT,
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      env: { NODE_ENV: "production" },
    },
    {
      name: "rosgo2-doubao",
      script: PY,
      args: "doubaominiv2/agent.py",
      cwd: ROOT,
      interpreter: "none",
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      env: { PYTHONUTF8: "1", PYTHONUNBUFFERED: "1" },
    },
    {
      // 经包装脚本启动：每次启动都从 .env.local 注入 WebRTC 对外 IP
      // （环境变量 MTX_WEBRTCICEHOSTNAT1To1IPs），见 deploy/start-mtx.sh
      name: "rosgo2-mtx",
      script: path.join(ROOT, "deploy", "start-mtx.sh"),
      interpreter: "bash",
      cwd: ROOT,
      autorestart: true,
      max_restarts: 5,
      restart_delay: 3000,
    },
  ],
};
