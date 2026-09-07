"use client";
/**
 * 命令日志：时间 / 中文命令名 / 状态徽章（色点 + 文字，颜色绝不单独表达状态）。
 */
import type { CommandEvent } from "@/types";
import { COMMAND_STATUS_LABELS, commandLabel, formatClock } from "@/lib/format";

const STATUS_COLOR: Record<string, string> = {
  queued: "var(--color-ink-muted)",
  sent: "var(--color-accent)",
  accepted: "var(--color-accent)",
  started: "var(--color-accent)",
  completed: "var(--color-ok)",
  rejected: "var(--color-critical)",
  failed: "var(--color-critical)",
  timeout: "var(--color-warn)",
  dropped: "var(--color-critical)",
};

export function CommandLog({ events }: { events: CommandEvent[] }) {
  return (
    <section className="panel bg-surface border border-border rounded-lg p-4">
      <header className="mb-3 flex items-center gap-2">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">命令日志</h2>
        <span className="num text-xs text-ink-muted">最近 {events.length} 条</span>
      </header>

      {events.length === 0 ? (
        <div className="flex h-40 items-center justify-center">
          <p className="text-sm text-ink-muted">暂无命令记录</p>
        </div>
      ) : (
        <div className="max-h-[420px] overflow-y-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-2">
              <tr className="text-left text-xs text-ink-muted">
                <th className="px-3 py-2 font-normal">时间</th>
                <th className="px-3 py-2 font-normal">命令</th>
                <th className="px-3 py-2 font-normal">状态</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => {
                const color = STATUS_COLOR[ev.status] ?? STATUS_COLOR.queued;
                return (
                  <tr key={`${ev.commandId}-${ev.status}-${ev.timestamp}`} className="border-t border-border/60">
                    <td className="num px-3 py-1.5 text-xs text-ink-muted">{formatClock(ev.timestamp)}</td>
                    <td className="px-3 py-1.5 text-ink">{commandLabel(ev.command)}</td>
                    <td className="px-3 py-1.5">
                      <span className="inline-flex items-center gap-1.5 text-ink">
                        <span className="led" style={{ background: color, boxShadow: `0 0 6px ${color}` }} />
                        {COMMAND_STATUS_LABELS[ev.status] ?? ev.status}
                      </span>
                      {ev.detail && <span className="ml-2 text-xs text-ink-muted">{ev.detail}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
