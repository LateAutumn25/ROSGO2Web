# ROSGO2 机器狗端 API 对接文档

> 生成日期：2026-12-22  
> 对应服务端代码：本仓库，Git `main` @ `cfa162c`  
> 接口协议版本：`protocolVersion = 1`  
> **服务器 IP：当前为空，待部署时填写。** 本文所有地址均使用 `<服务器IP>` 占位，不包含任何真实服务器 IP。  
> 当前服务状态：3000 / 3001 / 8554 等端口均未启动；联调前需先启动 Next.js、WebSocket 中枢和 MediaMTX。  
> 当前测试阶段：按需求不启用用户/API 鉴权，`ROBOT_WS_TOKEN` 为空；仅适合可信网络调试。  
> 适用范围：宇树 Go2 / Go2 Air 机器狗端、机载 BOX 检测端；不包含 Web 看板、设备管理、地图管理等管理端接口。

---

## 1. 机器狗端要实现的接口总览

机器狗端需要实现 3 项基础对接；如果机器狗带有 BOX 检测板，再实现 2 项检测相关对接。

| 序号 | 能力 | 方向 | 协议/入口 | 是否必需 |
|---:|---|---|---|---|
| 1 | 接收控制命令、回 ACK、发心跳 | 机器人 → 服务端 / 服务端 → 机器人 | WebSocket `ws://<服务器IP>:3001/ws/robot` | 必需 |
| 2 | 上报传感器数据 | 机器人 → 服务端 | HTTP `POST http://<服务器IP>:3000/api/sensors` | 必需 |
| 3 | 推送摄像头视频 | 机器人 → MediaMTX | RTSP `rtsp://<服务器IP>:8554/robot/cam` | 视频功能必需 |
| 4 | 上报检测框元数据（BOX） | BOX → 服务端 | HTTP `POST http://<服务器IP>:3000/api/detection` | BOX 必需 |
| 5 | 上传告警抓帧 JPEG（BOX） | BOX → 服务端 | HTTP `POST http://<服务器IP>:3000/api/alarm/snapshot` | 告警图片必需 |
| 6 | 推送标注视频（BOX） | BOX → MediaMTX | RTSP `rtsp://<服务器IP>:8554/robot/annotated` | 标注视频必需 |

**不需要机器人端调用的接口**

- `/api/control`、`/api/stream/source`：由 Web 看板调用，服务端再通过 WS 下发命令或控制 MediaMTX。
- `/api/alarm/ingest`、`/api/alarm/latest`、`/api/alarm/history`：由服务端 Python 智能体及 Web 前端使用。
- `/api/devices`、`/api/maps`、`/api/datacenter`、`/api/agent/chat`：管理端/智能体接口。
- `/internal/*`：Next.js 服务端到 3001 内部端口使用，机器人端不要调用。

---

## 2. 服务器地址与端口

### 2.1 地址配置

| 配置项 | 值 |
|---|---|
| 服务器 IP | **（空，待填写）** |
| REST API 基础地址 | `http://<服务器IP>:3000` |
| WebSocket 基础地址 | `ws://<服务器IP>:3001` |
| RTSP 基础地址 | `rtsp://<服务器IP>:8554` |

建议机器人端使用统一配置文件：

```ini
SERVER_IP=
API_BASE_URL=http://<服务器IP>:3000
WS_URL=ws://<服务器IP>:3001/ws/robot
RTSP_URL=rtsp://<服务器IP>:8554/robot/cam
ANNOTATED_RTSP_URL=rtsp://<服务器IP>:8554/robot/annotated
```

> 当前服务是 `ws://`，不是 `wss://`。如果后续在前面增加 HTTPS/WSS 反向代理，再把 WS 地址换成 `wss://`；机器人端需同步修改。

### 2.2 端口用途

| 端口 | 协议 | 机器人是否需要主动连接 | 用途 |
|---:|---|---|---|
| 3000 | HTTP | 是 | 传感器、检测元数据、告警抓帧、可选状态查询 |
| 3001 | WebSocket | 是 | `/ws/robot` 接收控制命令、发送心跳和 ACK |
| 8554 | RTSP | 是（视频） | 向 MediaMTX 推送 `robot/cam`、`robot/annotated` |
| 8889 | HTTP | 否 | 浏览器 WHEP/WHIP，机器人不直接使用 |
| 8189 | UDP | 否 | 浏览器 WebRTC 媒体，机器人不直接使用 |
| 9997 | HTTP | 否 | 服务端内部调用 MediaMTX Control API |

