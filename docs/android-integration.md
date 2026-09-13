# ROSGO2Web 安卓端对接文档（视频播放 + 数据轮询）

> 本文档面向**安卓客户端开发**：如何在 App 里播放机器狗视频画面、以及如何拉取传感器等数据。
> 两条链路都是**只读**（安卓端只做观看与展示，不下发控制命令；如需控制见 [README](../README.md) 控制命令一节）。
>
> 配套文档：[docs/robot-integration.md](robot-integration.md)（机器人端上报/推流）、[docs/video-protocols.md](video-protocols.md)（RTSP/WHEP 协议细节）、[public/openapi.json](../public/openapi.json)（完整 OpenAPI 契约）。

## 0. 服务器信息与总览

| 项 | 值 |
|---|---|
| 服务器公网 IP | `47.115.210.5`（阿里云） |
| Web / REST API | `http://47.115.210.5:3000` |
| 视频拉流（RTSP） | `rtsp://47.115.210.5:8554/<path>`，当前服务器 `<path>` = `robot/d435` |
| 视频拉流（WebRTC/WHEP） | `http://47.115.210.5:8889/<path>/whep`（低延迟备选，本文不展开） |
| BOX 标注画面（可选） | `rtsp://47.115.210.5:8554/robot/annotated`（BOX 端画好框的 RTSP 流，见附录） |

```
                     ┌──────────────────────────────────────────────┐
                     │            服务器 47.115.210.5                │
  ① 视频画面  ◄───────  RTSP 拉流 (:8554, MediaMTX)                  │
  ② 传感器等数据 ◄────  HTTP 轮询 (:3000, /api/*)                    │
                     └──────────────────────────────────────────────┘
```

**为什么不用 WebSocket？** 服务器 WS 中枢（`:3001/ws/dashboard`）有 **Origin 白名单校验**防跨站劫持，而 OkHttp 等原生客户端默认不发送 `Origin` 头，会被拒绝（403）。因此安卓端一律走上面的 **RTSP + HTTP 轮询**，不需要、也不应该连 WS。

---

## 1. 视频播放：RTSP 直拉（推荐方案）

### 1.1 地址

```
rtsp://47.115.210.5:8554/robot/d435
```

- `<path>` 建议**不要硬编码**，而是启动时调 `GET /api/stream` 读取 `path` 字段动态拼接（见 3.3）——服务器路径名可配置（`STREAM_PATH`），读接口能自动跟随。
- 无论看板处于**推流模式**还是**拉流模式**，安卓端的播放地址都不变（MediaMTX 对客户端暴露的是同一个路径，源从哪来对客户端透明）。
- 无鉴权，直接连即可。

### 1.2 依赖（`app/build.gradle.kts`）

```kotlin
// 三个版本号保持一致（示例为 1.4.1，用当前最新稳定版即可）
implementation("androidx.media3:media3-exoplayer:1.4.1")
implementation("androidx.media3:media3-exoplayer-rtsp:1.4.1")
implementation("androidx.media3:media3-ui:1.4.1")            // 可选：用 PlayerView 时
implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.4")  // 轮询用 repeatOnLifecycle
```

### 1.3 权限与明文流量（必做，否则轮询直接失败）

```xml
<!-- AndroidManifest.xml -->
<uses-permission android:name="android.permission.INTERNET" />

<application
    android:networkSecurityConfig="@xml/network_security_config"
    ... >
```

```xml
<!-- res/xml/network_security_config.xml —— Android 9+ 默认禁止明文 HTTP，需放行该服务器 -->
<network-security-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">47.115.210.5</domain>
    </domain-config>
</network-security-config>
```

> 偷懒也可用 `android:usesCleartextTraffic="true"`（放行全部明文），但上架审核不友好。RTSP 本身不受明文策略限制，这条是为了 `:3000` 的 HTTP 轮询。

### 1.4 最小可用代码（Kotlin，含断流重连）

