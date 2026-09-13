#!/usr/bin/env bash
# 启动 ROSGO2Web 全部服务（pm2）
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v pm2 >/dev/null 2>&1; then
  echo "[错误] 未找到 pm2，请先执行 bash deploy/install.sh 完成一键部署"
  exit 1
fi

pm2 start deploy/ecosystem.config.cjs
pm2 save

echo ""
echo "==> 已启动：rosgo2-web / rosgo2-doubao / rosgo2-mtx（YOLO 已迁移至 BOX 端）"
echo "    查看状态：bash deploy/status.sh    查看日志：pm2 logs"
