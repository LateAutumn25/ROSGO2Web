/**
 * fake-robot —— 开发自测用模拟器（模拟宇树 Go2 机器人端行为，非机器人端参考实现）。
 *
 * 行为：
 *  - WebSocket 订阅 /ws/robot 控制命令，按协议发送 hello / heartbeat / ack / log
 *  - 收到 move 后速度平滑趋近目标值并计入传感器数据（看板可见速度/位置变化）
 *  - 每 500ms POST 传感器数据到 /api/sensors（2Hz）
 *  - duration>0 的命令到时自动停止；estop 立即停车并进入急停状态
 *
 * 用法：先 `npm run dev`，再另开终端 `npm run fake-robot`
 * 环境变量：WS_URL / API_BASE / ROBOT_ID / ROBOT_WS_TOKEN
 */
import WebSocket from "ws";

// npm run fake-robot 由 Node 启动，自动加载项目根 .env.local，方便直接复用 ROBOT_WS_TOKEN。
if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    /* .env.local 不存在时忽略 */
  }
}

const WS_URL = process.env.WS_URL ?? "ws://localhost:3001/ws/robot";
const API_BASE = process.env.API_BASE ?? "http://localhost:3000";
const ROBOT_ID = process.env.ROBOT_ID ?? "GO2-FAKE-01";
const TOKEN = process.env.ROBOT_WS_TOKEN ?? ""; // 可选：与 hub 的 /ws/robot 令牌对应

const log = (...args) => console.log(`[${new Date().toISOString()}]`, ...args);

// ─── 模拟状态 ────────────────────────────────────────────────────────

const sim = {
  battery: 86.4,
  commanded: { vx: 0, vy: 0, wz: 0 },
  actual: { vx: 0, vy: 0, wz: 0 },
  pos: { x: 0, y: 0, z: 0.35 },
  yaw: 0,
  t: 0,
  moveUntil: 0, // 定时移动的结束时刻（ms）
  state: "standing", // 机器人状态
  estopUntil: 0,
};

function applyCommand(cmd) {
  switch (cmd.type) {
    case "move": {
      sim.commanded = { vx: cmd.params.vx, vy: cmd.params.vy, wz: cmd.params.wz };
      sim.moveUntil = cmd.params.duration > 0 ? Date.now() + cmd.params.duration * 1000 : 0;
      sim.state = "walking";
      log(`  移动命令: vx=${cmd.params.vx} vy=${cmd.params.vy} wz=${cmd.params.wz} duration=${cmd.params.duration}`);
      break;
    }
    case "stop":
      sim.commanded = { vx: 0, vy: 0, wz: 0 };
      sim.moveUntil = 0;
      sim.state = "standing";
      log("  停止");
      break;
    case "stand":
      sim.state = "standing";
      log("  站立");
      break;
    case "sit":
      sim.commanded = { vx: 0, vy: 0, wz: 0 };
      sim.state = "sitting";
      log("  趴下");
      break;
    case "estop":
      sim.commanded = { vx: 0, vy: 0, wz: 0 };
      sim.moveUntil = 0;
      sim.state = "estop";
      sim.estopUntil = Date.now() + 3000;
      log("  ⚠ 急停！");
      break;
    case "mode":
      log(`  模式切换: ${cmd.params.mode}${cmd.params.speedLevel ? ` (${cmd.params.speedLevel} 档)` : ""}`);
      break;
  }
}

// ─── 传感器数据 ──────────────────────────────────────────────────────

function currentState() {
  if (sim.estopUntil > Date.now()) return "estop";
  if (sim.moveUntil > Date.now() || sim.state === "walking") return "walking";
  return sim.state === "sitting" ? "sitting" : "standing";
}