机器人侧防火墙需要允许访问服务器 TCP 3000、3001、8554。服务器侧需要保证上述端口对机器狗可达；视频网页播放还涉及服务器 8889/TCP 和 8189/UDP。

### 2.3 鉴权现状

- REST 接口当前 **不校验 Token 或登录态**，任何能访问 3000 端口的客户端都可提交数据。
- `/ws/robot` 是否要求 Token 由服务端的 `ROBOT_WS_TOKEN` 决定；当前仓库配置中该值为空，因此令牌校验关闭。
- 如果服务器管理员设置了 `ROBOT_WS_TOKEN`，机器人必须连接：

```text
ws://<服务器IP>:3001/ws/robot?token=<服务器配置的令牌>
```

缺 Token 或 Token 错误会在 WebSocket 握手阶段返回 HTTP 401。建议后续部署时启用 `ROBOT_WS_TOKEN`，并限制机器人所在网络。

---

## 3. 通用协议约定

- WebSocket 消息和 HTTP 请求体都使用 UTF-8 JSON，WebSocket 采用文本帧。
- 所有时间戳使用 Unix 毫秒（epoch ms）。
- WebSocket 消息都必须包含合法的 `type` 字段；无法解析或不符合 Schema 的消息会导致服务端以关闭码 `1008` 断开连接。
- 传感器和检测接口允许额外字段，但未声明的字段会被服务端 Zod 校验层剥离。
- 控制命令参数没有“默认速度”；`move` 必须显式传 `vx`、`vy`、`wz`、`duration`。
- 机器人应独立处理“命令接收”和“传感器上报”；两条通道互不阻塞。

---

## 4. WebSocket 控制通道

### 4.1 连接地址

```text
ws://<服务器IP>:3001/ws/robot
```

如启用令牌：

```text
ws://<服务器IP>:3001/ws/robot?token=<ROBOT_WS_TOKEN>
```

单连接策略：**一个机器人只保留一个有效连接**。新连接会顶掉旧连接，旧连接的关闭码为 `4001`。如果服务端已经有连接，不要通过重连尝试“并存两个机器人连接”。

### 4.2 建连与握手顺序

```text
机器人                                  服务端
  │──── WebSocket 建连 ─────────────────▶│
  │◀─── {"type":"welcome",...} ──────────│
  │──── {"type":"hello",...} ───────────▶│ 必须在建连后 3 秒内
  │──── {"type":"heartbeat",...} ───────▶│ 建议 1Hz
  │◀─── {"type":"command",...} ──────────│
  │──── {"type":"ack",...} ─────────────▶│
```

- 服务端在连接建立后立即发送 `welcome`；机器人在 **3 秒内** 必须发送 `hello`。
- 超过 3 秒未发送 `hello`，服务端以关闭码 `1008` 断开。
- `hello.protocolVersion` 必须为整数 `1`；不匹配时服务端以 `1008` 断开。
- 连接建立后、尚未 `hello` 前，服务端就可能把机器人标记为在线；机器人仍应在 3 秒内完成 `hello`。
- 因为在线状态在连接建立时就会设置，服务端理论上可能在机器人完成 `hello` 之前就下发 `command`；机器人端应缓存这类命令并在握手完成后处理，或保证连接建立时即可安全执行命令，避免丢弃。
- 服务端每 2 秒会发送 WebSocket 协议层 `ping`；机器人使用的 WebSocket 库应自动回复 `pong`。当前机器人的在线判定仍以应用层 `heartbeat` 为准，而不是以 pong 为准，但保持 ping-pong 正常是 WebSocket 协议兼容性的基本要求。

### 4.3 服务端 → 机器人

#### 4.3.1 `welcome`

