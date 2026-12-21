# ROSGO2Web — ROSGO2 智能巡检平台（宇树 Go2 机器狗 Web 看板）

基于 Next.js 的机器狗远程控制看板：浏览器查看实时视频与传感器数据，通过网页按键 / 键盘遥控机器狗。前端视频走 **WebRTC（WHEP）**，机器狗经 **RTSP 推流** 到 MediaMTX；浏览器通过 HTTP JSON 下发控制命令，**机器狗通过 WebSocket 订阅命令**。

## 发布更新（常用命令）

### 本地提交并推送到 GitHub

```bash
git add -A
git commit -m "描述本次改动"
git push origin main        # 仓库: https://github.com/LateAutumn25/ROSGO2Web
```

### 服务器更新到最新版本

服务器：阿里云 ECS `root@iZf8z2zn0msenxrrsexd6zZ`（公网 47.115.210.5），项目目录 `/www/wwwroot/ROSGO2Web`，在宝塔终端执行：

```bash
cd /www/wwwroot/ROSGO2Web && git status -sb     # 先看有哪些本地未提交改动
bash deploy/update.sh                           # pull --ff-only + 按变更范围 build + 重启对应 pm2 进程
```

### 注意事项

- **服务器上不再需要保留 `mediamtx.yml` 的本地改动**：WebRTC 的 1:1 NAT 地址（原先是手动取消注释的 `webrtcICEHostNAT1To1IPs: ['47.115.210.5']`）改由 [deploy/start-mtx.sh](deploy/start-mtx.sh) 每次启动 MediaMTX 时从 `.env.local` 的 `MEDIAMTX_ICE_HOST` 注入（环境变量优先于 yml），`git pull` 冲不掉。服务器上若还留着旧的注释改动，`git checkout -- mediamtx.yml` 丢弃即可（不丢也无碍，env 会覆盖）。**`git pull --ff-only` 仍会被其他未提交的本地改动挡住**（README、docs、openapi.json 等），同样 `git checkout -- <文件>` 丢弃。
- **服务器 IP/端口配置在 `.env.local`**（被 .gitignore 保护，pull 永不覆盖）。修改了 `NEXT_PUBLIC_*` 后必须重新 `npm run build` 才生效（update.sh 在代码变更时自动构建）。
- **WS 中枢和网页同属 `rosgo2-web` 进程**（`npm run start` = next start + tsx 中枢），update.sh 无条件重启它，中枢代码改动自动生效，无需额外操作。
- **doubao 的 Python 依赖在项目 `.venv` 里，与 git 无关**。若重装/重建过 .venv 导致崩溃（日志报 `ModuleNotFoundError`），在服务器上手动补装：

```bash
cd /www/wwwroot/ROSGO2Web && .venv/bin/pip install "requests>=2.31" "python-dotenv" -i https://pypi.tuna.tsinghua.edu.cn/simple
```

> YOLO 推理已迁移至 BOX 开发板，服务器不再安装 torch / ultralytics（见 [docs/box-detection-protocol.md](docs/box-detection-protocol.md)）。

- 本地 push 前先 `npm run build` 通过再提交；服务器更新后用 `curl -s http://127.0.0.1:3000/api/stream` 或打开看板验证。

## 快速开始

### Windows 一键启动（推荐）

```bash
# 前提：Node.js 20+ / npm、npm install 过一次依赖（不再要求 Bun）
双击 start.cmd        # 依次拉起：npm run dev（Next :3000 + WS 中枢 :3001）→ MediaMTX（:8554/:8889/:9997）→ 打开 http://127.0.0.1:3000
双击 stop.cmd         # 按端口 3000/3001 精确清理，全部停止
```

### 手动分步启动

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量（可选，默认值可跑通；配置项见下一节）
cp .env.example .env.local     # Windows: copy .env.example .env.local

# 3. 启动（Next 3000 + WS 中枢 3001 双进程）
npm run dev
# 打开 http://localhost:3000
# Swagger API 文档: http://localhost:3000/docs

# 4.（可选，视频功能必需）下载并启动 MediaMTX
#    https://github.com/bluenviron/mediamtx/releases（Windows 放 mediamtx.exe）
mediamtx.exe mediamtx.yml

# 5.（可选，报警/智能体功能）另开终端启动豆包智能体
npm run dev:ai        # 三进程全起（next + ws + doubao）
# 或单独启动：npm run doubao

