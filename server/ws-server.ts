/**
 * WS 中枢（hub）—— 独立进程，默认监听 0.0.0.0:3001（机器人需从局域网连接）。
 *
 * 职责：
 *  - /ws/robot      机器狗订阅控制命令（单连接策略，新连接顶掉旧连接）
 *  - /ws/dashboard  浏览器看板接收实时推送（Origin 校验防跨站 WS 劫持）
 *  - /internal/*    供 Next.js API 调用的内部 HTTP 端点（x-internal-secret 鉴权）
 *
 * 内存状态见 store.ts；MediaMTX 交互见 mediamtx.ts。
 */
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import {
  ACK_STATUS_MAP,
  alarmResultSchema,
  controlCommandSchema,
  detectionSchema,
  robotMsgSchema,
  sensorSchema,
} from "../types";
import type {
  AlarmRecord,
  CommandEvent,
  DashboardMsg,
  DetectionRecord,
  LogEntry,
  SensorRecord,
  StreamInfo,
} from "../types";
import {
  commandList,
  hubEvents,
  pushLog,
  recordAlarm,
  recordCommandEvent,
  recordDetection,
  recordSensor,
  setStream,
  state,
} from "./store";
import {
  PROTOCOL_VERSION,
  buildAlarmMsg,
  buildCommandEventMsg,
  buildDashboardWelcome,
  buildDetectionMsg,
  buildLogMsg,
  buildRobotCommand,
  buildRobotStatusMsg,
  buildRobotWelcome,
  buildSnapshotMsg,
  buildStreamMsg,
  sendJson,
} from "./protocol";
import { ensurePath, restorePublisher, getPathState } from "./mediamtx";

// ─── 环境变量（hub 独立进程，自行加载 .env.local / .env）──────────
// 注意：process.loadEnvFile 是 Node 20.12+ 的 API，旧版本静默忽略会导致
// hub 与 Next 密钥失配、所有 /internal 401，因此必须显式告警而非吞掉。
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* 文件不存在则忽略 */
  }
  try {
    process.loadEnvFile(".env");
  } catch {
    /* 文件不存在则忽略 */
  }
} else {
  console.error(
    "[hub] 错误: 当前 Node 版本过低（加载 .env 需要 Node >= 20.12），" +
      "将以默认配置启动，INTERNAL_SECRET 等配置将失配。请升级 Node 后重启。"
  );
}

