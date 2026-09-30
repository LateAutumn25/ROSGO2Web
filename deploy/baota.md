# ROSGO2Web 宝塔面板 Linux 一键部署教程

> 适用于：Ubuntu 20.04+ / Debian 11+ / CentOS 7.9+（推荐 Ubuntu 22.04），已安装宝塔面板。
> 部署后共 3 个进程：**rosgo2-web**（看板 :3000 + WS :3001）、**rosgo2-doubao**（豆包智能体）、**rosgo2-mtx**（MediaMTX 视频桥 :8554/:8889/:9997）。YOLO 识别已迁移至机器狗上的 BOX 开发板（标注流推流到 `robot/annotated` + `/api/detection` 元数据，见 [docs/box-detection-protocol.md](../docs/box-detection-protocol.md)）。

---

## 一、服务器要求

| 项目 | 最低 | 建议 |
|---|---|---|
| CPU / 内存 | 2 核 2G（看板 + 转流 + 豆包智能体） | 2 核 2G |
| 磁盘 | 2G 空闲 | 3G+ |
| 系统 | Ubuntu 20.04+ | Ubuntu 22.04 |

---

## 二、宝塔软件商店准备（5 分钟）

1. 宝塔面板 → **软件商店**：
   - 安装 **Node.js 版本管理器** → 进入后选 **Node 20.x**（点「安装」，装的是命令行版本）
   - 安装 **PM2 管理器**（部分版本商店已内置 Node 18 老版本，Node 版本管理器 20.x 装好后以它为准）
   - 可选：安装 **Nginx**（需要域名/HTTPS 反代时才用，见第八节）
2. 终端验证：

```bash
node -v   # 应显示 v20.x
npm -v
```

---

## 三、上传项目

方式 A（推荐）：git 仓库

```bash
cd /www/wwwroot
git clone <你的仓库地址> rosgo2web
cd rosgo2web
```

方式 B：Windows 本地打包上传
1. 本地项目目录删除/排除这些再压缩：`node_modules`、`.venv`、`.env.local`、`doubaominiv2/.env`、`.next`（install.sh 会全部重建）
2. 宝塔「文件」→ 上传 zip 到 `/www/wwwroot` → 右键解压 → 重命名为 `rosgo2web`

---

## 四、一键安装（核心步骤）

```bash
cd /www/wwwroot/rosgo2web
SERVER_IP=192.168.1.100 DOUBAO_API_KEY=ark-你的key bash deploy/install.sh
```

| 环境变量 | 必填 | 说明 |
|---|---|---|
| `SERVER_IP` | 否 | 服务器对客户端可见的 IP（局域网或公网）。不填则自动探测局域网 IP |
| `DOUBAO_API_KEY` | 否 | 豆包大模型 key。不填则智能体进入 mock 模式（占位回复），之后可手动写入 `.env.local` |
| `MEDIAMTX_VERSION` | 否 | 固定 MediaMTX 版本（如 `v1.11.3`），下载失败时用 |
| `SKIP_BUILD=1` | 否 | 跳过构建（仅当你想先改配置再构建） |

脚本自动完成：系统依赖 → `npm ci` → `.venv` + CPU torch/ultralytics/opencv-headless → 下载 MediaMTX → 生成 `.env.local`（自动把 `NEXT_PUBLIC_*` 换成服务器 IP）→ `npm run build` → pm2 启动 4 进程并 `pm2 save`。

> ⚠️ 必读：`NEXT_PUBLIC_*` 变量是**构建期固化**的。以后改了 `.env.local` 里的 `NEXT_PUBLIC_*`，必须重新 `npm run build` 并 `pm2 restart rosgo2-web`。

---

## 五、防火墙放行端口

**宝塔面板 → 安全**，放行以下端口（有云服务商安全组的服务器还需在云控制台再放一次）：

| 端口 | 协议 | 用途 | 是否必须对外开放 |
|---|---|---|---|
| 3000 | TCP | 看板 Web | ✅ |
| 3001 | TCP | WebSocket 实时数据 | ✅ |
| 8554 | TCP | RTSP 视频流（含 BOX 端标注流推流入口） | ✅ |
| 8889 | TCP | WebRTC 信令（WHIP/WHEP） | ✅ |
| 8189 | UDP | WebRTC ICE 媒体 | ✅ |
| 9997 | TCP | MediaMTX 控制 API | ⚠️ 仅本机用可不放行 |

---

## 六、验证部署

1. 浏览器打开 `http://服务器IP:3000` —— 看板正常加载、WS 状态「已连接」
2. 打开 `http://服务器IP:3000/docs` —— 接口文档（含视频协议速览）
3. 宝塔 **PM2 管理器** 应看到 3 个进程全部 `online`
4. BOX 端推流 + `/api/detection` 上报后，报警页左窗口出标注画面、状态条「检测端在线」；智能体能正常对话即为 doubao 服务在线

```bash
bash deploy/status.sh     # 进程状态
pm2 logs rosgo2-web       # 看板日志
```

---

## 七、日常管理

```bash
bash deploy/start.sh      # 启动全部
bash deploy/stop.sh       # 停止全部（保留定义）
bash deploy/status.sh     # 查看状态
pm2 logs                  # 全部日志
pm2 restart rosgo2-web    # 重启单个
```

**开机自启**：宝塔 PM2 管理器「设置」里勾选随系统启动；或终端执行 `pm2 startup` 并按提示粘贴输出命令。

---

## 八、可选：Nginx 反代 + HTTPS