# 6.（可选，无真机自测）再开一个终端运行模拟器
npm run fake-robot
```

> 停止：`npm run stop`；生产运行：`npm run build && npm run start`（建议用进程管理器守护，见「Linux 服务器部署」）。

### 端口一览

| 端口 | 服务 | 说明 |
|---|---|---|
| 3000 | Next.js | 网页界面、REST API、Swagger UI |
| 3001 | WS 中枢（hub） | 机器人命令订阅 + 看板实时推送，**机器人需能访问** |
| 8554 | MediaMTX | RTSP 入口（机器人推流到 `robot/cam`；BOX 端标注流推流到 `robot/annotated`） |
| 8889 | MediaMTX | WebRTC WHEP / WHIP（浏览器视频） |
| 9997 | MediaMTX | Control API（仅本机，Web 服务用它改流源） |

## 环境配置

所有配置在 `.env.local`（[.env.example](.env.example) 为完整模板）与 [mediamtx.yml](mediamtx.yml)。

### 地址配置（本地开发 vs 服务器部署）

`.env.local` 中的地址按环境区分，**被 `# 服务器版:` 注释的行就是服务器上的值**：

| 配置项 | 本地开发 | 上传服务器时改成 |
|---|---|---|
| `WS_ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | 追加 `http://47.115.210.5:3000` |
| `WHEP_BASE` | `http://127.0.0.1:8889` | `http://47.115.210.5:8889` |
| `NEXT_PUBLIC_WS_URL` | `ws://127.0.0.1:3001` | `ws://47.115.210.5:3001` |
| `NEXT_PUBLIC_WHEP_BASE` | `http://127.0.0.1:8889` | `http://47.115.210.5:8889` |
| `MOCK_DOUBAO` | `0`（本地已填真实 API Key） | `1`（服务器无 Key 走模拟） |

视频的 WebRTC 公网地址（1:1 NAT）来自 `.env.local` 的 `MEDIAMTX_ICE_HOST`，留空则自动取 `NEXT_PUBLIC_WHEP_BASE` 的主机名，由 [deploy/start-mtx.sh](deploy/start-mtx.sh) 启动 MediaMTX 时注入 —— 服务器部署**不用**改 [mediamtx.yml](mediamtx.yml)（那行是给手动运行 `./mediamtx mediamtx.yml` 留的）。改完地址后 `pm2 restart rosgo2-mtx` 生效。

### 机器人对接相关变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `WS_PORT` / `WS_HOST` | 3001 / 0.0.0.0 | 机器人连接的中枢地址 |
| `ROBOT_WS_TOKEN` | 空 | 设置后机器人连接必须带 `?token=` |
| `STREAM_PATH` | robot/cam | MediaMTX 路径名 |
| `ANNOTATED_STREAM_PATH` | robot/annotated | BOX 端标注流推流路径（中枢自动 ensure，前端 `NEXT_PUBLIC_ANNOTATED_STREAM_PATH` 同步） |
| `RTSP_SOURCE_URL` | 空 | 拉流模式的默认/记忆 RTSP 源（中枢启动始终为推流模式，该值仅作输入框预填记忆） |
| `INTERNAL_SECRET` | rosgo2-dev-secret | Next.js ↔ 中枢内部 API 密钥，**生产必须修改** |

豆包分组的其余变量见 [.env.example](.env.example)（模型、Key 等，默认值均可直接使用）。

## 接口信息

### HTTP API（浏览器 / App 端）

| 端点 | 方法 | 说明 |
|---|---|---|
| `/api/control` | POST / GET | 下发控制命令（机器人离线返回 409）/ 查命令历史 |
| `/api/sensors` | POST / GET | 机器人上报传感器 / 查最新快照 |
| `/api/status` | GET | 系统状态（机器人在线 / 心跳 / 计数） |
| `/api/stream` | GET | 流信息（WHEP / WHIP 地址） |
| `/api/stream/source` | POST | 切换推流/拉流模式（body: `{mode:"publish"}` 一键切回推流，或 `{mode:"pull", sourceUrl:"rtsp://…"}`；旧 body 只传 sourceUrl 仍按拉流处理） |
| `/api/detection` | POST / GET | BOX 端上报每帧检测元数据（时间戳/坐标/置信度）/ 查最新一条 |
| `/api/alarm/snapshot` | POST | BOX 端上传告警抓帧 JPEG（置信度超阈值时，存 yolo/image/ 供豆包分析） |
| `/api/alarm/latest` · `/api/alarm/image` · `/api/alarm/history` | GET | 最新告警 / 抓帧截图 / 分析历史 |
| `/api/alarm/ingest` | POST | 豆包智能体分析完成后推送告警，经中枢广播给看板（由 `doubaominiv2/agent.py` 调用） |
| `/api/agent/chat` | POST | 智能体聊天（服务端代调豆包，API Key 不出浏览器） |
| `/api/devices` | GET / POST / PUT / DELETE | 设备列表 / 新增 / 更新 / 批量删除（`.data/repo.json` 持久化，MySQL 接口预留） |
| `/api/maps` | GET / POST / DELETE | 地图列表 / 导入 / 批量删除（同上） |
| `/api/datacenter` | GET / DELETE | 数据中心条目（告警记录：筛选 + 分页）/ 隐藏（`?ids=a,b`） |