```kotlin
package com.example.rosgo2

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.SurfaceView
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.rtsp.RtspMediaSource

/**
 * RTSP 直拉播放：退出页面即释放，出错 3 秒后重建重试。
 * rtspUrl 建议由 /api/stream 的 path 动态拼接（见 3.3），此处写死仅为示例。
 */
class RtspPlayerActivity : AppCompatActivity() {

    private lateinit var surfaceView: SurfaceView
    private var player: ExoPlayer? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    private val rtspUrl = "rtsp://47.115.210.5:8554/robot/d435"
    private val retry = Runnable { startPlayer() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        surfaceView = SurfaceView(this)
        setContentView(surfaceView)
    }

    override fun onStart() {
        super.onStart()
        startPlayer()
    }

    override fun onStop() {
        super.onStop()
        releasePlayer()   // 退后台即释放：省流量、省电，也避免 ExoPlayer 后台被系统限制
    }

    private fun startPlayer() {
        releasePlayer()

        val sourceFactory = RtspMediaSource.Factory()
            .setForceUseRtpTcp(true)   // 跨公网建议走 TCP interleaved：UDP 易被 NAT / 防火墙丢弃导致花屏
            .setTimeoutMs(10_000)      // 连接 / 读取超时

        val p = ExoPlayer.Builder(this)
            .setMediaSourceFactory(sourceFactory)
            .build()

        p.setVideoSurfaceView(surfaceView)
        p.setMediaItem(MediaItem.fromUri(rtspUrl))
        p.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                // ExoPlayer 不会自动重连 RTSP：机器人断流 / 网络抖动时手动重试
                mainHandler.postDelayed(retry, 3_000)
            }
        })
        p.prepare()
        p.playWhenReady = true
        player = p
    }

    private fun releasePlayer() {
        mainHandler.removeCallbacks(retry)
        player?.release()
        player = null
    }

    override fun onDestroy() {
        super.onDestroy()
        releasePlayer()
    }
}
```

### 1.5 实现要点

- **必须在主线程**创建 / 释放 `ExoPlayer`（示例已满足）。
- **等待画面时不要空转重试**：先请求 `GET /api/stream`，`state` 为 `up` 时才开始播放；`down` 表示机器人尚未推流，此时 RTSP 会连不上或无流，应显示「等待视频流」而不是每 3 秒疯狂重连。
- **编码约束**：MediaMTX 不转码，视频必须是 **H.264（Baseline/Main、无 B 帧）**，建议 720p30。若看板能看、安卓黑屏，先查这个。
- 播放器 UI 若用 `PlayerView`（`media3-ui`），记得 `playerView.player = player` 并在释放时置空。

---

## 2. 传感器数据：HTTP 轮询

### 2.1 接口

```
GET http://47.115.210.5:3000/api/sensors
```

无鉴权、无 Origin 校验，普通 GET 即可（响应带 `force-dynamic`，不会命中缓存）。返回**最新一条快照**（不是流）。

### 2.2 响应示例

```jsonc
{
  "data": {                              // 可能为 null：服务器尚未收到过机器人上报
    "timestamp": 1757000000000,          // 可选，机器人时钟 ms；缺省为服务器接收时间
    "battery": {                         // 必填
      "percentage": 86.4,                // 0–100
      "voltage": 29.3,                   // 0–60 V
      "current": -2.1,                   // ±30 A —— 充电为正、放电为负
      "temperature": 37.5,               // -20–120 °C
      "status": "discharging"            // 可选：charging | discharging | idle | fault
    },
    "imu": {                             // 必填
      "roll": 1.2, "pitch": -0.8, "yaw": 90.0,   // 度
      "accel": { "x": 0.1, "y": -0.2, "z": 9.8 },  // 可选 m/s²
      "gyro":  { "x": 0.0, "y": 0.0, "z": 0.1 }    // 可选 rad/s
    },
    "velocity": { "linear": 0.5, "angular": 0.1 }, // 必填：m/s、rad/s
    "position": { "x": 1.2, "y": 0.5, "z": 0 },    // 可选：里程计坐标 m
    "motors": [                          // 可选：最多 20 个
      { "id": "FL", "name": "前左", "torque": 3.2, "temperature": 45.1, "fault": false }
    ],
    "state": "trotting"                  // 可选：idle|standing|sitting|walking|trotting|error|estop
  },
  "receivedAt": 1757000001234            // 服务器接收时间 ms；data 为 null 时同样为 null
}
```