const PORT = Number(process.env.WS_PORT ?? 3001);
const HOST = process.env.WS_HOST ?? "0.0.0.0";
const INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? "rosgo2-dev-secret";
const ROBOT_WS_TOKEN = process.env.ROBOT_WS_TOKEN ?? ""; // 可选：机器人连接令牌（?token=xxx）
const WHEP_BASE = process.env.WHEP_BASE ?? "http://localhost:8889";
const STREAM_PATH = process.env.STREAM_PATH ?? "robot/cam";
const RTSP_SOURCE_URL = process.env.RTSP_SOURCE_URL ?? "";
/** BOX 端 YOLO 标注流推流路径（与 mediamtx.yml 的 robot/annotated 一致） */
const ANNOTATED_STREAM_PATH = process.env.ANNOTATED_STREAM_PATH ?? "robot/annotated";
const WS_ALLOWED_ORIGINS = (
  process.env.WS_ALLOWED_ORIGINS ?? "http://localhost:3000,http://127.0.0.1:3000"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const HELLO_TIMEOUT_MS = 3000; // 连接后必须发 hello
const HEARTBEAT_TIMEOUT_MS = 5000; // 超过该时长无心跳判离线
const COMMAND_TIMEOUT_MS = 15000; // 命令最低终态/受理超时；move 会按 duration 延长
const TERMINAL_COMMAND_STATUSES = new Set<CommandEvent["status"]>([
  "completed",
  "failed",
  "rejected",
  "timeout",
  "dropped",
]);
const TICK_MS = 2000; // 周期检查间隔
const STREAM_CHECK_MS = 5000; // MediaMTX 流状态检查间隔

if (!INTERNAL_SECRET || INTERNAL_SECRET === "rosgo2-dev-secret" || INTERNAL_SECRET === "change-me-please") {
  console.warn("[hub] 警告: 正在使用默认 INTERNAL_SECRET，生产环境请修改 .env.local 中的 INTERNAL_SECRET");
}

// ─── 流信息 ────────────────────────────────────────────────────────

function buildStreamInfo(
  path: string,
  mode: StreamInfo["mode"],
  sourceUrl: string,
  st: StreamInfo["state"]
): StreamInfo {
  return {
    path,
    mode,
    sourceUrl,
    state: st,
    checkedAt: null,
    whepUrl: `${WHEP_BASE}/${path}/whep`,
    whipUrl: `${WHEP_BASE}/${path}/whip`,
  };
}

// 启动即推流模式（与 mediamtx.yml 的 source: publisher 一致）；
// RTSP_SOURCE_URL 仅作「上次拉流地址」记忆，供前端预填输入框。
setStream(buildStreamInfo(STREAM_PATH, "publish", RTSP_SOURCE_URL, "unknown"));

// 确保 BOX 标注流路径存在（幂等：Control API 的 patch/add，MediaMTX 未启动时由 5s 探测循环重试）
let annotatedEnsured = false;
async function ensureAnnotatedPath() {
  try {
    await restorePublisher(ANNOTATED_STREAM_PATH);
    annotatedEnsured = true;
  } catch {
    /* MediaMTX 未运行，稍后重试 */
  }
}
void ensureAnnotatedPath();

// ─── 看板连接管理 ──────────────────────────────────────────────────

const dashboards = new Set<WebSocket>();
const dashboardAlive = new Map<WebSocket, boolean>();

function broadcastDashboard(msg: DashboardMsg) {
  const text = JSON.stringify(msg);
  for (const ws of dashboards) {
    if (ws.readyState === WebSocket.OPEN) ws.send(text);
  }
}

// ─── 机器人状态与命令 ──────────────────────────────────────────────

function broadcastRobotStatus(reason: "connected" | "heartbeat_timeout" | "disconnected") {
  broadcastDashboard(
    buildRobotStatusMsg({
      robotOnline: state.robot.online,
      robotId: state.robot.robotId,
      lastHeartbeatAt: state.robot.lastHeartbeatAt,
      reason,
    })
  );
}

/** 持续运动（duration=0）没有自然终态；只要机器人回过 accepted/started 就不再按“终态”超时。 */
function isContinuousMove(command: CommandEvent["command"]): boolean {
  return command.type === "move" && command.params.duration === 0;
}

function commandTimeoutMs(command: CommandEvent["command"]): number {
  if (command.type === "move") {
    if (command.params.duration === 0) return COMMAND_TIMEOUT_MS;
    return Math.max(COMMAND_TIMEOUT_MS, command.params.duration * 1000 + COMMAND_TIMEOUT_MS);
  }
  return COMMAND_TIMEOUT_MS;
}

function ackRank(status: CommandEvent["status"]): number {
  switch (status) {
    case "accepted":
      return 1;
    case "started":
      return 2;
    case "completed":
    case "failed":
    case "rejected":
      return 3;
    default:
      return 0;
  }
}

/** 新命令会抢占正在执行的运动；把上一份未终态的 move 记为 completed，避免它一直挂起或后续迟到 ACK 覆盖新状态。 */
function supersedeActiveMoves() {
  for (const ev of commandList()) {
    if (ev.command.type !== "move") continue;
    if (ev.status !== "sent" && ev.status !== "accepted" && ev.status !== "started") continue;
    recordCommandEvent({ ...ev, status: "completed", detail: "被新命令覆盖" });
  }
}

function dispatchCommand(commandId: string, command: Parameters<typeof buildRobotCommand>[2]) {
  const now = Date.now();
  const robotWs = state.robotWs;
  if (!state.robot.online || !robotWs || robotWs.readyState !== WebSocket.OPEN) {
    recordCommandEvent({
      commandId,
      timestamp: now,
      command,
      status: "dropped",
      detail: "机器人离线，命令已记录但未发送",
    });
    return { delivered: false, robotOnline: false };
  }
  supersedeActiveMoves();
  recordCommandEvent({ commandId, timestamp: now, command, status: "queued" });
  sendJson(robotWs, buildRobotCommand(commandId, now, command));
  recordCommandEvent({ commandId, timestamp: now, command, status: "sent", sentAt: now });
  return { delivered: true, robotOnline: true };
}

function handleAck(commandId: string, status: string, message?: string) {
  const existing = state.commands.get(commandId);
  if (!existing) {
    pushLog({
      source: "robot",
      level: "warn",
      message: `收到未知命令的回执: ${commandId} (${status})`,
    });
    return;
  }
  const mapped = ACK_STATUS_MAP[status];
  if (!mapped) return;

  // 终态不可逆；迟到/乱序 ACK 只能记录，不能把 timeout/completed/failed 改回 accepted/started。
  if (TERMINAL_COMMAND_STATUSES.has(existing.status)) {
    pushLog({
      source: "robot",
      level: "warn",
      message: `忽略命令 ${commandId} 的迟到 ACK: 当前=${existing.status}, 收到=${mapped}`,
    });
    return;
  }
  if (ackRank(mapped) < ackRank(existing.status)) {
    pushLog({
      source: "server",
      level: "warn",
      message: `忽略命令 ${commandId} 的乱序 ACK: 当前=${existing.status}, 收到=${mapped}`,
    });
    return;
  }

  recordCommandEvent({ ...existing, status: mapped, detail: message || undefined });
}

/** 机器人断开时，将未完成命令标记为失败 */
function failInflightCommands(detail: string) {
  for (const ev of commandList()) {
    if (ev.status === "sent" || ev.status === "accepted" || ev.status === "started") {
      recordCommandEvent({ ...ev, status: "failed", detail });
    }
  }
}

// ─── WS 连接处理 ───────────────────────────────────────────────────

function handleRobotConnection(ws: WebSocket) {
  // 单连接策略：新连接顶掉旧连接（旧连接的 close 处理器会因 state.robotWs 已更换而跳过清理）
  const prev = state.robotWs;
  if (prev && prev !== ws) {
    try {
      prev.close(4001, "已被其他机器人连接替换");
    } catch {
      /* 忽略 */
    }
  }
  state.robotWs = ws;
  state.robot.online = true;
  state.robot.robotId = null;
  state.robot.connectedAt = Date.now();
  state.robot.lastHeartbeatAt = Date.now();
  let saidHello = false;

  const helloTimer = setTimeout(() => {
    if (!saidHello) {
      try {
        ws.close(1008, "未在 3 秒内发送 hello 消息");
      } catch {
        /* 忽略 */
      }
    }
  }, HELLO_TIMEOUT_MS);

  sendJson(ws, buildRobotWelcome(Date.now()));

  ws.on("message", (raw) => {
    let msg: unknown;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      try {
        ws.close(1008, "无效 JSON");
      } catch {
        /* 忽略 */
      }
      return;
    }
    const parsed = robotMsgSchema.safeParse(msg);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      try {
        ws.close(1008, `消息格式错误: ${first ? `${first.path.join(".")} ${first.message}` : "未知"}`);
      } catch {
        /* 忽略 */
      }
      return;
    }
    const m = parsed.data;
    switch (m.type) {
      case "hello": {
        if (m.protocolVersion !== PROTOCOL_VERSION) {
          try {
            ws.close(1008, `协议版本不匹配（需要 ${PROTOCOL_VERSION}，收到 ${m.protocolVersion}）`);
          } catch {
            /* 忽略 */
          }
          return;
        }
        saidHello = true;
        state.robot.robotId = m.robotId;
        pushLog({
          source: "server",
          level: "info",
          message: `机器人 ${m.robotId} 已上线（固件 ${m.firmwareVersion ?? "未知"}）`,
        });
        broadcastRobotStatus("connected");
        break;
      }
      case "heartbeat": {
        // 在线超时只认服务器接收时间；机器人 timestamp 不能作为存活依据。
        state.robot.lastHeartbeatAt = Date.now();
        state.robot.lastHeartbeatInfo = { state: m.state, battery: m.battery };
        break;
      }
      case "ack":
        handleAck(m.commandId, m.status, m.message);
        break;
      case "log":
        pushLog({ source: "robot", level: m.level, message: m.message });
        break;
    }
  });

  ws.on("close", (code) => {
    clearTimeout(helloTimer);
    if (state.robotWs === ws) {
      state.robotWs = null;
      state.robot.online = false;
      state.robot.robotId = null;
      state.robot.lastHeartbeatInfo = null;
      const reason: "heartbeat_timeout" | "disconnected" =
        code === 4000 ? "heartbeat_timeout" : "disconnected";
      failInflightCommands("机器人断开连接");
      pushLog({ source: "server", level: "warn", message: "机器人已断开连接" });
      broadcastRobotStatus(reason);
    }
  });

  ws.on("error", () => {
    /* close 事件会处理清理 */
  });
}