- **Swagger UI**：`http://localhost:3000/docs`，规范文件 [public/openapi.json](public/openapi.json)（OpenAPI 3.1，含 WebSocket 扩展说明）
- **完整接口文档**：[docs/API接口文档.md](docs/API接口文档.md)；**机器狗端对接文档**：[docs/机器狗端API对接文档.md](docs/机器狗端API对接文档.md)
- **当前测试阶段不启用用户/API 鉴权**（`ROBOT_WS_TOKEN` 为空）；仅适合可信网络，正式部署前需加网络限制或鉴权。
- 控制命令示例：

```bash
curl -X POST http://localhost:3000/api/control \
  -H "Content-Type: application/json" \
  -d '{"type":"move","params":{"vx":0.5,"vy":0,"wz":0,"duration":0}}'
# → { "commandId": "3f9a...", "status": "queued", "robotOnline": true }
```

### 机器人端对接（三通道）

机器人端需做三件事：**① WebSocket 订阅控制命令 ② HTTP 上报传感器数据 ③ RTSP 推流**。协议版本 `protocolVersion = 1`。**完整机器狗端协议见 [docs/机器狗端API对接文档.md](docs/机器狗端API对接文档.md)；Jetson / ROS2 端示例代码见 [docs/robot-integration.md](docs/robot-integration.md)。**

#### ① 订阅控制命令（WebSocket）

连接地址：`ws://<服务器IP>:3001/ws/robot`（若配置了 `ROBOT_WS_TOKEN`，需携带 `?token=<令牌>`）。

| 规则 | 说明 |
|---|---|
| 3 秒内发送 `hello` | 否则断开（code 1008），`protocolVersion` 必须为 1 |
| 心跳 1Hz | 超过 5 秒无心跳判离线，断开 code 4000 |
| 单连接 | 新连接顶掉旧连接（旧连接收到 code 4001） |

**服务器 → 机器人** 的控制命令：

| type | params | 说明 |
|---|---|---|
| `move` | `vx` ±5 m/s（前进+）、`vy` ±5 m/s（左移+）、`wz` ±8 rad/s（逆时针+）、`duration` 0–60 s | `duration = 0` 表示**持续执行**，直到收到下一条 `move` / `stop` / `estop` |
| `stop` | — | 停止运动，保持站立 |
| `stand` | — | 站立 |
| `sit` | — | 趴下 |
| `estop` | — | **紧急停止**（最高优先级，立即停车） |
| `mode` | `mode`: walk / trot / run / stand / stair；`speedLevel` 1–3（可选） | 步态 / 模式切换 |

**命令回执**：按 `accepted` → `started` → `completed` 顺序回 `ack`；失败回 `failed`，不支持或参数不可接受回 `rejected`。非 move 命令 15 秒内、有限时长 move 在 `duration + 15` 秒内必须回终态；持续 move（`duration=0`）在回 `accepted`/`started` 后不按终态超时，新命令到来时服务端自动把旧 move 标记为“被新命令覆盖”。终态不可被迟到或乱序 ACK 覆盖。`estop` 应立即插队执行。

#### ② 上报传感器数据（HTTP POST）

`POST http://<服务器IP>:3000/api/sensors`，建议频率 **5–10Hz**。必填：`battery.percentage / voltage / current / temperature`、`imu.roll / pitch / yaw`、`velocity`；可选：`position`、`motors`（最多 20 条）、`state`、`timestamp`。校验失败返回 `400` + 中文 `details`。完整字段样例见 [scripts/sample-sensor.json](scripts/sample-sensor.json)。

#### ③ 视频（RTSP 推流）

机器人主动推 RTSP 流到 MediaMTX 的 `robot/cam`（[mediamtx.yml](mediamtx.yml) 已配 `source: publisher`），浏览器经 MediaMTX 以 WebRTC（WHEP）拉流。**MediaMTX 不做转码**，编码必须为 **H.264 Baseline / Main，无 B 帧**，建议 **720p30**。

Go2 原生相机是 UDP 组播（`230.1.1.1:1720`）而非 RTSP，需先转推（MediaMTX 直接代理组播 / ffmpeg 转 RTSP）；RTSP / WHEP / WHIP / Control API 的完整协议细节见 **[docs/video-protocols.md](docs/video-protocols.md)**（含 Android 客户端对接要点）。

## 无机器人自测

```bash
npm run dev          # 终端 1：Next + WS 中枢
npm run fake-robot   # 终端 2：模拟器（看板状态灯变绿、电池/IMU 数值跳动、命令自动回执）
```

