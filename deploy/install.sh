#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
#  ROSGO2Web Linux 一键部署脚本（宝塔面板环境）
#  用法：bash deploy/install.sh
#  可选环境变量：
#    SERVER_IP=192.168.1.10         服务器对外 IP（默认自动探测局域网 IP）
#    DOUBAO_API_KEY=ark-xxx         豆包 key（缺省进入 mock 模式）
#    MEDIAMTX_VERSION=v1.11.3       固定 MediaMTX 版本（缺省自动取最新）
#    SKIP_BUILD=1                   跳过 npm run build
# ═══════════════════════════════════════════════════════════════
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
echo "==> 项目目录: $ROOT"

if [ "$(id -u)" = "0" ]; then SUDO=""; else SUDO="sudo"; fi

# ── 0. 基础环境检查 ─────────────────────────────────────────────
if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未找到 node。宝塔「软件商店 → Node.js 版本管理器」安装 Node 20+ 后重试"
  exit 1
fi
NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]")
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "[错误] Node 版本过低（$NODE_MAJOR），Next.js 16 需要 Node 20+"
  exit 1
fi
echo "==> Node v$NODE_MAJOR OK"

if ! command -v python3 >/dev/null 2>&1; then
  echo "[错误] 未找到 python3"
  exit 1
fi

# ── 1. 系统依赖 ─────────────────────────────────────────────────
if command -v apt-get >/dev/null 2>&1; then
  $SUDO apt-get update -qq
  $SUDO apt-get install -y -qq python3-venv python3-pip curl tar
elif command -v dnf >/dev/null 2>&1; then
  $SUDO dnf install -y -q python3 python3-pip curl tar
elif command -v yum >/dev/null 2>&1; then
  $SUDO yum install -y -q python3 python3-pip curl tar
else
  echo "[提示] 未识别包管理器，请自行确保 python3-venv / curl / tar 可用"
fi

# ── 2. npm 依赖 ─────────────────────────────────────────────────
echo "==> 安装 npm 依赖（可用淘宝镜像加速：npm config set registry https://registry.npmmirror.com）"
if [ -f package-lock.json ]; then npm ci --no-audit --no-fund; else npm install --no-audit --no-fund; fi

# ── 3. Python 虚拟环境（CPU torch + ultralytics + headless opencv）──
if [ ! -d .venv ]; then
  echo "==> 创建 Python 虚拟环境（.venv）并安装依赖（torch CPU 版约 200MB，请耐心等待）"
  python3 -m venv .venv
  ./.venv/bin/pip install -U pip -q
  ./.venv/bin/pip install -q torch --index-url https://download.pytorch.org/whl/cpu
  # Linux 无 GUI：opencv-python-headless 替代 opencv-python（避免 libGL 依赖）
  ./.venv/bin/pip install -q "ultralytics>=8.3" "opencv-python-headless>=4.8" "requests>=2.31" "python-dotenv"
else
  echo "==> .venv 已存在，跳过 Python 依赖安装"
fi

# ── 4. MediaMTX 二进制（保留仓库自带 mediamtx.yml）────────────────
if [ ! -x "$ROOT/mediamtx" ]; then
  ARCH=$(uname -m)
  case "$ARCH" in
    x86_64) MTX_ARCH=amd64 ;;
    aarch64 | arm64) MTX_ARCH=arm64 ;;
    *) echo "[错误] 不支持的架构: $ARCH"; exit 1 ;;
  esac
  echo "==> 下载 MediaMTX（linux_${MTX_ARCH}）"
  if [ -n "${MEDIAMTX_VERSION:-}" ]; then
    MTX_URL="https://github.com/bluenviron/mediamtx/releases/download/${MEDIAMTX_VERSION}/mediamtx_${MEDIAMTX_VERSION}_linux_${MTX_ARCH}.tar.gz"
  else
    # 自动取最新 release 中对应架构的资产地址（用 python 解析 JSON，避免依赖 jq）
    MTX_URL=$(curl -fsSL https://api.github.com/repos/bluenviron/mediamtx/releases/latest \
      | python3 -c "import sys,json;rel=json.load(sys.stdin);print([a['browser_download_url'] for a in rel['assets'] if 'linux_${MTX_ARCH}' in a['name'] and a['name'].endswith('.tar.gz')][0])")
  fi
  curl -fsSL -o /tmp/mediamtx.tar.gz "$MTX_URL"
  tar -xzf /tmp/mediamtx.tar.gz -C /tmp mediamtx
  install -m 755 /tmp/mediamtx "$ROOT/mediamtx"
  rm -f /tmp/mediamtx /tmp/mediamtx.tar.gz
  echo "==> MediaMTX 已安装: $ROOT/mediamtx"