function handleDashboardConnection(ws: WebSocket) {
  dashboards.add(ws);
  dashboardAlive.set(ws, true);
  ws.on("pong", () => dashboardAlive.set(ws, true));
  ws.on("close", () => {
    dashboards.delete(ws);
    dashboardAlive.delete(ws);
  });
  ws.on("error", () => {
    dashboards.delete(ws);
    dashboardAlive.delete(ws);
  });

  sendJson(
    ws,
    buildDashboardWelcome({
      robotOnline: state.robot.online,
      robotId: state.robot.robotId,
      lastHeartbeatAt: state.robot.lastHeartbeatAt,
      lastSensorAt: state.sensor?.receivedAt ?? null,
      stream: state.stream,
      detection: state.detection,
      alarm: state.alarm,
      commands: commandList(),
      logs: state.logs,
    })
  );
}

// 中枢事件 → 看板广播
hubEvents.on("snapshot", (record: SensorRecord) => {
  broadcastDashboard(buildSnapshotMsg(record));
});
hubEvents.on("detection", (record: DetectionRecord) => {
  broadcastDashboard(buildDetectionMsg(record));
});
hubEvents.on("alarm", (record: AlarmRecord) => {
  broadcastDashboard(buildAlarmMsg(record));
});
hubEvents.on("commandEvent", (event: CommandEvent) => {
  broadcastDashboard(buildCommandEventMsg(event));
});
hubEvents.on("log", (entry: LogEntry) => {
  broadcastDashboard(buildLogMsg(entry));
});
hubEvents.on("stream", (stream: StreamInfo) => {
  broadcastDashboard(buildStreamMsg(stream));
});

