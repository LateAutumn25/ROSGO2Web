import type { Metadata } from "next";
import { DeviceManagePage } from "@/components/devices/DeviceManagePage";

export const metadata: Metadata = {
  title: "设备管理 - ROSGO2智能巡检平台",
  description: "设备管理：设备列表、基本信息、查看轨迹与设备设置",
};

export default function DevicesRoute() {
  return <DeviceManagePage />;
}
