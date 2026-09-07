import type { Metadata } from "next";
import { AlarmPage } from "@/components/alarm/AlarmPage";

export const metadata: Metadata = {
  title: "报警 - Go2 控制台",
  description: "YOLOv8 实时识别标注视频与豆包多模态告警分析",
};

export default function AlarmRoute() {
  return <AlarmPage />;
}
