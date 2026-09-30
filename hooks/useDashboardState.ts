"use client";
/**
 * 看板 WS 状态上下文：app/layout.tsx 的 DashboardSocketProvider 持有
 * 唯一的 useDashboardSocket() 连接，全站组件经 useDashboardState() 消费
 * （首页/控制中心/告警弹窗共享一条 WS，跨页导航不断连）。
 * context 与组件分文件放置，避免 react-refresh 警告。
 */
import { createContext, useContext } from "react";
import type { DashboardState } from "./useDashboardSocket";

export const DashboardSocketContext = createContext<DashboardState | null>(null);

export function useDashboardState(): DashboardState {
  const state = useContext(DashboardSocketContext);
  if (!state) {
    throw new Error("useDashboardState 必须在 <DashboardSocketProvider> 内使用");
  }
  return state;
}
