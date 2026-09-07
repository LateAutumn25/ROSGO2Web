#!/usr/bin/env bash
# 停止 ROSGO2Web 全部服务（pm2 stop，保留进程定义便于重启）
set -euo pipefail

if ! command -v pm2 >/dev/null 2>&1; then
  echo "[错误] 未找到 pm2"
  exit 1
fi

pm2 stop rosgo2-web rosgo2-yolo rosgo2-doubao rosgo2-mtx
pm2 save

echo ""
echo "==> 已停止。重新启动：bash deploy/start.sh"
echo "    彻底删除进程定义（宝塔面板中也会消失）：pm2 delete rosgo2-web rosgo2-yolo rosgo2-doubao rosgo2-mtx"
