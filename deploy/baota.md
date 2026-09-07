# ROSGO2Web 宝塔面板 Linux 一键部署教程

> 适用于：Ubuntu 20.04+ / Debian 11+ / CentOS 7.9+（推荐 Ubuntu 22.04），已安装宝塔面板。
> 部署后共 4 个进程：**rosgo2-web**（看板 :3000 + WS :3001）、**rosgo2-yolo**（YOLO 识别 :8000）、**rosgo2-doubao**（豆包智能体）、**rosgo2-mtx**（MediaMTX 视频桥 :8554/:8889/:9997）。

---

## 一、服务器要求

| 项目 | 最低 | 建议 |
|---|---|---|
| CPU / 内存 | 2 核 2G（仅看板 + 转流） | 2 核 4G（开 YOLO CPU 推理） |
| 磁盘 | 2G 空闲 | 5G+（torch CPU 版约 800M 安装占用） |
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
| 8000 | TCP | YOLO 识别画面 MJPEG | ✅ |
| 8554 | TCP | RTSP 视频流 | ✅ |
| 8889 | TCP | WebRTC 信令（WHIP/WHEP） | ✅ |
| 8189 | UDP | WebRTC ICE 媒体 | ✅ |
| 9997 | TCP | MediaMTX 控制 API | ⚠️ 仅本机用可不放行 |

---

## 六、验证部署

1. 浏览器打开 `http://服务器IP:3000` —— 看板正常加载、WS 状态「已连接」
2. 打开 `http://服务器IP:3000/docs` —— 接口文档（含视频协议速览）
3. 宝塔 **PM2 管理器** 应看到 4 个进程全部 `online`
4. 看板「告警抓帧」窗口 10s 刷新一次即为 yolo 服务在线；智能体能正常对话即为 doubao 服务在线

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

**② 机器人端推流**（Jetson 硬件编码，H264 无 B 帧，详见看板 /docs「② RTSP 主动推流模式」）：

```bash
gst-launch-1.0 realsensesrc camera-serial-number=0 serial-number=0 \
  ! videoconvert ! video/x-raw,format=NV12,width=640,height=480 \
  ! nvv4l2h264enc bitrate=4000000 \
  ! h264parse ! rtspclientsink location=rtsp://服务器IP:8554/robot/d435
```

**③ 让看板与 yolo 使用新路径**，改 `.env.local` 后重新构建：

```bash
sed -i 's|^STREAM_PATH=.*|STREAM_PATH=robot/d435|' .env.local
sed -i 's|^YOLO_RTSP_URL=.*|YOLO_RTSP_URL=rtsp://127.0.0.1:8554/robot/d435|' .env.local
npm run build
pm2 restart rosgo2-web rosgo2-yolo rosgo2-mtx
```

> 仍用 Go2 自带相机拉流模式的，只需把 `.env.local` 的 `RTSP_SOURCE_URL` 与 `mediamtx.yml` 中 `robot/cam` 的 source 改成机器人实际地址。

---

## 十、后续更新项目

**推荐：git 私有仓库 + 一键更新脚本**（仓库已忽略 `.env.local` / `.venv` / `node_modules` / 二进制，配置不会互相覆盖）。

一次性初始化：

```bash
# Windows 开发端（在项目目录）
git init && git add -A && git commit -m "init"
git remote add origin <Gitee/GitHub 私有仓库地址>
git push -u origin main

# 服务器端（切到 git 管理；若 checkout 报冲突先备份并放弃服务器对 mediamtx.yml 的本地改动）
cd /www/wwwroot/ROSGO2Web
git init && git remote add origin <仓库地址> && git fetch origin
git checkout -B main origin/main
npm ci --no-audit --no-fund && npm run build
pm2 restart rosgo2-web rosgo2-yolo rosgo2-doubao
```

以后每次更新：Windows 上 `git add -A && git commit && git push`，服务器上执行：

```bash
cd /www/wwwroot/ROSGO2Web && bash deploy/update.sh
```

脚本按本次改动范围自动决定装依赖 / 重新构建 / 重启哪些进程。

**不用 git 的替代：scp 覆盖上传**（Windows PowerShell，在项目目录）：

```bash
scp -r app components lib server scripts yolo doubaominiv2 public package.json root@47.115.210.5:/www/wwwroot/ROSGO2Web/
```

然后按下面对照表在服务器上手动操作：

| 改了什么 | 服务器动作 |
|---|---|
| 前端代码 `app/ components/ lib/ types/ public/` | `npm run build` + `pm2 restart rosgo2-web` |
| `package.json` / `package-lock.json` | `npm ci` + `npm run build` + 重启 web |
| `public/openapi.json` | 只覆盖文件即可（docs 页运行时读取，浏览器强刷） |
| `server/ws-server.ts` | `pm2 restart rosgo2-web`（npm run start 会一并拉起 WS） |
| `yolo/*.py` 或 `modal/*.pt` | `pm2 restart rosgo2-yolo` |
| `doubaominiv2/*.py` | `pm2 restart rosgo2-doubao` |
| `mediamtx.yml` | `pm2 restart rosgo2-mtx` |
| `.env.local` 的 `NEXT_PUBLIC_*` | 改文件 + `npm run build` + 重启 web |
| `.env.local` 其他项 | 重启对应进程即可（Python/WS 启动时读） |

## 十一、常见问题 FAQ

| 现象 | 处理 |
|---|---|
| `npm ci` 很慢 | `npm config set registry https://registry.npmmirror.com` 后重跑 install.sh |
| torch 下载慢/失败 | 安装脚本用官方 CPU 源；可先手动 `./.venv/bin/pip install torch --index-url https://download.pytorch.org/whl/cpu` 再重跑 |
| build 报内存不足（OOM） | `NODE_OPTIONS=--max-old-space-size=2048 npm run build` |
| MediaMTX 下载失败 | `MEDIAMTX_VERSION=v1.11.3 bash deploy/install.sh` 固定版本，或手动下载放到项目根并 `chmod +x mediamtx` |
| pm2 报找不到 npm | 宝塔 Node.js 版本管理器切回 20.x 再 `pm2 update`；或把 `deploy/ecosystem.config.cjs` 里 `script: "npm"` 改为 npm 绝对路径（`which npm`） |
| 改配置后不生效 | 改了 `NEXT_PUBLIC_*` 必须重新 build + restart web；Python 服务每次重启都会重读 `.env.local`，直接 `pm2 restart rosgo2-yolo rosgo2-doubao` |
| YOLO 起不来 | 确认 `modal/best.pt`（或 best.onnx）已上传；`pm2 logs rosgo2-yolo` 看报错 |
| 看板视频黑屏 | `pm2 logs rosgo2-mtx` 确认 MediaMTX 在线；`curl http://127.0.0.1:9997/v3/paths/list` 看 publishers/readers 数（推流模式 publishers≥1 才有画面） |
| 本地摄像头按钮不可用 | 浏览器安全上下文限制：必须 `https://` 域名或 `http://127.0.0.1` 本机访问（见第八节） |
| 智能体提示未配置 key | `.env.local` 里补 `DOUBAO_API_KEY=ark-xxx` 并 `MOCK_DOUBAO=0`，然后 `pm2 restart rosgo2-doubao` |
