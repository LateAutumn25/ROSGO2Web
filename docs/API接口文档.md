# ROSGO2Web API 接口文档

> 生成日期：2026-12-22（按缺陷修复结果同步更新）  
> 代码基线：本仓库 Git `main` @ `cfa162c` + 本次修复  
> 审计对象：`public/openapi.json`（OpenAPI 3.1.0，Version 1.1.0）以及实际路由实现  
> 生成方式：逐文件核对 `app/api/**/route.ts`、`types/schemas.ts`、`lib/**`、`server/**`、`doubaominiv2/**`、`mediamtx.yml`，并执行构建与接口冒烟测试  
> 重要说明：本文的“已启用”指代码层面已经实现并注册为可用接口。检查时服务未启动；联调前需启动 Next.js、WebSocket 中枢及对应外部服务。  
> 鉴权说明：**按当前测试阶段的明确要求，REST 与 WebSocket 不启用用户/API 鉴权**（`ROBOT_WS_TOKEN` 为空）；`/internal/*` 仍使用 Next.js↔中枢的内部密钥。本文不将“可公开访问”描述为已修复的安全缺陷；正式部署前必须加网络限制或鉴权。  
> 接口范围：当前 `projects/` 下只有 ROSGO2Web 一个业务项目；外层 Nginx/PHP 目录是页面托管环境，未发现 JSON API；原 `projects/0` 及其 PHP 轮播接口已不在当前目录中。

---

## 目录