function tickSensor(dt) {
  // 速度平滑趋近目标
  for (const k of ["vx", "vy", "wz"]) {
    sim.actual[k] += (sim.commanded[k] - sim.actual[k]) * Math.min(1, 0.4 * dt * 2);
  }
  // 定时移动到时 → 自动停止
  if (sim.moveUntil > 0 && Date.now() > sim.moveUntil) {
    sim.moveUntil = 0;
    sim.commanded = { vx: 0, vy: 0, wz: 0 };
    if (sim.state === "walking") sim.state = "standing";
    log("  定时移动结束，自动停止");
  }
  // 位置积分（车体系，忽略航向旋转）
  sim.pos.x += sim.actual.vx * dt;
  sim.pos.y += sim.actual.vy * dt;
  sim.yaw = (sim.yaw + (sim.actual.wz * dt * 180) / Math.PI + 540) % 360 - 180;
  sim.t += dt;
  sim.battery = Math.max(20, sim.battery - 0.001 * dt); // 缓慢放电

  const noise = (amp) => (Math.random() * 2 - 1) * amp;
  const moving = Math.hypot(sim.actual.vx, sim.actual.vy) > 0.05 || Math.abs(sim.actual.wz) > 0.05;
  const baseTorque = moving ? 0.8 : 0.15;

  const motorIds = [
    ["FR_0", "右前髋"], ["FR_1", "右前大腿"], ["FR_2", "右前小腿"],
    ["FL_0", "左前髋"], ["FL_1", "左前大腿"], ["FL_2", "左前小腿"],
    ["RR_0", "右后髋"], ["RR_1", "右后大腿"], ["RR_2", "右后小腿"],
    ["RL_0", "左后髋"], ["RL_1", "左后大腿"], ["RL_2", "左后小腿"],
  ];

  return {
    timestamp: Date.now(),
    battery: {
      percentage: Math.round(sim.battery * 10) / 10,
      voltage: 29.3 + noise(0.2),
      current: -2.1 + noise(0.4),
      temperature: 37.5 + noise(0.4),
      status: "discharging",
    },
    imu: {
      roll: 2 * Math.sin(sim.t / 3) + noise(0.1),
      pitch: 1.5 * Math.sin(sim.t / 2.7) + noise(0.1),
      yaw: Math.round(sim.yaw * 10) / 10,
      accel: { x: noise(0.3), y: noise(0.3), z: 9.81 + noise(0.1) },
      gyro: { x: noise(0.05), y: noise(0.05), z: sim.actual.wz + noise(0.02) },
    },
    velocity: {
      linear: Math.round(Math.hypot(sim.actual.vx, sim.actual.vy) * 100) / 100,
      angular: Math.round(sim.actual.wz * 100) / 100,
    },
    position: { x: sim.pos.x, y: sim.pos.y, z: sim.pos.z },
    motors: motorIds.map(([id, name]) => ({
      id,
      name,
      torque: Math.round((baseTorque + noise(0.3)) * 100) / 100,
      temperature: Math.round((41.2 + noise(1.5)) * 10) / 10,
      fault: false,
    })),
    state: currentState(),
  };
}

// ─── 主流程 ──────────────────────────────────────────────────────────

let ws = null;
let running = true;
let sensorErrors = 0;
let ackSeq = 0;

async function sendSensor(payload) {
  try {
    const res = await fetch(`${API_BASE}/api/sensors`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok && sensorErrors++ % 20 === 0) {
      log(`  ⚠ 传感器上报失败 HTTP ${res.status}（Web 服务是否已启动？）`);
    }
  } catch {
    if (sensorErrors++ % 20 === 0) log("  ⚠ 无法连接 Web 服务（npm run dev 是否已启动？）");
  }
}

function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

async function main() {
  const url = TOKEN ? `${WS_URL}?token=${encodeURIComponent(TOKEN)}` : WS_URL;
  log(`模拟器启动: ${ROBOT_ID}`);
  log(`  WS 订阅: ${url}`);
  log(`  传感器上报: ${API_BASE}/api/sensors`);

  ws = new WebSocket(url);

  ws.on("open", () => {
    log("WS 已连接，发送 hello");
    send({
      type: "hello",
      protocolVersion: 1,
      robotId: ROBOT_ID,
      firmwareVersion: "fake-1.0.0",
    });
    send({ type: "log", level: "info", message: "模拟器上线" });
  });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      log("  ⚠ 收到无效 JSON:", raw.toString());
      return;
    }
    if (msg.type === "welcome") {
      log(`收到 welcome（协议版本 ${msg.protocolVersion}）`);
    } else if (msg.type === "command") {
      log(`收到命令 [${msg.commandId}] ${JSON.stringify(msg.command)}`);
      applyCommand(msg.command);
      // ack 生命周期：accepted → started → completed
      const seq = ++ackSeq;
      const ack = (status, message = "") =>
        send({ type: "ack", commandId: msg.commandId, status, message, timestamp: Date.now() });
      setTimeout(() => seq === ackSeq && ack("accepted"), 100);
      setTimeout(() => seq === ackSeq && ack("started"), 300);
      // duration=0 的持续运动没有自然终态，不能提前发 completed；
      // 服务端会保持运行态，并在下一条命令到来时把旧 move 覆盖为 completed。
      const durationMs =
        msg.command.type === "move" && msg.command.params.duration > 0
          ? msg.command.params.duration * 1000
          : msg.command.type === "move"
            ? 0
            : 1200;
      if (durationMs > 0) {
        setTimeout(() => seq === ackSeq && ack("completed"), Math.max(1200, durationMs));
      }
    } else {
      log("收到未知消息:", JSON.stringify(msg));
    }
  });

  ws.on("close", (code, reason) => {
    if (!running) return;
    const why = reason?.toString() ?? "";
    log(`WS 已断开 (code=${code} ${why})`);
    if (code === 4001) log("  ⚠ 被其他机器人连接顶掉（hub 单连接策略）");
    process.exit(1);
  });

  ws.on("error", (err) => {
    log("WS 错误:", err.message);
  });

  // 心跳 1Hz
  setInterval(() => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      send({ type: "heartbeat", timestamp: Date.now(), state: currentState(), battery: Math.round(sim.battery) });
    }
  }, 1000);

  // 传感器 2Hz
  const dt = 0.5;
  setInterval(() => {
    void sendSensor(tickSensor(dt));
  }, 500);
}

process.on("SIGINT", () => {
  running = false;
  log("模拟器退出");
  try {
    ws?.close(1000, "模拟器退出");
  } catch {
    /* 忽略 */
  }
  setTimeout(() => process.exit(0), 100);
});

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