```json
{
  "type": "welcome",
  "protocolVersion": 1,
  "serverTime": 1766400000000
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `type` | string | 固定为 `welcome` |
| `protocolVersion` | integer | 当前固定为 `1` |
| `serverTime` | number | 服务端当前 Unix 毫秒；可用于时钟参考 |

#### 4.3.2 `command`

```json
{
  "type": "command",
  "commandId": "550e8400-e29b-41d4-a716-446655440000",
  "timestamp": 1766400000123,
  "command": {
    "type": "move",
    "params": {
      "vx": 0.5,
      "vy": 0,
      "wz": 0,
      "duration": 0
    }
  }
}
```

| 字段 | 类型 | 说明 |
|---|---|---|
| `type` | string | 固定为 `command` |
| `commandId` | string | 服务端生成的唯一 UUID；ACK 必须原样回传 |
| `timestamp` | number | 服务端生成命令的时间，ms |
| `command` | object | 控制命令，结构见下表 |

#### 4.3.3 控制命令类型

| `command.type` | `command.params` | 字段约束 | 语义 |
|---|---|---|---|
| `move` | 必填对象 | `vx`: -5～5；`vy`: -5～5；`wz`: -8～8；`duration`: 0～60 | 速度控制；`vx` 前进为正、`vy` 左移为正、`wz` 逆时针为正（rad/s） |
| `stop` | 可选空对象 | 无 | 停止运动，保持站立 |
| `stand` | 可选空对象 | 无 | 站立 |
| `sit` | 可选空对象 | 无 | 趴下 |
| `estop` | 可选空对象 | 无 | 紧急停止，应立即停车并优先执行 |
| `mode` | 必填对象 | `mode`: `walk` / `trot` / `run` / `stand` / `stair`；`speedLevel`: 可选整数 1～3 | 切换步态/模式/速度档位 |

`move.params.duration` 的单位是秒：

- `duration > 0`：运动指定秒数后自动停止（机器人端负责实现）；
- `duration = 0`：持续运动，直到收到下一条 `move` / `stop` / `estop`。

> **持续运动（duration=0）的确认规则（已修复）**  
> 服务端已不再要求持续运动在 15 秒内回终态：
> - 机器人在 15 秒内回 `accepted` 或 `started` 后，该 move 可以一直处于运行态，不会按终态超时；
> - 若 15 秒内完全没有收到任何受理/开始/终态 ACK（仍停留在 `sent`），服务端仍会标记为 `timeout`；
> - 机器人端不需要为了让 UI 不超时而提前发送 `completed`。实际停止或因故障结束时再发送 `completed`/`failed` 即可；
> - 当 Web 端下发新的 `move` / `stop` / `estop` 时，服务端会把仍在运行态（`sent`/`accepted`/`started`）的旧 move 记为 `completed`，`detail` 为“被新命令覆盖”。机器人端必须真正中止旧运动并执行新命令。后续再到达的旧 ACK 会被服务端忽略。

### 4.4 机器人 → 服务端消息

#### 4.4.1 `hello`

```json
{
  "type": "hello",
  "protocolVersion": 1,
  "robotId": "GO2-001",
  "firmwareVersion": "1.0.0"
}
```

| 字段 | 必须 | 限制 |
|---|---|---|
| `type` | 是 | 固定 `hello` |
| `protocolVersion` | 是 | 整数，必须为 `1` |
| `robotId` | 是 | 1–64 字符 |
| `firmwareVersion` | 否 | 最多 64 字符 |

`robotId` 用于服务端记录机器人的在线身份。设备管理中的设备编号 `code` 需要与 `robotId` 匹配时，才便于按设备维度识别；当前服务端机器人状态仍以单连接为主。

#### 4.4.2 `heartbeat`

建议每 1 秒发送一次：

```json
{
  "type": "heartbeat",
  "state": "standing",
  "battery": 78
}
```

| 字段 | 必须 | 限制/说明 |
|---|---|---|
| `type` | 是 | 固定 `heartbeat` |
| `timestamp` | 否 | 数字；**服务端在线判断使用接收时间，不采用该时间戳**，仅按需记录 |
| `state` | 否 | 字符串，最多 32 字符，如 `standing` / `walking` / `estop` |
| `battery` | 否 | 0–100 |

服务端超过 **5 秒**没有收到心跳会关闭连接，关闭码为 `4000`。服务端每 2 秒检查一次，因此实际发现离线可能有额外延迟。

> 在线判定已修复为服务器接收时间：机器人时钟不准确不会导致误判断线，也不能通过发送未来时间戳延长在线状态。仍建议保持约 1Hz 心跳并确保网络稳定。

#### 4.4.3 `ack`

```json
{
  "type": "ack",
  "commandId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "accepted",
  "message": "开始执行",
  "timestamp": 1766400000200
}
```

| 字段 | 必须 | 限制/说明 |
|---|---|---|
| `type` | 是 | 固定 `ack` |
| `commandId` | 是 | 必须等于 `command.commandId`，1–64 字符 |
| `status` | 是 | `accepted` / `rejected` / `started` / `completed` / `failed` |
| `message` | 否 | 最多 200 字符，失败原因/说明 |
| `timestamp` | 否 | 数字 |

建议生命周期：

```text
收到 command
  ├─ 参数合法 → accepted → started → completed
  └─ 参数不支持/不可接受 → rejected
  执行异常 → failed
