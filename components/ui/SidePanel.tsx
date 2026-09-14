"use client";
/**
 * 右侧面板（控制中心 / 地图管理 / 设备管理三页共用，保证设计一致）：
 * 标题 + 可选操作区 + 「收起」按钮；收起后显示右下角圆形小按钮唤出。
 */
export function SidePanel({
  title,
  collapsed,
  onCollapseChange,
  actions,
  children,
}: {
  title: string;
  collapsed: boolean;
  onCollapseChange: (collapsed: boolean) => void;
  /** 标题右侧的操作按钮区（可选） */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (collapsed) {
    return (
      <button
        onClick={() => onCollapseChange(false)}
        title={`显示${title}`}
        aria-label={`显示${title}`}
        className="fixed right-4 top-20 z-40 hidden size-10 items-center justify-center rounded-full bg-accent text-white shadow-lg transition-transform hover:scale-105 xl:flex"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 9h18M8 4v16" />
        </svg>
      </button>
    );
  }

  return (
    <aside className="hidden w-60 shrink-0 flex-col gap-2 border-l border-border bg-surface p-3 xl:flex">
      <header className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">{title}</h2>
        <div className="flex items-center gap-2">
          {actions}
          <button
            onClick={() => onCollapseChange(true)}
            title={`隐藏${title}`}
            aria-label={`隐藏${title}`}
            className="text-xs text-ink-muted transition-colors hover:text-ink"
          >
            收起 »
          </button>
        </div>
      </header>
      {children}
    </aside>
  );
}