### 2.3 字段说明

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `battery.percentage` | number | ✅ | 电量 0–100 |
| `battery.voltage` | number | ✅ | 电压 0–60 V |
| `battery.current` | number | ✅ | 电流 ±30 A，**充电为正、放电为负** |
| `battery.temperature` | number | ✅ | 电池温度 -20–120 °C |
| `battery.status` | string | 否 | `charging` / `discharging` / `idle` / `fault` |
| `imu.roll` / `pitch` / `yaw` | number | ✅ | 姿态角（度） |
| `imu.accel` / `imu.gyro` | {x,y,z} | 否 | 加速度 m/s²、角速度 rad/s |
| `velocity.linear` / `angular` | number | ✅ | 线速度 ±5 m/s、角速度 ±8 rad/s |
| `position` | {x,y,z} | 否 | 里程计坐标 m |
| `motors[]` | array | 否 | `{ id, name?, torque(±200 N·m), temperature(-20–200 °C), fault? }` |
| `state` | string | 否 | 机器人状态枚举（见上） |
| `receivedAt` | number | — | **服务器**接收时间 ms，用于判断数据新鲜度 |

> 可选字段是否出现取决于机器人端实际上报了什么（见 [docs/robot-integration.md](robot-integration.md) 第 ① 通道），客户端必须容忍字段缺失。

### 2.4 Kotlin 轮询示例（OkHttp + kotlinx.serialization）

```kotlin
import kotlinx.coroutines.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

@Serializable
data class SensorEnvelope(val data: SensorData? = null, val receivedAt: Long? = null)

@Serializable
data class SensorData(
    val timestamp: Long? = null,
    val battery: Battery,
    val imu: Imu,
    val velocity: Velocity,
    val position: Vec3? = null,
    val motors: List<Motor>? = null,
    val state: String? = null,
)

@Serializable data class Battery(
    val percentage: Double, val voltage: Double, val current: Double,
    val temperature: Double, val status: String? = null,
)
@Serializable data class Imu(
    val roll: Double, val pitch: Double, val yaw: Double,
    val accel: Vec3? = null, val gyro: Vec3? = null,
)
@Serializable data class Velocity(val linear: Double, val angular: Double)
@Serializable data class Vec3(val x: Double, val y: Double, val z: Double)
@Serializable data class Motor(
    val id: String, val name: String? = null,
    val torque: Double, val temperature: Double, val fault: Boolean? = null,
)

private val json = Json { ignoreUnknownKeys = true }   // 服务器新增字段不应导致解析崩溃
private val http = OkHttpClient.Builder()
    .connectTimeout(5, TimeUnit.SECONDS)
    .readTimeout(5, TimeUnit.SECONDS)
    .build()

suspend fun fetchSensors(): SensorEnvelope = withContext(Dispatchers.IO) {
    val request = Request.Builder().url("http://47.115.210.5:3000/api/sensors").build()
    http.newCall(request).execute().use { resp ->
        val body = resp.body?.string().orEmpty()
        if (!resp.isSuccessful) error("HTTP ${resp.code}: $body")
        json.decodeFromString<SensorEnvelope>(body)
    }
}
```

在 Activity / Fragment 中每 2 秒轮询一次，**页面不可见时自动停止**：

```kotlin
lifecycleScope.launch {
    repeatOnLifecycle(Lifecycle.State.STARTED) {
        while (isActive) {
            runCatching { fetchSensors() }
                .onSuccess { env ->
                    val d = env.data
                    if (d != null) render(d, env.receivedAt) else showNoData()
                }
                .onFailure { showOffline(it) }   // 网络异常：保留上次数值 + 标「已过期」
            delay(2_000)
        }
    }
}
```

> 不想引入 kotlinx.serialization 的话，`org.json.JSONObject` / Gson / Moshi 均可，字段名与结构完全一致。

### 2.5 注意事项