```

- 非 move 命令的终态期限为 **15 秒**；有限时长 move 的终态期限为 **`duration + 15` 秒**；持续 move（`duration=0`）在回 `accepted`/`started` 后不再按终态超时，仅当 15 秒内完全未受理时记为 `timeout`。
- 服务端会拒绝乱序 ACK，并保持终态不可逆：迟到或重复 ACK 不再覆盖 `completed` / `failed` / `rejected` / `timeout`。机器人端仍应保证每个 `commandId` 状态单调、不重复回退。
- `estop` 应立即执行并优先处理；`stop` 应立即停止当前运动。
- 机器人收到新命令时，应中止/覆盖正在执行的旧运动命令；服务端会把旧 move 标记为“被新命令覆盖”。

#### 4.4.4 `log`（可选）

```json
{
  "type": "log",
  "level": "warn",
  "message": "左前电机温度偏高"
}
```

| 字段 | 必须 | 限制 |
|---|---|---|
| `level` | 是 | `info` / `warn` / `error` |
| `message` | 是 | 最多 500 字符 |

该消息会显示在 Web 看板的命令日志/日志面板中，便于排查，但不参与控制逻辑。

### 4.5 关闭码与处理

| 关闭码 | 触发条件 | 机器人端处理 |
|---:|---|---|
| `1008` | 3 秒内未 hello、协议版本不符、JSON/Schema 非法、策略错误 | 修正消息后重连 |
| `4000` | 心跳超时 | 检查网络和心跳发送线程，重连后重新 hello |
| `4001` | 被新的机器人连接替换 | 不要同时维持两条连接；退避后重连，避免反复顶掉自己 |
| `1001` | 服务端关闭 | 按断线重连 |
| 其他/1006 | 网络中断 | 指数退避重连 |

建议断线重连使用指数退避 + 抖动，重连后重新发送 `hello`，并恢复心跳。不要因网络抖动瞬间建立大量并行连接。

### 4.6 WebSocket 示例

```json
// 服务端连接后立即推送
{"type":"welcome","protocolVersion":1,"serverTime":1766400000000}

// 机器人立即发送
{"type":"hello","protocolVersion":1,"robotId":"GO2-001","firmwareVersion":"1.0.0"}

// 每秒发送
{"type":"heartbeat","state":"standing","battery":78}

// 收到有限时长 move（duration > 0）后
{"type":"ack","commandId":"550e8400-e29b-41d4-a716-446655440000","status":"accepted"}
{"type":"ack","commandId":"550e8400-e29b-41d4-a716-446655440000","status":"started"}
{"type":"ack","commandId":"550e8400-e29b-41d4-a716-446655440000","status":"completed","message":"运动完成"}

