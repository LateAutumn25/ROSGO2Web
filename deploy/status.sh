#!/usr/bin/env bash
# 查看 ROSGO2Web 进程状态（pm2）
if ! command -v pm2 >/dev/null 2>&1; then
  echo "[错误] 未找到 pm2，请先执行 bash deploy/install.sh 完成一键部署"
  exit 1
fi

pm2 list
