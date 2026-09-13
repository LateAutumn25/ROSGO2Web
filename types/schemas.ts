/**
 * 共享 zod schema —— Next.js API 与 WS 中枢共用同一份校验
 * 全部使用中文错误信息，机器人端对接时可直接参考。
 */
import { z } from "zod";

// ─── 传感器数据（POST /api/sensors 请求体）──────────────────────────

export const ROBOT_STATES = [
  "idle",
  "standing",
  "sitting",
  "walking",
  "trotting",
  "error",
  "estop",
] as const;

export const vec3Schema = z.object({
  x: z.number({ error: "x 必须是数字" }),
  y: z.number({ error: "y 必须是数字" }),
  z: z.number({ error: "z 必须是数字" }),
});

export const batterySchema = z.object({
  percentage: z
    .number({ error: "电量百分比必须是数字" })
    .min(0, { error: "电量百分比必须在 0-100 之间" })
    .max(100, { error: "电量百分比必须在 0-100 之间" }),
  voltage: z
    .number({ error: "电压必须是数字" })
    .min(0, { error: "电压必须在 0-60V 之间" })
    .max(60, { error: "电压必须在 0-60V 之间" }),
  current: z
    .number({ error: "电流必须是数字" })
    .min(-30, { error: "电流必须在 ±30A 之间" })
    .max(30, { error: "电流必须在 ±30A 之间" }),
  temperature: z
    .number({ error: "电池温度必须是数字" })
    .min(-20, { error: "电池温度必须在 -20~120°C 之间" })
    .max(120, { error: "电池温度必须在 -20~120°C 之间" }),
  status: z.enum(["charging", "discharging", "idle", "fault"]).optional(),
});

export const imuSchema = z.object({
  roll: z.number().min(-180).max(180, { error: "横滚角必须在 -180~180 度之间" }),
  pitch: z.number().min(-180).max(180, { error: "俯仰角必须在 -180~180 度之间" }),
  yaw: z.number().min(-180).max(180, { error: "偏航角必须在 -180~180 度之间" }),
  accel: vec3Schema.optional(), // m/s²
  gyro: vec3Schema.optional(), // rad/s
});

export const velocitySchema = z.object({
  linear: z
    .number({ error: "线速度必须是数字" })
    .min(-5, { error: "线速度必须在 ±5 m/s 之间" })
    .max(5, { error: "线速度必须在 ±5 m/s 之间" }),
  angular: z
    .number({ error: "角速度必须是数字" })
    .min(-8, { error: "角速度必须在 ±8 rad/s 之间" })
    .max(8, { error: "角速度必须在 ±8 rad/s 之间" }),
});

export const motorSchema = z.object({
  id: z.string().min(1, { error: "电机 id 不能为空" }).max(32),
  name: z.string().max(32).optional(), // 可由机器人覆盖默认中文名
  torque: z.number().min(-200).max(200, { error: "电机扭矩必须在 ±200 N·m 之间" }),
  temperature: z.number().min(-20).max(200, { error: "电机温度必须在 -20~200°C 之间" }),
  fault: z.boolean().optional(),
});

export const sensorSchema = z.object({
  timestamp: z.number().optional(), // 机器人时钟 ms，缺省由服务器补打 receivedAt
  battery: batterySchema,
  imu: imuSchema,
  velocity: velocitySchema,
  position: vec3Schema.optional(), // 里程计坐标 m
  motors: z.array(motorSchema).max(20, { error: "电机数量最多 20 个" }).optional(),
  state: z.enum(ROBOT_STATES).optional(),
});

export type SensorData = z.infer<typeof sensorSchema>;

// ─── 控制命令（POST /api/control 请求体）────────────────────────────

/**
 * 坐标系约定（宇树车体系）：vx 前进为正、vy 左移为正、wz 逆时针为正（单位 rad/s）。
 * duration 单位秒；0 表示持续执行，直到收到下一条 move/stop/estop。
 */
export const moveParamsSchema = z.object({
  vx: z
    .number({ error: "vx 必须是数字" })
    .min(-5, { error: "vx 必须在 ±5 m/s 之间" })
    .max(5, { error: "vx 必须在 ±5 m/s 之间" }),
  vy: z
    .number({ error: "vy 必须是数字" })
    .min(-5, { error: "vy 必须在 ±5 m/s 之间" })
    .max(5, { error: "vy 必须在 ±5 m/s 之间" }),
  wz: z
    .number({ error: "wz 必须是数字" })
    .min(-8, { error: "wz 必须在 ±8 rad/s 之间" })
    .max(8, { error: "wz 必须在 ±8 rad/s 之间" }),
  duration: z
    .number({ error: "duration 必须是数字" })
    .min(0, { error: "duration 必须在 0-60 秒之间" })
    .max(60, { error: "duration 必须在 0-60 秒之间" }),
});

export const controlCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("move"), params: moveParamsSchema }),
  z.object({ type: z.literal("stop"), params: z.object({}).optional() }),
  z.object({ type: z.literal("stand"), params: z.object({}).optional() }),
  z.object({ type: z.literal("sit"), params: z.object({}).optional() }),
  z.object({ type: z.literal("estop"), params: z.object({}).optional() }),
  z.object({
    type: z.literal("mode"),
    params: z.object({
      mode: z.enum(["walk", "trot", "run", "stand", "stair"], {
        error: "mode 必须是 walk/trot/run/stand/stair 之一",
      }),
      speedLevel: z
        .number()
        .int({ error: "speedLevel 必须是整数" })
        .min(1)
        .max(3)
        .optional(),
    }),
  }),
]);

export type ControlCommand = z.infer<typeof controlCommandSchema>;

// ─── 命令生命周期状态 ──────────────────────────────────────────────