```bash
# 传感器上报（合法 / 非法）
curl -X POST http://localhost:3000/api/sensors -H "Content-Type: application/json" -d @scripts/sample-sensor.json
curl -X POST http://localhost:3000/api/sensors -H "Content-Type: application/json" -d '{"battery":{"percentage":120}}'
# → 400 {"error":"invalid_sensor_data","details":[...]}

# 控制命令 → 模拟器终端打印收到，看板命令日志显示 排队→发送→接受→完成
curl -X POST http://localhost:3000/api/control -H "Content-Type: application/json" -d '{"type":"stand","params":{}}'

# 关掉模拟器 → 约 5 秒后看板显示离线，控制返回 409
```

**视频链路自测**（需 MediaMTX 已启动）：看板「视频视图」点击**本地摄像头测试**——浏览器摄像头经 WHIP 发布到 `local/test`，再经 WHEP 拉回，验证 WebRTC 全链路。

## 报警与智能体（BOX 端识别 + 豆包）

左侧导航栏包含五个业务页面：**首页**（`/`）、**控制中心**（`/control`）、**数据中心**（`/data`）、**地图管理**（`/maps`）、**设备管理**（`/devices`），底部附 **API 文档**（`/docs`）；`/algorithms` 路由保留但暂不放入菜单。原报警页功能已移植到首页告警面板，智能体窗口改为右下角全局悬浮助手。

### 工作流程

1. **BOX 检测端**（机器狗上的 BOX 开发板，契约见 [docs/box-detection-protocol.md](docs/box-detection-protocol.md)）：本地 YOLO 推理画框（含帧时间水印）→ ① RTSP 推流标注视频到 MediaMTX `robot/annotated`（首页告警面板经 WHEP 播放）→ ② 每帧 `POST /api/detection` 上报时间戳/坐标/置信度（中枢 WS 广播，告警面板 HUD 与画面水印一一对应同步）→ ③ 置信度持续 > 0.6 时每 10 秒 `POST /api/alarm/snapshot` 上传标注帧 JPEG 存入 `yolo/image/`
2. **doubao 智能体**（[doubaominiv2/agent.py](doubaominiv2/agent.py)）：每 2 秒轮询新截图 → 火山方舟豆包多模态分析 → 告警 JSON 写入 `doubaominiv2/results/`
3. **首页告警面板**：标注视频 + 最新抓帧 + 告警 JSON 美化展示（四级徽章：绿→黄→红→紫，110/119/120 高亮）
4. **数据中心**：告警记录作为异常图片条目存入数据中心（筛选 / 预览 / 批量下载 / 删除 / 翻页）
5. **悬浮智能助手**：右下角气泡唤出，与豆包对话（文字 + 图片），Key 仅在服务端

> 服务端 YOLO 识别已关闭（[yolo/yolo_service.py](yolo/yolo_service.py) 仅作 BOX 端参考模板保留，npm scripts 与 pm2 不再启动）。

### 启动

```bash
pip install -r doubaominiv2/requirements.txt
cp doubaominiv2/.env.example doubaominiv2/.env   # 填入 DOUBAO_API_KEY
npm run doubao    # 或 python doubaominiv2/agent.py
```

无 BOX 板联调时，用 ffmpeg 向 `robot/annotated` 推一段视频模拟标注流，并用 curl 上报 `/api/detection`（命令见 [docs/box-detection-protocol.md](docs/box-detection-protocol.md)）。未配置 `DOUBAO_API_KEY` 时智能体自动进入 **mock 模式**（等级轮换模拟结果，便于无 Key 联调前端）。

## 常见问题

**看板能打开但状态灯不绿？** 检查 3001 端口是否被防火墙拦截（机器人 / 局域网访问需放行）；浏览器控制台看 WS 是否报 403（Origin 校验，配置 `WS_ALLOWED_ORIGINS`）。

**视频黑屏 / 一直「等待视频流」？** 先看画面左上角角标：

- **「播放中」但画面全黑** → WebRTC 建连了但收不到媒体，绝大多数是服务器没把公网 IP 作为 ICE 候选广播出去（`.env.local` 的 `MEDIAMTX_ICE_HOST` / `NEXT_PUBLIC_WHEP_BASE` 不是公网地址，或改完没 `pm2 restart rosgo2-mtx`）。此时 RTSP 是正常的：`ffmpeg -rtsp_transport tcp -i rtsp://<主机>:8554/<path> -frames:v 1 x.jpg` 能出画面即证明推流端无责。可直接验证候选：`curl -s -X POST -H 'Content-Type: application/sdp' --data-binary @offer.sdp http://<主机>:8889/<path>/whep | grep candidate`，answer 里应含公网 IP。
- **一直「等待视频流」** → 该路径没有推流方，或 MediaMTX 判定未就绪。

其余依次检查：① RTSP 源是否可拉流（`ffplay rtsp://...` 验证）；② 编码是否 H264 无 B 帧（MediaMTX 不转码）；③ 防火墙是否放行 8889（TCP 信令）与 8189（UDP 媒体，易漏）；④ `NEXT_PUBLIC_WHEP_BASE` 与 `WHEP_BASE` 是否指向 MediaMTX。

