#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
#  MediaMTX 启动包装（pm2 的 rosgo2-mtx 进程用它拉起，见 deploy/ecosystem.config.cjs）
#
#  作用：每次启动都重新从 .env.local 解析「对外 IP」，以环境变量
#  MTX_WEBRTCICEHOSTNAT1To1IPs 注入 MediaMTX，也就是 WebRTC 的 1:1 NAT 地址。
#  MediaMTX 把它作为 ICE 候选广播给浏览器；缺了它，公网浏览器的候选只有
#  内网/回环地址，表现为「角标显示播放中、画面全黑」（RTSP 却一切正常）。
#
#  为什么不写死在 mediamtx.yml：那个文件在 git 里，服务器上的手动改动会被
#  git pull / git checkout 冲掉（README「更新部署」一节）。放这里则任何一次
#  pm2 restart rosgo2-mtx 都自动生效，也不依赖 pm2 的 env 快照（env 写进
#  ecosystem.config.cjs 时，普通 restart 不会重新读取，需 --update-env）。
#
#  解析优先级：MEDIAMTX_ICE_HOST > NEXT_PUBLIC_WHEP_BASE 的主机名 > WHEP_BASE 的主机名
#  为回环/空值时按 MediaMTX 默认候选启动（本地开发不需要 NAT 映射）。
# ═══════════════════════════════════════════════════════════════
set -euo pipefail
cd "$(dirname "$0")/.."

# 读 .env.local 里某个键的值：取最后一次定义，去引号与空白
read_env() {
  local val=""
  if [ -f .env.local ]; then
    val=$(grep -E "^[[:space:]]*$1=" .env.local | tail -n 1 | cut -d= -f2- || true)
  fi
  val="${val%\"}"; val="${val#\"}"
  val="${val%\'}"; val="${val#\'}"
  printf '%s' "$val" | tr -d '[:space:]'
}

# 从 URL 或 host:port 里取主机名（http://1.2.3.4:8889 → 1.2.3.4）
host_of() {
  printf '%s' "$1" | sed -E 's|^[a-zA-Z][a-zA-Z0-9+.-]*://||; s|/.*$||; s|:[0-9]+$||'
}

ICE_HOST="$(read_env MEDIAMTX_ICE_HOST)"
[ -n "$ICE_HOST" ] || ICE_HOST="$(host_of "$(read_env NEXT_PUBLIC_WHEP_BASE)")"
[ -n "$ICE_HOST" ] || ICE_HOST="$(host_of "$(read_env WHEP_BASE)")"

case "$ICE_HOST" in
  "" | localhost | 127.0.0.1 | ::1 | 0.0.0.0)
    echo "[mtx] 未配置对外 IP（MEDIAMTX_ICE_HOST / NEXT_PUBLIC_WHEP_BASE 为空或指向本机），按 MediaMTX 默认 ICE 候选启动"
    ;;
  *)
    export MTX_WEBRTCICEHOSTNAT1TO1IPS="$ICE_HOST"
    echo "[mtx] WebRTC ICE 对外地址: $ICE_HOST（浏览器靠它连上视频画面）"
    ;;
esac

if [ ! -x ./mediamtx ]; then
  echo "[mtx][错误] 未找到可执行的 ./mediamtx，请先执行 bash deploy/install.sh 下载" >&2
  exit 1
fi

exec ./mediamtx mediamtx.yml
