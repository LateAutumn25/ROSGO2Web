/**
 * 空状态占位（各页面空列表 / 空网格 / 空视窗复用，纯展示无状态）。
 */
export function EmptyState({
  title,
  hint,
  className = "",
}: {
  title: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border bg-surface-2/40 py-8 text-center ${className}`}
    >
      <span className="led led-muted" />
      <p className="text-sm text-ink-muted">{title}</p>
      {hint && <p className="max-w-sm text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}
