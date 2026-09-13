# 视频协议专用文档（RTC / RTSP）

> 适用读者：机器人端集成工程师、Android/浏览器客户端开发者。
> 本文档描述 ROSGO2Web 视频链路的两个底层协议（**RTSP** 与 **WebRTC/RTC**），以及管理它们的 **MediaMTX Control API** 和本项目的**应用层 REST 接口**。
> 控制指令与遥测协议见 [README](../README.md)「机器人端对接文档」与 [public/openapi.json](../public/openapi.json)。

## 0. 架构与协议分工

视频桥接由外部二进制 **MediaMTX** 完成（[下载](https://github.com/bluenviron/mediamtx/releases)，用项目内 [mediamtx.yml](../mediamtx.yml) 启动：`mediamtx.exe mediamtx.yml`）。**MediaMTX 不做转码**，RTSP 与 WebRTC 共享同一路径（如 `robot/cam`），客户端按需任选协议拉流。

```
Go2 机器人 ──RTSP/UDP 组播──► MediaMTX ──RTSP──► RTSP 客户端（VLC / Android ExoPlayer…）
                                 └──WebRTC(WHEP)──► 浏览器 / App（libwebrtc）
   BOX 检测端 ──RTSP 推流(标注帧)──► MediaMTX robot/annotated ──WHEP──► 报警页左窗口
   浏览器摄像头 ──WebRTC(WHIP)──► MediaMTX（local/test 测试通道）
```

| 协议 | 端口 | 方向 | 典型用途 |
|---|---|---|---|
| RTSP | `:8554` TCP | 推/拉 | 机器人推流；延迟不敏感的客户端拉流 |
| WebRTC 信令（WHEP/WHIP，HTTP） | `:8889` TCP | 双向 | 低延迟拉流/推流的 SDP 交换 |
| WebRTC 媒体（ICE，RTP 复用） | `:8189` UDP | 双向 | 实际音视频数据 |
| MediaMTX Control API | `:9997` TCP（仅 127.0.0.1） | 管理 | 动态增改 RTSP 源（由 Web 服务调用） |

> **视频编码约束（重要）**：MediaMTX 不转码，视频必须为 **H.264 Baseline/Main、无 B 帧**，建议 **720p30**（Go2 相机默认满足）。Go2 原生流为 UDP 组播（`230.1.1.1:1720`），接入方式见 [README](../README.md) 第 ③ 节。

---

## 1. RTSP 协议

### 1.1 上游推流（机器人 → MediaMTX）

MediaMTX 的路径配置了 RTSP 源，`sourceOnDemand: yes` 表示**按需拉流**——平时不建立连接，有读者（RTSP 拉流或 WHEP 会话）出现时才去拉源。

```yaml
# mediamtx.yml
paths:
  robot/cam:
    source: rtsp://192.168.123.161:8554/cam   # 机器人/上游的 RTSP 地址
    sourceOnDemand: yes
    # 也可直接代理 Go2 组播流:  source: udp://230.1.1.1:1720
```

即：机器人端只需有**任何一个 RTSP 服务器**（Go2 相机、ffmpeg 转推、GStreamer 均可）即可，MediaMTX 作为客户端去拉；无需机器人主动向本项目推送。

另有 **BOX 检测端标注流**通道（报警页专用）：路径 `robot/annotated` 配置为 `source: publisher`（[mediamtx.yml](../mediamtx.yml)），由机器狗上的 **BOX 开发板主动推流**（H.264 无 B 帧，画面已画好标注框与帧时间水印），浏览器报警页经 WHEP 播放。BOX 端完整契约（推流要求、检测元数据、抓帧上传、同步约定）见 [docs/box-detection-protocol.md](box-detection-protocol.md)。

### 1.2 客户端拉流（MediaMTX → 客户端）

```
rtsp://<主机IP>:8554/robot/cam
```

任何 RTSP 客户端均可直接播放，与 Web 端 WHEP 拉流互不干扰：

| 客户端 | 示例 |
|---|---|
| 命令行 | `ffplay rtsp://192.168.31.64:8554/robot/cam` |
| VLC | 打开网络串流，输入上述 URL |
| Android（推荐） | Media3 ExoPlayer：`player.setMediaItem(MediaItem.fromUri("rtsp://<IP>:8554/robot/cam"))`（依赖 `androidx.media3:media3-exoplayer-rtsp`） |

MediaMTX 的 RTSP 服务支持标准 RTSP 1.0（含 TCP interleaved），延迟约 0.5–1s。

---

## 2. WebRTC（RTC）协议 —— WHEP / WHIP

信令是纯 HTTP（`POST`/`PATCH`/`DELETE` + SDP 文本），**无需 WebSocket**，实现门槛低。本项目浏览器端参考实现见 [lib/webrtcSignaling.ts](../lib/webrtcSignaling.ts)。

### 2.1 WHEP 拉流（订阅播放，`robot/cam`）

**① 发送 SDP Offer（创建会话）**

```
POST http://<主机IP>:8889/robot/cam/whep
Content-Type: application/sdp

v=0
o=- 46117317 2 IN IP4 127.0.0.1
s=-
...（客户端 RTCPeerConnection.createOffer() 生成的完整 SDP）
```

成功响应：

```
HTTP/1.1 201 Created
Content-Type: application/sdp
Location: http://<主机IP>:8889/robot/cam/whep/9e1a...   ← 会话地址
ETag: "9e1a..."                                        ← 会话标识

v=0
o=- 0 0 IN IP4 127.0.0.1
...（服务器生成的 SDP answer，客户端 setRemoteDescription 使用）
```

- `Location` 可能是相对路径，客户端须**基于请求 URL 解析为绝对地址**（本项目 `new URL(location, requestUrl)`）
- `ETag` 缺失时按 `"*"` 处理

**② Trickle ICE（逐个发送本地候选者）**

对每个 `pc.onicecandidate` 产生的候选者：

```
PATCH <Location>
Content-Type: application/trickle-ice-sdpfrag
If-Match: <ETag>

a=candidate:1 1 UDP 2130706431 192.168.31.64 54321 typ host
```

成功返回 `204 No Content`。**单个候选者失败可忽略**（其他候选者仍可连通），但必须等 ICE 全部收集完再停止发送。

**③ 结束会话**

```
DELETE <Location>
```

返回 `200`/`204`。断线重连时先 DELETE 旧会话（尽力而为）再重新走 ①。

**④ 媒体建立**：协商完成后，RTP/RTCP 复用经 **UDP :8189** 传输（`webrtcEncryption: no`，无 DTLS/SRTP）。

### 2.2 WHIP 推流（发布，`local/test` 测试通道）

与 WHEP 信令完全相同，仅 URL 与方向不同：客户端作为发布者 POST offer，服务器返回 answer：

```
POST http://<主机IP>:8889/local/test/whip      ← 路径 source: publisher
Content-Type: application/sdp
（offer）
→ 201 + answer + Location + ETag
→ PATCH Location 发送候选者 / DELETE 结束
```

本项目「本地摄像头测试」即走此链路（[hooks/useWhipPublisher.ts](../hooks/useWhipPublisher.ts)）。

### 2.3 状态码速查

| 状态码 | 含义 | 处理 |
|---|---|---|
| `201` | 会话创建成功，响应体为 SDP answer | 继续 trickle ICE |
| `204` | trickle ICE 候选者已接收 | — |
| `400` | SDP/参数非法（如编码不支持） | 检查 offer 的 H264 profile |
| `404` | 路径不存在，**或源未就绪**（sourceOnDemand 正在拉流，源地址不可达） | 等待源就绪后重试，属**等待态而非致命错误** |
| `401` | 路径配置了发布鉴权（本项目默认无） | — |

---

## 3. MediaMTX Control API（`:9997`）

仅监听 **127.0.0.1**、无鉴权，供本项目 WS 中枢动态管理路径（封装见 [server/mediamtx.ts](../server/mediamtx.ts)）。**通过 API 的修改不持久化，MediaMTX 重启后以 mediamtx.yml 为准。**

> 路径名含 `/` 时必须 URL 编码：`robot/cam` → `robot%2Fcam`。

| 方法 | 端点 | 用途 | 关键请求体 |
|---|---|---|---|
| `GET` | `/v3/paths/list` | 查询所有路径运行时状态 | —（响应 `items[].name/ready`） |
| `GET` | `/v3/config/paths/get/{name}` | 查询路径配置 | —（不存在返回 404） |
| `POST` | `/v3/config/paths/add/{name}` | 新建路径 | `{ "name": "robot/cam", "source": "rtsp://…", "sourceOnDemand": true }` |
| `PATCH` | `/v3/config/paths/patch/{name}` | 更新路径配置 | `{ "source": "rtsp://…", "sourceOnDemand": true }`（拉流）或 `{ "source": "publisher", "sourceOnDemand": false }`（切回推流） |
| `DELETE` | `/v3/config/paths/delete/{name}` | 删除路径 | — |

本项目封装（[server/mediamtx.ts](../server/mediamtx.ts)）的逻辑：`GET get` 存在 → `PATCH patch`；404 → `POST add`。`ensurePath()` 用于拉流（source=rtsp 地址），`restorePublisher()` 用于切回推流（source=`publisher`）。

---

## 4. 应用层 REST 接口（Next.js `:3000`）

对上层客户端，**推荐不直接打 8889/9997**，而走以下两个接口获取地址与切换信号源（完整 OpenAPI 契约见 [public/openapi.json](../public/openapi.json)）。

### 4.1 `GET /api/stream` —— 获取流信息

```jsonc
{
  "path": "robot/cam",                    // MediaMTX 路径名
  "mode": "pull",                         // publish 推流（机器人主动推）| pull 拉流（服务器拉上游）
  "sourceUrl": "rtsp://192.168.123.161:8554/cam",  // pull=当前 RTSP 源；publish=上次拉流地址记忆（预填用）
  "state": "up",                          // up 在线 | down 无源 | restarting 切换中 | unknown
  "checkedAt": 1757000000000,             // 最近一次状态检查时间戳（ms）
  "whepUrl": "http://<主机IP>:8889/robot/cam/whep",  // ← 客户端拉流用这个
  "whipUrl": "http://<主机IP>:8889/local/test/whip"  // ← 发布测试用这个
}
```

客户端拿到 `whepUrl` 后按第 2.1 节流程拉流；RTSP 直拉客户端则拼接 `rtsp://<主机IP>:8554/<path>`。

### 4.2 `POST /api/stream/source` —— 切换推流/拉流模式

```jsonc
// 切拉流：服务器按需从上游 RTSP 拉流
{ "mode": "pull", "sourceUrl": "rtsp://192.168.123.161:8554/cam", "path": "robot/cam" }  // path 可选
// 切回推流：恢复 source: publisher（与 mediamtx.yml 一致），等机器人推流
{ "mode": "publish" }
// 兼容旧调用：只传 sourceUrl 等价于 mode: "pull"
{ "sourceUrl": "rtsp://192.168.123.161:8554/cam" }
// 成功（200）：同 StreamInfo（含 mode）；切换期间播放器短暂断开（state: restarting）
```

| 错误 | 状态码 | 含义 |
|---|---|---|
| `bad_json` | 400 | 请求体不是合法 JSON |
| `invalid_mode` | 400 | mode 必须是 `publish` 或 `pull` |
| `invalid_source` | 400 | 拉流时必须以 `rtsp://` 开头且长度 ≤ 500 |
| `hub_unreachable` | 503 | WS 中枢未启动 |
| （MediaMTX 调用失败） | 502 | 见响应 `message` |

### 4.3 BOX 检测端数据接口（报警链路）

服务端 YOLO 识别已关闭，由 BOX 端在推流 `robot/annotated` 的同时上报数据（完整契约见 [docs/box-detection-protocol.md](box-detection-protocol.md)）：

| 接口 | 方法 | 用途 |
|---|---|---|
| `/api/detection` | POST | 每帧检测元数据：`{timestamp?, width, height, max_conf, boxes:[{cls, label?, conf, x1,y1,x2,y2}]}`（zod 校验，中枢 WS 广播给报警页 HUD；GET 返回最新一条） |
| `/api/alarm/snapshot` | POST | 置信度超阈值时上传标注帧 JPEG（body 原始 JPEG ≤2MB，Content-Type: image/jpeg），服务器存 `yolo/image/` 供豆包分析 |

两条链路的帧时间戳（`timestamp`）与推流帧上烧录的水印同源，报警页据此把置信度信息与画面一一对应（同步方案见 box-detection-protocol.md §5）。

---

## 5. 全链路时序（浏览器/App WHEP 拉流）

```
上游RTSP源        MediaMTX                 浏览器/App
   │  RTSP 可用      │                          │
   │◄───────────────│◄── ① POST /robot/cam/whep（SDP offer）
   │                │── 201 answer + Location + ETag ──►│
   │                │◄── ② PATCH Location ×N（trickle ICE 候选者）
   │                │── 204 ────────────────────────►│
   │◄── RTSP SETUP/PLAY（sourceOnDemand 此时才拉源）    │
   │── RTP H264 ───►│── RTP via UDP:8189 ───────────►│  画面出现
   │                │◄── ③ DELETE Location（结束会话）
```

---

## 6. Android 客户端对接要点

**RTSP 方案（起步推荐）**：Media3 ExoPlayer，一行 URL（见 1.2），无需任何信令实现。

**WHEP 方案（低延迟）**：libwebrtc（`org.webrtc:google-webrtc`）+ OkHttp，按第 2.1 节实现三步信令：

1. `POST whepUrl`（`Content-Type: application/sdp`，body 为 `pc.createOffer()` 的 SDP）→ 201 响应体 `pc.setRemoteDescription(answer)`，记下 `Location`/`ETag`
2. `pc.onIceCandidate` 中逐个 `PATCH Location`（`application/trickle-ice-sdpfrag` + `If-Match`）
3. 结束/重连前 `DELETE Location`

然后 `SurfaceViewRenderer` + `pc.addTrack(videoTrack)` 渲染。

> ⚠️ 跨设备访问时，若看板返回的 `whepUrl` 是 `http://localhost:8889/...`，请把中枢环境变量设为局域网地址：`.env.local` 中 `WHEP_BASE=http://<本机IP>:8889`，并重启。

**获取流信息（推荐 HTTP 轮询，不碰 WS）**：原生客户端每 2~5 秒轮询一次即可，这些 GET 接口无鉴权、无 Origin 校验：

| 接口 | 用途 |
|---|---|
| `GET /api/stream` | 流状态 / 模式 / `whepUrl`（第 4.1 节），拿到后按 WHEP 三步拉流或直接 RTSP 播放 |
| `GET /api/status` | 机器人在线 / 心跳时间 / 服务器时间 |
| `GET /api/sensors` | 最新传感器快照（遥测显示用） |
| `GET /api/alarm/latest` | 最新告警（本接口就是为 3 秒轮询设计的） |

需要低延迟实时推送（命令事件等）才用 WS 中枢 `ws://<主机IP>:3001/ws/dashboard`：中枢对 `/ws/dashboard` 有 Origin 校验，原生 WS 客户端（OkHttp 等）不发送 `Origin` 头会收到 **403**，必须手动带上 `Origin: http://<主机IP>:3000` 头（值须在 `WS_ALLOWED_ORIGINS` 白名单内）。

---

## 7. 排障速查

| 现象 | 原因与处理 |
|---|---|
| WHEP 返回 404 | 路径不存在或源未就绪（sourceOnDemand 拉流中）；确认上游 RTSP 可被 MediaMTX 访问，稍后重试 |
| 看板一直「等待视频流」 | 上游 H264 含 B 帧/profile 不符 → 不转码无法桥接；改为 baseline/main 无 B 帧 |
| 报警页一直「等待检测端推流」 | BOX 端未推流到 `robot/annotated`（先 `ffplay rtsp://主机:8554/robot/annotated` 验证），或编码不符（同上）；画面正常但「检测端离线」则是 `/api/detection` 停更超 3 秒 |
| 信令成功但无画面 | ICE 不通：放行 `8189/UDP` 防火墙；客户端与主机不在同一网段时需 STUN/TURN（MediaMTX 支持配置 `webrtcICEServers2`） |
| 修改 RTSP 源不生效/重启失效 | Control API 修改不持久化，改 [mediamtx.yml](../mediamtx.yml) 后重启 MediaMTX。MediaMTX 单独重启后实际配置回落为推流（publisher），此时看板点一次「推流模式」即可幂等恢复同步 |
| 客户端拿不到流信息 | `GET /api/stream` 503 → WS 中枢未启动；`bun dev` 双进程是否都在跑 |
| 端口占用 | 8554/8889/9997 被其他程序占用（`netstat -ano | findstr 8889`） |

## 8. 生产环境注意

- **收敛来源**：`webrtcAllowOrigins: ['*']` 仅限开发；生产改为具体页面/App 来源（如 `http://192.168.31.64:3000`）
- **加密**：当前 `webrtcEncryption: no`（同局域网明文）；公网场景建议开启并配置 ICE 服务器/TURN
- **Control API**：仅 127.0.0.1，勿暴露到公网
- **防火墙**：对外服务需放行 `8554/TCP`、`8889/TCP`、`8189/UDP`
