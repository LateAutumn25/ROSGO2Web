# BOX 端检测对接文档（标注流推流 + 检测元数据 + 告警抓帧）

> 适用读者：机器狗上 **BOX 开发板**的软件开发者。
> BOX 板承担 YOLO 推理（服务端已关闭识别），负责三条上行链路：
> **① 标注视频 RTSP 推流** → **② 每帧检测元数据 HTTP 上报** → **③ 置信度超阈值时告警抓帧上传**。
> 三条链路的帧时间戳同源（同一帧的 BOX 时钟毫秒值），服务器与报警页据此把「置信度信息」与「视频画面」对齐（同步方案见 §5）。
>
> 配套文档：[docs/video-protocols.md](video-protocols.md)（RTSP/WHEP 协议细节）、[docs/robot-integration.md](robot-integration.md)（机器狗控制/遥测对接）、[public/openapi.json](../public/openapi.json)（OpenAPI 契约）。
> BOX 端推理→画框→编码的参考实现见 [yolo/yolo_service.py](../yolo/yolo_service.py)（服务端已停用，仅作模板）。

## 0. 服务器信息与总览

| 项 | 值 |
|---|---|
| 服务器公网 IP | `47.115.210.5`（阿里云） |
| RTSP 推流目标 | `rtsp://47.115.210.5:8554/robot/annotated`（MediaMTX，无鉴权） |
| 检测元数据上报 | `POST http://47.115.210.5:3000/api/detection`（JSON） |
| 告警抓帧上传 | `POST http://47.115.210.5:3000/api/alarm/snapshot`（原始 JPEG） |

```
BOX 开发板                         服务器 47.115.210.5
  ┌──────────────┐  ① RTSP 推流(H.264, 已画框+水印)      ┌──────────────┐
  │ 相机拉流      │ ────────────────────────────────►  MediaMTX      │──WHEP──► 报警页左窗口
  │ YOLO 推理画框 │  ② POST /api/detection(每帧 JSON)   │ robot/annotated│
  │              │ ────────────────────────────────►  Next.js→WS中枢 │──WS───► 报警页 HUD
  └──────────────┘  ③ POST /api/alarm/snapshot(JPEG)   │              │
        ▲                                              │ yolo/image/  │──轮询─► 豆包智能体
        └── 置信度>阈值时抓帧（与①②同帧）                  └──────────────┘
```

## 1. ① 标注视频 RTSP 推流

**目标地址**：`rtsp://<服务器IP>:8554/robot/annotated`（路径名可经 `GET /api/stream` 之外单独配置，默认即 `robot/annotated`，与服务器 `.env.local` 的 `ANNOTATED_STREAM_PATH` 一致）。

- 由 BOX **主动推流**（MediaMTX 该路径为 `source: publisher`），无读者时也保持推流，浏览器打开报警页即可立即出画面
- **编码要求（硬性）**：H.264 **Baseline/Main、无 B 帧**，建议 **720p30**（MediaMTX 不转码，编码不符浏览器黑屏/花屏）
- **传输**：建议 RTSP over TCP（跨公网 UDP 易被 NAT/防火墙丢包），如 ffmpeg 加 `-rtsp_transport tcp`
- **画面内容**：BOX 推理后把标注框与置信度画在帧上，并**烧录帧时间水印**（`HH:mm:ss.SSS`，即元数据的 `timestamp`）——这是「置信度与画面同步」的视觉锚点，报警页 HUD 显示的帧时间与水印一一对应

**ffmpeg 推流示例**（自测用）：

```bash
ffmpeg -re -i test.mp4 -c:v libx264 -profile:v baseline -tune zerolatency \
  -g 60 -f rtsp -rtsp_transport tcp rtsp://47.115.210.5:8554/robot/annotated
```

**opencv 推流要点**（BOX 端常用）：`cv2.VideoWriter(rtsp_url, cv2.VideoWriter_fourcc(*"H264"), fps, (w, h))` 或 cv2 编码裸流后走 ffmpeg 子进程推（后者更稳，参考 [yolo_service.py](../yolo/yolo_service.py) 的编码部分）。

## 2. ② 检测元数据上报：POST /api/detection

**每帧**（或跳帧，如 10Hz）POST 一次，body 为 JSON：