// ─── 内部 HTTP 端点 ────────────────────────────────────────────────

function checkSecret(req: http.IncomingMessage): boolean {
  const got = req.headers["x-internal-secret"];
  if (typeof got !== "string" || got.length !== INTERNAL_SECRET.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(INTERNAL_SECRET));
}

function json(res: http.ServerResponse, status: number, body: unknown) {
  if (res.writableEnded) return;
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJson(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 1024 * 1024) throw new Error("body_too_large");
    chunks.push(chunk as Buffer);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function zodDetails(issues: { path: PropertyKey[]; message: string }[]): string[] {
  return issues.map((i) => `${i.path.join(".") || "(根)"}: ${i.message}`);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const path = url.pathname;

  if (path === "/internal/health" && req.method === "GET") {
    return json(res, 200, {
      ok: true,
      version: PROTOCOL_VERSION,
      uptimeSec: Math.floor(process.uptime()),
    });
  }

  if (!path.startsWith("/internal/")) return json(res, 404, { error: "not_found" });
  if (!checkSecret(req)) return json(res, 401, { error: "invalid_secret" });

  try {
    switch (`${req.method} ${path}`) {
      case "POST /internal/broadcast": {
        const body = (await readJson(req)) as {
          message?: { type?: string; data?: unknown; result?: unknown; receivedAt?: number };
        };
        if (body.message?.type === "snapshot" && body.message.data) {
          const parsed = sensorSchema.safeParse(body.message.data);
          if (!parsed.success) {
            return json(res, 400, {
              error: "invalid_sensor_data",
              details: zodDetails(parsed.error.issues),
            });
          }
          recordSensor(parsed.data, body.message.receivedAt ?? Date.now());
          return json(res, 200, { ok: true, robotOnline: state.robot.online });
        }
        if (body.message?.type === "detection" && body.message.data) {
          const parsed = detectionSchema.safeParse(body.message.data);
          if (!parsed.success) {
            return json(res, 400, {
              error: "invalid_detection_data",
              details: zodDetails(parsed.error.issues),
            });
          }
          recordDetection(parsed.data, body.message.receivedAt ?? Date.now());
          return json(res, 200, { ok: true, robotOnline: state.robot.online });
        }
        if (body.message?.type === "alarm" && body.message.result) {
          const parsed = alarmResultSchema.safeParse(body.message.result);
          if (!parsed.success) {
            return json(res, 400, {
              error: "invalid_alarm_data",
              details: zodDetails(parsed.error.issues),
            });
          }
          recordAlarm(parsed.data, body.message.receivedAt ?? Date.now());
          return json(res, 200, { ok: true, robotOnline: state.robot.online });
        }
        return json(res, 400, { error: "unsupported_message" });
      }

      case "POST /internal/control": {
        const body = (await readJson(req)) as {
          commandId?: string;
          command?: unknown;
        };
        if (!body.commandId || body.command === undefined) {
          return json(res, 400, { error: "invalid_request", message: "缺少 commandId 或 command" });
        }
        const parsed = controlCommandSchema.safeParse(body.command);
        if (!parsed.success) {
          return json(res, 400, {
            error: "invalid_command",
            details: zodDetails(parsed.error.issues),
          });
        }
        const result = dispatchCommand(body.commandId, parsed.data);
        return json(res, 200, {
          ...result,
          status: result.delivered ? "queued" : "dropped",
        });
      }

      case "GET /internal/state": {
        return json(res, 200, {
          robotOnline: state.robot.online,
          robotId: state.robot.robotId,
          lastHeartbeatAt: state.robot.lastHeartbeatAt,
          lastSensorAt: state.sensor?.receivedAt ?? null,
          serverTime: Date.now(),
          stream: state.stream,
          sensorCount: state.sensorHistory.length,
          commandCount: state.commandOrder.length,
        });
      }

      case "GET /internal/sensor": {
        return json(res, 200, {
          data: state.sensor?.data ?? null,
          receivedAt: state.sensor?.receivedAt ?? null,
        });
      }

      case "GET /internal/detection": {
        return json(res, 200, {
          data: state.detection?.data ?? null,
          receivedAt: state.detection?.receivedAt ?? null,
        });
      }

      case "GET /internal/stream": {
        return json(res, 200, state.stream ?? buildStreamInfo(STREAM_PATH, "publish", RTSP_SOURCE_URL, "unknown"));
      }

      case "POST /internal/stream/source": {
        const body = (await readJson(req)) as {
          mode?: "publish" | "pull";
          sourceUrl?: string;
          path?: string;
        };
        // 兼容旧调用：body 只传 sourceUrl 等价于 mode: "pull"
        const mode = body.mode ?? "pull";
        if (mode !== "publish" && mode !== "pull") {
          return json(res, 400, {
            error: "invalid_mode",
            message: "mode 必须是 publish 或 pull",
          });
        }
        const path = body.path ?? STREAM_PATH;

        if (mode === "pull") {
          if (!body.sourceUrl || !/^rtsp:\/\//i.test(body.sourceUrl) || body.sourceUrl.length > 500) {
            return json(res, 400, {
              error: "invalid_source",
              message: "必须是 rtsp:// 开头的地址（长度不超过 500）",
            });
          }
          try {
            await ensurePath(path, body.sourceUrl);
          } catch {
            return json(res, 502, {
              error: "mediamtx_unreachable",
              message: `MediaMTX 控制 API 不可用（${process.env.MEDIAMTX_API ?? "http://127.0.0.1:9997"}），请确认 MediaMTX 已启动`,
            });
          }
          const stream = buildStreamInfo(path, "pull", body.sourceUrl, "restarting");
          setStream(stream);
          return json(res, 200, {
            ...stream,
            message: "已切换为拉流模式，视频将短暂断开后自动重连",
          });
        }

        // mode === "publish"：恢复 source: publisher，等机器人推流
        try {
          await restorePublisher(path);
        } catch {
          return json(res, 502, {
            error: "mediamtx_unreachable",
            message: `MediaMTX 控制 API 不可用（${process.env.MEDIAMTX_API ?? "http://127.0.0.1:9997"}），请确认 MediaMTX 已启动`,
          });
        }
        const stream = buildStreamInfo(
          path,
          "publish",
          state.stream?.sourceUrl ?? RTSP_SOURCE_URL, // 保留拉流地址记忆
          "restarting"
        );
        setStream(stream);
        return json(res, 200, {
          ...stream,
          message: `已切换为推流模式，请由机器人推流到 ${path}`,
        });
      }

      case "GET /internal/commands": {
        return json(res, 200, { commands: commandList() });
      }

      default:
        return json(res, 404, { error: "not_found" });
    }
  } catch (err) {
    if ((err as Error).message === "body_too_large") {
      return json(res, 413, { error: "body_too_large" });
    }
    if ((err as Error).message?.includes("JSON")) {
      return json(res, 400, { error: "bad_json" });
    }
    return json(res, 500, { error: "internal_error" });
  }
});