// 收到持续 move（duration = 0）后：至少回 accepted/started；运动中不必发 completed
```

---

## 5. 传感器上报接口

### 5.1 基本信息

```text
POST http://<服务器IP>:3000/api/sensors
Content-Type: application/json
```

- 建议频率：**5–10Hz**。
- 成功响应：

```json
{
  "ok": true,
  "receivedAt": 1766400000123,
  "robotOnline": true
}
```

- `receivedAt` 是服务端接收时间；请求中的 `timestamp` 不会被用于替代它。
- 传感器历史最多保留 500 条，REST 只能查询最新一条；看板通过 WebSocket 获取实时快照。

### 5.2 请求字段

| 字段 | 必须 | 类型/范围 | 说明 |
|---|---|---|---|
| `timestamp` | 否 | number，Unix ms | 机器人时钟；服务端未强制整数 |
| `battery` | 是 | object | 电池状态，见下 |
| `battery.percentage` | 是 | 0–100 | 电量百分比 |
| `battery.voltage` | 是 | 0–60 | 电压 V |
| `battery.current` | 是 | -30～30 | 电流 A，充电正、放电负 |
| `battery.temperature` | 是 | -20～120 | 电池温度 °C |
| `battery.status` | 否 | `charging` / `discharging` / `idle` / `fault` | 电池状态 |
| `imu` | 是 | object | 姿态数据 |
| `imu.roll` | 是 | -180～180 | 横滚角，度 |
| `imu.pitch` | 是 | -180～180 | 俯仰角，度 |
| `imu.yaw` | 是 | -180～180 | 偏航角，度 |
| `imu.accel` | 否 | `{x,y,z}` 数字 | 加速度 m/s² |
| `imu.gyro` | 否 | `{x,y,z}` 数字 | 角速度 rad/s |
| `velocity` | 是 | object | 速度 |
| `velocity.linear` | 是 | -5～5 | 线速度 m/s |
| `velocity.angular` | 是 | -8～8 | 角速度 rad/s |
| `position` | 否 | `{x,y,z}` 数字 | 里程计坐标，m |
| `motors` | 否 | 数组，最多 20 条 | 电机状态 |
| `motors[].id` | 是 | 1–32 字符 | 电机编号 |
| `motors[].name` | 否 | 最多 32 字符 | 自定义名称 |
| `motors[].torque` | 是 | -200～200 | 扭矩 N·m |
| `motors[].temperature` | 是 | -20～200 | 温度 °C |
| `motors[].fault` | 否 | boolean | 是否故障 |
| `state` | 否 | `idle` / `standing` / `sitting` / `walking` / `trotting` / `error` / `estop` | 机器人状态 |

### 5.3 请求示例

```json
{
  "timestamp": 1766400000000,
  "battery": {
    "percentage": 78,
    "voltage": 24.2,
    "current": -2.1,
    "temperature": 31,
    "status": "discharging"
  },
  "imu": {
    "roll": 0.1,
    "pitch": -0.2,
    "yaw": 0.0,
    "accel": { "x": 0, "y": 0, "z": 9.8 },
    "gyro": { "x": 0, "y": 0, "z": 0 }
  },
  "velocity": { "linear": 0.0, "angular": 0.0 },
  "position": { "x": 0, "y": 0, "z": 0 },
  "motors": [
    { "id": "FR_0", "name": "右前髋", "torque": 0, "temperature": 35, "fault": false }
  ],
  "state": "standing"
}
```

### 5.4 错误响应

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | 请求体不是合法 JSON |
| 400 | `invalid_sensor_data` | 字段校验失败，`details` 为字段错误列表 |
| 503 | `hub_unreachable` | WebSocket 中枢未启动/不可达 |

机器人端建议：传感器发送失败时记录错误并按下一周期重试，不要阻塞控制命令 ACK 和心跳心跳线程。

---

## 6. BOX 检测端接口（机器狗带 BOX 板时）

> 如果机器狗没有 BOX 检测板，本章可跳过。  
> 检测结果由 BOX 端本地推理产生，服务端不运行 YOLO。服务端 Python 豆包智能体负责分析截图，不需要机器人端调用 `/api/alarm/ingest`。

### 6.1 上报检测元数据

```text
POST http://<服务器IP>:3000/api/detection
Content-Type: application/json
```

建议与标注视频同源同帧，频率约 5–10Hz。成功响应：

```json
{
  "ok": true,
  "receivedAt": 1766400000123,
  "robotOnline": true
}
```

请求字段：

| 字段 | 必须 | 类型/范围 | 说明 |
|---|---|---|---|
| `timestamp` | 否 | number，≥0 | BOX 时钟，ms，尽量等于画面水印时间 |
| `width` | 是 | 整数 1–16384 | 画面宽，像素 |
| `height` | 是 | 整数 1–16384 | 画面高，像素 |
| `max_conf` | 是 | 0–1 | 本帧最大置信度 |
| `boxes` | 是 | 数组，最多 100 个 | 无目标时为空数组 |
| `boxes[].cls` | 是 | 整数 0–9999 | 类别编号 |
| `boxes[].label` | 否 | 1–64 字符 | 类别名称 |
| `boxes[].conf` | 是 | 0–1 | 置信度 |
| `boxes[].x1` / `y1` | 是 | 数字，≥0 | 左上角坐标 |
| `boxes[].x2` / `y2` | 是 | 数字，≥0 | 右下角坐标 |

约束：

- 每个框必须满足 `x1 < x2`、`y1 < y2`；
- 所有框必须满足 `x2 <= width`、`y2 <= height`；
- 服务端不校验 `max_conf` 是否等于 `boxes` 中最大值，BOX 端应保持语义一致。

示例：

```json
{
  "timestamp": 1766400000123,
  "width": 1280,
  "height": 720,
  "max_conf": 0.72,
  "boxes": [
    {
      "cls": 0,
      "label": "person",
      "conf": 0.72,
      "x1": 210,
      "y1": 140,
      "x2": 380,
      "y2": 510
    }
  ]
}
```

错误响应：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | JSON 非法 |
| 400 | `invalid_detection_data` | 字段校验失败，带 `details` |
| 502 | `hub_rejected` | 中枢拒绝接收，如内部密钥不一致 |
| 503 | `hub_unreachable` | 中枢不可达 |

### 6.2 上传告警抓帧 JPEG

```text
POST http://<服务器IP>:3000/api/alarm/snapshot
Content-Type: image/jpeg
```

- 请求体必须是**原始 JPEG 字节**，不是 JSON、不是 multipart 表单。
- 最大 **2MB**。
- 必须以 `FF D8 FF` 开头。
- 建议 BOX 端在置信度持续超过阈值（当前约定约 0.6）时，约每 10 秒上传一帧；服务端不强制该阈值和时间间隔。
- 服务端以本地时间生成文件名并写入 `yolo/image/`，同时更新 `latest.jpg`。

成功响应：

```json
{
  "ok": true,
  "image": "20261222_153012.jpg"
}
```

错误响应：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `empty_body` | body 为空 |
| 400 | `invalid_jpeg` | 文件头不是 JPEG |
| 413 | `body_too_large` | 超过 2MB |
| 415 | `unsupported_media_type` | Content-Type 不是 `image/jpeg` |

示例：

```bash
curl -X POST http://<服务器IP>:3000/api/alarm/snapshot \
  -H "Content-Type: image/jpeg" \
  --data-binary @annotated_frame.jpg
