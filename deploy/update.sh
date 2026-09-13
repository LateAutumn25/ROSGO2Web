#!/usr/bin/env bash
# 服务器端一键更新：git pull 后按本次改动范围自动重装依赖 / 重新构建 / 重启对应进程。
# 用法：bash deploy/update.sh
# 前提：服务器项目目录已 git 化（见 deploy/baota.md 更新章节）。
set -euo pipefail
cd "$(dirname "$0")/.."

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "[错误] 当前目录不是 git 仓库。scp/宝塔覆盖更新方式见 deploy/baota.md"
  exit 1
fi

echo "==> 拉取最新代码"
git pull --ff-only

# 本次拉取变更的文件（首次拉取无法对比时按全量处理）
CHANGED=$(git diff --name-only 'HEAD@{1}' HEAD 2>/dev/null \
  || git diff --name-only HEAD~1 HEAD 2>/dev/null \
  || echo "__all__")

NEED_BUILD=0
if echo "$CHANGED" | grep -qE '^(package(-lock)?\.json)$'; then
  echo "==> package.json 有变化，重装依赖"
  npm ci --no-audit --no-fund
  NEED_BUILD=1
fi
if echo "$CHANGED" | grep -qE '^(app|components|lib|types|public|server)/' \
  || echo "$CHANGED" | grep -qE '^(package\.json|next\.config|tsconfig\.json)$'; then
  NEED_BUILD=1
fi
if [ "$NEED_BUILD" = "1" ]; then
  echo "==> 前端代码有变化，重新构建（内存不足: NODE_OPTIONS=--max-old-space-size=2048）"
  npm run build
fi

echo "==> 重启受影响的进程"
pm2 restart rosgo2-web
echo "$CHANGED" | grep -qE '^doubaominiv2/' && pm2 restart rosgo2-doubao || true
echo "$CHANGED" | grep -qE '^mediamtx\.yml' && pm2 restart rosgo2-mtx || true
# 历史遗留的 rosgo2-yolo 进程清理（YOLO 已迁移至 BOX 端）
pm2 delete rosgo2-yolo 2>/dev/null || true
pm2 save

echo ""
echo "==> 更新完成"
bash deploy/status.sh
