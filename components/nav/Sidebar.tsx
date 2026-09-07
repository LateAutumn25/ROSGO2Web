"use client";
/**
 * 左侧竖直导航栏：Go2 控制台 / 报警 / 智能体窗口 三页（底部附 API 文档入口）。
 * 桌面端固定左侧竖排，窄屏退化为顶部横排。
 */
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  {
    href: "/",
    label: "Go2 控制台",
    icon: (
      // 机器人（头 + 机身）
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
        <rect x="8" y="10" width="8" height="8" rx="1.5" />
        <path d="M10 10V8.5A2.5 2.5 0 0 1 12.5 6h0A2.5 2.5 0 0 1 15 8.5V10" />
        <circle cx="10.6" cy="13" r="0.6" fill="currentColor" stroke="none" />
        <circle cx="13.4" cy="13" r="0.6" fill="currentColor" stroke="none" />
        <path d="M9 18h6" />
      </svg>
    ),
  },
  {
    href: "/alarm",
    label: "报警",
    icon: (
      // 铃铛
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
        <path d="M6 10a6 6 0 1 1 12 0c0 3.5 1.5 5 1.5 5h-15S6 13.5 6 10Z" />
        <path d="M10 19a2.2 2.2 0 0 0 4 0" />
      </svg>
    ),
  },
  {
    href: "/agent",
    label: "智能体窗口",
    icon: (
      // 对话气泡 + 星点
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
        <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-4 3.5V6Z" />
        <path d="M12 10v.01M9 10v.01M15 10v.01" strokeLinecap="round" />
      </svg>
    ),
  },
];

const DOC_ITEM = {
  href: "/docs",
  label: "API 文档",
  icon: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
      <path d="M7 3h7l4 4v14H7V3Z" />
      <path d="M14 3v4h4" />
    </svg>
  ),
};

function NavLink({ href, label, icon, active }: { href: string; label: string; icon: React.ReactNode; active: boolean }) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors md:rounded-none md:border-l-2 ${
        active
          ? "bg-accent/10 text-accent md:border-l-accent"
          : "text-ink-muted hover:bg-surface-2 hover:text-ink md:border-l-transparent"
      }`}
    >
      {icon}
      <span>{label}</span>
    </Link>
  );
}

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex shrink-0 flex-col border-b border-border bg-surface md:w-56 md:min-h-screen md:border-b-0 md:border-r">
      {/* 品牌区 */}
      <div className="hidden items-center gap-2 px-4 py-4 md:flex">
        <span className="led led-ok" />
        <span className="text-sm font-semibold tracking-wide">ROSGO2</span>
      </div>

      {/* 导航项：窄屏横排，桌面竖排 */}
      <nav className="flex items-center gap-1 overflow-x-auto px-2 py-2 md:flex-col md:items-stretch md:gap-0 md:px-0 md:py-2">
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.href} {...item} active={pathname === item.href} />
        ))}
      </nav>

      {/* 底部：API 文档入口（仅桌面显示在侧栏底部） */}
      <div className="hidden md:mt-auto md:block md:border-t md:border-border md:px-0 md:py-2">
        <NavLink {...DOC_ITEM} active={pathname === DOC_ITEM.href} />
      </div>
    </aside>
  );
}
