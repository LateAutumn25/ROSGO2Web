# ROSGO2Web 机器人端对接总文档（Go2 + D435i → 公网服务器）

> **更新说明（2026-12-22）**：完整且最新的协议请以项目根目录 [机器狗端API对接文档.md](机器狗端API对接文档.md) 为准（当前服务器 IP 留空）。本文保留 Jetson/ROS2/D435i 示例代码，但旧版本中的“所有命令 15 秒终态超时 / heartbeat.timestamp 决定在线”等描述已过时。

> 本文档面向**机器狗侧开发**（Go2 上的 NVIDIA Jetson，Ubuntu + ROS2 + Intel RealSense D435i），
> 汇总机器人端与看板服务器交互的**全部三条通道**，一处看全，无需再翻 README / OpenAPI / 视频协议文档。
>
> **当前部署的服务器信息**

| 项 | 值 |
|---|---|
| 服务器公网 IP | `47.115.210.5`（阿里云） |
| 看板 Web | http://47.115.210.5:3000 （或 http://47.115.210.5/ 反代） |
| 传感器上报（HTTP） | `http://47.115.210.5:3000/api/sensors` |
| 控制命令（WebSocket） | `ws://47.115.210.5:3001/ws/robot` |
| 视频推流目标（RTSP） | `rtsp://47.115.210.5:8554/robot/d435` |
| 协议版本 | `protocolVersion = 1` |

---

## 〇、总览：三条通道

```
                    ┌─────────────────────────────────────────────┐
                    │              服务器 47.115.210.5             │
 ① 传感器数据  ──────►  POST /api/sensors (:3000)                  │
 ② 控制命令    ◄──────  WebSocket /ws/robot (:3001)                │
 ③ 视频画面    ──────►  RTSP 推流 (:8554, MediaMTX robot/d435)     │
                    └─────────────────────────────────────────────┘
```

- **① 传感器上报**：HTTP POST，机器狗**主动发**，5–10Hz（建议 5Hz）
- **② 控制命令**：WebSocket，服务器**主动推**命令给机器狗，机器狗必须回执；连接本身 = 在线状态
- **③ 视频**：RTSP **推流模式**，机器狗编码后**主动推**到服务器（跨公网场景服务器够不着机器狗内网，只能用推流）

**端口放行前提**（阿里云安全组 + 宝塔安全页两层）：TCP 3000 / 3001 / 8554（+ 看板用 8889、UDP 8189）。

---

## 一、通道 ① 传感器上报（HTTP POST）

### 1.1 接口

```
POST http://47.115.210.5:3000/api/sensors
Content-Type: application/json
```

无鉴权头要求（当前版本）。频率建议 **5Hz**（100–5000ms 一次均可，过快无意义）。

### 1.2 数据格式（必填字段）

```jsonc
{
  "timestamp": 1757000000000,              // 可选，机器人时钟 ms；缺省服务器补打
  "battery": {                             // 必填
    "percentage": 86.4,                    // 0–100
    "voltage": 29.3,                       // 0–60 V
    "current": -2.1,                       // ±30 A（充电正、放电负）
    "temperature": 37.5,                   // -20–120 °C
    "status": "discharging"                // 可选：charging | discharging | idle | fault
  },
  "imu": {                                 // 必填
    "roll": 1.2, "pitch": -0.3, "yaw": 45.0,        // ±180 度
    "accel": { "x": 0.1, "y": 0.2, "z": 9.8 },      // 可选，m/s²
    "gyro":  { "x": 0.01, "y": -0.02, "z": 0.05 }   // 可选，rad/s
  },
  "velocity": { "linear": 0.8, "angular": 0.1 },    // 必填，m/s 与 rad/s（±5 / ±8）
  "position": { "x": 1.5, "y": -0.2, "z": 0.35 },   // 可选，里程计坐标 m
  "motors": [                              // 可选，最多 20 条
    { "id": "FR_0", "name": "右前髋", "torque": 3.2, "temperature": 41.2, "fault": false }
  ],
  "state": "walking"                       // 可选：idle | standing | sitting | walking | trotting | error | estop
}
```

- 电机 `id` 用宇树命名（`FR_0` 右前髋 / `FR_1` 右前大腿 / `FR_2` 右前小腿，`FL/RR/RL` 同理），看板自动显示中文名
- 完整样例：`scripts/sample-sensor.json`

