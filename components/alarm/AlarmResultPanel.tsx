"use client";
/**
 * 告警 JSON 美化面板（报警页第二行）：
 * 四色警报等级徽章（绿/黄/红/紫）+ 图片内容描述 + 建议操作（110/120/119 高亮）。
 * 数据来自豆包智能体对检测端抓帧的多模态分析（/api/alarm/latest）。
 */
import type { AlarmResult } from "@/types";

const LEVEL_STYLE: Record<AlarmResult["alert_level"], { badge: string; led: string; label: string }> = {
  绿: { badge: "border-ok/40 bg-ok/10 text-ok", led: "led-ok", label: "绿 · 正常" },
  黄: { badge: "border-warn/40 bg-warn/10 text-warn", led: "led-warn", label: "黄 · 注意" },
  红: { badge: "border-critical/40 bg-critical/10 text-critical", led: "led-critical", label: "红 · 危险" },
  紫: { badge: "border-violet/40 bg-violet/10 text-violet", led: "led-violet", label: "紫 · 极端危险" },
};

/** 建议操作中的报警电话（110/119/120）高亮 */
function highlightPhones(text: string) {
  const parts = text.split(/(110|119|120)/g);
  return parts.map((part, i) =>
    /^(110|119|120)$/.test(part) ? (
      <span key={i} className="num font-semibold text-accent">
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    )
  );
}

export function AlarmResultPanel({
  result,
  error,
}: {
  result: AlarmResult | null;
  error: string | null;
}) {
  // 兜底：alert_level 若为已知值之外（数据异常）则不取样式，展示中性徽章而非崩溃
  const style = result ? (LEVEL_STYLE[result.alert_level] ?? null) : null;

  return (
    <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
      <header className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">智能告警分析（豆包 miniv2）</h2>
        {result?.analyzed_at && <span className="num text-xs text-ink-muted">分析于 {result.analyzed_at}</span>}
      </header>

      {!result ? (
        <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border bg-surface-2/40 py-8 text-center">
          <span className="led led-muted" />
          <p className="text-sm text-ink-muted">
            {error
              ? `告警数据读取失败：${error}`
              : "暂无告警数据 —— 当检测端置信度超过阈值抓帧并经豆包分析后，这里会展示结构化告警结果"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[auto_1fr]">
          {/* 左：警报等级徽章 + 元信息 */}
          <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-border bg-surface-2/40 px-6 py-4">
            <span className={`led ${style?.led ?? "led-muted"}`} />
            <span
              className={`rounded-md border px-3 py-1 text-lg font-bold tracking-widest ${style?.badge ?? "border-border bg-surface-2/40 text-ink"}`}
            >
              {result.alert_level}
            </span>
            <span className="text-xs text-ink-muted">{style?.label ?? "未知等级（数据异常）"}</span>
            <div className="num mt-1 text-center text-xs text-ink-muted leading-5">
              <p>截图 {result.image ?? "—"}</p>
              {result.created_at && <p>拍摄 {result.created_at}</p>}
            </div>
          </div>

          {/* 右：描述 + 建议 */}
          <div className="flex flex-col gap-3">
            <div className="rounded-md border border-border bg-surface-2/40 p-3">
              <h3 className="mb-1 text-xs font-semibold text-ink-muted tracking-wide">图片内容描述</h3>
              <p className="text-sm text-ink leading-6">{result.description ?? ""}</p>
            </div>
            <div className="rounded-md border border-border bg-surface-2/40 p-3">
              <h3 className="mb-1 text-xs font-semibold text-ink-muted tracking-wide">建议操作</h3>
              <p className="text-sm text-ink leading-6">{highlightPhones(result.suggestion ?? "")}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
