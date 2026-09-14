"use client";
/**
 * 通用模态浮层：遮罩 + 居中面板，Esc / 点击遮罩关闭。
 * 用于新增设备、导入地图、查看轨迹、设备设置等表单/展示浮层。
 */
import { useEffect } from "react";

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  /** 底部操作区（按钮等），可选 */
  footer?: React.ReactNode;
  /** 宽面板（地图导入表单等） */
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`panel w-full rounded-lg border border-border bg-surface p-4 flex flex-col gap-3 ${
          wide ? "max-w-lg" : "max-w-md"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink-muted tracking-wide">{title}</h2>
          <button
            onClick={onClose}
            aria-label="关闭"
            className="text-ink-muted transition-colors hover:text-ink"
          >
            ✕
          </button>
        </header>
        {children}
        {footer && <footer className="flex justify-end gap-2">{footer}</footer>}
      </div>
    </div>
  );
}