**用其他设备（手机/平板）访问？** 把 `.env.local` 中 `NEXT_PUBLIC_WS_URL`、`NEXT_PUBLIC_WHEP_BASE`、`WHEP_BASE` 的 `localhost` 改为服务器局域网 IP，`WS_ALLOWED_ORIGINS` 加入对应页面来源，`mediamtx.yml` 的 `webrtcAllowOrigins` 同步收敛。

**报警页标注视频一直「等待检测端推流」？** ① BOX 检测端是否推流到 `rtsp://<主机>:8554/robot/annotated`（先 `ffplay` 验证）；② 编码是否 H264 无 B 帧（MediaMTX 不转码）；③ 防火墙是否放行 8554。**画面正常但「检测端离线」？** 检查 BOX 是否在持续上报 `/api/detection`（3 秒内没有新数据即判离线）。

**豆包分析一直不出结果？** ① doubao 服务运行中（日志显示轮询）；② `doubaominiv2/.env` 的 `DOUBAO_API_KEY` 有效（留空走 mock）；③ 看 `doubaominiv2/results/latest.json` 是否产出；④ API 超时 60s + 自动重试，网络不佳时结果延迟。

## Linux 服务器部署

> **宝塔面板 / 一键部署（推荐）**：上传项目后执行
> `SERVER_IP=服务器IP DOUBAO_API_KEY=ark-xxx bash deploy/install.sh`
> 自动完成依赖、MediaMTX、`.env.local`、构建与 pm2 三进程守护，
> 完整图文教程见 **[deploy/baota.md](deploy/baota.md)**（含防火墙端口、nginx+HTTPS、机器人端 D435i 推流接入）。
> 日常管理：`bash deploy/start.sh` / `deploy/stop.sh` / `deploy/status.sh`；更新：`bash deploy/update.sh`（git pull + 自动重建重启）。

手动部署要点：

```bash
# 1. Node 20+ / Python 3.10+，npm install 后先改 .env.local 再构建（NEXT_PUBLIC_* 构建期固化！）
#    需改：INTERNAL_SECRET、NEXT_PUBLIC_WS_URL、NEXT_PUBLIC_WHEP_BASE（指向服务器 IP）
npm run build

# 2. Python 虚拟环境（仅豆包智能体依赖，推理已在 BOX 端）
python3 -m venv .venv && source .venv/bin/activate
pip install -r doubaominiv2/requirements.txt

# 3. 豆包 key：cp doubaominiv2/.env.example doubaominiv2/.env 并填入
# 4. MediaMTX：下载 Linux 二进制放到项目根 → 交给 pm2 启动
#    （deploy/start-mtx.sh 会按 .env.local 的 MEDIAMTX_ICE_HOST 注入 WebRTC 对外 IP，无需改 mediamtx.yml）
# 5. pm2 守护：rosgo2-web（npm run start）/ rosgo2-doubao / rosgo2-mtx，pm2 save && pm2 startup
```

**防火墙**：放行 3000（Web）、3001（机器人 WS）、8554（RTSP，含 BOX 端标注流推流入口）、8889（WebRTC 信令）、8189（WebRTC 媒体，**UDP**，易漏）。

**注意事项**：
- `NEXT_PUBLIC_*` 变量在 `npm run build` 时内联进前端产物，改 IP 后必须重新 build
- BOX 检测端推流/上报契约见 [docs/box-detection-protocol.md](docs/box-detection-protocol.md)：推流到 `robot/annotated`、每帧 `POST /api/detection`、超阈值 `POST /api/alarm/snapshot`
- `DOUBAO_API_KEY` 仅存服务端（`.env.local` / `doubaominiv2/.env`），**严禁**写入 `NEXT_PUBLIC_*`

## 系统架构

```
┌────────────────────┐        ┌─────────────────────────┐
│   浏览器看板        │  WS    │   WS 中枢 (独立进程)     │
│  Next.js :3000     │◄──────►│   ws + tsx  :3001       │
│  React + Tailwind  │/ws/dash│  内存状态（唯一权威）     │
└───────┬────────────┘        └───────▲────────┬────────┘
        │ HTTP JSON                    │        │ 内部 HTTP
        │ POST /api/control            │WS      │(x-internal-secret)
        │ POST /api/sensors ◄──────────┼────┐   ▼
        │                              │/ws/┌──────────────────────┐
        │  WHEP (WebRTC，含报警页)      │robot│ Next.js API routes   │
        ▼                              │    └──────────────────────┘
┌───────────────┐  RTSP 推流   ┌───────┴────────┐  标注流 ┌─────────────────┐
│  MediaMTX     │◄────────────│  机器狗 (Go2)   │ RTSP    │ BOX 检测端       │
│ :8554 :8889   │  robot/cam  │  WS 订阅 +      │◄───────│ 推理画框+水印     │
│ :9997         │             │  HTTP 上报 +    │robot/  │ → /api/detection │
└───────▲───────┘             │  RTSP 推流      │annotated│ → /api/alarm/    │
        │                     └─────────────────┘        │    snapshot     │
        │ 抓帧 POST /api/alarm/snapshot（BOX 上传标注帧 JPEG） │            │
        ▼                                                ▼
┌───────────────┐  截图      ┌──────────────────┐  豆包 API   ┌────────────┐
│ yolo/image/   │──轮询────►│ doubao 智能体     │──HTTP─────►│ 火山方舟    │
│ (截图存储)     │  image/   │ 轮询截图 → 分析   │             │ doubao-    │
│               │           │ → results/*.json │             │ seed-mini  │
└───────────────┘           └──────────────────┘             └────────────┘
```