```

### 6.3 检测端与变量关系

```text
BOX 检测板
  ├─ 本地 YOLO 推理、画框、水印
  ├─ RTSP 推流 robot/annotated
  ├─ 每帧 POST /api/detection
  └─ 超过阈值 POST /api/alarm/snapshot（JPEG）
```

服务端的豆包智能体会轮询 `yolo/image/`，分析后写入告警结果；机器人端不需要调用豆包接口。

---

## 7. 视频推流要求

### 7.1 RTSP 目标地址

| 流 | 推送方 | 目标地址 | MediaMTX 路径 |
|---|---|---|---|
| 机器狗主摄像头 | 机器人 | `rtsp://<服务器IP>:8554/robot/cam` | `robot/cam` |
| BOX 标注视频 | BOX | `rtsp://<服务器IP>:8554/robot/annotated` | `robot/annotated` |

当前 MediaMTX 对上述路径配置为 `source: publisher`，即由机器人/BOX 主动推流；没有发布者时视频路径状态为 `down`。

### 7.2 编码与格式

- **H.264 Baseline 或 Main，不能含 B 帧**。
- 推荐 720p30，但需以机器人相机/编码器实际能力为准。
- MediaMTX 只做 RTSP/WebRTC 桥接，**不转码**；编码不符合要求会导致浏览器 WHEP 无法播放或出现 `Video codec not supported` 类错误。
- RTSP 使用 TCP 推流，避免 UDP 丢包造成花屏/断流。
- 机器人应持续推送视频；断流后需自动重连。重连前建议先用 RTSP 客户端确认目标可达。

Go2 原生相机如果是 UDP 组播流，需在机器人或机载主机上转换为 RTSP，再推送到 `robot/cam`；具体编码/转换方案参考服务端文档 `docs/video-protocols.md`。

### 7.3 时间同步

- 视频帧水印时间、检测元数据 `timestamp` 与服务端时间应尽量同源。
- 服务端的检测元数据接口会追加 `receivedAt`；如果无法保证 BOX 与服务器时钟一致，应在展示端按 `receivedAt` 做兜底，而不是强制要求服务端接受偏移的时间戳。
- 机器人 WebSocket 心跳不要依赖未经同步的机器人时钟（见 4.4.2）。

### 7.4 视频验收

1. 机器人持续向 `rtsp://<服务器IP>:8554/robot/cam` 推流。
2. 通过任意 RTSP 客户端验证路径可拉流；MediaMTX 路径有发布者且 ready。
3. 浏览器通过服务端 Web 看板打开视频；Web 看板使用 WHEP 拉流，不要求机器人实现 WHEP。
4. 若是 BOX 标注流，另外向 `robot/annotated` 推流，并确认 `/api/detection` 与 `/api/alarm/snapshot` 数据同步。

---

## 8. 推荐启动顺序与状态机

```text
机器人启动
  ├─ [1] 建立 WS /ws/robot
  ├─ [2] 接收 welcome
  ├─ [3] 3 秒内发送 hello（protocolVersion=1）
  ├─ [4] 启动 1Hz heartbeat
  ├─ [5] 启动 5–10Hz 传感器 HTTP 上报
  ├─ [6] 启动 RTSP 推流 robot/cam
  └─ [7] 等待 command → 校验/执行 → 回 ACK
            └─ 带 BOX：
                 ├─ RTSP 推流 robot/annotated
                 ├─ 每帧 POST /api/detection
                 └─ 超阈值 POST /api/alarm/snapshot
```