1. **`data` 可能为 `null`**：表示服务器还没收到过机器人上报（机器人没上电 / 没连上），UI 显示「无数据」，不要崩溃。
2. **用 `receivedAt` 判断新鲜度**：与本地时间比对（注意服务器与手机时钟可能有偏差，只看"是否长时间不变化"更稳），长时间不变说明机器人掉线。
3. **电流符号**：充电为正、放电为负；判断充放电状态优先用 `battery.status`，缺失时回退到 `current > 0` 判充电（与看板口径一致）。
4. **频率**：2–5 秒足够；机器人上报频率是 5Hz 左右，轮询更快没有额外收益。
5. **失败处理**：网络失败时不要清空界面，保留上次数据并打上「已过期」标记，下个周期自动恢复。

---

## 3. 其他轮询接口

### 3.1 `GET /api/status` —— 系统状态

```jsonc
{
  "robotOnline": true,          // 机器狗是否在线（WS 连接 + 心跳未超时）
  "robotId": "go2-01",
  "lastHeartbeatAt": 1757000000000,   // 最近心跳时间 ms
  "lastSensorAt": 1757000000000,      // 最近传感器上报时间 ms
  "serverTime": 1757000001234,        // 服务器时间 ms
  "stream": { /* 同 3.3 的 StreamInfo */ },
  "sensorCount": 120,
  "commandCount": 8
}
```

### 3.2 `GET /api/alarm/latest` —— 最新告警（本接口就是为 3 秒轮询设计的）

```jsonc
{
  "image": "20260906_143022.jpg",   // yolo 截图文件名 → 用 /api/alarm/image?name=<该值> 取图
  "alert_level": "红",               // 绿 | 黄 | 红 | 紫（风险低 → 高）
  "description": "画面中出现人员倒地…",
  "suggestion": "建议立即拨打 120…",
  "created_at": "2026-09-06 14:30:22",   // 截图时间
  "analyzed_at": "2026-09-06 14:30:45"   // 豆包分析时间
}
```

- 尚未产出告警时返回 **404** `{ "error": "alarm_unavailable", ... }`，属正常状态，按「暂无告警」展示。
- 历史列表：`GET /api/alarm/history` → `{ "items": [ ...同上... ] }`（新 → 旧，最多 50 条）。
- 告警截图：`GET /api/alarm/image?name=latest`（或传上面 `image` 的文件名，可省略 `.jpg`）→ `image/jpeg`，`no-store` 每次拿最新帧。
- 告警实时推送（当前未实现，方案与前置条件见 §7 后续规划）。

### 3.3 `GET /api/stream` —— 视频流信息（拼接播放地址用）

```jsonc
{
  "path": "robot/d435",                       // → rtsp://47.115.210.5:8554/robot/d435
  "mode": "publish",                          // publish 机器人推流 | pull 服务器拉上游
  "sourceUrl": "rtsp://192.168.123.161:8554/cam",  // pull=当前拉流源；publish=上次拉流地址记忆
  "state": "up",                              // up 在线 | down 无源 | restarting 切换中 | unknown
  "checkedAt": 1757000000000,
  "whepUrl": "http://47.115.210.5:8889/robot/d435/whep",   // 低延迟 WebRTC 方案用
  "whipUrl": "http://47.115.210.5:8889/local/test/whip"
}
```

**推荐用法**：进入视频页时调一次，`state === "up"` 才发起 RTSP 播放；播放中断时重新查一次，`down` / `restarting` 时显示等待提示而不是无限重连。

```kotlin
val info = fetchStreamInfo()                       // 解析同上，忽略未知字段
if (info.state == "up") {
    startPlayer("rtsp://47.115.210.5:8554/${info.path}")
} else {
    showWaiting("等待视频流（${info.state}）")
}
```

---

## 4. 建议的轮询节奏

| 接口 | 建议间隔 | 用途 |
|---|---|---|
| `GET /api/sensors` | **2 s** | 遥测数据本体（电量 / IMU / 速度 / 电机） |
| `GET /api/alarm/latest` | **3 s** | 最新告警（接口本身就是为 3 秒轮询设计的） |
| `GET /api/status` | **5 s** | 机器人在线、心跳、服务器时间 |
| `GET /api/stream` | **5 s**，或仅进入/返回视频页时拉一次 | 流状态 / 模式 / 播放地址 |

**通用建议**：

