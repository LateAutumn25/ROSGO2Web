/**
 * swagger-ui-dist 本地类型声明。
 * 该包为自包含 IIFE bundle（无 .d.ts），直接默认导出 SwaggerUIBundle 构造器。
 */
declare module "swagger-ui-dist/swagger-ui-es-bundle.js" {
  interface SwaggerUIBundleOptions {
    /** 挂载节点 */
    domNode: HTMLElement | null;
    /** OpenAPI 文档对象（与 url 二选一） */
    spec?: unknown;
    /** 文档地址 */
    url?: string;
    /** 操作展开层级 */
    docExpansion?: "list" | "full" | "none";
    deepLinking?: boolean;
    /** 其余配置透传 */
    [key: string]: unknown;
  }

  interface SwaggerUIBundleInstance {
    /** 卸载实例（swagger-ui 5.9+ 支持） */
    unmount?: () => void;
  }

  const SwaggerUIBundle: (opts: SwaggerUIBundleOptions) => SwaggerUIBundleInstance;
  export default SwaggerUIBundle;
}

declare module "swagger-ui-dist/swagger-ui.css";