服务端在 WS 上线后可以随时发送 `command`，机器人应在完成 `hello` 后立即开始处理命令，不要等待所有传感器/视频初始化完成才回 ACK。

推荐命令处理流程：

```text
收到 command
  ├─ 校验 type / 参数 / 当前安全状态
  ├─ 参数不支持或模式不允许 → ack rejected
  ├─ 收到合法命令 → ack accepted
  ├─ 开始执行 → ack started
  └─ 到达终态 → ack completed / failed
```

- `estop`：立即执行，优先于其他运动命令。
- `stop`：立即停止运动并保持站立。
- `move`：严格执行 `duration` 和速度限制；`duration=0` 时持续运行，直到下一条新运动/停止/急停命令。
- `mode`：切换步态/模式；`speedLevel` 是可选的 1–3 档。
- 新运动命令到达时，应覆盖旧的运动目标，不要形成僵尸加速度。

---

## 9. 参考代码片段

以下代码仅示意协议字段，不包含真实服务器 IP；实际部署请填写 `SERVER_IP` 并增加重连、错误处理、线程安全等逻辑。

### 9.1 WebSocket 连接（Python 示意）

```python
import json
import websockets

SERVER_IP = ""
TOKEN = ""  # 服务器未启用令牌时留空

url = f"ws://{SERVER_IP}:3001/ws/robot" + (f"?token={TOKEN}" if TOKEN else "")

async with websockets.connect(url) as ws:
    welcome = json.loads(await ws.recv())
    print("server welcome:", welcome)

    await ws.send(json.dumps({
        "type": "hello",
        "protocolVersion": 1,
        "robotId": "GO2-001",
        "firmwareVersion": "1.0.0",
    }))

    async for raw in ws:
        msg = json.loads(raw)
        if msg["type"] == "command":
            command_id = msg["commandId"]
            # TODO: 校验并执行 msg["command"]
            await ws.send(json.dumps({
                "type": "ack",
                "commandId": command_id,
                "status": "accepted",
            }))
            # 后续按实际执行进度发送 started / completed / failed / rejected
```

实际实现应同时启动心跳定时器、传感器上报线程和视频推流；不要阻塞在命令循环中。

### 9.2 传感器上报（Python 示意）

```python
import requests

SERVER_IP = ""
payload = {
    "battery": {
        "percentage": 78,
        "voltage": 24.2,
        "current": -2.1,
        "temperature": 31,
    },
    "imu": {"roll": 0.1, "pitch": -0.2, "yaw": 0.0},
    "velocity": {"linear": 0.0, "angular": 0.0},
    "state": "standing",
}

r = requests.post(
    f"http://{SERVER_IP}:3000/api/sensors",
    json=payload,
    timeout=3,
)
r.raise_for_status()
print(r.json())
```

---

## 10. 机器人端验收清单

### 10.1 WebSocket

- [ ] 能连接 `ws://<服务器IP>:3001/ws/robot`。
- [ ] 连接后 3 秒内发送 `hello`，`protocolVersion=1`。
- [ ] 每 1 秒发送心跳；超过 5 秒无心跳能被服务端判离线。
- [ ] 收到 `command` 后能够回 `accepted`、`started`、`completed` 或 `failed`/`rejected`。
- [ ] 非 move 命令 15 秒内、有限时长 move 在 `duration + 15` 秒内返回终态；持续 move 在 15 秒内回 `accepted` 或 `started`，之后不因没有 `completed` 被误判超时。
- [ ] 能处理 `move` / `stop` / `stand` / `sit` / `estop` / `mode`。
- [ ] 新连接顶掉旧连接时（关闭码 4001）不会死循环重连。
- [ ] 服务端关闭/网络断开后能退避重连。

### 10.2 传感器

- [ ] 5–10Hz 上报合法 `SensorData`。
- [ ] 服务端返回 `ok:true`，Web 看板能显示电池、IMU、速度、电机数据。
- [ ] 值超范围时收到 400 并停止发送错误数据。
- [ ] 发送传感器失败不阻塞命令 ACK/心跳。

### 10.3 视频

- [ ] 推流到 `rtsp://<服务器IP>:8554/robot/cam`。
- [ ] H.264 Baseline/Main、无 B 帧。
- [ ] Web 看板能通过 WHEP 正常播放。
- [ ] 断流后自动重连。
- [ ] 带 BOX 时，标注流推送到 `robot/annotated`，检测框与视频同帧。

### 10.4 BOX