- 全部轮询在**页面可见时**进行（`repeatOnLifecycle(STARTED)`），退后台停止；各接口可共用一个 `OkHttpClient`（连接池复用）。
- 三个接口各自独立失败，互不影响渲染；连续失败 N 次（如 3 次）再显示「服务器离线」。
- 轮询失败不要重试风暴：下一个周期自然重试即可。

---

## 5. 端口与防火墙

| 端口 | 协议 | 用途 | 安卓端 |
|---|---|---|---|
| 3000 | TCP | Web / REST API 轮询 | ✅ 必需 |
| 8554 | TCP | RTSP 拉流 | ✅ 必需 |
| 3001 | TCP | WS 中枢 | ❌ 本方案不用（Origin 校验会 403） |
| 8889 | TCP | WebRTC/WHEP 信令 | 仅低延迟备选方案需要 |
| 8189 | UDP | WebRTC 媒体（ICE） | 仅低延迟备选方案需要 |

> 以上为**服务器侧**放行要求（阿里云安全组 + 宝塔安全页两层，见 [docs/robot-integration.md](robot-integration.md)）。若发现 3000 通、8554 不通，先找运维确认 `8554/TCP` 是否放行。

---

## 6. 排障速查

| 现象 | 原因与处理 |
|---|---|
| 轮询请求抛 `CLEARTEXT communication not permitted` | 未配置明文流量放行，见 §1.3 |
| 轮询返回 `503 hub_unreachable` | 服务器 WS 中枢进程未启动（服务器侧问题，找运维），不是客户端问题 |
| 所有接口 `timeout` / 连接被拒 | 服务器挂了 / 安全组未放行 3000 |
| `data: null` 一直不出现数据 | 机器人未上报（机器狗没上线），查 `GET /api/status` 的 `robotOnline` |
| RTSP 连不上 / 播放几秒就断 | 先看 `GET /api/stream` 的 `state`：`down` 机器人没推流；`restarting` 正在切换源；均为服务器/机器人侧状态，客户端显示等待即可 |
| `state: up` 但画面黑屏 / 花屏 | 编码不符：必须是 H.264 baseline/main、无 B 帧；或 UDP 丢包 → 开 `setForceUseRtpTcp(true)` |
| RTSP 反复以 3 秒间隔重连 | 属正常重试逻辑；持续如此说明机器人端确实没在推流 |
| 中文乱码 | 响应为 UTF-8 JSON（`application/json; charset=utf-8`），用 `resp.body.string()` 正常解析即可 |

---

## 7. 后续规划：告警推送（待排期，尚未实现）

> **状态：本文档仅记录待办与方案，服务器与安卓端均未实现。** 当前获取告警的唯一方式是 §3.2 的 3 秒轮询。

### 7.1 现状：全链路没有推送

- 豆包智能体分析完成后，把结果原子写入服务器的 `doubaominiv2/results/latest.json`（[doubaominiv2/agent.py](../doubaominiv2/agent.py)）；
- **网页看板报警页也是每 3 秒轮询** `/api/alarm/latest`（[components/alarm/AlarmPage.tsx](../components/alarm/AlarmPage.tsx)）——即连网页端都还没有推送；
- WS 中枢 `/ws/dashboard` 的推送消息类型只有 `welcome / snapshot / robotStatus / commandEvent / log / stream`（[types/index.ts](../types/index.ts)），**没有 alarm**——所以安卓端即便连上 WS，也收不到告警事件。

结论：要做推送，必须先给服务器加一条「告警产出 → 广播」的通道，再决定安卓端怎么接。

### 7.2 三条可选路径

| 路径 | 时效 | App 被完全关闭时 | 服务器改动 | 安卓端改动 |
|---|---|---|---|---|
| **A. 服务器告警广播 + App 长连接** | < 1 秒 | ❌ 收不到 | 小（见 7.3） | 一个长连接 + 本地通知 |
| **B. 第三方推送 SDK（华为/小米/极光…）** | 秒级 | ✅ 能收到 | 中（设备注册接口 + 调推送 API） | 集成 SDK + 上报设备标识 |
| **C. 维持轮询 + 本地通知** | 秒级（前台服务）～ 最短 15 分钟（WorkManager） | 部分机型可以 | 零 | 前台服务 / WorkManager |