### 1.3 响应

```jsonc
// 成功 200
{ "ok": true, "receivedAt": 1757000000123, "robotOnline": false }
// 校验失败 400（details 为中文错误列表）
{ "error": "invalid_sensor_data", "details": ["battery.percentage: 电量百分比必须在 0-100 之间"] }
// 服务器中枢异常 503
{ "error": "hub_unreachable", "message": "..." }
```

> `robotOnline: false` 不代表上报失败——在线状态由通道 ② 的 WS 连接决定（见 2.2）。

### 1.4 ROS2 完整示例（Jetson 端）

```python
#!/usr/bin/env python3
"""robot_sensor_reporter.py —— 订阅传感器话题，5Hz 上报服务器。
依赖：pip install requests（ROS2 环境自带）
话题按你的实际 Go2 驱动映射（示例用标准 sensor_msgs）。
"""
import json
import rclpy
from rclpy.node import Node
from sensor_msgs.msg import Imu, BatteryState
from nav_msgs.msg import Odometry

REPORT_URL = "http://47.115.210.5:3000/api/sensors"   # 服务器地址
REPORT_HZ = 5.0

class SensorReporter(Node):
    def __init__(self):
        super().__init__("sensor_reporter")
        self.battery = None
        self.imu = None
        self.odom = None
        # 按 Go2 实际话题替换
        self.create_subscription(BatteryState, "/battery_state", self.on_battery, 10)
        self.create_subscription(Imu, "/imu/data", self.on_imu, 10)
        self.create_subscription(Odometry, "/odom", self.on_odom, 10)
        self.create_timer(1.0 / REPORT_HZ, self.report)

    def on_battery(self, m): self.battery = m
    def on_imu(self, m): self.imu = m
    def on_odom(self, m): self.odom = m

    def report(self):
        if self.battery is None or self.imu is None:
            return
        b, i = self.battery, self.imu
        payload = {
            "battery": {
                "percentage": round(b.percentage, 1),
                "voltage": round(b.voltage, 2),
                "current": round(b.current, 3),
                "temperature": round(b.temperature, 1),
                "status": "discharging" if b.power_supply_status == 3 else "charging",
            },
            "imu": {
                # Imu.orientation 四元数 → roll/pitch/yaw（此处直接用欧拉角示例，按你的驱动填）
                "roll": 0.0, "pitch": 0.0, "yaw": 0.0,
                "accel": {"x": i.linear_acceleration.x, "y": i.linear_acceleration.y, "z": i.linear_acceleration.z},
                "gyro": {"x": i.angular_velocity.x, "y": i.angular_velocity.y, "z": i.angular_velocity.z},
            },
            "velocity": {
                "linear": self.odom.twist.twist.linear.x if self.odom else 0.0,
                "angular": self.odom.twist.twist.angular.z if self.odom else 0.0,
            },
            "position": {
                "x": self.odom.pose.pose.position.x if self.odom else 0.0,
                "y": self.odom.pose.pose.position.y if self.odom else 0.0,
                "z": self.odom.pose.pose.position.z if self.odom else 0.0,
            },
            "state": "walking",
        }
        try:
            import requests
            r = requests.post(REPORT_URL, json=payload, timeout=3)
            if r.status_code != 200:
                self.get_logger().warn(f"上报失败 {r.status_code}: {r.text[:120]}")
        except Exception as e:
            self.get_logger().warn(f"上报异常: {e}")

def main():
    rclpy.init()
    node = SensorReporter()
    rclpy.spin(node)

if __name__ == "__main__":
    main()
```

### 1.5 验证

```bash
# 任意一台能上网的机器（Windows 也行）
curl -X POST http://47.115.210.5:3000/api/sensors -H "Content-Type: application/json" \
  -d '{"battery":{"percentage":86.4,"voltage":29.3,"current":-2.1,"temperature":37.5},"imu":{"roll":1.2,"pitch":-0.3,"yaw":45.0},"velocity":{"linear":0.8,"angular":0.1}}'
# → {"ok":true,...}；随后 GET 应能查到刚上报的数据
curl http://47.115.210.5:3000/api/sensors
```

