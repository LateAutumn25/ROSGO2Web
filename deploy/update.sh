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

# MediaMTX：启动方式/配置有变化，或仍停留在旧的「直接跑二进制」定义时，重建进程。
# 用 delete + start 而不是 restart：restart 沿用 pm2 里存的旧定义与环境变量，
# 读不到 ecosystem.config.cjs 的改动 —— 首次迁移到 deploy/start-mtx.sh（注入 WebRTC 对外 IP）时必须重建。
# 注：探测失败只会多重建一次（视频中断约 1 秒），不会漏更新。
mtx_reload=0
echo "$CHANGED" | grep -qE '^(mediamtx\.yml|deploy/(ecosystem\.config\.cjs|start-mtx\.sh))$' && mtx_reload=1 || true
pm2 describe rosgo2-mtx 2>/dev/null | grep -q 'start-mtx\.sh' || mtx_reload=1
if [ "$mtx_reload" = "1" ]; then
  echo "==> 重建 MediaMTX 进程（刷新启动脚本与 WebRTC 对外 IP）"
  pm2 delete rosgo2-mtx >/dev/null 2>&1 || true
  pm2 start deploy/ecosystem.config.cjs --only rosgo2-mtx
fi
# 历史遗留的 rosgo2-yolo 进程清理（YOLO 已迁移至 BOX 端）
pm2 delete rosgo2-yolo 2>/dev/null || true
pm2 save

echo ""
echo "==> 更新完成"
bash deploy/status.sh
