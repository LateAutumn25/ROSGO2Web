"use client";
/**
 * 地图列表 hook：5s 轮询 /api/maps（数据来源数据库，当前为文件持久化仓储）。
 */
import { useRepoList } from "./useRepoList";
import type { MapInfo } from "@/lib/repo/types";

export function useMaps() {
  return useRepoList<MapInfo>("/api/maps", 5000);
}