1. [结论摘要](#1-结论摘要)
2. [系统拓扑与运行环境](#2-系统拓扑与运行环境)
3. [通用协议约定](#3-通用协议约定)
4. [公共数据模型](#4-公共数据模型)
5. [REST API 明细](#5-rest-api-明细)
6. [WebSocket 协议](#6-websocket-协议)
7. [中枢内部 HTTP 接口](#7-中枢内部-http-接口)
8. [MediaMTX 视频接口](#8-mediamtx-视频接口)
9. [文档审计与修复状态](#9-文档审计与修复状态)
10. [运行状态、数据保存与一致性规则](#10-运行状态数据保存与一致性规则)
11. [调用示例](#11-调用示例)

---

## 1. 结论摘要

### 1.1 接口规模

| 类别 | 接口数量 | 说明 |
|---|---:|---|
| Next.js REST API | 24 个操作，分布在 15 个路由文件 | 监听 3000，本文逐项展开 |
| WebSocket 接口 | 2 个 | `/ws/robot`、`/ws/dashboard`，监听 3001 |
| 中枢内部 HTTP 接口 | 9 个 | `/internal/*`，由 Next.js API 代理调用 |
| MediaMTX 外部接口 | 按协议计 | RTSP、WHEP、WHIP、MediaMTX Control API |
| 当前已废弃的服务端 YOLO 接口 | 0 个 | 服务端 YOLO 已停用，`yolo/*.py` 只作参考模板 |

### 1.2 OpenAPI 覆盖情况（修复后）

**修复后，REST 的 15 个路由、24 个操作已全部声明在 `public/openapi.json`（OpenAPI 3.1.0，Version 1.1.0）中。**

本轮补齐：

- `POST /api/alarm/ingest`
- `GET` / `POST` / `PUT` / `DELETE /api/devices`
- `GET` / `POST` / `DELETE /api/maps`
- `GET` / `DELETE /api/datacenter`

同时修正了：`x-websocket-endpoints` 的看板消息列表和心跳/命令超时说明；状态计数字段语义；分页默认值；错误格式描述；检测框/时间戳/聊天图片字段约束；MediaMTX Control API 地址和只读范围等。详见[第 9 节](#9-现有-api-文档审计结果与修复状态)。

### 1.3 启用状态定义

- **已启用**：Next.js 路由已注册，服务启动后可访问。REST 路由没有功能开关。
- **已启用但调用受限**：接口存在，但没有启动对应外部服务、没有数据源，或当前没有仓库内调用方。
- **未启用**：路由或功能未实现，或者依赖的数据库环境尚未接入。
- **当前仓库内没有发现已停用但仍保留的 REST API 路由**。`/api/alarm/history` 当前没有页面调用，但仍是可用的外部接口；服务端 YOLO 的 HTTP/MJPEG 能力已经废弃，不属于当前 API。
- **当前测试阶段无用户鉴权**：这是本轮按需求保留的部署状态，不是开发遗漏；正式上线应启用鉴权或限制网络。

---

## 2. 系统拓扑与运行环境

### 2.1 端口与职责

| 组件 | 端口 | 类型 | 职责 |
|---|---:|---|---|
| Next.js Web 与 REST API | 3000 | HTTP | 网页页面、REST API、Swagger UI（`/docs`）、`/openapi.json` |
| WebSocket 中枢（Hub） | 3001 | HTTP + WebSocket | 机器狗命令订阅、看板推送、内部 `/internal/*` 接口 |
| MediaMTX RTSP | 8554 | RTSP | 机器狗、BOX 标注流的推流/拉流入口 |
| MediaMTX WebRTC | 8889 | HTTP | WHEP 拉流、WHIP 推流信令 |
| MediaMTX ICE | 8189 | UDP | WebRTC 媒体传输 |
| MediaMTX Control API | 9997 | HTTP | 路径配置与运行状态管理 |
| MySQL | 3306 | TCP | 当前未启用；MySQL80 服务已停止，Docker 未安装 |

当前仓库内视频配置：

```text
STREAM_PATH=robot/cam
ANNOTATED_STREAM_PATH=robot/annotated
WHEP_BASE=http://127.0.0.1:8889
MEDIAMTX_API=http://127.0.0.1:9997
RTSP_SOURCE_URL=rtsp://192.168.123.161:8554/cam
```

### 2.2 服务之间的调用关系

```text
浏览器 / 移动端
   ├─ HTTP  :3000  → Next.js 页面与 REST API
   ├─ WSS   :3001  → /ws/dashboard（Origin 校验）
   └─ WHEP  :8889  → MediaMTX 视频拉流

机器狗 / BOX / 模拟器
   ├─ HTTP  :3000  → /api/sensors、/api/detection、/api/alarm/snapshot
   ├─ WSS   :3001  → /ws/robot（订阅 command）
   └─ RTSP  :8554  → MediaMTX 推流（robot/cam、robot/annotated）

Next.js API :3000
   └─ HTTP  :3001/internal/*  → 中枢（除 /internal/health 外都要 x-internal-secret）
                              → MediaMTX :9997 管理视频路径

豆包 Python 智能体
   ├─ 读取 yolo/image/*.jpg
   ├─ 写入 doubaominiv2/results/latest.json、history.json
   └─ 可选 POST :3000/api/alarm/ingest → 中枢 → /ws/dashboard 广播告警
```

### 2.3 当前环境变量（截至本次检查，敏感值不展示）

| 变量 | 当前值 | 说明 |
|---|---|---|
| `WS_PORT` | `3001` | 中枢端口 |
| `WS_HOST` | `0.0.0.0` | 中枢监听所有网卡 |
| `ROBOT_WS_TOKEN` | 空 | 机器人连接不校验 `?token=` |
| `WS_ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000,http://localhost:8080,http://127.0.0.1:8080` | 看板 WS 的 Origin 白名单（含 Nginx 8080 代理来源） |
| `INTERNAL_SECRET` | 已设置 | Next.js 与中枢共享的鉴权密钥 |
| `NEXT_PUBLIC_WS_URL` | `ws://127.0.0.1:3001` | 浏览器端 WS 地址 |
| `WHEP_BASE` | `http://127.0.0.1:8889` | 中枢生成 WHEP/WHIP 地址的基础地址 |
| `MEDIAMTX_API` | `http://127.0.0.1:9997` | 中枢调用 MediaMTX 的地址 |
| `STREAM_PATH` | `robot/cam` | 机器狗主流路径 |
| `ANNOTATED_STREAM_PATH` | `robot/annotated` | BOX 标注流路径 |
| `RTSP_SOURCE_URL` | `rtsp://192.168.123.161:8554/cam` | 拉流模式来源的记录/预填值 |
| `MEDIAMTX_ICE_HOST` | 未设置 | 公网部署时需要配置 WebRTC 1:1 NAT 地址 |
| `MOCK_DOUBAO` | `0` | 不使用强制 mock |
| `DOUBAO_API_KEY` | 已设置 | 服务端已配置豆包 Key |

### 2.4 当前启用状态

| 能力 | 代码状态 | 当前运行状态 |
|---|---|---|
| REST API（24 个操作） | 已实现并注册 | 未启动；端口 3000 空闲 |
| WebSocket 中枢（2 个 WS、9 个内部 HTTP） | 已实现 | 未启动；端口 3001 空闲 |
| MediaMTX | 二进制文件和配置存在 | 未启动；8554/8889/9997 空闲 |
| 豆包 Python 智能体 | 代码与 `.env` 存在 | 需手工启动 |
| MySQL 数据库 | 方案与建表 SQL 已准备 | 未启用；MySQL80 停止、Docker 未安装 |
| 服务端 YOLO | 已停用，文件保留作参考 | 不启动，接口不存在 |

---

## 3. 通用协议约定

### 3.1 基地址

- REST：`http://localhost:3000`
- 局域网访问：`http://<服务器IP>:3000`
- 可选 Nginx 反向代理：`http://localhost:8080` → `127.0.0.1:3000`（本机需先启动 Next.js；代理只转发 HTTP，不再静态暴露源码）
- WebSocket：`ws://<服务器IP>:3001`
- 中枢内部 HTTP：`http://127.0.0.1:3001`
- Swagger UI：`http://localhost:3000/docs`
- OpenAPI 文件：`http://localhost:3000/openapi.json`

### 3.2 数据格式

- REST 请求和响应默认使用 `application/json; charset=utf-8`。
- 二进制上传使用 `image/jpeg`；图片响应也是 `image/jpeg`。
- 时间戳统一为 Unix 毫秒（epoch ms）；告警截图文件名、豆包分析时间使用服务器本地时间字符串。
- JSON 中未在 schema 声明的字段通常会被 Zod **剥离**，不会原样进入中枢；并非严格拒绝未知字段。
- 数组顺序：命令历史、设备列表、地图列表均为新 → 旧；告警历史 `history.json` 为新 → 旧；告警聊天消息为旧 → 新，最后一条必须是用户当前提问。

### 3.3 鉴权总表

| 接口范围 | 是否鉴权 | 具体规则 |
|---|---|---|
| `/api/*` REST | **否** | 当前测试阶段按需求不启用登录、Token、API Key 或角色校验，依赖网络边界 |
| `/ws/robot` | 可选 | 只有配置了 `ROBOT_WS_TOKEN` 时才要求 `?token=<值>`；当前为空，实际不鉴权 |
| `/ws/dashboard` | Origin 校验 | 必须带 `Origin`，且精确匹配 `WS_ALLOWED_ORIGINS`；当前允许 localhost/127.0.0.1 的 3000 与 8080 |
| `/internal/*` 除 `/internal/health` | 是 | 请求头 `x-internal-secret`，与 `INTERNAL_SECRET` 进行比较；不匹配返回 401 `invalid_secret` |
| `/internal/health` | 否 | 仅返回版本和运行时长 |
| MediaMTX API | 否 | 已绑定 `127.0.0.1:9997`，不再对局域网监听；本机内部调用仍无令牌 |
| MediaMTX RTSP/WebRTC | 否 | 当前 `mediamtx.yml` 未配置发布/读取鉴权；需依赖网络限制（见 Bug 报告 BUG-07） |

> 按当前测试阶段要求，所有控制、设备、地图、告警写入类 REST 接口都没有用户级鉴权。任何能访问 3000 端口的客户端都可以提交控制命令或修改数据；当前仅适合可信局域网，部署时应限制网络访问。

### 3.4 错误响应格式

实际代码中多数错误采用如下形式：

```json
{
  "error": "invalid_sensor_data",
  "message": "中文说明",
  "details": ["battery.percentage: 电量百分比必须在 0-100 之间"]
}
```

但 `message` 和 `details` 并不是每个错误都同时存在：

- 请求 JSON 非法：通常返回 `error` + `message`，如 `bad_json`、`invalid_json`。
- 字段校验失败：通常只返回 `error` + `details`，**没有 `message`**。
- 上游/中枢错误：通常返回 `error` + `message`。
- OpenAPI 中的 `ApiError.message` 为可选字段，与实现一致；`details` 是校验错误的可选字段。

`details` 的条目格式为：

```text
字段路径: 中文错误说明
```

例如 `battery.percentage: 电量百分比必须在 0-100 之间`；没有字段路径时使用 `(根)`。

### 3.5 HTTP 状态码约定

| 状态码 | 含义 |
|---:|---|
| 200 | 成功 |
| 201 | 创建成功（设备、地图） |
| 400 | JSON 非法、参数校验失败、缺少必要参数 |
| 401 | `x-internal-secret` 不正确（仅内部接口） |
| 403 | 看板 WebSocket Origin 不允许 |
| 404 | 资源、文件或中枢路径不存在 |
| 409 | 设备编号冲突，或机器人离线无法下发控制命令 |
| 413 | 请求体过大（告警抓帧 >2MB；内部 HTTP 请求 >1MB） |
| 415 | 告警抓帧的 Content-Type 不是 `image/jpeg` |
| 502 | MediaMTX 不可用、中枢拒绝接收，或豆包上游不可用 |
| 503 | WebSocket 中枢不可达 |
| 500 | 未捕获的服务端异常；大多数接口没有单独声明 |

### 3.6 请求上限与频率规则

| 项目 | 规则 |
|---|---|
| 告警截图上传 | 原始 JPEG 最大 2MB；Content-Type 必须为 `image/jpeg` |
| 中枢内部 HTTP | 请求体最大 1MB |
| 设备/地图图片 | data URL 最多 2,800,000 字符（约 2MB 原图） |
| 智能体聊天图片 | data URL 最多 8,400,000 字符（约 6MB 原图） |
| 传感器广播 | 中枢最多 10Hz 广播（100ms 节流），始终广播最新值 |
| 检测元数据广播 | 同样 100ms 节流，最多 10Hz |
| 告警广播 | 不节流，收到即广播 |
| 无全局限流 | REST 接口未实现速率限制；业务频率由机器人端控制 |
| 无 CORS 配置 | 未发现 CORS 头或跨域处理；浏览器跨域调用需经反向代理/同源代理 |

---

## 4. 公共数据模型

### 4.1 `SensorData`（POST `/api/sensors`）

| 字段 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `timestamp` | number | 否 | 代码只要求数字（未强制整数） | 机器人时钟，ms |
| `battery` | object | 是 | 见下 | 电池状态 |
| `battery.percentage` | number | 是 | 0–100 | 电量百分比 |
| `battery.voltage` | number | 是 | 0–60 | 电压 V |
| `battery.current` | number | 是 | -30–30 | 电流 A，充电为正、放电为负 |
| `battery.temperature` | number | 是 | -20–120 | 电池温度 °C |
| `battery.status` | enum | 否 | `charging` / `discharging` / `idle` / `fault` | 电池状态 |
| `imu` | object | 是 | 见下 | 姿态数据 |
| `imu.roll` | number | 是 | -180–180 | 横滚角，度 |
| `imu.pitch` | number | 是 | -180–180 | 俯仰角，度 |
| `imu.yaw` | number | 是 | -180–180 | 偏航角，度 |
| `imu.accel` | object | 否 | `x`, `y`, `z` 均为 number | 加速度 m/s² |
| `imu.gyro` | object | 否 | `x`, `y`, `z` 均为 number | 角速度 rad/s |
| `velocity` | object | 是 | 见下 | 速度 |
| `velocity.linear` | number | 是 | -5–5 | 线速度 m/s |
| `velocity.angular` | number | 是 | -8–8 | 角速度 rad/s |
| `position` | object | 否 | `x`, `y`, `z` 均为 number | 里程计坐标，m |
| `motors` | array | 否 | 最多 20 条 | 电机状态 |
| `motors[].id` | string | 是 | 1–32 字符 | 电机编号 |
| `motors[].name` | string | 否 | 最多 32 字符 | 自定义名称 |
| `motors[].torque` | number | 是 | -200–200 | 扭矩 N·m |
| `motors[].temperature` | number | 是 | -20–200 | 温度 °C |
| `motors[].fault` | boolean | 否 | — | 是否故障 |
| `state` | enum | 否 | `idle` / `standing` / `sitting` / `walking` / `trotting` / `error` / `estop` | 机器人状态 |

### 4.2 `ControlCommand`（POST `/api/control`、WS command）

| `type` | `params` | 约束 |
|---|---|---|
| `move` | 必填对象 | `vx` ±5 m/s、`vy` ±5 m/s、`wz` ±8 rad/s、`duration` 0–60 秒；`duration=0` 表示持续执行，直到收到下一条 `move`、`stop`、`estop` |
| `stop` | 可选空对象 | 停止运动，保持站立 |
| `stand` | 可选空对象 | 站立 |
| `sit` | 可选空对象 | 趴下 |
| `estop` | 可选空对象 | 紧急停止，最高优先级 |
| `mode` | 必填对象 | `mode`: `walk` / `trot` / `run` / `stand` / `stair`；`speedLevel` 可选整数 1–3 |

坐标系：`vx` 前进为正，`vy` 左移为正，`wz` 逆时针为正。

命令状态：

| 状态 | 含义 |
|---|---|
| `queued` | 已生成命令、准备发送 |
| `sent` | 已通过 WebSocket 发给机器人 |
| `accepted` | 机器人接受命令 |
| `started` | 机器人开始执行 |
| `completed` | 完成 |
| `failed` | 执行失败 |
| `rejected` | 机器人拒绝 |
| `timeout` | 非 move 命令 15 秒、有限 move 为 `duration + 15` 秒内未收到终态；持续 move 仅在 15 秒内未被机器人受理（仍为 `sent`）时超时 |
| `dropped` | 机器人离线，命令未发送 |

当前实现中，成功调用 `POST /api/control` 后，中枢会连续记录 `queued`、`sent`，但这是批次内的快速状态流转，并没有单独的持久化等待队列。

ACK 处理规则（已修复）：

- 终态（`completed` / `failed` / `rejected` / `timeout` / `dropped`）不可逆；迟到或乱序 ACK 只记录日志，不会覆盖终态。
- 只允许状态向前推进（`accepted` → `started` → 终态），回退的 ACK 会被忽略。
- 新的控制命令到来时，服务端会把仍在运行/已受理的旧 `move` 自动记为 `completed`，`detail` 为“被新命令覆盖”，避免持续运动永远挂起。
- `move(duration>0)` 的终态超时期限为 `duration + 15` 秒；`move(duration=0)` 在机器人回过 `accepted` / `started` 后不按终态超时。

### 4.3 `DetectionData`（POST `/api/detection`）

| 字段 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `timestamp` | number | 否 | ≥0；代码未强制整数 | BOX 时钟，ms，同一帧水印 |
| `width` | integer | 是 | 1–16384 | 画面宽度像素 |
| `height` | integer | 是 | 1–16384 | 画面高度像素 |
| `max_conf` | number | 是 | 0–1 | 本帧最大置信度 |
| `boxes` | array | 是 | 最多 100 个 | 检测框 |
| `boxes[].cls` | integer | 是 | 0–9999 | 类别编号 |
| `boxes[].label` | string | 否 | 1–64 字符 | 类别名称 |
| `boxes[].conf` | number | 是 | 0–1 | 置信度 |
| `boxes[].x1` / `y1` | number | 是 | ≥0 | 左上角坐标 |
| `boxes[].x2` / `y2` | number | 是 | ≥0，且 `x1 < x2`、`y1 < y2` | 右下角坐标 |
| 整体关系 | — | 是 | `x2 <= width` 且 `y2 <= height` | 所有框都受同一分辨率限制 |

`boxes` 可以为空数组。服务端没有校验 `max_conf` 与 `boxes[].conf` 的最大值是否一致，调用方应自行保持一致。

### 4.4 `AlarmResult`（告警分析结果）

| 字段 | 类型 | 必填 | 约束 | 说明 |
|---|---|---|---|---|
| `image` | string | 是 | 非空 | 告警截图文件名；当前 schema 不校验命名格式 |
| `alert_level` | string | 是 | `绿` / `黄` / `红` / `紫` | 四级警报，由低到高 |
| `description` | string | 是 | 非空 | 图片内容描述 |
| `suggestion` | string | 是 | 非空 | 建议操作 |
| `created_at` | string | 否 | 约定为 `yyyy-MM-dd HH:mm:ss` | 截图时间 |
| `analyzed_at` | string | 否 | 约定为 `yyyy-MM-dd HH:mm:ss` | 分析时间 |

### 4.5 `CommandEvent`

| 字段 | 类型 | 说明 |
|---|---|---|
| `commandId` | string | UUID；由 Next.js 生成 |
| `timestamp` | number | 命令创建时间，ms |
| `sentAt` | number | 发送给机器人的时间，ms；非发送态可能不存在 |
| `command` | `ControlCommand` | 命令主体 |
| `status` | enum | 见 4.2 的状态表 |
| `detail` | string | 失败/超时/离线等说明，可选 |

### 4.6 `StreamInfo`

| 字段 | 类型 | 说明 |
|---|---|---|
| `path` | string | MediaMTX 路径，如 `robot/cam` |
| `mode` | `publish` / `pull` | 推流模式或拉流模式 |
| `sourceUrl` | string | pull 时为当前源；publish 时为上次拉流地址的预填记忆 |
| `state` | `up` / `down` / `restarting` / `unknown` | 视频流状态 |
| `checkedAt` | number 或 null | 最近一次状态变更检查时间；初始为 null |
| `whepUrl` | string | `${WHEP_BASE}/${path}/whep` |
| `whipUrl` | string | `${WHEP_BASE}/${path}/whip` |

状态检查每 5 秒执行一次，但只有 `state` 真正变化时才更新并推送 `stream` 消息，因此 `checkedAt` 不是每次轮询时间。

### 4.7 `Device`

创建字段：

| 字段 | 类型 | 必填 | 约束 |
|---|---|---|---|
| `name` | string | 是 | 1–64 字符 |
| `code` | string | 是 | 1–64 字符；去除首尾空格后必须唯一 |
| `category` | enum | 是 | `机器狗` / `无人车` / `无人机` |
| `type` | string | 是 | 1–64 字符 |
| `ip` | string | 是 | 1–64 字符；只检查长度，不校验 IP 格式 |
| `image` | string | 否 | `data:image/(jpeg\|png\|webp);base64,...`，最多 2,800,000 字符 |
| `mapId` | string | 否 | 最多 64 字符，不检查地图是否存在 |

更新字段：`id` 必填；其余字段与创建字段相同但全部可选，`image` 和 `mapId` 额外允许传 `null`。返回对象还包含：

- `id`：服务端生成的 UUID。
- `createdAt`：服务端生成的时间戳，ms。

列表按 `createdAt` 倒序。编号冲突在内存中判断。数据在内存中读写并原子写入项目根 `.data/repo.json`，Next.js 进程重启后可恢复；多实例部署仍需 MySQL 等中心化存储。

### 4.8 `MapInfo`

创建字段：

| 字段 | 类型 | 必填 | 约束 |
|---|---|---|---|
| `name` | string | 是 | 1–64 字符 |
| `mapType` | enum | 是 | `普通图片` / `3D激光点云` |
| `image` | string | 普通图片地图必填 | data URL，格式同上，最多 2,800,000 字符；点云地图可选预览图 |
| `pointCloudFile` | string | 否 | 最多 128 字符；只保存名称/元信息，没有点云文件上传接口 |
| `lineLength` | number | 否 | 0–1,000,000 |
| `pointCount` | integer | 否 | 0–100,000,000 |
| `pointDensity` | number | 否 | 0–100,000 |
| `area` | number | 否 | 0–100,000,000 |
| `buildTime` | string | 否 | 最多 64 字符 |

服务端生成 `id`（UUID）和 `createdAt`。地图名称没有唯一约束；没有更新接口；数据同样通过 `.data/repo.json` 持久化，重启后可恢复。

### 4.9 `DataItem`（数据中心条目）

| 字段 | 类型 | 来源 |
|---|---|---|
| `id` | string | 即告警截图文件名 `alarm.image`，作为稳定主键 |
| `name` | string | 由截图文件名推导，如 `JPG_20260906_143022` |
| `type` | `image` / `video` | 当前所有告警都映射为 `image`；`video` 仅预留 |
| `description` | string | 告警 `description` |
| `deviceName` | string 或 null | 当前始终为 null；数据库接入后才能填写 |
| `mapName` | string 或 null | 当前始终为 null |
| `capturedAt` | string | 优先取 `created_at`；否则从截图文件名推导；再退回 `1970-01-01 00:00:00` |
| `level` | `绿` / `黄` / `红` / `紫` 或 null | 告警等级 |
| `imageName` | string 或 null | 告警截图文件名 |

数据来源不是 MySQL 的 `data_items` 表，而是 `doubaominiv2/results/history.json`。

### 4.10 告警等级

| 等级 | 语义 |
|---|---|
| `绿` | 正常/低风险 |
| `黄` | 注意 |
| `红` | 危险 |
| `紫` | 极端危险，最高优先级 |

---

## 5. REST API 明细

> 所有接口都位于 Next.js :3000，当前测试阶段均为无用户鉴权的 REST。下文的“已启用”表示路由已实现；如果服务未启动，实际网络请求会失败。  
> 错误表列出路由显式处理的主要响应；未单独列出的异常通常由 Next.js 返回 500。中枢不可达时返回 503；中枢返回非 2xx 时，统一由 `hubFailureResponse` 映射为 502 `hub_rejected`（MediaMTX 的 502 `mediamtx_unreachable` 保留）。

### 5.1 传感器接口

#### 5.1.1 `POST /api/sensors`

- **用途**：机器人上传传感器快照，校验后写入中枢并广播给所有看板。
- **状态**：已启用；外部机器人/模拟器上报，仓库页面不直接调用该 POST。
- **调用方**：机器狗端、`scripts/fake-robot.mjs` 等。
- **鉴权**：无。
- **请求体**：`SensorData`，见 [4.1](#41-sensordata-post-apisensors)。`Content-Type: application/json`。
- **成功响应 `200`**：

```json
{
  "ok": true,
  "receivedAt": 1766400000000,
  "robotOnline": true
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | 请求体不是合法 JSON，带 `message` |
| 400 | `invalid_sensor_data` | 字段校验失败，带中文 `details`，没有 `message` |
| 502 | `hub_rejected` | 中枢鉴权失败或返回其它非 2xx |
| 503 | `hub_unreachable` | 中枢不可达或超时 |

- **规则**：`receivedAt` 是服务器接收时间；机器人自带的 `timestamp` 可选且不会被服务器补写成 `receivedAt`。中枢保存最新快照，同时最多保留 500 条历史；对看板的广播按 100ms 节流，只保证最新值。中枢返回非 2xx 时统一返回 502 `hub_rejected`，不再把失败包装成成功响应。

#### 5.1.2 `GET /api/sensors`

- **用途**：查询最后一帧传感器快照（轮询兜底/外部客户端）。
- **状态**：已启用；当前仓库页面没有直接调用方，看板主要走 WebSocket。
- **鉴权**：无。
- **成功响应 `200`**：

```json
{
  "data": null,
  "receivedAt": null
}
```

或 `data` 为完整 `SensorData`，`receivedAt` 为服务器 ms。

- **错误**：`502 hub_rejected`（中枢拒绝）；`503 hub_unreachable`。
- **规则**：从未收到传感器数据时返回 200 和两个 null，而不是 404。

### 5.2 控制接口

#### 5.2.1 `POST /api/control`

- **用途**：看板/HTTP 客户端提交运动控制命令，经中枢通过 `/ws/robot` 下发给机器狗。
- **状态**：已启用；主要调用方是控制中心。
- **鉴权**：无。
- **请求体**：`ControlCommand`，见 [4.2](#42-controlcommand-post-apicontrolws-command)。

示例：

```json
{
  "type": "move",
  "params": { "vx": 0.5, "vy": 0, "wz": 0, "duration": 0 }
}
```

- **成功响应 `200`**：

```json
{
  "commandId": "UUID",
  "status": "queued",
  "robotOnline": true
}
```

`commandId` 由 Next.js 生成；响应里的 `status` 固定为 `queued`，不是当前实时状态。

- **机器人离线 `409`**：

```json
{
  "error": "robot_offline",
  "commandId": "UUID",
  "status": "dropped",
  "message": "机器人离线，命令已记录但未发送"
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | JSON 非法 |
| 400 | `invalid_command` | 命令结构或参数越界，带 `details` |
| 409 | `robot_offline` | 机器人离线，已记为 `dropped` |
| 502 | `hub_rejected` | 中枢鉴权失败或返回其它非 2xx |
| 503 | `hub_unreachable` | 中枢不可达 |

- **规则**：命令不是进入持久队列，而是立即尝试通过当前机器人 WebSocket 发送；命令历史最多保留 200 条。非 move 命令 15 秒、有限 move 为 `duration + 15` 秒、持续 move 仅在未受理时按 15 秒判定终态超时；机器人在命令处于 `sent` / `accepted` / `started` 时断开，命令会被记为 `failed`。服务器只接受向前的 ACK 状态迁移，终态不可逆；新命令会把旧 move 覆盖为 `completed`。

#### 5.2.2 `GET /api/control`

- **用途**：查询命令历史，按新 → 旧排列。
- **状态**：已启用；当前仓库页面没有直接调用方，页面通过 WS 的 `welcome.commands` / `commandEvent` 获取。
- **鉴权**：无。
- **成功响应 `200`**：

```json
{
  "commands": [
    {
      "commandId": "UUID",
      "timestamp": 1766400000000,
      "sentAt": 1766400000010,
      "command": { "type": "stand" },
      "status": "completed",
      "detail": "执行完成"
    }
  ]
}
```

- **错误**：`502 hub_rejected`（中枢拒绝）；`503 hub_unreachable`。
- **规则**：每个 `commandId` 只保留最新状态；最多 200 条，进程重启清空。`detail` 是否出现取决于 ACK/失败原因。

### 5.3 系统状态

#### 5.3.1 `GET /api/status`

- **用途**：查询机器人心跳、传感器/命令计数、当前流配置。
- **状态**：已启用；当前仓库未发现页面直接调用方，供外部监控/调试。
- **鉴权**：无。
- **成功响应 `200`**：

```json
{
  "robotOnline": false,
  "robotId": null,
  "lastHeartbeatAt": null,
  "lastSensorAt": null,
  "serverTime": 1766400000000,
  "stream": {
    "path": "robot/cam",
    "mode": "publish",
    "sourceUrl": "rtsp://192.168.123.161:8554/cam",
    "state": "unknown",
    "checkedAt": null,
    "whepUrl": "http://127.0.0.1:8889/robot/cam/whep",
    "whipUrl": "http://127.0.0.1:8889/robot/cam/whip"
  },
  "sensorCount": 0,
  "commandCount": 0
}
```

- **错误**：`502 hub_rejected`（中枢拒绝）；`503 hub_unreachable`。
- **关键规则**：`sensorCount` 是**当前内存环形缓冲区保留的传感器条数（上限 500）**，`commandCount` 是**当前保留的命令条数（上限 200）**，不是进程启动以来的累计接收数。`stream` 在中枢启动时就会初始化为一个 `StreamInfo` 对象。

### 5.4 视频流接口

#### 5.4.1 `GET /api/stream`

- **用途**：查询当前流的路径、模式、源地址、MediaMTX 就绪状态以及 WHEP/WHIP URL。
- **状态**：已启用；当前仓库页面没有直接调用方，状态经 WS `stream` / `welcome.stream` 推送。
- **鉴权**：无。
- **成功响应 `200`**：`StreamInfo`，见 [4.6](#46-streaminfo)。
- **错误**：`502 hub_rejected`（中枢拒绝）；`503 hub_unreachable`。
- **规则**：中枢启动后强制以 `publish` 模式初始化，`RTSP_SOURCE_URL` 只作为上次拉流地址的记忆。`state` 由 5 秒一次的 MediaMTX 状态探测更新；MediaMTX 不可达时保留旧状态，不抛 503。

#### 5.4.2 `POST /api/stream/source`

- **用途**：在推流模式与拉流模式之间切换，实际通过 MediaMTX Control API 修改路径配置。
- **状态**：已启用；控制中心调用。需要 MediaMTX 已启动。
- **鉴权**：无。
- **请求体**：

```json
{
  "mode": "pull",
  "sourceUrl": "rtsp://192.168.123.161:8554/cam",
  "path": "robot/cam"
}
```

| 字段 | 必填 | 规则 |
|---|---|---|
| `mode` | 否 | `publish` 或 `pull`；省略时等价于 `pull` |
| `sourceUrl` | 仅 pull 模式必填 | 必须 `rtsp://` 开头（大小写不敏感），最长 500 字符 |
| `path` | 否 | 要切换的 MediaMTX 路径；省略时用中枢的 `STREAM_PATH`；当前没有进一步格式校验 |

- **`200` 响应**：`StreamInfo` 加上 `message`，`state` 为 `restarting`。例如：

```json
{
  "path": "robot/cam",
  "mode": "pull",
  "sourceUrl": "rtsp://192.168.123.161:8554/cam",
  "state": "restarting",
  "checkedAt": null,
  "whepUrl": "http://127.0.0.1:8889/robot/cam/whep",
  "whipUrl": "http://127.0.0.1:8889/robot/cam/whip",
  "message": "已切换为拉流模式，视频将短暂断开后自动重连"
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | JSON 非法 |
| 400 | `invalid_mode` | `mode` 不是 `publish`/`pull` |
| 400 | `invalid_source` | 拉流模式缺 `sourceUrl`、不是 `rtsp://` 或超过 500 字符 |
| 502 | `mediamtx_unreachable` | MediaMTX Control API 不可用 |
| 503 | `hub_unreachable` | 中枢不可达 |

- **规则**：当前通过 MediaMTX API 动态修改路径，**不会写回 `mediamtx.yml`**；MediaMTX 重启后以配置文件为准。切换推送 `stream` 消息，前端视频会短暂断开。`path` 参数可以切换其他路径，存在被调用方指定任意路径的行为；目前未对路径字符/长度做额外限制。

### 5.5 检测元数据接口

#### 5.5.1 `POST /api/detection`

- **用途**：BOX 检测端逐帧上传检测结果（时间戳、分辨率、检测框、置信度），供报警页 HUD 与标注视频同步展示。
- **状态**：已启用；由 BOX 检测端调用。
- **鉴权**：无。
- **请求体**：`DetectionData`，见 [4.3](#43-detectiondata-post-apidetection)。
- **成功响应 `200`**：

```json
{
  "ok": true,
  "receivedAt": 1766400000000,
  "robotOnline": true
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | JSON 非法 |
| 400 | `invalid_detection_data` | 字段校验失败，带 `details` |
| 502 | `hub_rejected` | 中枢返回非 200（如密钥失配） |
| 503 | `hub_unreachable` | 中枢不可达 |

- **规则**：只保留最新一条检测元数据；中枢广播按 100ms 节流；不存储检测历史。请求体中的 `receivedAt` 由服务器置为当前时间。`boxes` 和 `max_conf` 的语义一致性需要 BOX 端自行保证。

#### 5.5.2 `GET /api/detection`

- **用途**：查询最新检测元数据；给非 WS 客户端提供轮询兜底。
- **状态**：已启用；当前仓库页面没有直接调用方。
- **鉴权**：无。
- **成功响应 `200`**：

```json
{
  "data": null,
  "receivedAt": null
}
```

或 `data` 为最新 `DetectionData`。

- **错误**：`502 hub_rejected`（中枢拒绝）；`503 hub_unreachable`。

### 5.6 告警接口

#### 5.6.1 `POST /api/alarm/snapshot`

- **用途**：BOX 检测端上传告警抓帧 JPEG，保存到 `yolo/image/`，并更新 `latest.jpg` 供前端和豆包智能体读取。
- **状态**：已启用；需要磁盘可写；当前仓库内没有页面调用，由 BOX 检测端直接 POST。
- **鉴权**：无。
- **请求头**：`Content-Type: image/jpeg`（允许带参数，如 `image/jpeg; charset=binary`）。
- **请求体**：原始 JPEG 二进制，不是 multipart，不是 JSON；最大 **2MB**；必须以 `FF D8 FF` 开头。
- **成功响应 `200`**：

```json
{
  "ok": true,
  "image": "20261222_153012.jpg"
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `empty_body` | 请求体为空 |
| 400 | `invalid_jpeg` | 前 3 字节不是 JPEG 魔数 |
| 413 | `body_too_large` | 超过 2MB |
| 415 | `unsupported_media_type` | Content-Type 不是 `image/jpeg` |
| 500 | 未捕获异常 | 文件系统写入失败等没有专门的 JSON 错误码 |

- **规则**：
  - 文件名基于服务器本地时间：`YYYYMMDD_HHMMSS.jpg`；同一秒重名时附加 `_NNN` 后缀。
  - 写入方式为临时文件 + 原子占位/重命名；同时更新 `latest.jpg`。
  - `latest.jpg` 总是最新上传内容，历史图片按时间文件保存。
  - 已校验 Content-Type 和 JPEG 魔数，但没有做 JPEG 完整解码/大小以外的内容校验。
  - 没有鉴权、没有图片内容病毒扫描、没有并发提交数量限制。

#### 5.6.2 `POST /api/alarm/ingest`

- **用途**：豆包智能体分析完成后，把 `AlarmResult` 推给中枢，广播 `type: "alarm"`，触发全站告警弹窗。
- **状态**：已启用；当前 Python 智能体 `doubaominiv2/agent.py` 会调用（best-effort）。
- **鉴权**：无。
- **请求体**：`AlarmResult`，见 [4.4](#44-alarmresult告警分析结果)。当前不做 `image` 文件名格式校验。
- **成功响应 `200`**：

```json
{
  "ok": true,
  "receivedAt": 1766400000000,
  "robotOnline": true
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | JSON 非法 |
| 400 | `invalid_alarm_data` | 告警字段校验失败，带 `details` |
| 502 | `hub_rejected` | 中枢返回非 200 |
| 503 | `hub_unreachable` | 中枢不可达（Python 端已落盘，仍可由轮询读取） |

- **规则**：告警是离散事件，中枢收到后不节流、不合并，直接广播。Python 端默认只推送截图年龄 ≤120 秒的结果；推送失败不影响 `latest.json` / `history.json` 落盘。修复后已加入 `openapi.json`；当前测试阶段仍不启用用户鉴权。
- **调用链**：Python 智能体 → `POST /api/alarm/ingest` → 中枢 `/internal/broadcast` → `/ws/dashboard` 的 `alarm` 消息 → 前端全局告警弹窗。

#### 5.6.3 `GET /api/alarm/latest`

- **用途**：读取最新一条豆包分析结果（来自 `doubaominiv2/results/latest.json`）。
- **状态**：已启用；首页告警面板轮询、告警弹窗在 WS 断线时兜底轮询。
- **鉴权**：无。
- **成功响应 `200`**：`AlarmResult`。

示例：

```json
{
  "image": "20261222_153012.jpg",
  "alert_level": "红",
  "description": "现场发现人员疑似摔倒，画面内有明火风险",
  "suggestion": "建议立即确认现场情况，必要时拨打 120/119",
  "created_at": "2026-12-22 15:30:12",
  "analyzed_at": "2026-12-22 15:30:18"
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 404 | `alarm_unavailable` | 文件不存在、解析失败，或内容不符合 `AlarmResult` |

- **规则**：文件缺失、JSON 损坏和 schema 不匹配都会映射为 404；不会返回空对象。当前前端首页轮询间隔约为 3 秒，弹窗兜底轮询约 5 秒。这里的“最新”来自文件，不是中枢内存。

#### 5.6.4 `GET /api/alarm/image`

- **用途**：按文件名读取告警抓帧 JPEG，默认返回最新的 `latest.jpg`。
- **状态**：已启用；报警面板、告警弹窗和数据中心使用。
- **鉴权**：无。
- **查询参数**：

| 参数 | 默认 | 规则 |
|---|---|---|
| `name` | `latest` | 可省略 `.jpg`；允许 `latest` 或 `YYYYMMDD_HHMMSS.jpg` / `YYYYMMDD_HHMMSS_NNN.jpg` |

- **成功响应 `200`**：`Content-Type: image/jpeg`，`Cache-Control: no-store`，响应体为二进制 JPEG。
- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `invalid_image_name` | 文件名不在白名单正则内 |
| 404 | `image_not_found` | 文件不存在 |

- **规则**：仅允许 [`latest`, 时间戳命名] 两类名字，防止路径穿越；读取 `latest` 时在 Windows 下对 `EBUSY` / `EPERM` / `EAGAIN` 重试一次。支持带 `_NNN` 的秒内重名后缀。参数没有 `.jpg` 时会自动补 `.jpg`。

#### 5.6.5 `GET /api/alarm/history`

- **用途**：查询豆包告警分析历史。
- **状态**：已启用；**当前仓库页面没有调用方**。原“智能体窗口分析历史”已迁移到数据中心，Android 对接文档仍引用该接口。
- **鉴权**：无。
- **成功响应 `200`**：

```json
{
  "items": [
    {
      "image": "20261222_153012.jpg",
      "alert_level": "红",
      "description": "...",
      "suggestion": "..."
    }
  ]
}
```

- **错误**：文件不存在或解析失败时按空数组返回，不返回 404；没有单独的错误体。不返回 500 的常规路径，但读取/解析异常会被 `readJsonSafe` 吞掉。
- **规则**：历史条数由 Python 智能体配置 `DOUBAO_HISTORY_LIMIT` 控制，默认 50；顺序为新 → 旧。接口本身不再次校验数组内每个元素是否符合 `AlarmResult`，返回的是文件内容。

### 5.7 智能体聊天接口

#### 5.7.1 `POST /api/agent/chat`

- **用途**：由服务端代理调用豆包多模态 responses API，实现右下角智能体聊天；API Key 不下发到浏览器。
- **状态**：已启用；当前 `.env.local` 中 `DOUBAO_API_KEY` 已设置、`MOCK_DOUBAO=0`，正常走真实豆包调用；Key 缺失或 `MOCK_DOUBAO=1` 时返回 mock。
- **鉴权**：无。
- **请求体**：

```json
{
  "messages": [
    { "role": "user", "text": "上一轮提问" },
    { "role": "assistant", "text": "上一轮回答" },
    { "role": "user", "text": "当前问题" }
  ],
  "imageBase64": "data:image/jpeg;base64,/9j/4AAQ..."
}
```

| 字段 | 规则 |
|---|---|
| `messages` | 可选；最多 20 条；每条 `role` 为 `user`/`assistant`，`text` 最多 4000 字符；**数组按旧 → 新排列，最后一条必须是 `user` 且非空** |
| `imageBase64` | 可选；仅允许 `data:image/(jpeg|png|webp);base64,...`，最多 8,400,000 字符（约 6MB 原图）；只随当前问题发送，不传历史图片 |

- **成功响应 `200`**：

```json
{
  "reply": "告警等级：黄 ...",
  "mock": false
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `invalid_json` | JSON 非法 |
| 400 | `invalid_request` | schema 校验失败，带 `details` |
| 400 | `empty_question` | 没有最后一条用户消息，或最后一条用户文本为空 |
| 502 | `doubao_unavailable` | 豆包上游网络/HTTP 异常，`message` 为具体错误 |

- **规则**：
  - 服务端系统提示词固定为“Go2 机器狗巡逻监控智能助手”，回答要求中文、简洁、专业。
  - 历史对话按旧 → 新传给模型；图片只随最后一条用户消息发送。
  - 上游请求超时为 90 秒；对 429/500/502/503/504 和网络错误最多尝试 2 次。
  - Mock 模式返回两条预置中文回复之一，并令 `mock=true`。**Mock 条件为 `MOCK_DOUBAO=1` 或 Key 缺失**；该条件已同步到 OpenAPI。
  - 仓库前端 `AgentFloat` 只发送最近 10 条历史消息，并附带可选的当前图片；其界面没有直接的聊天 API 鉴权。

### 5.8 设备管理接口

#### 5.8.1 `GET /api/devices`

- **用途**：查询设备列表（新 → 旧）。
- **状态**：已启用；数据在内存中维护并持久化到 `.data/repo.json`，初始为空。
- **鉴权**：无。
- **成功响应 `200`**：`{ "items": [Device, ...] }`。
- **错误**：没有显式业务错误；存储操作不抛错。
- **规则**：每 5 秒由 `useDevices` 轮询；Next.js 重启后从 `.data/repo.json` 恢复；不读取 MySQL。

#### 5.8.2 `POST /api/devices`

- **用途**：新增设备到持久化仓储（写入 `.data/repo.json`）。
- **状态**：已启用；设备表单调用。
- **鉴权**：无。
- **请求体**：`Device` 创建字段，见 [4.7](#47-device)。
- **成功响应 `201`**：

```json
{
  "item": {
    "id": "UUID",
    "name": "测试1号狗",
    "code": "DOG-001",
    "category": "机器狗",
    "type": "四足机器人",
    "ip": "192.168.1.10",
    "image": null,
    "mapId": null,
    "createdAt": 1766400000000
  }
}
```

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | JSON 非法 |
| 400 | `invalid_device` | 字段校验失败，带 `details` |
| 409 | `duplicate_code` | 设备编号已存在（按去除首尾空格比较） |

- **规则**：`code` 唯一，`mapId` 不校验对应地图是否存在；返回的 `id`/`createdAt` 由服务端生成。代码只检查 `ip` 长度，不校验 IP 格式。没有鉴权或用户归属。

#### 5.8.3 `PUT /api/devices`

- **用途**：更新已有设备的部分字段。
- **状态**：已启用；设备设置表单调用。
- **鉴权**：无。
- **请求体**：必须包含 `id`；`name`、`code`、`category`、`type`、`ip`、`image`、`mapId` 均可选；`image`、`mapId` 可以显式传 `null`。约束同创建字段。
- **成功响应 `200`**：`{ "item": Device }`。
- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | JSON 非法 |
| 400 | `invalid_device` | 字段校验失败 |
| 404 | `not_found` | 设备 ID 不存在 |
| 409 | `duplicate_code` | 新编号与其他设备冲突 |

- **规则**：未传的字段保持原值；`code` 更新时会 trim；不会自动校验 `mapId` 指向的地图。没有并发版本控制。

#### 5.8.4 `DELETE /api/devices`

- **用途**：按 ID 批量删除设备。
- **状态**：已启用；设备管理页调用。
- **鉴权**：无。
- **查询参数**：`ids=a,b,c`，逗号分隔；空列表返回 400。
- **成功响应 `200`**：`{ "deleted": 2 }`，值为实际删除的条数。
- **错误**：`400 invalid_request`（缺少 `ids`）。
- **规则**：删除不存在的 ID 不报错，计入删除数 0；没有级联删除地图或轨迹；删除结果写入 `.data/repo.json`。

### 5.9 地图管理接口

#### 5.9.1 `GET /api/maps`

- **用途**：查询地图列表（新 → 旧）。
- **状态**：已启用；地图管理/设备树轮询；数据持久化到 `.data/repo.json`，初始为空。
- **鉴权**：无。
- **成功响应 `200`**：`{ "items": [MapInfo, ...] }`。
- **错误**：无显式业务错误。
- **规则**：`useMaps` 每 5 秒轮询；重启后从 `.data/repo.json` 恢复；未接入 MySQL。

#### 5.9.2 `POST /api/maps`

- **用途**：导入地图的元数据和图片（普通图片地图要求有图片；点云地图可只登记点云文件名称）。
- **状态**：已启用；地图导入表单调用。
- **鉴权**：无。
- **请求体**：地图创建字段，见 [4.8](#48-mapinfo)。
  - `普通图片` 类型必须提供 `image`；
  - `3D激光点云` 类型可提供预览 `image`，`pointCloudFile` 只在前端/元数据中使用。
- **成功响应 `201`**：`{ "item": MapInfo }`。
- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 400 | `bad_json` | JSON 非法 |
| 400 | `invalid_map` | 字段校验失败，包括普通图片地图缺图 |
| 500 | `create_failed` | 仓储创建失败时保留的错误分支（如磁盘写入失败） |

- **规则**：没有地图名称唯一约束；不接收真正的点云文件上传；`image` 仅存 data URL 字符串；无鉴权；数据写入 `.data/repo.json`。没有更新接口。

#### 5.9.3 `DELETE /api/maps`

- **用途**：按 ID 批量删除地图。
- **状态**：已启用；地图管理页调用。
- **鉴权**：无。
- **查询参数**：`ids=a,b,c`。
- **成功响应 `200`**：`{ "deleted": 1 }`。
- **错误**：`400 invalid_request`。
- **规则**：不存在的 ID 忽略；不会解除设备中的 `mapId` 引用；删除结果写入 `.data/repo.json`。

### 5.10 数据中心接口

#### 5.10.1 `GET /api/datacenter`

- **用途**：以类似视频 App 的卡片方式展示异常图片条目，支持类型、日期、设备、地图筛选、分页以及 `id` 单条定位。
- **状态**：已启用；数据中心页面调用；**数据源是豆包告警历史文件，不是 MySQL**。
- **鉴权**：无。
- **查询参数**：

| 参数 | 默认 | 规则 |
|---|---|---|
| `type` | `all` | `all` / `image` / `video`；其他值不报错，等价于不过滤；当前只有 `image` 数据 |
| `year` | 无 | 按 `capturedAt` 前 4 位年匹配 |
| `month` | 无 | 与年份组合时按 `YYYY-MM-` 匹配；不传年份时按月份位置匹配，建议使用两位数 `01`–`12` |
| `day` | 无 | 按 `capturedAt` 第 9–10 位匹配，建议使用两位数 |
| `device` | 无 | 与 `deviceName` 精确匹配；当前 `deviceName` 恒为 null，传此参数通常返回空结果 |
| `map` | 无 | 与 `mapName` 精确匹配；当前 `mapName` 恒为 null |
| `page` | `1` | 经 `clampInt` 限制为 1–1,000,000 |
| `pageSize` | 12 | 缺省或空字符串使用 12；取值 1–100 |
| `id` | 无 | 单条定位模式；一旦传入，忽略其他所有筛选参数 |

- **列表模式成功响应 `200`**：

```json
{
  "items": [
    {
      "id": "20261222_153012.jpg",
      "name": "JPG_20261222_153012",
      "type": "image",
      "description": "人员疑似摔倒",
      "deviceName": null,
      "mapName": null,
      "capturedAt": "2026-12-22 15:30:12",
      "level": "红",
      "imageName": "20261222_153012.jpg"
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 12
}
```

- **单条定位模式成功响应 `200`**：

```json
{ "item": { "...": "DataItem" }, "index": 0, "total": 7 }
```

`index` 是该条目在**未隐藏、未筛选全量列表**中的 0-based 序号；`total` 是未隐藏总数。定位模式会忽略筛选条件。

- **错误**：

| HTTP | `error` | 说明 |
|---:|---|---|
| 404 | `data_not_found` | `id` 不在当前未隐藏列表内（已删除/已被隐藏/超出历史保留） |

- **规则**：
  - 数据来源依次为 `doubaominiv2/results/history.json` → 映射为 `DataItem` → 过滤已隐藏 ID（隐藏集合持久化在 `.data/repo.json`）。
  - 当前类型恒为 `image`，因此 `type=video` 返回空；设备、地图字段尚未实现，筛选对应的值始终为空。
  - 历史 `description`、等级等来自豆包；数据中心的删除只是记录隐藏 ID，不会修改 `history.json`，也不会删除图片文件。
  - 每次请求重新读取历史文件；历史文件最多保存 50 条（默认配置）。
  - `pageSize` 缺省已修复为 12（此前会因 `Number(null)=0` 被 clamp 成 1）；取值 1–100。

#### 5.10.2 `DELETE /api/datacenter`

- **用途**：将选中数据中心条目从列表中软隐藏。
- **状态**：已启用；数据中心页面调用。
- **鉴权**：无。
- **查询参数**：`ids=a,b,c`，ID 为告警截图文件名。
- **成功响应 `200`**：`{ "deleted": 2 }`，值为本次新隐藏的数量。
- **错误**：`400 invalid_request`（缺少 `ids`）。
- **规则**：完全不删除文件，不修改 `history.json`；隐藏 ID 记录在 `.data/repo.json` 中，重启后可恢复。重复隐藏已隐藏的 ID 不重复计数。

---

## 6. WebSocket 协议

WebSocket 入口由 `server/ws-server.ts` 提供，默认地址 `ws://<host>:3001`。协议版本 `protocolVersion = 1`。

### 6.1 端点概览

| 路径 | 使用方 | 鉴权 | 连接要求 |
|---|---|---|---|
| `/ws/robot` | 机器人/模拟器 | 可选 `?token=`，当前为空不校验 | 建立后 3 秒内必须发 `hello` |
| `/ws/dashboard` | 浏览器看板 | Origin 白名单 | 必须携带允许的 `Origin`，无 hello |

### 6.2 `/ws/robot` 机器狗协议

连接示例：

```text
ws://<服务器IP>:3001/ws/robot
ws://<服务器IP>:3001/ws/robot?token=<ROBOT_WS_TOKEN>
```

#### 6.2.1 连接生命周期

1. 连接建立后，中枢立即把机器人标记为在线，并发送服务器 `welcome`。
2. 客户端必须在 **3 秒内**发送 `hello`，否则服务器以关闭码 **1008** 断开。
3. `hello.protocolVersion` 必须是整数 `1`，否则以 **1008** 断开。
4. 心跳建议 1Hz；服务器判断：`lastHeartbeatAt` 距离当前超过 **5 秒**时关闭连接，关闭码 **4000**（实际检查周期为 2 秒，发现延迟可能比 5 秒多出最多约 2 秒）。
5. 单连接策略：新连接顶掉旧连接，旧连接会被关闭，关闭码 **4001**。
6. 服务器关闭时使用关闭码 **1001**；JSON 非法或消息 schema 校验失败使用 **1008**。
7. 心跳时间由服务器接收时刻决定（修复后不再采用客户端的 `heartbeat.timestamp` 作为在线判断依据）；`hello` 后建连时的初始心跳时间也为服务器时间。机器人仍应保持约 1Hz 心跳，且不能依赖客户端时间戳延长在线状态。

#### 6.2.2 机器人 → 服务器消息

| `type` | 字段 | 规则 |
|---|---|---|
| `hello` | `protocolVersion` | 必须是整数 1 |
|  | `robotId` | 1–64 字符，非空 |
|  | `firmwareVersion` | 可选，最多 64 字符 |
| `heartbeat` | `timestamp` | 可选数字；服务端记录但不用于在线超时判断 |
|  | `state` | 可选字符串，最多 32 字符 |
|  | `battery` | 可选数字，0–100 |
| `ack` | `commandId` | 1–64 字符 |
|  | `status` | `accepted` / `rejected` / `started` / `completed` / `failed` |
|  | `message` | 可选，最多 200 字符 |
|  | `timestamp` | 可选数字 |
| `log` | `level` | `info` / `warn` / `error` |
|  | `message` | 最多 500 字符 |

示例：

```json
{"type":"hello","protocolVersion":1,"robotId":"GO2-001","firmwareVersion":"1.0.0"}
{"type":"heartbeat","timestamp":1766400000000,"state":"standing","battery":78}
{"type":"ack","commandId":"a-uuid","status":"completed","message":"ok"}
{"type":"log","level":"warn","message":"battery low"}
```

#### 6.2.3 服务器 → 机器人消息

```json
{"type":"welcome","protocolVersion":1,"serverTime":1766400000000}
{"type":"command","commandId":"a-uuid","timestamp":1766400000000,"command":{"type":"move","params":{"vx":0.5,"vy":0,"wz":0,"duration":0}}}
```

`command.command` 使用 [4.2](#42-controlcommand-post-apicontrolws-command) 的 `ControlCommand` 结构。命令发送后，机器人应按 `accepted → started → completed` 的顺序回 ACK；失败回 `failed`，不支持或参数不可接受回 `rejected`。非 move 命令的终态期限为 15 秒，有限 move 为 `duration + 15` 秒；持续 move 只有在 15 秒内未被受理时才超时，一旦 `accepted`/`started` 后可长期运行。服务端只允许状态向前推进，终态不可被迟到/乱序 ACK 覆盖；新的控制命令会把仍在运行的旧 move 自动标记为 `completed`（被新命令覆盖）。

`robotStatus` 不直接发给机器人，而是由中枢广播给 `/ws/dashboard`。

### 6.3 `/ws/dashboard` 看板协议

连接示例：

```text
ws://<服务器IP>:3001/ws/dashboard
```

当前 `/ws/dashboard` 鉴权只有 Origin 校验，没有用户 Token。

允许的 Origin 来自 `WS_ALLOWED_ORIGINS`（当前为 `http://localhost:3000` 和 `http://127.0.0.1:3000`）。Origin 不匹配或缺失时，HTTP Upgrade 返回 **403**，连接不会建立。

#### 6.3.1 服务器 → 看板消息

连接建立后立即发送一次 `welcome`；当前实现没有请求/应答式订阅，浏览器只接收，不需要发送消息。

| `type` | 关键字段 | 说明 |
|---|---|---|
| `welcome` | `protocolVersion`, `robotOnline`, `robotId`, `lastHeartbeatAt`, `lastSensorAt`, `stream`, `detection`, `alarm`, `commands`, `logs` | 全量状态；**不包含最后一条传感器数据本身**，只包含 `lastSensorAt` |
| `snapshot` | `data`（SensorData）, `receivedAt` | 传感器广播；最多 10Hz |
| `detection` | `data`（DetectionData）, `receivedAt` | BOX 检测元数据广播；100ms 节流 |
| `alarm` | `result`（AlarmResult）, `receivedAt` | 豆包新告警；收到即广播，不节流 |
| `robotStatus` | `robotOnline`, `robotId`, `lastHeartbeatAt`, `reason` | `reason`: `connected` / `heartbeat_timeout` / `disconnected` |
| `commandEvent` | `event`（CommandEvent） | 命令状态变化 |
| `log` | `source`, `level`, `message`, `timestamp` | 服务器或机器人日志 |
| `stream` | `stream`（StreamInfo） | 流模式或状态变化 |

`welcome` 示例（截断）：

```json
{
  "type": "welcome",
  "protocolVersion": 1,
  "robotOnline": true,
  "robotId": "GO2-001",
  "lastHeartbeatAt": 1766400000000,
  "lastSensorAt": 1766399999000,
  "stream": { "path": "robot/cam", "mode": "publish", "state": "up" },
  "detection": { "data": { "width": 1280, "height": 720, "max_conf": 0.72, "boxes": [] }, "receivedAt": 1766400000000 },
  "alarm": { "result": { "image": "20261222_153012.jpg", "alert_level": "红", "description": "...", "suggestion": "..." }, "receivedAt": 1766400000000 },
  "commands": [],
  "logs": []
}
```

#### 6.3.2 广播节流与状态

- 传感器和检测元数据分别独立节流：100ms 内的多次上报只按时间片广播最新值；被节流掉的中间值不补发。
- 告警不节流、不合并；收到一次广播一次。
- `welcome` 中的 `commands` 最多 200 条，`logs` 最多 200 条。
- 命令发送后依次广播 `queued`、`sent` 两个 `commandEvent`；机器人 ACK、超时、断连失败都会继续广播状态更新。
- `/ws/dashboard` 的 keepalive 由服务端每 2 秒 ping；客户端通过 WS 库自动回复 pong。无 pong 的看板连接会被终止。
- `/ws/robot` 也由服务端进行 WS ping 保活，但机器人在线判断仍以应用层 heartbeat 为准。

### 6.4 机器人在线判定边界

- HTTP 连接建立即被中枢标记为在线；hello 只补充 `robotId` 并记录上线日志，hello 失败/超时会断开连接。
- 心跳超时后，机器人连接以 4000 关闭，状态转为离线，未完成命令标记 `failed`。
- 机器人在 `sent` / `accepted` / `started` 状态下断开，命令标记 `failed`，`detail` 为“机器人断开连接”。
- 当前 `robotOnline` 不代表 HTTP `/api/sensors` 上报是否工作，只看机器人 WebSocket 心跳连接。

---

## 7. 中枢内部 HTTP 接口

中枢在 `WS_HOST:WS_PORT`（当前 `0.0.0.0:3001`）上同时提供 HTTP 服务。除 `/internal/health` 外，均要求请求头：

```http
x-internal-secret: <INTERNAL_SECRET>
```

这些接口只供 Next.js 服务端调用，不应直接暴露给浏览器或公网。内部 HTTP 请求体超过 1MB 返回 `413 body_too_large`；JSON 解析失败返回 `400 bad_json`；未知路径返回 `404 not_found`；鉴权失败返回 `401 invalid_secret`。

| 方法 | 路径 | 请求 | 成功响应 | 用途 |
|---|---|---|---|---|
| GET | `/internal/health` | 无 | `{ok:true,version:1,uptimeSec}` | 存活检查，**不需要** secret |
| POST | `/internal/broadcast` | `{message:{type,data?,result?,receivedAt?}}` | `{ok:true,robotOnline}` | 传感器/检测/告警广播投递 |
| POST | `/internal/control` | `{commandId,command}` | `{delivered,robotOnline,status}` | 下发控制命令 |
| GET | `/internal/state` | 无 | `{robotOnline,robotId,lastHeartbeatAt,lastSensorAt,serverTime,stream,sensorCount,commandCount}` | 系统状态 |
| GET | `/internal/sensor` | 无 | `{data,receivedAt}` | 最新传感器快照 |
| GET | `/internal/detection` | 无 | `{data,receivedAt}` | 最新检测元数据 |
| GET | `/internal/stream` | 无 | `StreamInfo` | 当前流信息 |
| POST | `/internal/stream/source` | `{mode?,sourceUrl?,path?}` | `StreamInfo + message` | 切换推流/拉流 |
| GET | `/internal/commands` | 无 | `{commands}` | 命令历史 |

### 7.1 `/internal/broadcast`

请求示例：

```json
{
  "message": {
    "type": "snapshot",
    "data": { "battery": { "percentage": 80, "voltage": 24, "current": -2, "temperature": 30 }, "imu": { "roll": 0, "pitch": 0, "yaw": 0 }, "velocity": { "linear": 0, "angular": 0 } },
    "receivedAt": 1766400000000
  }
}
```

- `type=snapshot`：使用 `message.data`，按 `sensorSchema` 再次校验，写入传感器状态；
- `type=detection`：使用 `message.data`，按 `detectionSchema` 校验，写入检测状态；
- `type=alarm`：使用 `message.result`，按 `alarmResultSchema` 校验，写入告警状态并广播；
- 其他类型返回 `400 unsupported_message`；
- `receivedAt` 缺省时使用服务端当前时间；
- 该接口只负责接收/校验/广播，不对外部调用方做用户鉴权，鉴权只有共享密钥。

### 7.2 `/internal/control`

```json
{
  "commandId": "UUID",
  "command": { "type": "stop" }
}
```

- 缺少 `commandId` 或 `command` 时返回 400 `invalid_request`。
- 命令通过共享 schema 再校验。
- 机器人离线时返回 `delivered:false`、`robotOnline:false`、`status:"dropped"`，并记录 `dropped` 命令事件。
- 在线时记录 `queued`、`sent` 并向机器人发送 `command` 消息。
- 本接口不等待 ACK，返回的是投递结果，不是最终执行结果。

### 7.3 `/internal/stream/source`

与 `POST /api/stream/source` 基本一致：内层由 Next.js 路由做部分预校验，路由将 `mode` 默认补成 `pull`。中枢会：

- `pull`：校验 `sourceUrl` 为 `rtsp://` 且不超过 500 字符，调用 MediaMTX `ensurePath(path, sourceUrl)`；
- `publish`：调用 `restorePublisher(path)`，等待机器人推流；
- 失败返回 `502 mediamtx_unreachable`；
- 成功后写入内存 `stream` 并通过 WS 广播 `stream` 消息；
- `path` 省略时为 `STREAM_PATH`。

### 7.4 `/internal/health` 示例

```bash
curl -s http://127.0.0.1:3001/internal/health
# {"ok":true,"version":1,"uptimeSec":123}
```

状态读取示例：

```bash
curl -s http://127.0.0.1:3001/internal/state \
  -H "x-internal-secret: <INTERNAL_SECRET>"
```

---

## 8. MediaMTX 视频接口

MediaMTX 是外部二进制服务，不属于 Next.js 的 REST 路由，但它是视频链路对外提供的接口层。

### 8.1 当前监听与路径

当前 [mediamtx.yml](../mediamtx.yml)：

```yaml
rtspAddress: :8554
webrtcAddress: :8889
webrtcAllowOrigins: ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:8080', 'http://127.0.0.1:8080']
hls: no
rtmp: no
srt: no
api: yes
apiAddress: 127.0.0.1:9997
paths:
  robot/cam:
    source: publisher
  robot/annotated:
    source: publisher
  local/test:
    source: publisher
```

- RTSP：`rtsp://<host>:8554/<path>`
- WHEP 拉流：`http://<host>:8889/<path>/whep`
- WHIP 推流：`http://<host>:8889/<path>/whip`
- ICE 媒体：UDP `8189`
- Control API：`http://127.0.0.1:9997`（仅本机）

### 8.2 WHEP / WHIP 信令流程

WHEP 拉流（以 `robot/cam` 为例）：

1. `POST /robot/cam/whep`，`Content-Type: application/sdp`，body 为浏览器生成的 SDP offer。
2. 成功返回 **201**、SDP answer、`Location` 和 `ETag`；`Location` 可能是相对地址，应基于请求 URL 解析。
3. 对本地 ICE 候选者逐个 `PATCH Location`，`Content-Type: application/trickle-ice-sdpfrag`，`If-Match: ETag`，body 为 `a=candidate:...`；成功返回 **204**。
4. 结束会话：`DELETE Location`，返回 200/204。
5. 媒体通过 UDP 8189 传输；不转码，编码需为 H.264 Baseline/Main 且无 B 帧。

WHIP 推流与 WHEP 信令相同，只是 URL 为 `/<path>/whip`，客户端发布 offer。当前测试路径为 `local/test`。

常用状态码：

| 状态码 | 含义 |
|---:|---|
| 201 | 会话创建成功 |
| 204 | ICE 候选者接收成功 |
| 400 | SDP/参数非法 |
| 401 | 路径要求发布鉴权（当前未配置） |
| 404 | 路径不存在或源未就绪（按需拉流时可能短暂出现） |

### 8.3 MediaMTX Control API

代码实际调用的端点：

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/v3/paths/list` | 查询所有路径运行状态，读取 `items[].name` 和 `ready` |
| GET | `/v3/config/paths/get/{name}` | 查询路径配置，不存在返回 404 |
| POST | `/v3/config/paths/add/{name}` | 新建路径 |
| PATCH | `/v3/config/paths/patch/{name}` | 更新路径的 `source`、`sourceOnDemand` |
| DELETE | `/v3/config/paths/delete/{name}` | 删除路径（代码目前未直接使用，属于 MediaMTX 自身接口） |

路径名中的 `/` 必须 URL 编码，例如 `robot/cam` → `robot%2Fcam`。代码只通过 `GET`/`PATCH`/`POST` 做路径探测、更新和创建；通过 API 的修改不会持久化，MediaMTX 重启后会恢复为 `mediamtx.yml`。

**配置状态（本轮修复后）**：`apiAddress` 已改为 `127.0.0.1:9997`，不再监听局域网；`webrtcAllowOrigins` 已从通配符收敛为本地 3000/8080 来源。RTSP/WebRTC 的发布/读取仍未配置鉴权，仍需依赖网络限制；通过服务器 IP 访问前端时，应把实际 Origin 加入 `webrtcAllowOrigins`。

---

## 9. 文档审计与修复状态

### 9.1 覆盖情况（修复后）

| 指标 | 实现数量 | OpenAPI 数量 | 状态 |
|---|---:|---:|---|
| REST 路径 | 15 | 15 | 已补齐 |
| REST 操作 | 24 | 24 | 已补齐 |
| WebSocket 入口 | 2 | 2 个扩展条目 | 已补充正确说明并经 `/docs` 面板展示 |
| 中枢内部 HTTP | 9 | 0（不属于对外 REST 规范） | 由 /docs 说明与源码维护 |
| MediaMTX 外部接口 | 外部依赖 | `x-video-protocols` | 已与当前配置对齐 |

`public/openapi.json` 现在为 OpenAPI 3.1.0、Version 1.1.0；JSON 可解析，所有 `$ref` 引用可解析。补齐的 10 个操作：`POST /api/alarm/ingest`、`GET/POST/PUT/DELETE /api/devices`、`GET/POST/DELETE /api/maps`、`GET/DELETE /api/datacenter`。

### 9.2 已修复的文档问题

| 原编号 | 修复内容 |
|---|---|
| D1 | OpenAPI 从 11 路径/14 操作补齐到 15 路径/24 操作 |
| D2 | 项目 README 的 HTTP API 表已补充 `/api/alarm/ingest` |
| D3 | `/api/alarm/history` 说明改为“当前页面不调用，数据中心使用历史记录” |
| D4 | 看板 WebSocket 消息列表补上 `detection`、`alarm` |
| D5 | MediaMTX Control API 已绑定 127.0.0.1，`x-video-protocols` 与实际监听一致 |
| D6 | 错误格式说明改为“`message` 通常在，字段校验错误可只有 `error`+`details`” |
| D7 | `sensorCount`/`commandCount` 明确为内存保留条数，不是生命周期累计 |
| D8 | `/api/alarm/latest` 的 404 原因补上文件损坏/schema 不符 |
| D9 | 时间戳字段改为 number；检测框坐标补 `minimum: 0` |
| D10 | 补充聊天图片 data URL 的 pattern/maxLength 与最后一条消息约束 |
| D11 | mock 条件补充 `MOCK_DOUBAO=1` |
| D12 | 心跳说明改为“建议 1Hz，超过 5 秒超时”；并更新为服务端接收时间判定 |
| D13 | 看板 Origin 允许 3000/8080（localhost 与 127.0.0.1） |
| D14 | 视频扩展中的 YOLO_RTSP_URL 示例改为当前 `STREAM_PATH` / `RTSP_SOURCE_URL` |
| D15 | 告警图片参数说明补上自动补 `.jpg` 和 `_NNN` 后缀 |
| D16 | `info.description` 改为当前完整功能域说明 |
| D17 | `/docs` 页面新增 WebSocket 协议面板，直接渲染 `x-websocket-endpoints` |

### 9.3 已修复的行为偏差

| 原编号 | 代码修复 |
|---|---|
| I1 | 新增 `lib/apiErrors.ts`；`hubFetch` 对非 2xx 抛 `HubRequestError`，路由统一返回 502 `hub_rejected`；网络/超时返回 503 |
| I2 | `clampInt` 对 `null`/空串返回 fallback，`GET /api/datacenter` 缺省 `pageSize=12` |
| I3 | 机器人心跳统一使用服务器接收时间判断在线，客户端 `timestamp` 不再影响超时 |
| I4 | 设备/地图/隐藏状态原子写入 `.data/repo.json`，进程重启后恢复（仍为单机文件存储，MySQL 未启用） |
| I5 | 按当前测试阶段要求，不启用用户/API 鉴权；`ROBOT_WS_TOKEN` 为空，保留风险声明 |
| I6 | 保留：`/api/alarm/history` 仍直接返回文件内容，不做逐条 schema 过滤 |
| I7 | 保留：告警抓帧极端文件系统错误仍走 Next 未捕获异常（未引入专用 500 JSON 契约） |

同时修复了原 BUG-04/06/12：持续运动 `duration=0` 不再被错误超时；心跳以服务器接收时间判定；ACK 状态不再能被迟到/乱序消息覆盖；新命令会覆盖旧运动命令。BUG-05 的中枢拒绝处理、BUG-08 的分页、BUG-14 的截图片名碰撞、BUG-10/11 的截图清理/重复分析、BUG-13 的文件持久化、BUG-15 的 ESLint、BUG-16 的启动脚本和 BUG-17 的 OpenAPI 已处理。BUG-03（无用户鉴权）按本轮“测试阶段取消鉴权”的要求保留，不作为已修复项。

### 9.4 仍保留的风险/未完成项

1. **无用户鉴权（当前测试阶段要求）**：任何能访问 3000/3001 的客户端都可以调用控制、写入和 WebSocket 接口；不要将 3000/3001/8554 暴露到公网。
2. **MediaMTX RTSP/WebRTC 仍无发布/读取鉴权**：已绑定 Control API 到本机并收敛允许 Origin，但 RTSP 8554 和 WebRTC 8889 仍依赖网络限制。
3. **MySQL 未接入**：设备/地图/隐藏状态目前是 `.data/repo.json` 单机持久化，不是 MySQL；多实例部署需要数据库。
4. **中枢内存态重启清空**：传感器、检测、告警、命令/日志历史只在中枢进程内存中，重启后清空。
5. **`/api/alarm/history` 不对数组元素逐条校验**：异常历史文件可能返回不符合 `AlarmResult` 的条目。
6. **MediaMTX 修改不持久化**：通过 API 改路径后，MediaMTX 重启仍以 `mediamtx.yml` 为准。
7. **无自动化接口回归测试集**：本轮做了构建、类型、Lint 和核心接口/协议冒烟；长期仍需补充自动化测试。

### 9.5 本轮验证记录

- `npm run typecheck`：通过。
- `npm run lint`：0 errors，2 个既有 warning（`react-hooks/exhaustive-deps`）。
- `npm run build`：通过，当前构建已包含 `/api/alarm/ingest`；`/docs` 可加载新的 OpenAPI 与 WebSocket 面板。Turbopack 输出 1 个文件追踪 warning（`.data` 文件路径），不影响构建产物。
- API 冒烟：无用户鉴权可访问；`GET /api/status`、`GET /api/datacenter`、`GET /api/control`、`GET /api/stream`、`GET /api/sensors` 均返回 200；传感器 POST 返回 200；机器人离线时控制 POST 返回 409。
- `GET /api/datacenter` 不传 `pageSize` 返回 `pageSize=12`。
- WebSocket：`/ws/dashboard` 无登录可连接并收到 `welcome`；持续 move(duration=0) 18 秒后仍为 `started`，随后 `stop` 将旧 move 标为 `completed`（被新命令覆盖）；带过期时间戳的 1Hz 心跳不会再导致误判断线。
- Nginx：8080 `/` 反向代理返回 200（需 Next.js 运行），`/.env.local` 返回 404；8088 `/.env.local`、`/ROSGO2Web/.env.local`、`/ROSGO2Web0.1v.zip` 均返回 404；8088 `/` 在 PHP-CGI 启动时正常返回仪表盘。测试后 Nginx/PHP-CGI 已停止。
- 持久化：在临时 `REPO_DATA_FILE` 上跨两个 Node 进程验证新增设备与隐藏 ID 可恢复。
- Python 智能体：`py_compile` 通过；临时目录验证“被 history 引用的旧截图不删除、未引用旧截图会删除、processed 清单能持久化”。

---

## 10. 运行状态、数据保存与一致性规则

### 10.1 中枢内存状态

以下状态仅保存在 WS 中枢进程内，重启清空：

| 数据 | 位置/上限 |
|---|---|
| 最新传感器 | 中枢 `state.sensor` |
| 传感器历史 | 中枢环形缓冲区，最多 500 条，不通过 REST 暴露历史 |
| 最新检测 | 中枢 `state.detection`，只保留最新一条 |
| 最新告警 | 中枢 `state.alarm`，只保留最新一条；`welcome` 重连补发 |
| 命令历史 | 最多 200 条，新 → 旧 |
| 日志历史 | 最多 200 条 |
| 当前流信息 | 启动时以 `.env`/默认值初始化 |
| 豆包聊天上下文 | 浏览器 `localStorage`；发送最近约 10 条，服务端不保存 |

### 10.2 磁盘文件

| 文件/目录 | 写入方 | 读取方 | 说明 |
|---|---|---|---|
| `.data/repo.json` | `/api/devices`、`/api/maps`、`/api/datacenter` | 同一 Next.js 服务 | 设备、地图、隐藏 ID 的原子文件持久化（可用 `REPO_DATA_FILE` 覆盖路径）；不进 Git |
| `yolo/image/latest.jpg` | `POST /api/alarm/snapshot` | `/api/alarm/image`、Python 智能体 | 每次告警抓帧覆盖 |
| `yolo/image/YYYYMMDD_HHMMSS.jpg` | 同上 | `/api/alarm/image`、Python 智能体 | 历史截图；同秒重名加 `_NNN` |
| `doubaominiv2/results/latest.json` | Python 智能体 | `/api/alarm/latest` | 最新分析结果 |
| `doubaominiv2/results/history.json` | Python 智能体 | `/api/alarm/history`、`/api/datacenter` | 历史分析，默认最多 50 条 |
| `doubaominiv2/results/processed.json` | Python 智能体 | Python 智能体 | 已分析截图清单，防止超出 history 上限后重启重复分析 |

### 10.3 数据库状态

- `mysql/` 目录有 Docker Compose 和建表 SQL，数据库名 `go2`，四张表：`devices`、`maps`、`data_items`、`algorithms`。
- 现在没有接入 MySQL：`/api/devices`、`/api/maps`、`/api/datacenter` 使用 `.data/repo.json` 和告警历史文件。
- 本机 MySQL80 服务当前已停止；Docker 当前未安装；因此 `mysql/docker-compose.yml` 也不能直接启动。
- `lib/repo/store.ts` 中保留了 TODO(MySQL) 的 SQL 替换草案；当前文件持久化仅保证单进程/单机重启恢复，不替代多实例数据库。

### 10.4 端口/进程检查结论

本次检查时以下端口均无监听者：

`3000`、`3001`、`8080`、`8088`、`8554`、`8889`、`9997`、`9000`。

因此当前如果直接请求 `http://localhost:3000/api/status` 或任意 API，都会得到连接失败；这是**服务未启动**，不代表接口未实现。

---

## 11. 调用示例

### 11.1 启动顺序（本地）

```bash
# 在本项目根目录
npm install                         # 已有 node_modules 时可跳过
npm run dev                         # Next :3000 + WS hub :3001
# 另开终端
python doubaominiv2/agent.py       # 可选：告警分析
mediamtx.exe mediamtx.yml           # 可选：视频
npm run fake-robot                  # 可选：模拟机器人
```

`start.cmd` 已改为使用 Node/npm 启动（不再强制依赖 Bun）；也可以使用上面的 `npm run dev` 分步方式。

### 11.2 上报传感器

```bash
curl -X POST http://localhost:3000/api/sensors \
  -H "Content-Type: application/json" \
  -d '{
    "battery": { "percentage": 78, "voltage": 24.2, "current": -2.1, "temperature": 31 },
    "imu": { "roll": 0.1, "pitch": -0.2, "yaw": 0.0 },
    "velocity": { "linear": 0.0, "angular": 0.0 },
    "state": "standing"
  }'
```

### 11.3 下发控制命令

```bash
curl -X POST http://localhost:3000/api/control \
  -H "Content-Type: application/json" \
  -d '{"type":"move","params":{"vx":0.5,"vy":0,"wz":0,"duration":0}}'
```

### 11.4 上传告警截图

```bash
curl -X POST http://localhost:3000/api/alarm/snapshot \
  -H "Content-Type: image/jpeg" \
  --data-binary @frame.jpg
```

要求：原始 JPEG、≤2MB、首字节为 `FF D8 FF`。

### 11.5 查询数据中心

```bash
curl "http://localhost:3000/api/datacenter?type=image&page=1&pageSize=12"
curl "http://localhost:3000/api/datacenter?id=20261222_153012.jpg"
```

缺省 `pageSize` 已修复为 12；如需其它页大小请显式传入 1–100。

### 11.6 智能体聊天

```bash
curl -X POST http://localhost:3000/api/agent/chat \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","text":"请说明当前告警处理建议"}]}'
```

### 11.7 机器人 WebSocket 握手消息

```json
{"type":"hello","protocolVersion":1,"robotId":"GO2-001","firmwareVersion":"1.0.0"}
{"type":"heartbeat","timestamp":1766400000000,"state":"standing","battery":78}
```

收到服务器命令后：

```json
{"type":"ack","commandId":"需要替换为 command.commandId","status":"completed"}
```

### 11.8 中枢健康检查

```bash
curl -s http://127.0.0.1:3001/internal/health
```

正常返回：

```json
{"ok":true,"version":1,"uptimeSec":123}
```

---

## 附录：接口清单速查

| # | 方法 | 路径 | 用途 | 代码状态 | 仓库内调用方/备注 |
|---:|---|---|---|---|---|
| 1 | POST | `/api/sensors` | 上报传感器数据 | 已启用 | 机器人/模拟器 |
| 2 | GET | `/api/sensors` | 查询最新传感器 | 已启用 | 当前无页面调用 |
| 3 | POST | `/api/control` | 下发控制命令 | 已启用 | 控制中心 |
| 4 | GET | `/api/control` | 查询命令历史 | 已启用 | 当前无页面调用 |
| 5 | GET | `/api/status` | 查询系统状态 | 已启用 | 当前无页面调用 |
| 6 | GET | `/api/stream` | 查询视频流信息 | 已启用 | 当前无页面调用 |
| 7 | POST | `/api/stream/source` | 切换推拉流模式 | 已启用 | 控制中心；依赖 MediaMTX |
| 8 | POST | `/api/detection` | 上报检测元数据 | 已启用 | BOX 检测端 |
| 9 | GET | `/api/detection` | 查询最新检测 | 已启用 | 当前无页面调用 |
| 10 | POST | `/api/alarm/snapshot` | 上传告警抓帧 | 已启用 | BOX 检测端 |
| 11 | POST | `/api/alarm/ingest` | 推送豆包告警 | 已启用 | Python 智能体 |
| 12 | GET | `/api/alarm/latest` | 查询最新告警 | 已启用 | 首页告警面板、弹窗兜底 |
| 13 | GET | `/api/alarm/image` | 读取告警图片 | 已启用 | 告警面板、弹窗、数据中心 |
| 14 | GET | `/api/alarm/history` | 查询告警历史 | 已启用 | 当前无页面调用；Android 文档仍引用 |
| 15 | POST | `/api/agent/chat` | 智能体聊天 | 已启用 | 智能体悬浮窗；依赖豆包 Key |
| 16 | GET | `/api/devices` | 设备列表 | 已启用 | 设备管理、设备树；`.data/repo.json` 持久化 |
| 17 | POST | `/api/devices` | 新增设备 | 已启用 | 设备表单；`.data/repo.json` 持久化 |
| 18 | PUT | `/api/devices` | 更新设备 | 已启用 | 设备设置；`.data/repo.json` 持久化 |
| 19 | DELETE | `/api/devices` | 批量删除设备 | 已启用 | 设备管理；`.data/repo.json` 持久化 |
| 20 | GET | `/api/maps` | 地图列表 | 已启用 | 地图管理、设备树；`.data/repo.json` 持久化 |
| 21 | POST | `/api/maps` | 导入地图 | 已启用 | 地图导入；`.data/repo.json` 持久化 |
| 22 | DELETE | `/api/maps` | 批量删除地图 | 已启用 | 地图管理；`.data/repo.json` 持久化 |
| 23 | GET | `/api/datacenter` | 查询/定位数据中心条目 | 已启用 | 数据中心；来源为告警历史文件 |
| 24 | DELETE | `/api/datacenter` | 隐藏数据中心条目 | 已启用 | 数据中心；隐藏 ID 持久化在 `.data/repo.json` |

其余接口：

| 类型 | 数量 | 位置 |
|---|---:|---|
| WebSocket | 2 | `/ws/robot`、`/ws/dashboard`（3001） |
| 中枢内部 HTTP | 9 | `/internal/health` 及 `/internal/*`（3001） |
| 视频外部协议 | 多协议 | MediaMTX 8554/8889/9997 |
| 已废弃服务端 YOLO | 0 | 目录保留，但无对外接口 |
| MySQL 数据接口 | 0 | 尚未接入；设备/地图/隐藏状态使用 `.data/repo.json` 文件持久化，数据中心仍读取告警历史文件 |
