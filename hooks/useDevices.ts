"use client";
/**
 * 设备列表 hook：5s 轮询 /api/devices（数据来源数据库，当前为文件持久化仓储）。
 */
import { useRepoList } from "./useRepoList";
import type { Device } from "@/lib/repo/types";

export function useDevices() {
  return useRepoList<Device>("/api/devices", 5000);
}
