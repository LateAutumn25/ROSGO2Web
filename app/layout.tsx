import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "@/components/nav/Sidebar";
import { AgentFloat } from "@/components/agent/AgentFloat";

export const metadata: Metadata = {
  title: "ROSGO2智能巡检平台",
  description: "ROSGO2 智能巡检平台：多设备巡检、实时告警与数据中心",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="bg-bg text-ink antialiased">
        <div className="flex min-h-screen flex-col md:flex-row">
          <Sidebar />
          <main className="min-w-0 flex-1">{children}</main>
        </div>
        {/* 全局悬浮智能助手（所有页面可用） */}
        <AgentFloat />
      </body>
    </html>
  );
}