```jsonc
{
  "timestamp": 1757000000123,      // 可选：BOX 时钟 ms，= 该帧推理时刻 = 帧上水印；缺省服务器补打 receivedAt（无法算延迟）
  "width": 1280,                   // 必填：画面宽（像素，1-16384）
  "height": 720,                   // 必填：画面高（像素，1-16384）
  "max_conf": 0.87,                // 必填：本帧最大置信度 0-1
  "boxes": [                       // 必填：检测框数组（最多 100 个，无目标为空数组 []）
    {
      "cls": 0,                    // 类别编号（整数 0-9999）
      "label": "person",           // 可选：类别名（最长 64 字符）
      "conf": 0.87,                // 置信度 0-1
      "x1": 100, "y1": 80,         // 左上角（像素坐标，基于 width×height 画面）
      "x2": 400, "y2": 600         // 右下角（必须 x1<x2 且 y1<y2，且不超出分辨率）
    }
  ]
}
```

**响应与校验**：

| 情况 | 响应 |
|---|---|
| 成功 | `200 {"ok":true,"receivedAt":1757000001234,"robotOnline":true}`（`receivedAt` 为服务器时钟 ms） |
| JSON 非法 / 字段越界 | `400 {"error":"invalid_detection_data","details":["...中文原因..."]}` |
| WS 中枢未启动 | `503 {"error":"hub_unreachable",...}` |

服务器收到后经 WS 中枢以 ≤10Hz 节流广播给报警页（HUD 实时显示：帧时间 / 服务器收到 / 传输延迟 / 置信度 / 框数），并保留最新一条供 `GET /api/detection` 轮询。**发送频率建议 5–10Hz**（超出的帧会被节流合并，但保留最新值）。

## 3. ③ 告警抓帧上传：POST /api/alarm/snapshot

当 `max_conf` 持续超过阈值（如 0.6）时，每隔约 **10 秒**把**该时刻的标注帧**（与①②同帧，JPEG 编码）上传：

```bash
curl -X POST http://47.115.210.5:3000/api/alarm/snapshot \
  -H "Content-Type: image/jpeg" --data-binary @frame.jpg
# → {"ok":true,"image":"20260912_143022.jpg"}
```

| 要求 | 说明 |
|---|---|
| Content-Type | 必须是 `image/jpeg`（原始 JPEG 字节，非 base64/JSON） |
| 大小 | ≤ 2MB |
| 命名 | 服务器按服务器时钟命名 `YYYYMMDD_HHMMSS.jpg`（同秒自动加后缀），并原子更新 `latest.jpg` |
| 消费方 | 豆包智能体轮询 `yolo/image/` 目录做多模态分析 → 告警 JSON → 报警页右窗口与智能体页 |

| 错误 | 响应 |
|---|---|
| Content-Type 不对 | `415 unsupported_media_type` |
| 超过 2MB | `413 body_too_large` |
| 非 JPEG（魔数不符） | `400 invalid_jpeg` |

> 安全说明：以上三个接口（含 `POST /api/detection`、`/api/alarm/snapshot`）目前**无鉴权**，与 `POST /api/sensors` 同级信任，依赖服务器防火墙只放行可信来源；后续可加 BOX token（见服务器 `.env.local`）。

## 4. 检测端在线判定

报警页状态条「检测端在线」要求**同时满足**：

1. WS 中枢可达（浏览器到服务器）；
2. 最近一条检测元数据的 `receivedAt` 距今 **< 3 秒**。

任一不满足显示「检测端离线/未上报」或「与中枢断开」。因此即使无目标（`boxes: []`）也要**持续上报空帧元数据**（心跳），否则页面会判离线。

## 5. 同步方案（置信度 ↔ 画面，关键约定）

