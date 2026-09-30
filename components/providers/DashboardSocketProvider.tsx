"use client";
/**
 * 看板 WS 连接 Provider：整个应用持有一条 /ws/dashboard 连接
 * （挂载于 app/layout.tsx），组件经 useDashboardState() 读取状态。
 */
import { useDashboardSocket } from "@/hooks/useDashboardSocket";
import { DashboardSocketContext } from "@/hooks/useDashboardState";

export function DashboardSocketProvider({ children }: { children: React.ReactNode }) {
  const state = useDashboardSocket();
  return <DashboardSocketContext.Provider value={state}>{children}</DashboardSocketContext.Provider>;
}
