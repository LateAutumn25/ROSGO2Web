"use client";
/**
 * 全局告警推送弹窗（挂载于 app/layout.tsx，任意页面可用）：
 *   豆包分析结果 → POST /api/alarm/ingest → 中枢 WS 广播 type:"alarm" → 本组件弹窗。
 * 分级策略（用户确认）：
 *   红/紫 → 中央 Modal（需手动关闭；同级合并计数、更高级别插队、队列上限 10）；
 *   黄   → 右上角轻量卡片（8s 自动消失，最多 3 张）；
 *   绿   → 仅留档（首页告警面板 + 数据中心），不打扰。
 * 快捷跳转（经 lib/uiIntent 意图通道，见该文件说明）：
 *   「查看告警详情」→ /data 并定位高亮该条记录（result.image 即数据中心的 DataItem.id）；
 *   「查看实时画面」→ / 并展开首页告警面板折叠的实时画面。
 * 去重与新鲜度：按 result.image 去重（localStorage 持久化，刷新不重弹）；
 *   只弹 receivedAt 在 60s 内的告警（welcome 重连补发同样生效，历史告警不弹）。
 * 降级：中枢不可用（WS closed）时轮询 /api/alarm/latest 兜底推送。
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AlarmRecord, AlarmResult } from "@/types";
import { useDashboardState } from "@/hooks/useDashboardState";
import { usePolling } from "@/hooks/usePolling";
import { Modal } from "@/components/ui/Modal";
import { formatTime } from "@/lib/format";
import { HighlightPhones } from "./HighlightPhones";
import {
  LEVEL_CHIP,
  LEVEL_CHIP_FALLBACK,
  LEVEL_LABEL,
  LEVEL_LABEL_FALLBACK,
  LEVEL_LED,
  LEVEL_LED_FALLBACK,
  LEVEL_ORDER,
  isCriticalLevel,
  isPushedLevel,
} from "@/lib/alertLevels";
import { requestFocusDataItem, requestLiveExpand } from "@/lib/uiIntent";

const SEEN_KEY = "rosgo2.alarm.seen.v1"; // 已弹过的告警截图名（localStorage，防刷新重弹）
const SEEN_MAX = 200;
const FRESH_MS = 60_000; // 只弹 60s 内的告警（welcome 补发历史告警不弹；假设浏览器与服务器时钟一致，局域网部署）
const YELLOW_TTL_MS = 8_000; // 黄级卡片自动消失
const YELLOW_MAX = 3; // 黄级卡片最多同屏张数
const QUEUE_MAX = 10; // 中央弹窗队列上限
const POLL_MS = 5_000; // 中枢不可用时的降级轮询间隔

interface QueueItem {
  result: AlarmResult;
  receivedAt: number;
  /** 同级合并计数（含自身；连续同级告警不再逐条打扰） */
  repeat: number;
  /** 同级合并时最近一次上报时间 */
  lastAt: number;
}

interface PopupState {
  /** 红/紫 中央弹窗队列（队首展示） */
  queue: QueueItem[];
  /** 队列溢出丢弃的条数 */
  dropped: number;
  /** 黄级右上角卡片（自动消失） */
  yellows: QueueItem[];
}

const EMPTY: PopupState = { queue: [], dropped: 0, yellows: [] };

/** "2026-09-15 12:00:05"（非 ISO）→ 时间戳；解析失败回退 now（交给 seen 去重兜底） */
function parseAnalyzedAt(s?: string): number {
  if (!s) return Date.now();
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s);
  if (!m) return Date.now();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6])).getTime();
}

function loadSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return new Set();
    const arr: unknown = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((s): s is string => typeof s === "string")) : new Set();
  } catch {
    return new Set();
  }
}

/** 同级合并 / 更高级插队 / 溢出丢弃（纯函数，供 setState 使用） */
function enqueueCritical(p: PopupState, item: QueueItem): PopupState {
  const head = p.queue[0];
  if (head && head.result.alert_level === item.result.alert_level) {
    return { ...p, queue: [{ ...item, repeat: head.repeat + 1 }, ...p.queue.slice(1)] };
  }
  if (head && LEVEL_ORDER[item.result.alert_level] > LEVEL_ORDER[head.result.alert_level]) {
    return { ...p, queue: [item, ...p.queue] };
  }
  if (p.queue.length >= QUEUE_MAX) {
    return { ...p, dropped: p.dropped + 1 };
  }
  return { ...p, queue: [...p.queue, item] };
}

