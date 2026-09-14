import type { Metadata } from "next";
import { ControlCenter } from "@/components/control/ControlCenter";

export const metadata: Metadata = {
  title: "控制中心 - ROSGO2智能巡检平台",
  description: "机器人远程控制：视频推流（robot/cam）、控制按钮、IMU 数据与命令日志",
};

export default function ControlRoute() {
  return <ControlCenter />;
}
