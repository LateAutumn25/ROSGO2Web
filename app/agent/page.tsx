import type { Metadata } from "next";
import { AgentPage } from "@/components/agent/AgentPage";

export const metadata: Metadata = {
  title: "智能体窗口 - Go2 控制台",
  description: "豆包 miniv2 多模态智能体对话与告警分析历史",
};

export default function AgentRoute() {
  return <AgentPage />;
}