---

## 二、通道 ② 控制命令（WebSocket）

### 2.1 连接

```
ws://47.115.210.5:3001/ws/robot
（服务器 .env.local 设置了 ROBOT_WS_TOKEN 时：ws://47.115.210.5:3001/ws/robot?token=<令牌>）
```

**连接规则**

| 规则 | 说明 |
|---|---|
| 3 秒内发送 `hello` | 否则断开（code 1008） |
| 心跳 1Hz | 超 5 秒无心跳判离线，断开（code 4000） |
| 单连接 | 同一时间仅一个机器人；新连接顶掉旧连接（旧连接收 code 4001） |
| 协议版本 | `hello.protocolVersion` 必须为 1，否则断开（code 1008） |

### 2.2 机器人 → 服务器 消息

```jsonc
// 握手（连接后立即发）
{ "type": "hello", "protocolVersion": 1, "robotId": "GO2-A7F3", "firmwareVersion": "1.0.0" }

// 心跳（1Hz；在线判定使用服务器接收时间，timestamp 不用于超时；state/battery 会显示在看板）
{ "type": "heartbeat", "timestamp": 1757000000000, "state": "walking", "battery": 86 }

// 命令回执（状态机见 2.4）
{ "type": "ack", "commandId": "3f9a...", "status": "completed", "message": "", "timestamp": 1757000000000 }

// 日志（可选，转发到看板）
{ "type": "log", "level": "info", "message": "启动完成" }   // level: info | warn | error
```

### 2.3 服务器 → 机器人 消息

```jsonc
// 连接成功
{ "type": "welcome", "protocolVersion": 1, "serverTime": 1757000000000 }

// 控制命令
{
  "type": "command",
  "commandId": "3f9a2c...",     // UUID，回执必须携带
  "timestamp": 1757000000000,
  "command": { "type": "move", "params": { "vx": 0.5, "vy": 0, "wz": 0, "duration": 0 } }
}
```

**命令类型（宇树车体系：vx 前进+，vy 左移+，wz 逆时针+）**

| type | params | 说明 |
|---|---|---|
| `move` | `vx` ±5 m/s、`vy` ±5 m/s、`wz` ±8 rad/s、`duration` 0–60 s | `duration=0` 持续执行，直到下一条 move/stop/estop |
| `stop` | — | 停止运动，保持站立 |
| `stand` | — | 站立 |
| `sit` | — | 趴下 |
| `estop` | — | **紧急停止**（最高优先级，立即插队执行） |
| `mode` | `mode`: walk / trot / run / stand / stair；`speedLevel` 1–3（可选） | 步态 / 模式切换 |

### 2.4 回执状态机

收到 `command` 后：建议回 `accepted` → `started` → 终态 `completed` / `failed` / `rejected`（可带 `message` 说明）。非 move 命令 15 秒、有限时长 move 为 `duration + 15` 秒内必须回终态；持续 move（`duration=0`）回 `accepted`/`started` 后不再按终态超时，新命令到达时服务端会把旧 move 标记为被覆盖。迟到/乱序 ACK 不会覆盖终态。当前测试阶段无用户鉴权。

```
服务器 ──command──▶ 机器人
                  （回 accepted，可选）
                  （回 started，可选）
服务器 ◄──ack────  completed / failed / rejected（必回，携带 commandId）
```

命令队列：连续命令逐条下发不合并，按到达顺序执行；`estop` 立即插队。

### 2.5 Jetson 端完整示例（Python）

```bash
pip install websocket-client   # 机器人端安装
```

