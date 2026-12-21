"use client";

/** 渲染 openapi.json 的 x-websocket-endpoints 扩展（Swagger UI 不显示 x-* 扩展）。 */
export function WebSocketProtocolsPanel({ ext }: { ext: unknown }) {
  if (!Array.isArray(ext)) return null;
  const items = ext.filter(
    (item): item is { path: string; description: string } =>
      !!item && typeof item === "object" && typeof (item as { path?: unknown }).path === "string"
  );
  if (items.length === 0) return null;

  return (
    <section className="mx-auto mb-4 max-w-7xl rounded-lg border border-gray-200 bg-white p-4">
      <h2 className="mb-3 text-sm font-bold text-gray-900">WebSocket 协议速览</h2>
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.path} className="rounded-md border border-gray-100 bg-gray-50 p-3">
            <p className="font-mono text-sm font-semibold text-gray-800">{item.path}</p>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-gray-600">
              {item.description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
