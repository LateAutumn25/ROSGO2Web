"use client";
/**
 * 在线设备 / 作业中设备列表。
 * 在线判定：心跳连接正常（robotId 与设备编号 code 匹配）；
 * 作业中判定：在线且 RTSP 推流正常（stream.state === "up"）。
 * 没有心跳没有推流 → 自动显示为空（设计文档要求）。
 * TODO(数据库)：多设备心跳 / 推流状态届时按设备维度入库，当前为单机器人连接直接映射。
 */
import { EmptyState } from "@/components/ui/EmptyState";

export interface OnlineEntry {
  /** 显示名称：匹配到设备时为设备名，未匹配时为 robotId */
  label: string;
  /** 副标签：设备编号 · IP，或「未登记设备」 */
  sublabel: string;
  /** 是否已在设备库登记（编号匹配） */
  registered: boolean;
}

function EntryList({ title, entries, emptyTitle, emptyHint }: {
  title: string;
  entries: OnlineEntry[];
  emptyTitle: string;
  emptyHint: string;
}) {
  return (
    <section className="panel bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
      <h2 className="text-sm font-semibold text-ink-muted tracking-wide">{title}</h2>
      {entries.length === 0 ? (
        <EmptyState title={emptyTitle} hint={emptyHint} />
      ) : (
        <ul className="flex flex-col gap-2">
          {entries.map((e) => (
            <li
              key={e.label}
              className="flex items-center gap-2 rounded-md border border-border bg-surface-2/40 px-3 py-2"
            >
              <span className="led led-ok" />
              <span className="text-sm font-medium text-ink">{e.label}</span>
              {!e.registered && (
                <span className="rounded border border-warn/40 bg-warn/10 px-1.5 py-0.5 text-xs text-warn">
                  未登记设备
                </span>
              )}
              <span className="num ml-auto text-xs text-ink-muted">{e.sublabel}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function OnlineDevicesPanel({
  online,
  working,
}: {
  /** 在线设备（心跳正常） */
  online: OnlineEntry[];
  /** 作业中设备（心跳 + RTSP 推流正常） */
  working: OnlineEntry[];
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <EntryList
        title="在线设备"
        entries={online}
        emptyTitle="无在线设备"
        emptyHint="机器狗心跳连接正常后自动显示在这里"
      />
      <EntryList
        title="作业中设备"
        entries={working}
        emptyTitle="无作业中设备"
        emptyHint="机器狗 RTSP 推流正常后自动显示在这里"
      />
    </div>
  );
}
