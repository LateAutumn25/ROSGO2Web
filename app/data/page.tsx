import type { Metadata } from "next";
import { DataCenterPage } from "@/components/data/DataCenterPage";

export const metadata: Metadata = {
  title: "数据中心 - ROSGO2智能巡检平台",
  description: "异常图片/异常视频的检索管理：筛选、预览、批量下载与删除",
};

export default function DataRoute() {
  return <DataCenterPage />;
}