// ─── WebSocket 升级路由 ────────────────────────────────────────────

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  if (url.pathname === "/ws/robot") {
    if (ROBOT_WS_TOKEN) {
      if (url.searchParams.get("token") !== ROBOT_WS_TOKEN) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
    }
    wss.handleUpgrade(req, socket, head, (ws) => handleRobotConnection(ws));
    return;
  }

  if (url.pathname === "/ws/dashboard") {
    const origin = req.headers.origin;
    if (!origin || !WS_ALLOWED_ORIGINS.includes(origin)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => handleDashboardConnection(ws));
    return;
  }

  socket.destroy();
});

// ─── 周期检查：心跳超时 / 命令超时 / keepalive / 流状态 ─────────────

const timers: NodeJS.Timeout[] = [];

timers.push(
  setInterval(() => {
    const now = Date.now();

    // 机器人心跳超时
    if (
      state.robot.online &&
      state.robot.lastHeartbeatAt !== null &&
      now - state.robot.lastHeartbeatAt > HEARTBEAT_TIMEOUT_MS &&
      state.robotWs
    ) {
      try {
        state.robotWs.close(4000, "心跳超时");
      } catch {
        /* close 处理器完成清理 */
      }
    }

    // 命令超时：duration=0 只有从未被机器人受理（仍为 sent）才超时；
    // 一旦 accepted/started，持续运动可以一直运行，直到被新命令覆盖或机器人主动结束。
    for (const ev of commandList()) {
      if (
        (ev.status === "sent" || ev.status === "accepted" || ev.status === "started") &&
        ev.sentAt !== undefined
      ) {
        const continuous = isContinuousMove(ev.command);
        if (continuous && ev.status !== "sent") continue;
        if (now - ev.sentAt > commandTimeoutMs(ev.command)) {
          recordCommandEvent({
            ...ev,
            status: "timeout",
            detail: continuous
              ? "15 秒内未收到机器人受理回执"
              : "超过命令执行期限仍未收到终态回执",
          });
        }
      }
    }

    // 看板 keepalive（无 pong 则断开）；机器人仅 ping 保活，在线判定靠应用层心跳
    for (const [ws, alive] of dashboardAlive) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (!alive) {
        ws.terminate();
        continue;
      }
      dashboardAlive.set(ws, false);
      ws.ping();
    }
    if (state.robotWs && state.robotWs.readyState === WebSocket.OPEN) {
      state.robotWs.ping();
    }
  }, TICK_MS)
);