export const COMMAND_STATUSES = [
  "queued",
  "sent",
  "accepted",
  "rejected",
  "started",
  "completed",
  "failed",
  "timeout",
  "dropped",
] as const;

export type CommandStatus = (typeof COMMAND_STATUSES)[number];

/** 机器人 ack 状态 → 命令生命周期状态 */
export const ACK_STATUS_MAP: Record<string, CommandStatus> = {
  accepted: "accepted",
  rejected: "rejected",
  started: "started",
  completed: "completed",
  failed: "failed",
};

// ─── 机器人 WS 消息（/ws/robot，机器人 → 服务器）────────────────────

export const robotMsgSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("hello"),
    protocolVersion: z.number().int({ error: "protocolVersion 必须是整数" }),
    robotId: z.string().min(1, { error: "robotId 不能为空" }).max(64),
    firmwareVersion: z.string().max(64).optional(),
  }),
  z.object({
    type: z.literal("heartbeat"),
    timestamp: z.number().optional(),
    state: z.string().max(32).optional(),
    battery: z.number().min(0).max(100).optional(),
  }),
  z.object({
    type: z.literal("ack"),
    commandId: z.string().min(1, { error: "commandId 不能为空" }).max(64),
    status: z.enum(["accepted", "rejected", "started", "completed", "failed"], {
      error: "ack 状态必须是 accepted/rejected/started/completed/failed 之一",
    }),
    message: z.string().max(200).optional(),
    timestamp: z.number().optional(),
  }),
  z.object({
    type: z.literal("log"),
    level: z.enum(["info", "warn", "error"]),
    message: z.string().max(500),
  }),
]);

export type RobotMsg = z.infer<typeof robotMsgSchema>;

// ─── BOX 端检测元数据（POST /api/detection 请求体）────────────────────
// BOX 板本地推理后，把标注帧推流（RTSP robot/annotated）的同时上报
// 每帧的检测结果：时间戳（与推流帧同源同帧）、坐标、置信度。

export const detectionBoxSchema = z
  .object({
    cls: z.number().int().min(0).max(9999, { error: "cls 必须是 0-9999 的整数" }),
    label: z.string().min(1).max(64, { error: "label 最长 64 字符" }).optional(),
    conf: z.number().min(0).max(1, { error: "conf 必须在 0-1 之间" }),
    x1: z.number().min(0, { error: "x1 不能为负" }),
    y1: z.number().min(0, { error: "y1 不能为负" }),
    x2: z.number().min(0, { error: "x2 不能为负" }),
    y2: z.number().min(0, { error: "y2 不能为负" }),
  })
  .refine((b) => b.x1 < b.x2 && b.y1 < b.y2, {
    error: "坐标必须满足 x1<x2 且 y1<y2",
  });

export const detectionSchema = z
  .object({
    // BOX 时钟 ms（该帧被推理/标注的时刻），与推流帧上烧录的水印同源；
    // 缺省时由服务器补打 receivedAt（此时无法计算传输延迟）
    timestamp: z.number().min(0, { error: "timestamp 不能为负" }).optional(),
    width: z.number().int().min(1).max(16384, { error: "width 必须是 1-16384 的整数" }),
    height: z.number().int().min(1).max(16384, { error: "height 必须是 1-16384 的整数" }),
    max_conf: z.number().min(0).max(1, { error: "max_conf 必须在 0-1 之间" }),
    boxes: z.array(detectionBoxSchema).max(100, { error: "检测框最多 100 个" }),
  })
  .superRefine((d, ctx) => {
    d.boxes.forEach((b, i) => {
      if (b.x2 > d.width || b.y2 > d.height) {
        ctx.addIssue({
          path: ["boxes", i],
          code: "custom",
          message: "检测框坐标超出分辨率范围",
        });
      }
    });
  });

export type DetectionData = z.infer<typeof detectionSchema>;

// ─── 告警分析结果（doubaominiv2 产出，报警页 / 智能体页展示）────────

/** 警报等级：绿 < 黄 < 红 < 紫（低 → 高） */
export const ALERT_LEVELS = ["绿", "黄", "红", "紫"] as const;
export type AlertLevel = (typeof ALERT_LEVELS)[number];

export const alarmResultSchema = z.object({
  image: z.string().min(1, { error: "image 不能为空" }),
  alert_level: z.enum(ALERT_LEVELS, { error: "警报等级必须是 绿/黄/红/紫 之一" }),
  description: z.string().min(1, { error: "description 不能为空" }),
  suggestion: z.string().min(1, { error: "suggestion 不能为空" }),
  created_at: z.string().optional(), // 截图时间（如 2026-09-06 14:30:22）
  analyzed_at: z.string().optional(), // 豆包分析时间（ISO）
});

export type AlarmResult = z.infer<typeof alarmResultSchema>;

// ─── 智能体聊天（POST /api/agent/chat 请求体）───────────────────────

export const agentChatSchema = z.object({
  /** 历史消息平铺（新 → 旧），图片只允许出现在最后一条用户消息 */
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(4000, { error: "单条消息最多 4000 字" }),
      }),
    )
    .max(20, { error: "消息数量最多 20 条" })
    .optional(),
  /** 最后一条用户消息附带的图片（data URL，jpeg/png/webp，≤6MB） */
  imageBase64: z
    .string()
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, {
      error: "图片必须是 data:image/(jpeg|png|webp);base64 格式",
    })
    .max(8_400_000, { error: "图片最大 6MB" })
    .optional(),
});

export type AgentChatRequest = z.infer<typeof agentChatSchema>;

/** 将 zod 校验错误格式化为中文详情列表（Next API 与中枢共用） */
export function formatIssues(issues: { path: PropertyKey[]; message: string }[]): string[] {
  return issues.map((i) => `${i.path.join(".") || "(根)"}: ${i.message}`);
}