else
  echo "==> MediaMTX 已存在，跳过下载"
fi

# ── 5. .env.local（已存在则跳过，改配置后需重新执行 npm run build）──
if [ ! -f .env.local ]; then
  IP="${SERVER_IP:-}"
  if [ -z "$IP" ]; then
    # 自动探测局域网 IP（取默认路由接口）
    IP=$(ip route get 1.1.1.1 2>/dev/null | grep -oP 'src \K[\d.]+' | head -1 || hostname -I 2>/dev/null | awk '{print $1}')
    [ -z "$IP" ] && IP="127.0.0.1"
  fi
  cp .env.example .env.local
  # 对外地址全部替换为服务器 IP
  sed -i "s|^WS_ALLOWED_ORIGINS=.*|WS_ALLOWED_ORIGINS=http://${IP}:3000|" .env.local
  sed -i "s|^NEXT_PUBLIC_WS_URL=.*|NEXT_PUBLIC_WS_URL=ws://${IP}:3001|" .env.local
  sed -i "s|^WHEP_BASE=.*|WHEP_BASE=http://${IP}:8889|" .env.local
  sed -i "s|^NEXT_PUBLIC_WHEP_BASE=.*|NEXT_PUBLIC_WHEP_BASE=http://${IP}:8889|" .env.local
  sed -i "s|^NEXT_PUBLIC_YOLO_MJPEG_URL=.*|NEXT_PUBLIC_YOLO_MJPEG_URL=http://${IP}:8000/yolo/annotated|" .env.local
  sed -i "s|^NEXT_PUBLIC_YOLO_STATUS_URL=.*|NEXT_PUBLIC_YOLO_STATUS_URL=http://${IP}:8000/yolo/status|" .env.local
  # 随机内部密钥
  SECRET=$(python3 -c "import secrets;print(secrets.token_hex(16))")
  sed -i "s|^INTERNAL_SECRET=.*|INTERNAL_SECRET=${SECRET}|" .env.local
  # 豆包 key（可选；缺省 mock 模式）
  if [ -n "${DOUBAO_API_KEY:-}" ]; then
    sed -i "s|^DOUBAO_API_KEY=.*|DOUBAO_API_KEY=${DOUBAO_API_KEY}|" .env.local
    sed -i "s|^MOCK_DOUBAO=.*|MOCK_DOUBAO=0|" .env.local
  else
    sed -i "s|^MOCK_DOUBAO=.*|MOCK_DOUBAO=1|" .env.local
  fi
  echo "==> 已生成 .env.local（服务器 IP: ${IP}，豆包: $([ -n "${DOUBAO_API_KEY:-}" ] && echo 已配置 || echo mock 模式)）"
else
  echo "==> .env.local 已存在，跳过生成（如修改了 NEXT_PUBLIC_* 需重新构建）"
fi

# ── 6. 构建 Next.js（NEXT_PUBLIC_* 在构建期固化）───────────────────
if [ "${SKIP_BUILD:-0}" != "1" ]; then
  echo "==> npm run build（内存不足时: NODE_OPTIONS=--max-old-space-size=2048）"
  npm run build
fi

# ── 7. pm2 进程管理 ──────────────────────────────────────────────
if ! command -v pm2 >/dev/null 2>&1; then
  echo "==> 安装 pm2（宝塔「PM2 管理器」已装则跳过）"
  npm install -g pm2
fi
pm2 start deploy/ecosystem.config.cjs
pm2 save
echo "==> 提示：设置开机自启可执行  pm2 startup  并按提示粘贴命令"

echo ""
echo "════════════════ 部署完成 ════════════════"
echo "  看板:     http://${IP:-<服务器IP>}:3000"
echo "  接口文档: http://${IP:-<服务器IP>}:3000/docs"
echo "  进程状态: bash deploy/status.sh"
echo "  日志:     pm2 logs"
echo "  防火墙:   请放行 3000/3001/8000/8554/8889/8189(UDP)/9997（详见 deploy/baota.md）"
echo "══════════════════════════════════════════"
