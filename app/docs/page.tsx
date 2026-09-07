import type { Metadata } from "next";
import { ApiDocsClient } from "./ApiDocsClient";

export const metadata: Metadata = {
  title: "API 文档 - Go2 控制台",
  description: "ROSGO2Web REST API 接口文档（OpenAPI 3.1 / Swagger UI）",
};

/** /docs —— Swagger UI 页面（渲染 public/openapi.json） */
export default function DocsPage() {
  return <ApiDocsClient />;
}