WS 中枢是唯一权威内存状态（传感器快照、命令历史、日志）；Next.js API 是无状态校验转发层，经 `x-internal-secret` 鉴权调用中枢内部端点。设备/地图/数据中心隐藏状态已做 `.data/repo.json` 文件持久化。

## 功能特性

- 🎥 视频视图：RTSP → MediaMTX → WebRTC（WHEP），自动重连、分辨率显示、动态换源
- 📈 IMU 实时曲线：横滚 / 俯仰 / 偏航 30 秒滚动曲线 + 加速度 xyz + 时间戳
- 🔋 遥测看板：电池弧形表盘、电压/电流/温度、姿态、速度/位置、12 电机状态表
- 🕹️ 运动控制：3×3 方向盘（按压持续移动、松开停止）、急停、步态切换、速度滑条
- ⌨️ 键盘控制：WASD / 方向键移动，Q / E 转向，X 急停
- 📋 命令日志：完整生命周期追踪（排队 → 发送 → 接受 → 完成 / 超时 / 拒绝）
- 📡 机器人在线状态：WebSocket 心跳检测，离线自动禁用控制
- 🧪 无真机自测：`fake-robot` 模拟器 + 本地摄像头 WHIP 测试通道
- 🚨 BOX 端识别报警：标注视频 RTSP 推流 → WHEP 实时播放 + 每帧元数据 HUD（时间戳/坐标/置信度与画面水印同步）+ 置信度超阈值自动抓帧
- 🤖 豆包智能体：截图多模态分析输出告警 JSON（绿/黄/红/紫 四级）+ 聊天窗口

## 技术栈与目录

Next.js 16（App Router）+ TypeScript + Tailwind CSS v4 + zod 4 + ws + swagger-ui-dist。