- [ ] 每帧检测结果能通过 `/api/detection` 上报。
- [ ] 抓帧通过 `/api/alarm/snapshot` 上传，Content-Type 为 `image/jpeg` 且 ≤2MB。
- [ ] 检测框坐标满足 `x1<x2`、`y1<y2` 且不超出分辨率。
- [ ] 告警抓帧按置信度阈值/时间间隔控制，避免高频上传。
- [ ] 不会把 `/api/alarm/ingest` 当成机器人端接口（该接口属于服务端智能体）。

---

## 11. 常见问题

| 现象 | 排查方向 |
|---|---|
| WebSocket 握手返回 401 | 服务器设置了 `ROBOT_WS_TOKEN`，但机器人 URL 缺少/填错 `?token=` |
| 连接到 1008 | 3 秒内没有 hello，或 `protocolVersion` 不是 1，或 JSON/Schema 非法 |
| 连接常被 4001 关闭 | 有多个机器人连接互相顶替；检查重复进程或重连逻辑 |
| 约 5 秒后断线 4000 | 心跳未发送、被阻塞，或网络中断；在线判定使用服务端接收时间 |
| 命令显示 timeout | 非 move 超过 15 秒、有限 move 超过 `duration + 15` 秒未回终态，或持续 move 超过 15 秒仍没有任何受理 ACK；检查业务逻辑是否阻塞了 ACK 发送 |
| `/api/sensors` 返回 400 | 缺少 battery/imu/velocity，或数值超出范围；看响应 `details` |
| 视频能推但网页黑屏/无画面 | 编码不是 H.264 无 B 帧、摄像头路径不匹配、MediaMTX 未启动、机器人无法访问 8554 |
| 检测数据不显示 | 检查 `/api/detection` 返回、BOX 是否持续上报、中枢是否在线；当前没有鉴权但中枢密钥必须匹配 |
| 告警图片上传返回 415/413 | Content-Type 不是 `image/jpeg`，或 JPEG 超过 2MB |
| 参数全部正确仍显示服务不可用 | 启动顺序有问题：需同时启动 Next.js、WS Hub 和 MediaMTX；机器人端不要访问 9997 内部端口 |

---

## 12. 当前环境接入注意事项

1. **服务器 IP 尚未填写**：在部署环境中填入机器人可访问的服务器地址。机器人 API 入口仍使用 3000 端口；8080 是浏览器可选的 Nginx 反向代理（同样转发到 3000）。
2. **当前项目没有启用 MySQL**：设备/地图数据使用 `.data/repo.json` 文件持久化；机器人侧无需依赖这些数据即可完成控制、传感器和视频对接。
3. **当前 `ROBOT_WS_TOKEN` 为空**：服务端不校验令牌；生产环境建议设置并在机器人端配置。
4. **当前 REST 接口没有用户鉴权**：机器人通道应部署在可信局域网；不要在公网直接暴露 3000/3001/8554。
5. **当前服务没有启动**：联调前按项目 `npm run dev`（或 `start.cmd`，已改为使用 Node/npm）启动 Next + WS Hub，并启动 MediaMTX 和 BOX/机器人端。外层 Nginx 8080 已改为反向代理到 3000，8088 仅提供项目仪表盘，不再静态暴露源码/密钥。
6. **控制协议特性**：服务端单连接、5 秒心跳超时；非 move 命令终态 15 秒，有限 move 为 `duration + 15` 秒；持续 move 受理后不按终态超时，新命令会使旧 move 被服务端标记为覆盖完成。

---

## 附录 A：机器人端接口速查

| 方法 | 地址 | 用途 | 成功响应 |
|---|---|---|---|
| WebSocket | `ws://<服务器IP>:3001/ws/robot` | 控制命令、心跳、ACK、日志 | 实时 JSON 消息 |
| POST | `http://<服务器IP>:3000/api/sensors` | 上报传感器快照 | `{ok, receivedAt, robotOnline}` |
| POST | `http://<服务器IP>:3000/api/detection` | BOX 上报检测元数据 | `{ok, receivedAt, robotOnline}` |
| POST | `http://<服务器IP>:3000/api/alarm/snapshot` | BOX 上传告警抓帧 | `{ok, image}` |
| RTSP | `rtsp://<服务器IP>:8554/robot/cam` | 主视频推流 | 由 MediaMTX 接收 |
| RTSP | `rtsp://<服务器IP>:8554/robot/annotated` | BOX 标注流推流 | 由 MediaMTX 接收 |

详细的服务端全部接口、WebSocket 消息状态校验和审计结论见 [API接口文档.md](API接口文档.md)。
