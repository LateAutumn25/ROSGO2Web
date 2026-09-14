import type { Metadata } from "next";
import { AlgorithmsPage } from "@/components/algorithms/AlgorithmsPage";

export const metadata: Metadata = {
  title: "算法中心 - ROSGO2智能巡检平台",
  description: "算法中心：平台算法列表（暂未接入）",
};

export default function AlgorithmsRoute() {
  return <AlgorithmsPage />;
}