```
ROSGO2Web/
├── package.json                          # 脚本：dev（双进程）/ dev:ai（三进程）/ build / start / fake-robot / doubao / stop / typecheck
├── start.cmd / stop.cmd                  # Windows 一键启动 / 终止（npm run dev + MediaMTX + 自动开浏览器）
├── .env.example / .env.local             # 环境变量模板 / 本地配置（含标注流路径 / 豆包分组）
├── mediamtx.yml                          # MediaMTX 配置（RTSP :8554 / WebRTC :8889 / API :9997，推流模式）
│
├── docs/                                 # ── 协议与接口文档 ──
│   ├── API接口文档.md                       #   完整 REST / WebSocket / 内部接口与修复审计
│   ├── 机器狗端API对接文档.md                #   机器狗/BOX 端对接文档（服务器 IP 占位）
│   ├── robot-integration.md              #   Jetson/ROS2 示例代码（旧版长文，协议以新文档为准）
│   ├── box-detection-protocol.md         #   BOX 检测端对接：标注流 RTSP 推流 + /api/detection + /api/alarm/snapshot + 同步约定
│   ├── android-integration.md            #   安卓端对接：RTSP 播放（ExoPlayer）+ HTTP 轮询传感器/告警
│   └── video-protocols.md                #   视频协议：RTSP / WHEP / WHIP / MediaMTX Control API
├── deploy/                               # ── Linux 部署 ──
│   ├── baota.md / install.sh             #   宝塔教程 / 一键安装脚本
│   └── start.sh / stop.sh / status.sh / update.sh / ecosystem.config.cjs
│
├── types/                                # ── 共享类型与校验（前端 + API + 中枢三方共用）──
│   ├── schemas.ts                        #   zod schema：sensor / detection / controlCommand / robotMsg / alarmResult / agentChat
│   ├── index.ts                          #   共享 TS 类型：CommandEvent / DashboardMsg / DetectionRecord / StreamInfo / AlarmResult 等
│   └── swagger-ui-dist.d.ts              #   swagger-ui-dist 本地类型声明（包无 .d.ts）
│
├── server/                               # ── WS 中枢（独立进程 :3001，唯一权威内存状态）──
│   ├── ws-server.ts                      #   HTTP 服务：/ws/robot、/ws/dashboard、/internal/*、超时与优雅关闭
│   ├── store.ts                          #   内存状态：传感器快照+环形缓冲(500)、最新检测元数据、命令历史(200)、日志(200)
│   ├── protocol.ts                       #   消息构造（PROTOCOL_VERSION=1）
│   └── mediamtx.ts                       #   MediaMTX Control API 客户端（ensurePath / getPathState）
│
├── lib/                                  # ── 客户端库（浏览器 + API route）──
│   ├── hubClient.ts                      #   内部 HTTP 客户端（x-internal-secret 鉴权、超时）
│   ├── webrtcSignaling.ts                #   WHEP/WHIP HTTP 信令助手
│   ├── controlMappings.ts                #   按键/方向 → 速度命令、速度滑条映射
│   ├── format.ts                         #   中文标签 + 时间/数字格式化
│   ├── alarmFiles.ts                     #   报警文件路径与安全读写（白名单防穿越、截图原子写入/读取重试）
│   └── doubaoClient.ts                   #   豆包 responses 客户端 + 告警 JSON 容错解析
│
├── hooks/                                # ── React hooks（全部 "use client"）──
│   ├── useDashboardSocket.ts             #   看板 WS 客户端：自动重连 + 指数退避（welcome 全量自愈）
│   ├── useWebRTCPlayer.ts                #   WHEP 播放器：offer/answer + trickle ICE + 断线重连
│   ├── useWhipPublisher.ts               #   本地摄像头 WHIP 发布（无机器人自测用）
│   ├── useKeyboardControl.ts             #   WASD / 方向键 / QE / X 键盘控制
│   ├── usePolling.ts                     #   通用轮询 hook（告警/历史/状态心跳共用）
│   ├── useRepoList.ts                    #   仓储列表轮询（refresh 手动重拉）
│   └── useDevices.ts / useMaps.ts        #   设备 / 地图列表 hook（5s 轮询 /api/*，数据库接口预留）
│
├── components/
│   ├── nav/Sidebar.tsx                   #   左侧导航栏：首页/控制中心/数据中心/地图管理/设备管理 + API 文档
│   ├── dashboard/                        #   看板组件：StatusBar / VideoPanel / ControlPad / TelemetryPanel / CommandLog（控制中心复用）
│   ├── home/                             #   首页：HomePage（组合根）/ StatCard（统计框）/ AlarmPanel（告警面板）/ 设备与地图列表 / 在线与作业中列表
│   ├── control/ControlCenter.tsx         #   控制中心：视频→控制→IMU→日志纵列 + 右侧可隐藏设备分类树
│   ├── data/                             #   数据中心：DataCenterPage（筛选/工具条/分页）+ DataCard（视频 App 样式卡片）
│   ├── algorithms/ · maps/ · devices/    #   算法中心（占位）/ 地图管理 / 设备管理
│   ├── alarm/                            #   AlarmVideo（WHEP 标注流 + 检测元数据 HUD）/ AlarmResultPanel（告警 JSON 美化）
│   ├── agent/AgentFloat.tsx              #   全局悬浮智能助手（豆包聊天 + 图片上传）
│   └── ui/                               #   Modal（浮层）/ EmptyState（空状态）/ DeviceTree（分类树）/ BatteryGauge / ImuChart
│
├── app/                                  # ── Next.js App Router（页面 + API routes）──
│   ├── layout.tsx / page.tsx             #   根布局（zh-CN + 导航栏 + 悬浮助手）+ 首页
│   ├── globals.css                       #   Tailwind v4 主题令牌（白底黑灰 + violet + .panel/.led/.num）
│   ├── control/ · data/ · algorithms/ · maps/ · devices/ · docs/   #   六个业务页 + Swagger UI 文档页（/docs）
│   └── api/                              #   REST API（全部 force-dynamic）
│       ├── sensors/route.ts              #     POST 传感器上报（zod 校验 → 中枢广播）/ GET 最新快照
│       ├── detection/route.ts            #     POST BOX 检测元数据上报（zod 校验 → 中枢广播）/ GET 最新一条
│       ├── control/route.ts              #     POST 控制命令（UUID → 中枢推送；离线 409）/ GET 历史
│       ├── status/route.ts               #     GET 系统状态
│       ├── stream/                       #     GET 流信息 / POST 修改 RTSP 源
│       ├── alarm/                        #     snapshot（BOX 上传抓帧）/ latest / image / history（读截图 + doubao 产物）
│       ├── agent/chat/route.ts           #     POST 智能体聊天（服务端代调豆包）
│       ├── devices/ · maps/              #     设备 / 地图 CRUD（`.data/repo.json` 文件持久化，MySQL 接口预留）
│       └── datacenter/route.ts           #     数据中心条目：告警历史映射 + 筛选分页 + 删除
│
├── lib/
│   └── repo/                             # ── 数据仓储层（数据库接口预留）──
│       ├── types.ts                      #    Device / MapInfo / DataItem 类型 + zod 校验（前后端共享）
│       └── store.ts                      #    文件持久化仓储（`.data/repo.json`，初始为空；MySQL 接口预留）
│
├── mysql/                                # ── MySQL 数据库环境（准备就绪，暂未启用，见 mysql/README.md）──
│   ├── docker-compose.yml                #    MySQL 8.0 容器（3306，数据挂载 ./go2data）
│   ├── init/001_schema.sql               #    建库建表草稿（devices/maps/data_items/algorithms）
│   └── go2data/                          #    数据文件目录（挂载点，内容不入库 git）
│
├── public/openapi.json                   # OpenAPI 3.1 规范（含 alarm / agent 端点与 schema）
│
├── yolo/                                 # ── 已废弃：服务端 YOLO 识别（推理迁移至 BOX 端，仅作参考模板）──
│   ├── config.py / yolo_service.py       #   相对路径配置 + 拉流→推理画框→MJPEG(:8000)+置信度抓帧（BOX 端参考实现）
│   └── requirements.txt                  #   ultralytics / opencv-python / python-dotenv（BOX 端才需要）
│
├── doubaominiv2/                         # ── 豆包智能体（Python，npm run doubao）──
│   ├── config.py / doubao.py / agent.py  #   配置 + responses 客户端（三层容错解析 + mock）+ 轮询分析
│   └── requirements.txt / .env.example   #   requests / python-dotenv；key 模板（.env 已 gitignore）
│
└── scripts/                              # ── 开发工具 ──
    ├── fake-robot.mjs                    #   模拟机器人：WS 订阅 + 心跳 1Hz + 2Hz 传感器上报 + 自动 ack
    ├── sample-sensor.json                #   传感器上报参考样例
    ├── python-spawn.mjs                  #   跨平台 Python 启动助手（python3→python 探测 + PYTHONUTF8）
    └── start-yolo.mjs / start-doubao.mjs #   start-doubao（npm run doubao）；start-yolo 已废弃不再引用
```