export function AlarmPush() {
  const router = useRouter();
  const state = useDashboardState();
  const [popup, setPopup] = useState<PopupState>(EMPTY);
  const [imgFailed, setImgFailed] = useState(false);
  const seenRef = useRef<Set<string> | null>(null); // 懒加载（客户端组件，但首帧渲染时避免访问 localStorage）

  // 中枢不可用（WS 已断开重试中）时降级轮询 /api/alarm/latest
  const fetchLatest = useCallback(async (): Promise<AlarmRecord | null> => {
    const res = await fetch("/api/alarm/latest", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const result = (await res.json()) as AlarmResult;
    return { result, receivedAt: parseAnalyzedAt(result.analyzed_at) };
  }, []);
  const { data: polledAlarm } = usePolling(state.wsStatus === "closed" ? fetchLatest : null, POLL_MS);

  const ensureSeen = () => (seenRef.current ??= loadSeen());
  const markSeen = (image: string) => {
    ensureSeen().add(image);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify([...ensureSeen()].slice(-SEEN_MAX)));
    } catch {
      /* 隐私模式等写入失败忽略（退化为内存去重） */
    }
  };

  const handleAlarm = useCallback((record: AlarmRecord) => {
    const { result, receivedAt } = record;
    if (ensureSeen().has(result.image)) return;
    markSeen(result.image); // 先标记再去重判定，StrictMode 双跑与重复投递幂等
    if (!isPushedLevel(result.alert_level)) return; // 绿级仅留档
    if (Date.now() - receivedAt > FRESH_MS) return; // 历史告警（welcome/轮询补发）不弹
    const item: QueueItem = { result, receivedAt, repeat: 1, lastAt: receivedAt };
    if (isCriticalLevel(result.alert_level)) {
      setPopup((p) => enqueueCritical(p, item));
    } else {
      setPopup((p) => ({ ...p, yellows: [...p.yellows, item].slice(-YELLOW_MAX) }));
      setTimeout(() => {
        setPopup((p) => ({
          ...p,
          yellows: p.yellows.filter((y) => y.result.image !== item.result.image),
        }));
      }, YELLOW_TTL_MS);
    }
  }, []);

  const record = state.alarm ?? (state.wsStatus === "closed" ? polledAlarm : null);
  useEffect(() => {
    if (record) handleAlarm(record);
  }, [record, handleAlarm]);

  const current = popup.queue[0] ?? null;
  const level = current?.result.alert_level;

  // 换展示条目时重置抓帧图加载失败标记
  useEffect(() => {
    setImgFailed(false);
  }, [current?.result.image]);

  const dismissCurrent = () => setPopup((p) => ({ ...p, queue: p.queue.slice(1) }));
  const dismissYellow = (item: QueueItem) =>
    setPopup((p) => ({ ...p, yellows: p.yellows.filter((y) => y !== item) }));
  const acknowledgeAll = () => setPopup((p) => ({ ...p, queue: [], dropped: 0 }));

  /** 快捷跳转（先发意图再导航：目标页挂载后补领，已挂载则立即执行） */
  const goDetail = (item: QueueItem) => {
    requestFocusDataItem(item.result.image); // result.image 即数据中心 DataItem.id
    dismissYellow(item);
    dismissCurrent();
    router.push("/data");
  };
  const goLive = (item: QueueItem) => {
    requestLiveExpand();
    dismissYellow(item);
    dismissCurrent();
    router.push("/");
  };

  return (
    <>
      {/* ── 红/紫：中央弹窗（复用通用 Modal，z-50；Esc/遮罩关闭 = 确认本条）── */}
      <Modal
        open={current !== null}
        onClose={dismissCurrent}
        title="告警推送"
        wide
        footer={
          current ? (
            <>
              <button
                onClick={() => goLive(current)}
                className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink transition-colors hover:bg-accent/10"
              >
                查看实时画面
              </button>
              {popup.dropped > 0 && (
                <button
                  onClick={acknowledgeAll}
                  className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink transition-colors hover:bg-accent/10"
                >
                  全部知道了
                </button>
              )}
              <button
                onClick={() => goDetail(current)}
                className="rounded-md border border-accent/60 bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/20"
              >
                查看告警详情
              </button>
            </>
          ) : undefined
        }
      >
        {current && level && (
          <>
            {/* 等级行 */}
            <div className="flex flex-wrap items-center gap-3">
              <span className={`led ${LEVEL_LED[level] ?? LEVEL_LED_FALLBACK}`} />
              <span
                className={`rounded-md border px-3 py-1 text-lg font-bold tracking-widest ${
                  LEVEL_CHIP[level] ?? LEVEL_CHIP_FALLBACK
                }`}
              >
                {level}
              </span>
              <span className="text-xs text-ink-muted">{LEVEL_LABEL[level] ?? LEVEL_LABEL_FALLBACK}</span>
              {current.result.analyzed_at && (
                <span className="num ml-auto text-xs text-ink-muted">分析于 {current.result.analyzed_at}</span>
              )}
            </div>

            {/* 同级合并提示 */}
            {current.repeat > 1 && (
              <p className="rounded border border-warn/40 bg-warn/10 px-2.5 py-1.5 text-xs text-warn">
                该等级告警连续上报 {current.repeat} 次（最新 {formatTime(current.lastAt)}），后续同级告警已合并显示
              </p>
            )}

            {/* 抓帧图 + 描述/建议 */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[240px_1fr]">
              <div className="relative aspect-video overflow-hidden rounded-md border border-border bg-black">
                {!imgFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 告警截图经 /api/alarm/image 提供
                  <img
                    src={`/api/alarm/image?name=${encodeURIComponent(current.result.image)}`}
                    alt="告警抓帧"
                    className="h-full w-full object-contain"
                    onError={() => setImgFailed(true)}
                  />
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
                    <span className="led led-muted" />
                    <p className="text-xs text-ink-muted">截图不可用（可能已被清理）</p>
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <div className="rounded-md border border-border bg-surface-2/40 p-3">
                  <h3 className="mb-1 text-xs font-semibold text-ink-muted tracking-wide">图片内容描述</h3>
                  <p className="text-sm text-ink leading-6">{current.result.description ?? ""}</p>
                </div>
                <div className="rounded-md border border-border bg-surface-2/40 p-3">
                  <h3 className="mb-1 text-xs font-semibold text-ink-muted tracking-wide">建议操作</h3>
                  <p className="text-sm text-ink leading-6">
                    <HighlightPhones text={current.result.suggestion ?? ""} />
                  </p>
                </div>
              </div>
            </div>

            {popup.dropped > 0 && (
              <p className="text-xs text-ink-muted">
                还有 {popup.dropped} 条更早的告警未展示，可点击「全部知道了」清除
              </p>
            )}
          </>
        )}
      </Modal>

      {/* ── 黄：右上角轻量卡片（z-40，低于中央弹窗；8s 自动消失）──
           注意：不能加 .panel 类 —— 其 position: relative（非分层 CSS）会覆盖 fixed。 */}
      {popup.yellows.length > 0 && (
        <div
          className="pointer-events-none fixed right-4 top-4 z-40 flex w-80 flex-col gap-2"
          role="status"
          aria-live="polite"
        >
          {popup.yellows.map((y) => (
            <div
              key={y.result.image}
              className="pointer-events-auto flex flex-col gap-1.5 rounded-lg border border-warn/40 bg-surface p-3 shadow-xl"
            >
              <div className="flex items-center gap-2">
                <span className={`led ${LEVEL_LED[y.result.alert_level] ?? LEVEL_LED_FALLBACK}`} />
                <span
                  className={`rounded border px-1.5 py-0.5 text-xs font-bold ${
                    LEVEL_CHIP[y.result.alert_level] ?? LEVEL_CHIP_FALLBACK
                  }`}
                >
                  {y.result.alert_level}
                </span>
                <span className="text-xs text-ink-muted">告警推送</span>
                <span className="num ml-auto text-xs text-ink-muted">{formatTime(y.receivedAt)}</span>
                <button
                  onClick={() => dismissYellow(y)}
                  aria-label="关闭"
                  className="text-ink-muted transition-colors hover:text-ink"
                >
                  ✕
                </button>
              </div>
              <p className="line-clamp-2 text-xs leading-5 text-ink-muted">{y.result.description}</p>
              <div className="flex items-center gap-3 text-xs">
                <button onClick={() => goDetail(y)} className="text-accent hover:underline">
                  查看详情 →
                </button>
                <button onClick={() => goLive(y)} className="text-accent hover:underline">
                  实时画面 →
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