```python
#!/usr/bin/env python3
"""robot_ws_client.py —— 订阅控制命令 + 心跳 + 回执。
在 execute() 里接入你的 Go2 SDK（unitree_sdk2py 的 SportClient.Move 等）。
"""
import json, time, threading, uuid
import websocket

WS_URL = "ws://47.115.210.5:3001/ws/robot"        # 设了 ROBOT_WS_TOKEN 就加 ?token=xxx
ROBOT_ID = "GO2-A7F3"

def execute(cmd):                                  # ★ 接入 Go2 SDK 的地方
    """cmd = {"type": "move", "params": {...}}。执行后返回 (ok, message)。"""
    t, p = cmd.get("type"), cmd.get("params", {})
    if t == "move":
        # sport_client.Move(vx=p["vx"], vy=p["vy"], vyaw=p["wz"])  # 示例
        return True, ""
    if t == "stop":
        # sport_client.StopMove()
        return True, ""
    if t == "estop":
        # 最高优先级：立即停车
        return True, ""
    return False, f"不支持的命令类型: {t}"

class RobotClient:
    def __init__(self):
        self.ws = None
        self.running = False

    def send(self, obj):
        try: self.ws.send(json.dumps(obj, ensure_ascii=False))
        except Exception: pass

    def ack(self, command_id, status, message=""):
        self.send({"type": "ack", "commandId": command_id, "status": status,
                   "message": message, "timestamp": int(time.time() * 1000)})

    def on_message(self, ws, raw):
        try: msg = json.loads(raw)
        except Exception: return
        t = msg.get("type")
        if t == "welcome":
            print("[ws] 已连接服务器", msg.get("serverTime"))
        elif t == "command":
            cid, cmd = msg["commandId"], msg.get("command", {})
            print("[ws] 收到命令", cmd.get("type"), cid)
            self.ack(cid, "accepted")
            try:
                ok, why = execute(cmd)
                self.ack(cid, "completed" if ok else "failed", why)
            except Exception as e:
                self.ack(cid, "failed", str(e))

    def heartbeat_loop(self):
        while self.running:
            self.send({"type": "heartbeat", "timestamp": int(time.time() * 1000),
                       "state": "walking", "battery": 86})
            time.sleep(1.0)

    def run(self):
        self.running = True
        threading.Thread(target=self.heartbeat_loop, daemon=True).start()
        while True:
            try:
                self.ws = websocket.WebSocketApp(
                    WS_URL,
                    on_open=lambda w: self.send(
                        {"type": "hello", "protocolVersion": 1,
                         "robotId": ROBOT_ID, "firmwareVersion": "1.0.0"}),
                    on_message=self.on_message,
                )
                self.ws.run_forever(ping_interval=20)
            except Exception as e:
                print("[ws] 连接失败，5s 后重连:", e)
            if not self.running: break
            time.sleep(5)

if __name__ == "__main__":
    RobotClient().run()
```

### 2.6 验证

```bash
# 机器狗端跑起脚本后，看板状态栏立即显示「机器人在线」；
# 看板下发 move/estop → 脚本终端打印收到命令 → 看板命令日志显示 排队→发送→接受→完成。
```

---

## 三、通道 ③ 视频推流（RTSP 主动推流）

### 3.1 服务器端配置（一次性，已完成则跳过）

`mediamtx.yml` 增加推流路径（`source: publisher` = 等机器人推）：

```yaml
paths:
  robot/d435:
    source: publisher
```

改完重启：`pm2 restart rosgo2-mtx`。同时 `.env.local` 设 `STREAM_PATH=robot/d435`（改 `NEXT_PUBLIC_*` 需重新 build + restart web）。

### 3.2 编码要求（硬性）

- D435i 经 USB3 输出**未压缩原始帧**（YUYV/RGB），必须由机器人端编码为 **H.264 Baseline/Main、无 B 帧**——MediaMTX 不转码
- 建议 720p30、码率 4Mbps（看板与 MJPEG 画质足够）

### 3.3 推流目标

```
rtsp://47.115.210.5:8554/robot/d435
```

### 3.4 Jetson 推流管道（NVENC 硬件编码，几乎零 CPU）

```bash
gst-launch-1.0 realsensesrc camera-serial-number=0 \
  ! videoconvert ! video/x-raw,format=NV12,width=1280,height=720,framerate=30/1 \
  ! nvvidconv ! video/x-raw(memory:NVMM) \
  ! nvv4l2h264enc bitrate=4000000 insert-sps-pps=1 \
  ! video/x-h264,profile=baseline \
  ! h264parse ! rtspclientsink location=rtsp://47.115.210.5:8554/robot/d435
```

无 NVENC 的普通 Ubuntu 回退（CPU 编码）：

```bash
gst-launch-1.0 realsensesrc \
  ! videoconvert ! video/x-raw,format=I420,width=1280,height=720 \
  ! x264enc tune=zerolatency speed-preset=ultrafast bframes=0 bitrate=4000 \
  ! h264parse ! rtspclientsink location=rtsp://47.115.210.5:8554/robot/d435
```

