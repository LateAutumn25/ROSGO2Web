import type { Metadata } from "next";
import { MapManagePage } from "@/components/maps/MapManagePage";

export const metadata: Metadata = {
  title: "地图管理 - ROSGO2智能巡检平台",
  description: "地图管理：地图导入/删除、地图视窗与地图信息",
};

export default function MapsRoute() {
  return <MapManagePage />;
}
