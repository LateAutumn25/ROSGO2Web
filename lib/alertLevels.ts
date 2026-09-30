/**
 * 警报等级（绿 < 黄 < 红 < 紫）展示样式与判定，告警面板 / 数据中心卡片 / 告警推送弹窗共用。
 */
import type { AlertLevel } from "@/types";

/** 等级徽章（四色边框 + 底色 + 文字） */
export const LEVEL_CHIP: Record<AlertLevel, string> = {
  绿: "border-ok/40 bg-ok/10 text-ok",
  黄: "border-warn/40 bg-warn/10 text-warn",
  红: "border-critical/40 bg-critical/10 text-critical",
  紫: "border-violet/40 bg-violet/10 text-violet",
};

/** 等级指示灯（led 类名） */
export const LEVEL_LED: Record<AlertLevel, string> = {
  绿: "led-ok",
  黄: "led-warn",
  红: "led-critical",
  紫: "led-violet",
};

/** 等级中文标签 */
export const LEVEL_LABEL: Record<AlertLevel, string> = {
  绿: "绿 · 正常",
  黄: "黄 · 注意",
  红: "红 · 危险",
  紫: "紫 · 极端危险",
};

/** 未知/缺失等级的中性徽章 */
export const LEVEL_CHIP_FALLBACK = "border-border bg-surface-2/40 text-ink-muted";
export const LEVEL_LED_FALLBACK = "led-muted";
export const LEVEL_LABEL_FALLBACK = "未知等级（数据异常）";

/** 等级数值序（弹窗队列插队判定用） */
export const LEVEL_ORDER: Record<AlertLevel, number> = { 绿: 0, 黄: 1, 红: 2, 紫: 3 };

/** 需要弹窗推送的等级（绿 = 画面正常，仅留档不打扰） */
export function isPushedLevel(level: AlertLevel): boolean {
  return level !== "绿";
}

/** 严重等级（红/紫 → 中央弹窗；黄 → 右上角轻量卡片） */
export function isCriticalLevel(level: AlertLevel): boolean {
  return level === "红" || level === "紫";
}