// MediaMTX 流状态探测（仅当状态发生变化时推送）；
// 顺带兜底重试确保标注流路径存在（MediaMTX 晚于 hub 启动时）
timers.push(
  setInterval(async () => {
    if (!annotatedEnsured) void ensureAnnotatedPath();
    if (!state.stream) return;
    try {
      const { ready } = await getPathState(state.stream.path);
      const next = ready ? "up" : "down";
      if (state.stream.state !== next) {
        setStream({ ...state.stream, state: next, checkedAt: Date.now() });
      }
    } catch {
      /* MediaMTX 未运行等情况静默忽略，前端以 stream 配置为准 */
    }
  }, STREAM_CHECK_MS)
);

// ─── 优雅关闭 ──────────────────────────────────────────────────────

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("[hub] 正在关闭...");
  broadcastDashboard(
    buildLogMsg({
      source: "server",
      level: "warn",
      message: "服务器正在关闭",
      timestamp: Date.now(),
    })
  );
  for (const ws of dashboards) {
    try {
      ws.close(1001, "服务器关闭");
    } catch {
      /* 忽略 */
    }
  }
  if (state.robotWs) {
    try {
      state.robotWs.close(1001, "服务器关闭");
    } catch {
      /* 忽略 */
    }
  }
  for (const t of timers) clearInterval(t);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.listen(PORT, HOST, () => {
  console.log(`[hub] WS 中枢已启动: ws://${HOST}:${PORT} (robot: /ws/robot, dashboard: /ws/dashboard)`);
  console.log(`[hub] 内部 HTTP 端点: http://127.0.0.1:${PORT}/internal/*`);
  console.log(`[hub] 视频流路径: ${STREAM_PATH} (RTSP 源: ${RTSP_SOURCE_URL || "未配置"})`);
  console.log(`[hub] 标注流路径: ${ANNOTATED_STREAM_PATH} (BOX 端 RTSP 推流)`);
});