### 3.5 ROS2 内推流（订阅话题 + cv_bridge 方式）

- 订阅 realsense2_camera 的 `/camera/color/image_raw`：发布端是 **BestEffort QoS**，订阅端必须用 `qos_profile_sensor_data`（默认 Reliable 收不到消息）
- `cv_bridge` 转 BGR → `cv2.VideoWriter(caps="appsrc ! ... ! rtspclientsink location=...")` 推流
- **opencv 必须是 apt 版 `python3-opencv`**（自带 GStreamer 支持）；pip 版 opencv-python 不支持 CAP_GSTREAMER

```bash
sudo apt install -y python3-opencv ros-<distro>-cv-bridge gstreamer1.0-tools
```

### 3.6 验证

```bash
# 服务器上执行：publishers 数变为 1 即推流成功
curl -s http://127.0.0.1:9997/v3/paths/list | python3 -m json.tool | grep -A5 robot/d435

# 客户端直拉测试（Windows VLC 或手机）
# rtsp://47.115.210.5:8554/robot/d435
```

> D435i 的**深度流无需推送**（网页监控只用彩色流），深度数据留在 ROS2 内供导航/避障使用。

---

## 四、端到端联调检查清单

### 4.0 服务器一键体检（接收端权威视角，三条通道一屏看完）

```bash
# 服务器上执行：全部正常时——receivedAt 持续更新、robotOnline=true、publishers:1
echo "== ① 传感器最新数据 ==" && curl -s http://127.0.0.1:3000/api/sensors
echo ""
echo "== ② 机器人在线状态（WS）==" && curl -s http://127.0.0.1:3000/api/status
echo ""
echo "== ③ 视频推流连接 ==" && curl -s http://127.0.0.1:9997/v3/paths/list
echo ""
echo "== ④ BOX 检测端最新元数据 ==" && curl -s http://127.0.0.1:3000/api/detection
```

### 4.1 逐项勾选

按顺序逐项打勾：

- [ ] 服务器：`bash deploy/status.sh` 3 进程 online
- [ ] 安全组/防火墙：TCP 3000、3001、8554（+8889、UDP 8189）已放行
- [ ] ① 传感器：机器狗跑 reporter → `curl http://47.115.210.5:3000/api/sensors` 能查到最新数据
- [ ] ② 命令：机器狗跑 ws_client → 看板显示「机器人在线」→ 下发 move 有回执、命令日志完整
- [ ] ③ 视频：机器狗跑推流管道 → 服务器 `publishers:1` → 看板视频窗口出画面
- [ ] ④ 检测端：BOX 推流 `robot/annotated` + `/api/detection` 上报 → 报警页左窗口出标注画面、状态条「检测端在线」（契约见 [docs/box-detection-protocol.md](box-detection-protocol.md)）
- [ ] 告警链路：检测触发抓帧上传 → `/alarm` 页面右窗 10s 刷新 → 智能体分析有输出

## 五、常见问题

| 现象 | 处理 |
|---|---|
| 传感器 POST 成功但看板显示离线 | 离线状态由 WS 决定——检查通道 ② 的 hello/心跳 |
| WS 连接 3 秒即断（1008） | 没发 hello 或 protocolVersion ≠ 1 |
| WS 每 5 秒断（4000） | 心跳没发或频率低于 1Hz |
| 命令显示 timeout | 非 move 超过 15 秒、有限 move 超过 `duration + 15` 秒未回终态，或持续 move 超过 15 秒仍无任何受理 ACK；检查机器人 ACK 是否被阻塞 |
| 推流后服务器 publishers 仍是 0 | 8554 未放行 / 编码含 B 帧 / gst 管道报错；看 `pm2 logs rosgo2-mtx` |
| 看板视频黑屏但 publishers=1 | 编码非 H264 Baseline/Main；或 STREAM_PATH 没改、web 没重新 build |
| ROS2 收不到相机消息 | 订阅端 QoS 要用 `qos_profile_sensor_data`（BestEffort） |
| curl 上报返回 400 | 对照 1.2 的必填字段与取值范围，`details` 里是中文错误 |
