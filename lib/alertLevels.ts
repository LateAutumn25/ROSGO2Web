/**
 * 警报等级（绿 < 黄 < 红 < 紫）徽章配色，数据中心卡片等共用。
 */
import type { AlertLevel } from "@/types";

export const LEVEL_CHIP: Record<AlertLevel, string> = {
  绿: "border-ok/40 bg-ok/10 text-ok",
  黄: "border-warn/40 bg-warn/10 text-warn",
  红: "border-critical/40 bg-critical/10 text-critical",
  紫: "border-violet/40 bg-violet/10 text-violet",
};

/** 未知/缺失等级的中性徽章 */
export const LEVEL_CHIP_FALLBACK = "border-border bg-surface-2/40 text-ink-muted";
