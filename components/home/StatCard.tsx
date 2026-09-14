/**
 * 首页顶部统计框：信息展示 + 超链接（点击跳转对应页面）。
 */
import Link from "next/link";

export function StatCard({
  label,
  value,
  href,
  icon,
}: {
  label: string;
  value: number;
  href: string;
  icon: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="panel block rounded-lg border border-border bg-surface p-4 transition-colors hover:border-accent"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm text-ink-muted">{label}</span>
        <span className="text-accent">{icon}</span>
      </div>
      <p className="num mt-2 text-2xl font-semibold text-ink">{value}</p>
    </Link>
  );
}
