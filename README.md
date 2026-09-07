# ROSGO2Web — 宇树 Go2 / Go2 Air 机器狗 Web 控制看板

基于 Next.js 的机器狗远程控制看板：浏览器查看实时视频与传感器数据，通过网页按键 / 键盘遥控机器狗。前端视频走 **WebRTC**，后端桥接 **RTSP**；浏览器通过 HTTP JSON 下发控制命令，**机器狗通过 WebSocket 订阅命令**。

## 功能特性

- 🎥 视频视图：RTSP → MediaMTX → WebRTC（WHEP），自动重连、分辨率显示
- 📈 IMU 实时曲线：横滚 / 俯仰 / 偏航三路 30 秒滚动曲线 + 加速度 xyz 读数 + 数据时间戳
- 🔋 遥测看板：电池弧形表盘、电压/电流/温度、姿态指示器、速度/位置、12 电机状态表
- 🕹️ 运动控制：3×3 方向盘（按压持续移动、松开停止）、急停、行走/小跑步态、速度滑条
- ⌨️ 键盘控制：WASD / 方向键移动，Q / E 转向，X 急停
- 📋 命令日志：完整生命周期追踪（排队 → 发送 → 接受 → 完成 / 超时 / 拒绝）
- 📡 机器人在线状态：WebSocket 心跳检测，离线自动禁用控制
- 🧪 无真机自测：`fake-robot` 模拟器 + 本地摄像头 WHIP 测试通道
- 📱 左侧导航栏：Go2 控制台 / 报警 / 智能体窗口 三页切换
- 🚨 YOLOv8 报警：实时识别标注视频（MJPEG）+ 置信度超阈值自动抓帧（每 10 秒）
- 🤖 豆包智能体：截图多模态分析输出告警 JSON（绿/黄/红/紫 四级）+ 智能体聊天窗口
- 🎨 界面风格：白底黑灰工程风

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
        │  WHEP (WebRTC)               │robot│ Next.js API routes   │
        │  MJPEG (报警页视频)           │    └──────────────────────┘
        ▼                              │
┌───────────────┐    RTSP     ┌────────┴────────┐
│  MediaMTX     │◄────────────│  机器狗 (Go2)   │
│ :8554 :8889   │             │  WS 订阅 +      │
│ :9997 :8189   │             │  HTTP 上报 +    │
└───────▲───────┘             │  RTSP 推流      │
        │ RTSP robot/cam      └─────────────────┘
        │
