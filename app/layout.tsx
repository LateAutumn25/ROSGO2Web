import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "@/components/nav/Sidebar";
import { AgentFloat } from "@/components/agent/AgentFloat";
import { AlarmPush } from "@/components/alarm/AlarmPush";
import { DashboardSocketProvider } from "@/components/providers/DashboardSocketProvider";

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
        {/* 全局看板 WS 连接（首页/控制中心/告警弹窗共享，跨页导航不断连） */}
        <DashboardSocketProvider>
          <div className="flex min-h-screen flex-col md:flex-row">
            <Sidebar />
            <main className="min-w-0 flex-1">{children}</main>
          </div>
          {/* 全局悬浮智能助手（所有页面可用） */}
          <AgentFloat />
          {/* 全局告警推送弹窗（豆包分析 → 中枢广播 → 红/紫中央弹窗、黄右上角卡片） */}
          <AlarmPush />
        </DashboardSocketProvider>
      </body>
    </html>
  );
}
