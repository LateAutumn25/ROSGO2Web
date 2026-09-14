import type { Metadata } from "next";
import { HomePage } from "@/components/home/HomePage";

export const metadata: Metadata = {
  title: "首页 - ROSGO2智能巡检平台",
  description: "ROSGO2 智能巡检平台首页：设备/地图总览、实时告警与在线状态",
};

export default function HomeRoute() {
  return <HomePage />;
}