WHIP（浏览器本地摄像头推流）要求**安全上下文**——`http://IP:3000` 下不可用，必须 `https://` 域名或 localhost。用宝塔「网站」建站后，把配置改为：

```nginx
server {
    listen 443 ssl;
    server_name rosgo2.example.com;              # 换成你的域名

    # 宝塔申请证书后这两行自动生成，无需手改
    ssl_certificate     /www/server/panel/vhost/cert/rosgo2.example.com/fullchain.pem;
    ssl_certificate_key /www/server/panel/vhost/cert/rosgo2.example.com/privkey.pem;

    # 看板
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    # WebSocket 实时数据（如启用此路径代理，见下方 .env 说明）
    location /ws/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

启用 HTTPS 后同步改 `.env.local` 并**重新构建**：

```bash
sed -i 's|^WS_ALLOWED_ORIGINS=.*|WS_ALLOWED_ORIGINS=https://rosgo2.example.com|' .env.local
sed -i 's|^NEXT_PUBLIC_WS_URL=.*|NEXT_PUBLIC_WS_URL=wss://rosgo2.example.com/ws|' .env.local
sed -i 's|^NEXT_PUBLIC_WHEP_BASE=.*|NEXT_PUBLIC_WHEP_BASE=https://rosgo2.example.com|' .env.local
npm run build && pm2 restart rosgo2-web
```

> 若不用 `/ws/` 反代，浏览器直连 3001 即可（`NEXT_PUBLIC_WS_URL=ws://IP:3001`），但 3001 必须对外放行且为 ws 明文。

---

## 九、机器人端接入（D435i → 服务器）

部署好服务器后，机器狗侧（Jetson + Ubuntu + ROS2）把 D435i 画面主动推到服务器：

**① 服务器 mediamtx.yml 增加推流路径**（`/www/wwwroot/rosgo2web/mediamtx.yml`）：

```yaml
paths:
  robot/d435:
    source: publisher          # 推流模式：等待机器人端主动推
```

改完 `pm2 restart rosgo2-mtx`。

> WebRTC 的 1:1 NAT 地址不用写进 `mediamtx.yml`：`deploy/start-mtx.sh` 启动 MediaMTX 时会从 `.env.local` 的
> `MEDIAMTX_ICE_HOST`（缺省取 `NEXT_PUBLIC_WHEP_BASE` 的主机名）注入，`git pull` 冲不掉。改完地址 `pm2 restart rosgo2-mtx` 生效。

**② 机器人端推流**（Jetson 硬件编码，H264 无 B 帧，详见看板 /docs「② RTSP 主动推流模式」）：

```bash
gst-launch-1.0 realsensesrc camera-serial-number=0 serial-number=0 \
  ! videoconvert ! video/x-raw,format=NV12,width=640,height=480 \
  ! nvv4l2h264enc bitrate=4000000 \
  ! h264parse ! rtspclientsink location=rtsp://服务器IP:8554/robot/d435
```

**③ 让看板使用新路径**，改 `.env.local` 后重新构建：

```bash
sed -i 's|^STREAM_PATH=.*|STREAM_PATH=robot/d435|' .env.local
npm run build
pm2 restart rosgo2-web rosgo2-mtx
```

> 仍用 Go2 自带相机拉流模式的，只需把 `.env.local` 的 `RTSP_SOURCE_URL` 与 `mediamtx.yml` 中 `robot/cam` 的 source 改成机器人实际地址。

---

## 十、常见问题 FAQ

| 现象 | 处理 |
|---|---|
| `npm ci` 很慢 | `npm config set registry https://registry.npmmirror.com` 后重跑 install.sh |
| 检测端推流无画面 | BOX 端须推流到 `rtsp://服务器IP:8554/robot/annotated`（H.264 无 B 帧）并上报 `/api/detection`，见 docs/box-detection-protocol.md |
| 网页视频「播放中」但全黑 | WebRTC 候选里没有公网 IP：确认 `.env.local` 的 `MEDIAMTX_ICE_HOST`（或 `NEXT_PUBLIC_WHEP_BASE`）是公网地址后 `pm2 restart rosgo2-mtx`；再确认安全组放行 **UDP 8189**。RTSP 拉流正常即推流端无责 |
| build 报内存不足（OOM） | `NODE_OPTIONS=--max-old-space-size=2048 npm run build` |
| MediaMTX 下载失败 | `MEDIAMTX_VERSION=v1.11.3 bash deploy/install.sh` 固定版本，或手动下载放到项目根并 `chmod +x mediamtx` |
| pm2 报找不到 npm | 宝塔 Node.js 版本管理器切回 20.x 再 `pm2 update`；或把 `deploy/ecosystem.config.cjs` 里 `script: "npm"` 改为 npm 绝对路径（`which npm`） |
| 改配置后不生效 | 改了 `NEXT_PUBLIC_*` 必须重新 build + restart web；Python 服务每次重启都会重读 `.env.local`，直接 `pm2 restart rosgo2-doubao` |
| 看板视频黑屏 | `pm2 logs rosgo2-mtx` 确认 MediaMTX 在线；`curl http://127.0.0.1:9997/v3/paths/list` 看 publishers/readers 数（推流模式 publishers≥1 才有画面） |
| 本地摄像头按钮不可用 | 浏览器安全上下文限制：必须 `https://` 域名或 `http://127.0.0.1` 本机访问（见第八节） |
| 智能体提示未配置 key | `.env.local` 里补 `DOUBAO_API_KEY=ark-xxx` 并 `MOCK_DOUBAO=0`，然后 `pm2 restart rosgo2-doubao` |