1. **同源同帧**：BOX 在捕获帧的时刻记下 `T_box = 毫秒时间戳`；该帧经推理画框后，把 `T_box` ①烧录在推流帧上、②填进 `/api/detection` 的 `timestamp`、③（触发抓帧时）以 JPEG 原样上传 —— 三条链路的 `T_box` 完全一致
2. **时序**：先编码推流帧，紧接着 POST 元数据（同帧数据几乎同时发出）
3. **对时**：BOX 端建议 **NTP 对时**（与服务器时钟一致后，服务器计算 `传输延迟 = receivedAt - T_box` 才准确；报警页 HUD 会实时显示该延迟，负值会提示「时钟未同步」）
4. **视觉锚点**：报警页 HUD 显示「帧时间 = T_box」，与画面上烧录的水印一一对应，操作员凭此肉眼确认同步；即使 HTTP 元数据比视频画面早到 ~0.3-1s（属正常），画面上的框/置信度本来就是帧内画的，视觉上永远同步

## 6. BOX 端参考实现骨架（Python）

```python
# 基于 yolo/yolo_service.py 改造：拉流 → 推理画框 → 推 RTSP + 上报元数据 + 抓帧上传
import time, json, requests, cv2
from ultralytics import YOLO

SERVER = "http://47.115.210.5:3000"
RTSP_OUT = "rtsp://47.115.210.5:8554/robot/annotated"
CONF_THRESHOLD, SNAP_INTERVAL = 0.6, 10.0

model = YOLO("best.pt")
cap = cv2.VideoCapture("rtsp://机器人相机地址")
writer = cv2.VideoWriter(RTSP_OUT, cv2.VideoWriter_fourcc(*"H264"), 30.0, (1280, 720))
last_snap = 0.0

while True:
    ok, frame = cap.read()
    if not ok:
        time.sleep(1); continue
    results = model(frame, conf=CONF_THRESHOLD, verbose=False)
    t_box = int(time.time() * 1000)  # 帧时间戳（三条链路同源）
    annotated = results[0].plot()
    cv2.putText(annotated, time.strftime("%H:%M:%S.") + f"{t_box % 1000:03d}",
                (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2)  # 烧录水印
    writer.write(annotated)

    boxes = results[0].boxes
    payload = {
        "timestamp": t_box,
        "width": annotated.shape[1], "height": annotated.shape[0],
        "max_conf": float(max(boxes.conf)) if boxes is not None and len(boxes) else 0.0,
        "boxes": [{"cls": int(b.cls[0]), "conf": float(b.conf[0]),
                   "x1": float(b.xyxy[0][0]), "y1": float(b.xyxy[0][1]),
                   "x2": float(b.xyxy[0][2]), "y2": float(b.xyxy[0][3])}
                  for b in boxes] if boxes is not None else [],
    }
    requests.post(f"{SERVER}/api/detection", json=payload, timeout=3)  # 失败静默，下帧重试

    if payload["max_conf"] > CONF_THRESHOLD and time.time() - last_snap >= SNAP_INTERVAL:
        ok2, jpg = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 80])
        if ok2:
            requests.post(f"{SERVER}/api/alarm/snapshot", data=jpg.tobytes(),
                          headers={"Content-Type": "image/jpeg"}, timeout=10)
            last_snap = time.time()
```

> 说明：骨架仅为流程示意（单线程内先写帧再 POST，同帧数据自然相邻发出）。生产实现建议把推流/上报/抓帧拆线程并各加缓冲，避免网络抖动阻塞推理；RTSP 推流不稳时可改用 ffmpeg 子进程。

## 7. 排障速查

| 现象 | 原因与处理 |
|---|---|
| 报警页一直「等待检测端推流」 | BOX 未推流或推流地址/路径不对；`GET /api/stream` 看服务器 MediaMTX 状态；确认编码 H.264 无 B 帧（可先 `ffplay rtsp://47.115.210.5:8554/robot/annotated` 验证） |
| 有画面但状态条「检测端离线」 | `/api/detection` 没上报或停更超过 3s；检查 BOX 上报线程、网络到 3000 端口是否放行 |
| HUD 显示「时钟未同步」 | `timestamp` 未上报或 BOX 时钟比服务器慢；BOX 端 NTP 对时 |
| 抓帧一直不出现 / 豆包无结果 | `/api/alarm/snapshot` 返回非 200（Content-Type/大小/JPEG 魔数）；豆包服务是否运行（`pm2 logs rosgo2-doubao`） |
| 画面黑屏/花屏 | H.264 编码不符（含 B 帧/profile 过高）；降低为 baseline/main、GOP 60、720p30 |
