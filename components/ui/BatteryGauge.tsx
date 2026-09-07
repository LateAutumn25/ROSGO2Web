"use client";
/**
 * 电池表盘：单个头号数字 + 状态 → 磁贴 + 弧线（dataviz 形态启发式：不是图表）。
 * 状态色采用固定状态色板：≥50% good / 20–50% warning / <20% critical，
 * 颜色永远配文字标签，绝不单独表达状态；中心数字使用文字令牌。
 */
export function BatteryGauge({
  percentage,
  charging,
}: {
  percentage: number | null;
  charging?: boolean;
}) {
  const pct = percentage === null ? null : Math.min(100, Math.max(0, percentage));
  const status = pct === null ? null : pct >= 50 ? "good" : pct >= 20 ? "warning" : "critical";
  const strokeColor =
    status === "good"
      ? "var(--color-ok)"
      : status === "warning"
        ? "var(--color-warn)"
        : "var(--color-critical)";
  const label = status === "good" ? "正常" : status === "warning" ? "警告" : "低电量";
  // 270° 弧：pathLength=100 归一化，弧长 = 75
  const dash = pct === null ? 0 : (pct / 100) * 75;

  return (
    <div className="flex flex-col items-center">
      <div className="relative h-44 w-44">
        <svg viewBox="0 0 160 160" className="h-full w-full" role="img" aria-label="电池电量">
          <circle
            cx="80"
            cy="80"
            r="64"
            fill="none"
            stroke="var(--color-surface-2)"
            strokeWidth="14"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="75 100"
            transform="rotate(135 80 80)"
          />
          <circle
            cx="80"
            cy="80"
            r="64"
            fill="none"
            stroke={strokeColor}
            strokeWidth="14"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${dash} 100`}
            transform="rotate(135 80 80)"
            style={{ transition: "stroke-dasharray 300ms ease, stroke 300ms ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="num text-4xl font-bold text-ink">
            {pct === null ? "--" : `${Math.round(pct)}%`}
          </div>
          <div className="mt-1 text-xs text-ink-muted">{charging ? "⚡ 充电中" : "电量"}</div>
          {status && (
            <div className="mt-1 flex items-center gap-1.5 text-xs" style={{ color: strokeColor }}>
              <span
                className="led"
                style={{ background: strokeColor, boxShadow: `0 0 6px ${strokeColor}` }}
              />
              {label}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
