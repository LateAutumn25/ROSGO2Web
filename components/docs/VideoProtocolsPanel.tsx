"use client";
/**
 * 「视频协议速览」面板：渲染 openapi.json 的 x-video-protocols 扩展块。
 * Swagger UI 默认不显示自定义 x-* 扩展，这里用原生 React 渲染到 /docs 页面顶部，
 * 文档 JSON 更新后页面自动同步。
 */

type Json = Record<string, unknown>;

const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** 各小节的中文字段名映射（未知字段回退原 key，保证新增文档字段自动可见） */
const LABELS: Record<string, Record<string, string>> = {
  rtsp: {
    pullUrl: "拉流地址",
    sourceOnDemand: "按需拉流",
    clients: "客户端直拉",
    upstream: "上游要求",
  },
  rtspPush: {
    scene: "适用场景",
    pathConfig: "路径配置",
    encoder: "编码要求",
    jetson: "Jetson GStreamer 管道",
    ros2: "ROS2 对接要点",
    targetUrl: "推流地址",
    dashboard: "看板与 yolo 配置",
    depth: "深度流说明",
  },
  webrtc: {
    whepPull: "WHEP 拉流（订阅播放）",
    whipPublish: "WHIP 推流（发布）",
    statusCodes: "状态码速查",
  },
  mediamtxControlApi: {
    base: "服务地址",
    pathEncoding: "路径编码",
    endpoints: "管理端点",
    note: "注意",
  },
};

function DefList({ obj, labels }: { obj: Json; labels: Record<string, string> }) {
  return (
    <dl className="space-y-2">
      {Object.entries(obj).map(([k, v]) => (
        <div key={k} className="flex flex-col gap-0.5 md:flex-row md:gap-4">
          <dt className="w-40 shrink-0 text-sm font-semibold text-gray-700">{labels[k] ?? k}</dt>
          <dd className="min-w-0 text-sm leading-6 text-gray-600">
            {isRecord(v) ? (
              <DefList obj={v} labels={LABELS[k] ?? {}} />
            ) : (
              <span className="break-all">{str(v)}</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4">
      <h3 className="mb-3 text-sm font-bold text-gray-900">{title}</h3>
      {children}
    </section>
  );
}

export function VideoProtocolsPanel({ ext }: { ext: unknown }) {
  if (!isRecord(ext)) return null;
  const p = ext;

  return (
    <div className="mx-auto mb-4 max-w-7xl space-y-4">
      <Section title="视频协议速览（RTSP / WebRTC / MediaMTX）">
        {str(p.overview) && <p className="text-sm leading-6 text-gray-600">{str(p.overview)}</p>}
        {Array.isArray(p.ports) && p.ports.length > 0 && (
          <table className="mt-3 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                <th className="py-1.5 pr-4 font-medium">端口</th>
                <th className="py-1.5 pr-4 font-medium">协议</th>
                <th className="py-1.5 font-medium">用途</th>
              </tr>
            </thead>
            <tbody>
              {p.ports.filter(isRecord).map((row, i) => (
                <tr key={i} className="border-b border-gray-100 align-top">
                  <td className="num py-1.5 pr-4 text-gray-900">{str(row.port)}</td>
                  <td className="py-1.5 pr-4 text-gray-700">{str(row.proto)}</td>
                  <td className="py-1.5 text-gray-600">{str(row.use)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      {isRecord(p.rtsp) && (
        <Section title="① RTSP 拉流模式（MediaMTX 主动拉上游源）">
          <DefList obj={p.rtsp} labels={LABELS.rtsp} />
        </Section>
      )}

      {isRecord(p.rtspPush) && (
        <Section title="② RTSP 主动推流模式（source: publisher —— 自装相机 / Jetson）">
          <DefList obj={p.rtspPush} labels={LABELS.rtspPush} />
        </Section>
      )}

      {isRecord(p.webrtc) && (() => {
        const webrtc = p.webrtc;
        const whepPull = isRecord(webrtc.whepPull) ? webrtc.whepPull : null;
        const whipPublish = isRecord(webrtc.whipPublish) ? webrtc.whipPublish : null;
        const statusCodes = isRecord(webrtc.statusCodes) ? webrtc.statusCodes : null;
        return (
          <Section title="③ WebRTC 信令（WHEP / WHIP）">
            {whepPull && (
              <div className="mb-3">
                <h4 className="mb-1.5 text-xs font-semibold text-gray-500">
                  WHEP 拉流 —— {str(whepPull.endpoint)}
                </h4>
                <ol className="list-decimal space-y-1 pl-5 text-sm leading-6 text-gray-600">
                  {["step1", "step2", "step3", "media"].map((k) => {
                    const v = str(whepPull[k]);
                    return v ? <li key={k}>{v}</li> : null;
                  })}
                </ol>
              </div>
            )}
            {whipPublish && (
              <div className="mb-3">
                <h4 className="mb-1.5 text-xs font-semibold text-gray-500">
                  WHIP 发布 —— {str(whipPublish.endpoint)}
                </h4>
                <p className="text-sm leading-6 text-gray-600">{str(whipPublish.note)}</p>
              </div>
            )}
            {statusCodes && (
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                    <th className="py-1.5 pr-4 font-medium">状态码</th>
                    <th className="py-1.5 font-medium">含义与处理</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(statusCodes).map(([code, desc]) => (
                    <tr key={code} className="border-b border-gray-100 align-top">
                      <td className="num py-1.5 pr-4 text-gray-900">{code}</td>
                      <td className="py-1.5 text-gray-600">{str(desc)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>
        );
      })()}

      {isRecord(p.mediamtxControlApi) && (
        <Section title="④ MediaMTX Control API（:9997，仅本机）">
          <DefList obj={p.mediamtxControlApi} labels={LABELS.mediamtxControlApi} />
        </Section>
      )}

      {(str(p.android) || list(p.troubleshooting).length > 0) && (
        <Section title="客户端对接与排障">
          {str(p.android) && <p className="text-sm leading-6 text-gray-600">{str(p.android)}</p>}
          {list(p.troubleshooting).length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-gray-600">
              {list(p.troubleshooting).map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}