### 功能 → 文件速查

| 想改什么 | 文件 |
|---|---|
| 首页布局（统计框 / 告警面板 / 列表） | [app/page.tsx](app/page.tsx)、[components/home/HomePage.tsx](components/home/HomePage.tsx) |
| 控制中心布局（视频/控制/IMU/日志 + 设备树） | [components/control/ControlCenter.tsx](components/control/ControlCenter.tsx) |
| 设备 / 地图数据（数据库接口预留） | [lib/repo/types.ts](lib/repo/types.ts)（类型）→ [lib/repo/store.ts](lib/repo/store.ts)（仓储）→ [app/api/devices](app/api/devices/route.ts) / [app/api/maps](app/api/maps/route.ts) / [app/api/datacenter](app/api/datacenter/route.ts)（路由） |
| MySQL 数据库环境 | [mysql/](mysql/README.md)（docker compose + 建表草稿，暂未启用） |
| 新增遥测字段 | [types/schemas.ts](types/schemas.ts)（schema）→ [components/dashboard/TelemetryPanel.tsx](components/dashboard/TelemetryPanel.tsx)（展示）→ [lib/format.ts](lib/format.ts)（标签） |
| 新增命令类型 | [types/schemas.ts](types/schemas.ts)（discriminatedUnion）→ [lib/controlMappings.ts](lib/controlMappings.ts) / [ControlPad.tsx](components/dashboard/ControlPad.tsx)（UI）→ README 与 [public/openapi.json](public/openapi.json)（文档） |
| 颜色 / 浅色主题（白底黑灰） | [app/globals.css](app/globals.css)（`@theme` 令牌） |
| 视频协议细节（RTSP/WHEP/WHIP） | **[docs/video-protocols.md](docs/video-protocols.md)** + [lib/webrtcSignaling.ts](lib/webrtcSignaling.ts)、[hooks/useWebRTCPlayer.ts](hooks/useWebRTCPlayer.ts)（实现） |
| WS 协议 / 心跳 / 命令超时 | [server/ws-server.ts](server/ws-server.ts) |
| 机器人端对接 | **[docs/robot-integration.md](docs/robot-integration.md)** + [public/openapi.json](public/openapi.json) + [scripts/sample-sensor.json](scripts/sample-sensor.json) |
| 安卓端对接（播放 + 轮询） | **[docs/android-integration.md](docs/android-integration.md)**（RTSP/ExoPlayer 播放 + 传感器/告警 HTTP 轮询） |
| BOX 检测端对接（标注流 + 元数据） | **[docs/box-detection-protocol.md](docs/box-detection-protocol.md)**（RTSP 推流 + /api/detection + /api/alarm/snapshot + 同步约定） |