┌───────┴────────┐  截图      ┌──────────────────┐  豆包 API   ┌────────────┐
│ yolo 服务 :8000 │──yolo/ ──►│ doubao 智能体     │──HTTP─────►│ 火山方舟    │
│ YOLOv8 推理+    │  image/   │ 轮询截图 → 分析   │             │ doubao-    │
│ MJPEG + 抓帧    │           │ → results/*.json │             │ seed-mini  │
└────────────────┘            └──────────────────┘             └────────────┘
```

| 进程 | 端口 | 说明 |
|---|---|---|
| Next.js（看板 + API） | 3000 | 网页界面、REST API |
| WS 中枢（hub） | 3001 | 机器人命令订阅 + 看板实时推送，**机器人需从局域网访问** |
| MediaMTX | 8554 | RTSP 入口（机器人推流） |
| MediaMTX | 8889 | WebRTC WHEP / WHIP（浏览器视频） |
| MediaMTX | 8189/UDP | ICE 数据通道（防火墙放行） |
| MediaMTX | 9997 | Control API（仅本机，Web 服务用它改 RTSP 源） |
| yolo（Python） | 8000 | YOLOv8 识别：MJPEG 标注视频 + 截图抓帧（yolo/image/） |
| doubao（Python） | — | 豆包智能体：轮询截图 → 多模态分析 → 告警 JSON |

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量（可选，默认值可跑通）
cp .env.example .env.local     # Windows: copy .env.example .env.local

# 3. 启动（Next 3000 + WS 中枢 3001 双进程）
npm run dev
# 打开 http://localhost:3000
# API 接口文档（Swagger UI）: http://localhost:3000/docs
# 视频协议专用文档（RTC/RTSP）: docs/video-protocols.md

# 4.（可选，视频功能必需）下载并启动 MediaMTX
#    https://github.com/bluenviron/mediamtx/releases
mediamtx.exe mediamtx.yml

# 5.（可选，无真机自测）另开一个终端运行模拟器
npm run fake-robot

# 6.（可选，报警/智能体功能）另开终端启动 YOLO 识别与豆包智能体
npm run yolo     # YOLOv8 识别服务（MJPEG :8000 + 截图 → yolo/image/）
npm run doubao   # 豆包智能体（轮询截图 → 分析 → results/*.json）
# 或一条命令四进程全起（next + ws + yolo + doubao）：
npm run dev:ai
```

> 停止：`npm run stop`；生产运行：`npm run build && npm run start`（MediaMTX 与 hub 建议用进程管理器守护）。

---

## ★ 机器人端对接文档（Go2 端集成必读）

> **📄 [docs/robot-integration.md](docs/robot-integration.md) —— 机器人端对接总文档**：
> 三通道（传感器上报 / 控制命令 WS / 视频推流）整合版，含当前服务器公网 IP 配置、
> Jetson 端完整 Python 示例（ROS2 上报、WS 命令回执）与端到端联调清单，机器人侧开发只看这一份即可。

机器人端需要做三件事：**① WebSocket 订阅控制命令 ② HTTP 上报传感器数据 ③ 提供 RTSP 视频流**。协议版本 `protocolVersion = 1`。

### ① 订阅控制命令（WebSocket）

连接地址：`ws://<服务器IP>:3001/ws/robot`（若配置了 `ROBOT_WS_TOKEN`，需携带 `?token=<令牌>`）。

**连接要求**

| 规则 | 说明 |
|---|---|
| 3 秒内发送 `hello` | 否则被断开（code 1008） |
| 心跳 1Hz | 超过 5 秒无心跳判离线，断开 code 4000 |
| 单连接 | 同一时间仅允许一个机器人连接；新连接顶掉旧连接（旧连接收到 code 4001） |
| 协议版本 | `hello.protocolVersion` 必须为 1，否则断开（code 1008） |

**机器人 → 服务器 消息**

```jsonc
// 握手（连接后立即发送）
{ "type": "hello", "protocolVersion": 1, "robotId": "GO2-A7F3", "firmwareVersion": "1.0.0" }

// 心跳（1Hz；timestamp 缺省时服务器用收到时间）
{ "type": "heartbeat", "timestamp": 1757000000000, "state": "walking", "battery": 86 }

// 命令回执（见下方状态机）
{ "type": "ack", "commandId": "3f9a...", "status": "completed", "message": "", "timestamp": 1757000000000 }

// 日志（可选，转发到看板命令日志旁）
{ "type": "log", "level": "info", "message": "启动完成" }   // level: info | warn | error
```

**服务器 → 机器人 消息**

```jsonc
// 连接成功
{ "type": "welcome", "protocolVersion": 1, "serverTime": 1757000000000 }

// 控制命令（浏览器 / API 下发）
{
  "type": "command",
  "commandId": "3f9a2c...",      // UUID，回执必须携带
  "timestamp": 1757000000000,
  "command": { "type": "move", "params": { "vx": 0.5, "vy": 0, "wz": 0, "duration": 0 } }
}
```

**命令类型与坐标系（宇树车体系）**

| type | params | 说明 |
|---|---|---|
| `move` | `vx` ±5 m/s（前进+）、`vy` ±5 m/s（左移+）、`wz` ±8 rad/s（逆时针+）、`duration` 0–60 s | `duration = 0` 表示**持续执行**，直到收到下一条 `move` / `stop` / `estop` |
| `stop` | — | 停止运动，保持站立 |
| `stand` | — | 站立 |
| `sit` | — | 趴下 |
| `estop` | — | **紧急停止**（最高优先级，立即停车） |
| `mode` | `mode`: walk / trot / run / stand / stair；`speedLevel` 1–3（可选） | 步态 / 模式切换 |

**命令回执状态机**

收到 `command` 后，建议按 `accepted` → `started` → `completed` 顺序回执；执行失败回 `failed`，不支持或参数不可接受回 `rejected`（可带 `message` 说明原因）。**终态（completed / failed / rejected）必须回执**；15 秒内无回执的命令会被标记为 `timeout`。

```
服务器 ──command──▶ 机器人
                  （应立即回 accepted，可选）
                  （开始执行时回 started，可选）
服务器 ◄──ack────  completed / failed / rejected（必回）
```

> 命令队列：浏览器连续下发的命令会逐条推送给机器人（不做合并）；机器人侧建议按到达顺序执行，`estop` 应立即插队执行。

### ② 上报传感器数据（HTTP POST）

`POST http://<服务器IP>:3000/api/sensors`，`Content-Type: application/json`，建议频率 **5–10Hz**。完整样例见 [scripts/sample-sensor.json](scripts/sample-sensor.json)。

```jsonc
{
  "timestamp": 1757000000000,              // 可选，机器人时钟 ms；缺省由服务器补打
  "battery": {
    "percentage": 86.4,                    // 必填，0–100
    "voltage": 29.3,                       // 必填，0–60 V
    "current": -2.1,                       // 必填，±30 A（充电为正、放电为负）
    "temperature": 37.5,                   // 必填，-20–120 °C
    "status": "discharging"                // 可选：charging | discharging | idle | fault
  },
  "imu": {                                 // 必填
    "roll": 1.2, "pitch": -0.3, "yaw": 45.0,        // 必填，±180 度
    "accel": { "x": 0.1, "y": 0.2, "z": 9.8 },      // 可选，m/s²
    "gyro":  { "x": 0.01, "y": -0.02, "z": 0.05 }   // 可选，rad/s
  },
  "velocity": { "linear": 0.8, "angular": 0.1 },    // 必填，m/s 与 rad/s（±5 / ±8）
  "position": { "x": 1.5, "y": -0.2, "z": 0.35 },   // 可选，里程计坐标 m
  "motors": [                               // 可选，最多 20 条
    { "id": "FR_0", "name": "右前髋", "torque": 3.2, "temperature": 41.2, "fault": false }
  ],
  "state": "walking"                       // 可选：idle | standing | sitting | walking | trotting | error | estop
}
```

- 电机 `id` 建议用宇树命名（`FR_0` 右前髋、`FR_1` 右前大腿、`FR_2` 右前小腿，`FL/RR/RL` 同理），看板会自动显示中文名；也可用 `name` 自定义。
- 校验失败返回 `400`，响应体 `details` 为中文错误列表：

```json
{ "error": "invalid_sensor_data", "details": ["battery.percentage: 电量百分比必须在 0-100 之间"] }
```

### ③ 视频（RTSP）

浏览器通过 MediaMTX 以 WebRTC（WHEP）拉流，MediaMTX 从 RTSP 取流。**MediaMTX 不做转码**，因此：

- 编码必须为 **H.264 Baseline / Main，无 B 帧**，建议 **720p30**（Go2 相机默认即可）
- RTSP 源地址在 [mediamtx.yml](mediamtx.yml) 的 `robot/cam.source` 配置，或运行时在看板「视频视图」输入框动态修改
- RTSP 拉流 / WebRTC（WHEP/WHIP）信令 / MediaMTX Control API 的完整协议细节见 **[docs/video-protocols.md](docs/video-protocols.md)**（含 Android 客户端对接要点）

Go2 原生相机流是 **UDP 组播**（`230.1.1.1:1720`）而非 RTSP，两种接入方式任选：

```bash
# 方式 A（推荐）：MediaMTX 直接代理组播流 —— mediamtx.yml
#   robot/cam:
#     source: udp://230.1.1.1:1720

# 方式 B：ffmpeg 转成 RTSP 推流
ffmpeg -i udp://230.1.1.1:1720 -c:v copy -f rtsp rtsp://<本机IP>:8554/cam
```

> 若机器人端自行产出 RTSP 流，直接把 `source` 指向它即可。

### 环境变量一览

见 [.env.example](.env.example)。机器人对接相关的有：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `WS_PORT` / `WS_HOST` | 3001 / 0.0.0.0 | 机器人连接的中枢地址 |
| `ROBOT_WS_TOKEN` | 空 | 设置后机器人连接必须带 `?token=` |
| `STREAM_PATH` | robot/cam | MediaMTX 路径名 |
| `RTSP_SOURCE_URL` | 空 | 启动时的 RTSP 源（可被看板动态覆盖） |
| `INTERNAL_SECRET` | rosgo2-dev-secret | 内部 API 密钥，**生产必须修改** |

---

## 浏览器控制命令（HTTP API）

`POST http://localhost:3000/api/control`，请求体即上文命令对象：

```bash
curl -X POST http://localhost:3000/api/control \
  -H "Content-Type: application/json" \
  -d '{"type":"move","params":{"vx":0.5,"vy":0,"wz":0,"duration":0}}'
```

成功响应 `{ "commandId": "3f9a...", "status": "queued", "robotOnline": true }`；
机器人离线时 `409` `{ "error": "robot_offline", "message": "..." }`。
`GET /api/control` 可查命令历史；`GET /api/sensors`、`GET /api/status` 查最新数据与在线状态。

---

## YOLO 识别与智能体（报警 / 智能体窗口）

三个页面由左侧导航栏切换：**Go2 控制台**（`/`）、**报警**（`/alarm`）、**智能体窗口**（`/agent`）。

### 工作原理

1. **yolo 服务**（`yolo/yolo_service.py`，Python）：经 MediaMTX 拉 `robot/cam`（与控制台视频同源）→ YOLOv8（`modal/best.pt`）推理绘制标注框 → 浏览器经 **MJPEG**（`http://<主机>:8000/yolo/annotated`）观看标注视频；当置信度持续 > 0.6 时**每 10 秒**抓帧一张，以时间命名存入 `yolo/image/`（同时原子写 `latest.jpg`）。
2. **doubao 智能体**（`doubaominiv2/agent.py`，Python）：每 2 秒轮询 `yolo/image/` 新截图 → 调用火山方舟豆包 **doubao-seed-2-0-mini-260428** 多模态模型 → 解析出告警 JSON 写入 `doubaominiv2/results/latest.json` 与 `history.json`（封顶 50 条）。
3. **报警页**：左窗口 = 标注实时视频，右窗口 = 最新抓帧（3 秒轮询 `/api/alarm/image`）；第二行用 CSS 美化展示告警 JSON（四级徽章 + 内容描述 + 建议操作，110/119/120 高亮）。yolo 服务离线时视频窗口显示占位遮罩并自动重连。
4. **智能体窗口**：与豆包对话（文字 + 可选图片，经 `POST /api/agent/chat` 由服务端代调，**API key 不出浏览器**）+ 右侧展示 yolo 截图分析历史。

### 告警 JSON 格式

```json
{
  "image": "20260906_143022.jpg",
  "alert_level": "红",
  "description": "检测到人员摔倒，疑似受伤倒地",
  "suggestion": "建议立即拨打 120 请求人员救助，并安排人员前往现场",
  "created_at": "2026-09-06 14:30:22",
  "analyzed_at": "2026-09-06 14:30:27"
}
```

`alert_level` 四级从低到高：**绿**（正常）→ **黄**（注意）→ **红**（危险）→ **紫**（极端危险）。描述覆盖人员摔倒、火灾风险、建筑倒塌、人员聚集、可疑人员、设备损坏等场景，建议操作含报警 110 / 人员救助 120 / 火灾救援 119 / 人工复核。

### 配置与启动

```bash
pip install -r yolo/requirements.txt -r doubaominiv2/requirements.txt   # 或见「Linux 部署」

cp doubaominiv2/.env.example doubaominiv2/.env   # 填入 DOUBAO_API_KEY（火山方舟）
npm run yolo      # 或 python yolo/yolo_service.py
npm run doubao    # 或 python doubaominiv2/agent.py
```

yolo 服务拉流地址默认 `rtsp://127.0.0.1:8554/robot/cam`（与控制台同源）。**无机器人 / 无 MediaMTX 时**可用本地视频文件或摄像头联调：把 `.env.local` 的 `YOLO_RTSP_URL` 改为视频文件路径（如 `test.mp4`）或 `0`（本机摄像头）。

> **mock 模式**：未配置 `DOUBAO_API_KEY` 时，doubao 智能体与 `/api/agent/chat` 自动进入 mock 模式（等级轮换生成模拟结果），方便无 key 联调前端四色徽章等 UI。

相关环境变量见 [.env.example](.env.example) 的 YOLO / 豆包分组；接口文档（Swagger UI）已包含 `/api/alarm/*` 与 `/api/agent/chat` 四个新端点。

## 无机器人自测

```bash
npm run dev          # 终端 1：Next + WS 中枢
npm run fake-robot   # 终端 2：模拟器（看板状态灯变绿、电池/IMU 数值跳动）
```

```bash
# 合法 / 非法传感器上报
curl -X POST http://localhost:3000/api/sensors -H "Content-Type: application/json" -d @scripts/sample-sensor.json
curl -X POST http://localhost:3000/api/sensors -H "Content-Type: application/json" -d '{"battery":{"percentage":120}}'
# → 400 {"error":"invalid_sensor_data","details":[...]}

# 控制命令 → 模拟器终端打印收到，看板命令日志显示 排队→发送→接受→完成
curl -X POST http://localhost:3000/api/control -H "Content-Type: application/json" -d '{"type":"stand","params":{}}'

# 关掉模拟器（Ctrl+C）→ 约 5 秒后看板显示离线，控制返回 409
```

视频链路自测（需 MediaMTX 已启动）：看板「视频视图」点击**本地摄像头测试**——浏览器摄像头经 WHIP 发布到 `local/test`，再经 WHEP 拉回画面，验证 WebRTC 全链路。

报警/智能体自测（无需机器人）：

```bash
# 1. 把 .env.local 的 YOLO_RTSP_URL 指向本地视频文件或摄像头（"0"），启动两个 Python 服务
npm run yolo
npm run doubao          # 无 key 时自动 mock（等级轮换）

# 2. 浏览器开 http://localhost:8000/yolo/annotated 看标注视频；
#    让可识别物体入镜触发置信度 → 观察 yolo/image/ 出现时间命名截图
#    （调试时可把 YOLO_SNAPSHOT_INTERVAL 调小加速）

# 3. 打开 http://localhost:3000/alarm —— 左视频、右截图、第二行告警 JSON（mock 四色轮换）
#    http://localhost:3000/agent —— 聊天（mock 回复）+ 分析历史

# 4. API 验证
curl http://localhost:3000/api/alarm/latest
curl -o /tmp/a.jpg "http://localhost:3000/api/alarm/image?name=latest"
curl "http://localhost:3000/api/alarm/image?name=../../.env.local"   # → 400（防路径穿越）
curl http://localhost:3000/api/alarm/history
curl -X POST http://localhost:3000/api/agent/chat -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","text":"前方有什么异常？"}]}'
```

## 常见问题

**看板能打开但状态灯不绿？** 检查 3001 端口是否被防火墙拦截（机器人/局域网访问需要放行）；浏览器控制台看 WS 是否报 403（Origin 校验，配置 `WS_ALLOWED_ORIGINS`）。

**视频黑屏 / 一直「等待视频流」？** 依次检查：① RTSP 源是否可拉流（`ffplay rtsp://...` 验证）；② 编码是否 H264 无 B 帧（MediaMTX 不转码）；③ 防火墙是否放行 8889/TCP 与 8189/UDP；④ `NEXT_PUBLIC_WHEP_BASE` 与 `WHEP_BASE` 是否指向 MediaMTX。

**用其他设备（手机/平板）访问？** 把 `.env.local` 中 `NEXT_PUBLIC_WS_URL`、`NEXT_PUBLIC_WHEP_BASE`、`WHEP_BASE` 的 `localhost` 改为服务器局域网 IP，`WS_ALLOWED_ORIGINS` 加入对应页面来源（如 `http://192.168.1.10:3000`），`mediamtx.yml` 的 `webrtcAllowOrigins` 同步收敛。WebRTC 需要 HTTPS 或 localhost 环境，跨设备建议用 HTTPS 反代或浏览器安全策略允许的局域网地址。

**生产部署注意？** 修改 `INTERNAL_SECRET`；设置 `ROBOT_WS_TOKEN`；`webrtcAllowOrigins` 与 `WS_ALLOWED_ORIGINS` 收敛为具体来源；`npm run build && npm run start` 并用进程管理器（pm2 / NSSM）守护 Next、hub、MediaMTX 三个进程。

**报警页标注视频黑屏 / 一直「识别服务离线」？** 依次检查：① yolo 服务是否启动且日志无拉流失败（`npm run yolo`，服务地址 `http://<主机>:8000/yolo/status` 应返回 JSON）；② 跨设备访问时 `.env.local` 的 `NEXT_PUBLIC_YOLO_MJPEG_URL` / `NEXT_PUBLIC_YOLO_STATUS_URL` 是否指向服务器局域网 IP（`NEXT_PUBLIC_*` 在 build 时固化，改后需重新 build）；③ 防火墙是否放行 8000 端口；④ MJPEG 为无鉴权明文流，生产建议只绑内网或 127.0.0.1（见 Linux 部署）。

**豆包分析一直不出结果？** ① 确认 doubao 服务运行中（日志显示轮询）；② 确认 `doubaominiv2/.env` 的 `DOUBAO_API_KEY` 有效（留空则进入 mock 模式）；③ 看 `doubaominiv2/results/latest.json` 是否产出；④ 豆包 API 超时 60s + 自动重试，网络不佳时结果会延迟。

---

## Linux 部署

> **宝塔面板 / 服务器一键部署（推荐）**：上传项目后执行
> `SERVER_IP=服务器IP DOUBAO_API_KEY=ark-xxx bash deploy/install.sh`
> 自动完成依赖、CPU torch、MediaMTX、`.env.local`、构建与 pm2 四进程守护，
> 完整图文教程见 **[deploy/baota.md](deploy/baota.md)**（含防火墙端口、nginx+HTTPS、机器人端 D435i 推流接入）。
> 日常管理：`bash deploy/start.sh` / `deploy/stop.sh` / `deploy/status.sh`。

以下为手动部署步骤（不想用一键脚本时参考）。所有路径均为相对路径（Python 基于 `__file__` 解析项目根、Next 基于 `process.cwd()`），部署前**无需改任何路径**；只需按下面步骤准备环境：

```bash
# 1. 安装 Node 20+（next 16 要求）与 Python 3.10+
sudo apt install -y nodejs npm python3 python3-venv    # 或 nvm / pyenv

# 2. 前端依赖与构建（NEXT_PUBLIC_* 构建期固化，先定好服务器局域网 IP 再 build！）
cd ROSGO2Web
npm install
cp .env.example .env.local
#    改：INTERNAL_SECRET、NEXT_PUBLIC_WS_URL、NEXT_PUBLIC_WHEP_BASE、
#        NEXT_PUBLIC_YOLO_MJPEG_URL / NEXT_PUBLIC_YOLO_STATUS_URL（指向服务器 IP）
npm run build

# 3. Python 虚拟环境（CPU 推理即可；CUDA GPU 可选装对应 torch）
python3 -m venv .venv
source .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu   # CPU 版，避免数 GB CUDA 依赖
pip install -r yolo/requirements.txt -r doubaominiv2/requirements.txt
#    无 GUI 服务器若 opencv-python 报 libGL 错误：pip install opencv-python-headless
#    （Linux 上启动脚本自动探测 python3，也可 PYTHON_BIN=.venv/bin/python 指定）

# 4. 豆包 key
cp doubaominiv2/.env.example doubaominiv2/.env   # 填入 DOUBAO_API_KEY

# 5. MediaMTX：下载二进制 → ./mediamtx mediamtx.yml（或 systemd 守护）
#    https://github.com/bluenviron/mediamtx/releases

# 6. 四进程守护（pm2 示例）
npm install -g pm2
pm2 start npm --name rosgo2-web  -- run start       # Next + WS 中枢
pm2 start npm --name rosgo2-yolo -- run yolo        # YOLOv8 识别（MJPEG :8000）
pm2 start npm --name rosgo2-doubao -- run doubao    # 豆包智能体
pm2 save && pm2 startup
```

**防火墙**：放行 3000（Web）、3001（机器人 WS）、8554（RTSP）、8889+8189/UDP（WebRTC）、8000（MJPEG，如跨设备观看；仅内网使用时可只放行内网网段）。

**注意事项**：
- `NEXT_PUBLIC_*` 变量在 `npm run build` 时内联进前端产物，改 IP 后必须重新 build
- yolo 服务默认从 MediaMTX 拉 `rtsp://127.0.0.1:8554/robot/cam`（与控制台视频同源），如需直连机器人 RTSP 改 `YOLO_RTSP_URL`
- CPU 推理 720p 约 1–3 fps，MJPEG 画面卡顿属正常（`YOLO_INFER_INTERVAL` 跳帧可调）；性能敏感可换 GPU 版 torch
- Python 服务日志含中文，启动脚本已设 `PYTHONUTF8=1`；手动启动时建议同样设置
- `DOUBAO_API_KEY` 仅存服务端（`.env.local` / `doubaominiv2/.env`），**严禁**写入 `NEXT_PUBLIC_*`

## 技术栈与目录

Next.js 16（App Router）+ TypeScript + Tailwind CSS v4 + zod 4 + ws + swagger-ui-dist。WS 中枢为独立进程（Next 原生 WS 尚实验性），是唯一权威内存状态；Next API 是无状态校验转发层，经 `x-internal-secret` 鉴权调用中枢内部端点。

```
ROSGO2Web/
├── package.json / package-lock.json      # 脚本：dev（双进程）/ dev:ai（四进程）/ build / start / fake-robot / yolo / doubao / stop / typecheck
├── start.cmd / stop.cmd                  # Windows 一键启动 / 终止脚本（按端口 3000/3001 精确清理）
├── next.config.ts / tsconfig.json        # Next 与 TypeScript 配置（@/* → 项目根；allowedDevOrigins 含局域网 IP）
├── postcss.config.mjs / eslint.config.mjs
├── .env.example                          # 环境变量模板（复制为 .env.local；含 YOLO / 豆包分组）
├── .gitignore / .npmrc                   # npmrc：项目本地缓存，规避系统缓存权限问题
├── mediamtx.yml                          # MediaMTX 配置（RTSP :8554 / WebRTC :8889 / ICE :8189 / API :9997）
├── need.txt                              # 原始需求文档
│
├── docs/                                 # ── 协议文档 ──
│   └── video-protocols.md                #   视频协议专用文档：RTSP / WHEP / WHIP / MediaMTX Control API
│
├── types/                                # ── 共享类型与校验（前端 + API + 中枢三方共用）──
│   ├── schemas.ts                        #   zod schema：sensor / controlCommand / robotMsg / alarmResult / agentChat
│   ├── index.ts                          #   共享 TS 类型：CommandEvent / DashboardMsg / StreamInfo / AlarmResult 等
│   └── swagger-ui-dist.d.ts              #   swagger-ui-dist 本地类型声明（包无 .d.ts）
│
├── server/                               # ── WS 中枢（独立进程 :3001，唯一权威内存状态）──
│   ├── ws-server.ts                      #   HTTP 服务：/ws/robot、/ws/dashboard、/internal/*、超时与优雅关闭
│   ├── store.ts                          #   内存状态：传感器快照+环形缓冲(500)、命令历史(200)、日志(200)
│   ├── protocol.ts                       #   消息构造（PROTOCOL_VERSION=1）
│   └── mediamtx.ts                       #   MediaMTX Control API 客户端（ensurePath / getPathState）
│
├── lib/                                  # ── 客户端库（浏览器 + API route）──
│   ├── hubClient.ts                      #   内部 HTTP 客户端（x-internal-secret 鉴权、超时）
│   ├── webrtcSignaling.ts                #   WHEP/WHIP HTTP 信令助手（postOffer / patchCandidate / closeSession）
│   ├── controlMappings.ts                #   按键/方向 → 速度命令、速度滑条映射
│   ├── format.ts                         #   中文标签 + 时间/数字格式化（formatAgo / fmt / commandLabel 等）
│   ├── alarmFiles.ts                     #   报警文件路径与安全读取（白名单防穿越、原子读重试）
│   └── doubaoClient.ts                   #   豆包 responses 客户端 + 告警 JSON 容错解析（与 Python 版同规范）
│
├── hooks/                                # ── React hooks（全部"use client"）──
│   ├── useDashboardSocket.ts             #   看板 WS 客户端：自动重连 + 指数退避（welcome 全量自愈）
│   ├── useWebRTCPlayer.ts                #   WHEP 播放器：offer/answer + trickle ICE + 断线重连
│   ├── useWhipPublisher.ts               #   本地摄像头 WHIP 发布（无机器人自测用）
│   ├── useKeyboardControl.ts             #   WASD / 方向键 / QE / X 键盘控制（输入框聚焦时忽略）
│   └── usePolling.ts                     #   通用轮询 hook（报警/历史/状态心跳共用）
│
├── components/
│   ├── nav/Sidebar.tsx                   #   左侧竖直导航栏：Go2 控制台 / 报警 / 智能体窗口（+ API 文档）
│   ├── dashboard/                        # 看板组件（均为 client 组件，见下方「功能 → 文件」对照）
│   │   ├── Dashboard.tsx                 #   组合根：布局网格、命令提交、换源提交、toast
│   │   ├── StatusBar.tsx                 #   状态栏：LED 状态灯 + WS/流/心跳 + 时钟 + API 文档入口
│   │   ├── VideoPanel.tsx                #   视频视图：16:9 舞台 + RTSP 源编辑 + 本地摄像头测试
│   │   ├── ControlPad.tsx                #   运动控制：3×3 方向盘 + 急停 + 步态 + 速度滑条
│   │   ├── TelemetryPanel.tsx            #   遥测面板：电池/电压/IMU/速度/位置 + 12 电机表
│   │   └── CommandLog.tsx                #   命令日志表（9 态生命周期徽章）
│   ├── alarm/                            # 报警页（/alarm）
│   │   ├── AlarmPage.tsx                 #   组合根：状态条 + 双视频窗口 + 告警 JSON 面板
│   │   ├── AlarmVideo.tsx                #   YOLO 标注视频（MJPEG <img> + 心跳断流检测 + 自动重连）
│   │   └── AlarmResultPanel.tsx          #   告警 JSON 美化：四级徽章 + 描述 + 建议（110/119/120 高亮）
│   ├── agent/AgentPage.tsx               # 智能体窗口（/agent）：豆包聊天 + 图片上传 + 分析历史
│   └── ui/BatteryGauge.tsx               #   电池 270° 弧形表盘（SVG，状态色 + 文字标签）
│
├── app/                                  # ── Next.js App Router（页面 + API routes）──
│   ├── layout.tsx / page.tsx             #   根布局（zh-CN + 左侧导航栏）+ 看板页（渲染 <Dashboard />）
│   ├── globals.css                       #   Tailwind v4 主题令牌（@theme 白底黑灰浅色令牌 + violet + .panel/.led/.num）
│   ├── icon.svg                          #   站点图标（机器人脸）
│   ├── alarm/page.tsx                    #   报警页壳（Metadata：报警 - Go2 控制台）
│   ├── agent/page.tsx                    #   智能体窗口页壳（Metadata：智能体窗口 - Go2 控制台）
│   ├── docs/                             #   Swagger UI 接口文档页（http://localhost:3000/docs）
│   │   ├── page.tsx                      #     页面壳（Metadata：API 文档 - Go2 控制台）
│   │   └── ApiDocsClient.tsx             #     客户端渲染 SwaggerUI（ssr:false，读取 /openapi.json）
│   └── api/                              #   REST API（全部 force-dynamic）
│       ├── sensors/route.ts              #     POST 传感器上报（zod 校验 → 中枢广播）/ GET 最新快照
│       ├── control/route.ts              #     POST 控制命令（UUID → 中枢推送机器人；离线 409）/ GET 历史
│       ├── status/route.ts               #     GET 系统状态（在线/心跳/计数）
│       ├── stream/                       #     GET 流信息（WHEP/WHIP 地址）
│       │   ├── route.ts
│       │   └── source/route.ts           #     POST 修改 RTSP 源（调 MediaMTX Control API）
│       ├── alarm/                        #     报警（读 yolo / doubao 产出的文件，不走中枢）
│       │   ├── latest/route.ts           #       GET 最新告警分析（404 = 暂无）
│       │   ├── image/route.ts            #       GET 抓帧截图（白名单 + no-store）
│       │   └── history/route.ts          #       GET 分析历史（封顶 50 条）
│       └── agent/chat/route.ts           #     POST 智能体聊天（服务端代调豆包）
│
├── public/
│   └── openapi.json                      # OpenAPI 3.1 规范（含 alarm / agent 新端点与 schema）
│
├── yolo/                                 # ── YOLOv8 识别服务（Python，npm run yolo）──
│   ├── config.py                         #   相对路径配置（ROOT=项目根）+ 阈值/间隔/端口
│   ├── yolo_service.py                   #   拉流 → 推理画框 → MJPEG(:8000) + 置信度抓帧（时间命名 + latest.jpg）
│   ├── requirements.txt                  #   ultralytics / opencv-python / python-dotenv
│   └── image/                            #   抓帧产物（运行时生成，已 gitignore）
│
├── doubaominiv2/                         # ── 豆包智能体（Python，npm run doubao）──
│   ├── config.py                         #   相对路径配置 + API key / 模型 / 历史条数
│   ├── doubao.py                         #   responses API 客户端 + 告警 JSON 三层容错解析 + mock
│   ├── agent.py                          #   轮询 yolo/image/ → 分析 → results/latest.json + history.json
│   ├── requirements.txt                  #   requests / python-dotenv
│   ├── .env.example                      #   key 模板（.env 已 gitignore）
│   └── results/                          #   分析产物（运行时生成，已 gitignore）
│
├── modal/                                # YOLO 模型权重
│   ├── best.pt                           #   PyTorch 权重（yolo 服务默认加载，缺失回退 onnx）
│   └── best.onnx
│
└── scripts/                              # ── 开发工具 ──
    ├── fake-robot.mjs                    #   模拟机器人：WS 订阅 + 心跳 1Hz + 2Hz 传感器上报 + 自动 ack
    ├── sample-sensor.json                #   传感器上报参考样例（README / 文档示例同源）
    ├── python-spawn.mjs                  #   跨平台 Python 启动助手（python3→python 探测 + PYTHONUTF8）
    ├── start-yolo.mjs                    #   npm run yolo → 启动 yolo/yolo_service.py
    └── start-doubao.mjs                  #   npm run doubao → 启动 doubaominiv2/agent.py
```

### 功能 → 文件速查

| 想改什么 | 文件 |
|---|---|
| 看板布局 / 卡片摆放 | [app/page.tsx](app/page.tsx)、[components/dashboard/Dashboard.tsx](components/dashboard/Dashboard.tsx) |
| 新增遥测字段 | [types/schemas.ts](types/schemas.ts)（schema）→ [components/dashboard/TelemetryPanel.tsx](components/dashboard/TelemetryPanel.tsx)（展示）→ [lib/format.ts](lib/format.ts)（标签） |
| 新增命令类型 | [types/schemas.ts](types/schemas.ts)（discriminatedUnion）→ [lib/controlMappings.ts](lib/controlMappings.ts) / [ControlPad.tsx](components/dashboard/ControlPad.tsx)（UI）→ [README.md](README.md) 与 [public/openapi.json](public/openapi.json)（文档） |
| 颜色 / 浅色主题（白底黑灰） | [app/globals.css](app/globals.css)（`@theme` 令牌） |
| 视频协议细节（RTSP/WHEP/WHIP） | **[docs/video-protocols.md](docs/video-protocols.md)**（协议文档）+ [lib/webrtcSignaling.ts](lib/webrtcSignaling.ts)、[hooks/useWebRTCPlayer.ts](hooks/useWebRTCPlayer.ts)（实现） |
| WS 协议 / 心跳 / 命令超时 | [server/ws-server.ts](server/ws-server.ts) |
| 机器人端对接 | [README.md](README.md)「机器人端对接文档」章节 + [public/openapi.json](public/openapi.json) + [scripts/sample-sensor.json](scripts/sample-sensor.json)
