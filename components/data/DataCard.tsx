/**
 * 数据中心卡片（视频 App 样式）：选择框 + 预览图 + 名字（格式+纯数字日期）+
 * 等级徽章 + 说明（来源地图/设备/采集时间）+ 设备 + 时间。
 */
import { LEVEL_CHIP, LEVEL_CHIP_FALLBACK } from "@/lib/alertLevels";
import type { DataItem } from "@/lib/repo/types";

export function DataCard({
  item,
  checked,
  onToggle,
}: {
  item: DataItem;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <article className="panel flex flex-col overflow-hidden rounded-lg border border-border bg-surface">
      {/* 预览区 + 选择框 + 等级徽章 */}
      <div className="relative aspect-video overflow-hidden bg-black">
        {item.type === "image" && item.imageName ? (
          // eslint-disable-next-line @next/next/no-img-element -- 告警截图经 /api/alarm/image 提供，next/image 不适用
          <img
            src={`/api/alarm/image?name=${encodeURIComponent(item.imageName)}`}
            alt={item.name}
            className="h-full w-full object-contain"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-sm text-ink-muted">
            {item.type === "video" ? "视频预览（预留）" : "无预览"}
          </div>
        )}
        <label className="absolute left-2 top-2 flex cursor-pointer items-center gap-1.5 rounded bg-bg/85 px-2 py-1 text-xs text-ink">
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            className="size-3.5 accent-(--color-accent)"
          />
          选择
        </label>
        {item.level && (
          <span
            className={`absolute right-2 top-2 rounded border px-1.5 py-0.5 text-xs font-bold ${
              LEVEL_CHIP[item.level] ?? LEVEL_CHIP_FALLBACK
            }`}
          >
            {item.level}
          </span>
        )}
      </div>

      {/* 信息区 */}
      <div className="flex flex-col gap-1.5 p-3">
        <h3 className="num truncate text-sm font-semibold text-ink" title={item.name}>
          {item.name}
        </h3>
        <p className="line-clamp-2 text-xs leading-5 text-ink-muted" title={item.description}>
          {item.description}
        </p>
        <p className="text-xs text-ink-muted">
          来源地图：{item.mapName ?? "--"} · 来源设备：{item.deviceName ?? "--"} · 采集{" "}
          {item.capturedAt}
        </p>
        <div className="flex items-center justify-between border-t border-border pt-2 text-xs text-ink-muted">
          <span className="truncate">设备：{item.deviceName ?? "--"}</span>
          <span className="num shrink-0">{item.capturedAt}</span>
        </div>
      </div>
    </article>
  );
}
