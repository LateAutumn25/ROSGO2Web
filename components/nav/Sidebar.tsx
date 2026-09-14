"use client";
/**
 * 左侧竖直导航栏：ROSGO2智能巡检平台五页
 *   （首页 / 控制中心 / 数据中心 / 地图管理 / 设备管理，底部附 API 文档入口）。
 * 算法中心路由 /algorithms 保留，但暂不放入导航菜单。
 * 桌面端固定左侧竖排，窄屏退化为顶部横排。
 */
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV_ITEMS = [
  {
    href: "/",
    label: "首页",
    icon: (
      // 房子
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
        <path d="M3 11 12 3l9 8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5 10v10h14V10" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    href: "/control",
    label: "控制中心",
    icon: (
      // 手柄（远程遥控）
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
        <path d="M7 7h10a5 5 0 0 1 5 5v1a3 3 0 0 1-3 3h-1a2 2 0 0 0-2 2v1a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-1a2 2 0 0 0-2-2H5a3 3 0 0 1-3-3v-1a5 5 0 0 1 5-5Z" />
        <circle cx="8" cy="11" r="0.7" fill="currentColor" stroke="none" />
        <circle cx="16" cy="11" r="0.7" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    href: "/data",
    label: "数据中心",
    icon: (
      // 数据库
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
        <ellipse cx="12" cy="5.5" rx="7" ry="2.8" />
        <path d="M5 5.5V12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V5.5" />
        <path d="M5 12v6.5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V12" />
      </svg>
    ),
  },
  {
    href: "/maps",
    label: "地图管理",
    icon: (
      // 地图（折页）
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5">
        <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6Z" strokeLinejoin="round" />
        <path d="M9 3v15M15 6v15" />
      </svg>
    ),
  },
  {
    href: "/devices",
    label: "设备管理",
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
      className={`flex items-center gap-3 rounded-md px-3 py-2 text-base font-medium transition-colors md:rounded-none md:border-l-2 ${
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
        <span className="truncate text-base font-semibold tracking-wide">ROSGO2智能巡检平台</span>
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