**选型分水岭**：手机在兜里、App 完全没打开时也必须收到通知 → 只能选 B（国内 FCM 不可用，须用厂商通道或极光/个推聚合）；操作员常开 App 看画面 → 选 A 最划算。

### 7.3 路径 A 的落地点（推荐先做）

服务器侧 3 处小改，改完**网页报警页也会一并受益**（从 3 秒轮询变实时推送）：

1. 中枢新增内部端点 `POST /internal/alarm`（沿用现有 `x-internal-secret` 校验与内部端点模式，见 [server/ws-server.ts](../server/ws-server.ts)），把告警结果 `emit` 到 `hubEvents`；
2. [types/index.ts](../types/index.ts) 的 DashboardMsg 联合类型新增 `AlarmMsg { type: "alarm"; result: AlarmResult }`，中枢 `hubEvents.on("alarm", …)` → `broadcastDashboard(...)`（新增消息类型向后兼容，老客户端忽略即可）；
3. 产出侧接入：豆包服务写完 `latest.json` 后调用该端点（[doubaominiv2/agent.py](../doubaominiv2/agent.py) 写文件处，约 102–108 行）。

安卓侧：

- 连 `ws://47.115.210.5:3001/ws/dashboard`，**必须手动带 `Origin: http://47.115.210.5:3000` 头**（OkHttp `addHeader("Origin", …)`；该值已在生产 `WS_ALLOWED_ORIGINS` 白名单内，**无需服务器配置改动**），不带则 403；
- 收到 `type == "alarm"` 后发本地通知（NotificationChannel + 声音/震动）；告警截图用 `/api/alarm/image?name=<result.image>` 拉取；
- 稳定性：App 退到后台后系统可能限制长连接（Doze / 各 ROM 后台策略），要稳定需前台服务常驻；断线需重连（可用服务端 `welcome` 作为连接成功信号）。

> 备选实现：新增 SSE 端点（`GET /api/alarm/stream`，Next.js route handler）绕开 WS 的 Origin 校验逻辑，安卓用 OkHttp 消费 SSE。服务器改动比上面略大，但安卓侧不用带 `Origin` 头。

### 7.4 路径 B 的前置条件

- 注册推送服务（极光 / 个推聚合，或分别接入华为 HMS、小米、OPPO、vivo 厂商通道）；
- 安卓端集成 SDK 并上报设备标识（token/regId）；
- **服务器需新增**：设备注册与存储接口 + 告警产出时调用推送服务 HTTP API；
- 厂商通道通常要求 App 上架对应应用市场、配置包名与签名，整体周期最长。

### 7.5 过渡建议（A/B 落地前）

若希望 App 退到后台仍能提醒：安卓侧先用**前台服务 + 3 秒轮询 `/api/alarm/latest`**（记录上次告警的 `image` / `analyzed_at`，变化即弹通知），即可拿到秒级提醒，零服务器改动。

---

## 附录：可选 —— BOX 端标注画面（RTSP）

如果安卓端要展示**画了识别框的版本**（YOLO 推理已迁移至机器狗上的 BOX 开发板，服务器不再识别）：

```
rtsp://47.115.210.5:8554/robot/annotated    # BOX 端画好标注框+帧时间水印的 RTSP 流
```

- 播放方式与 §1 完全一致（Media3 ExoPlayer + `RtspMediaSource.Factory().setForceUseRtpTcp(true)`），无需任何额外库
- 标注框与置信度由 BOX 画在帧上，画面天然同步；帧时间水印为 `HH:mm:ss.SSS`（BOX 时钟）
- 若同时需要检测数据（每帧的坐标/置信度），轮询 `GET http://47.115.210.5:3000/api/detection`（返回最新一条 `{data:{timestamp,width,height,max_conf,boxes:[{cls,label,conf,x1,y1,x2,y2}]}, receivedAt}`；`timestamp` 与画面水印一一对应）
- 路径名可由 `GET /api/stream` 之外的环境变量配置（默认 `robot/annotated`），详见 [docs/box-detection-protocol.md](box-detection-protocol.md)

多数场景下「原始 RTSP 画面 + 轮询告警结果（文字 + `/api/alarm/image` 截图）」的组合体验更好，推荐优先用这个组合。
