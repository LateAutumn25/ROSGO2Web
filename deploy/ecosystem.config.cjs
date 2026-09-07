/**
 * ROSGO2Web pm2 进程清单（Linux / 宝塔面板）。
 * 四个进程：Web 看板、YOLO 识别、豆包智能体、MediaMTX 视频桥。
 *
 * 由 deploy/install.sh 的 `pm2 start deploy/ecosystem.config.cjs` 拉起；
 * Python 进程统一使用项目根 .venv（install.sh 创建，CPU 版 torch）。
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
      name: "rosgo2-yolo",
      // interpreter: "none" —— script 本身是 python 可执行文件，不让 pm2 用 node 解释
      script: PY,
      args: "yolo/yolo_service.py",
      cwd: ROOT,
      interpreter: "none",
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      env: { PYTHONUTF8: "1", PYTHONUNBUFFERED: "1" },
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
      name: "rosgo2-mtx",
      script: path.join(ROOT, "mediamtx"),
      args: "mediamtx.yml",
      cwd: ROOT,
      interpreter: "none",
      autorestart: true,
      max_restarts: 5,
      restart_delay: 3000,
    },
  ],
};
