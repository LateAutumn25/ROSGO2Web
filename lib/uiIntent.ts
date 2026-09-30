/**
 * 全局 UI 意图通道（模块级单例）：告警弹窗在任意页面触发的跳转意图。
 *
 * 为什么不用 URL 参数（?live=1 / ?id=xxx）：
 *  ① 事件先于目标挂载 —— 点击跳转时目标页尚未挂载，事件会丢；
 *  ② 同路由不重挂载 —— 已在目标页时点击，组件实例复用、初始化不重跑，
 *     第二次点击不会生效。
 * 故采用「订阅 + 补领」语义：目标页挂载时先 takePending 补领挂载前到达的
 * 意图，再订阅后续意图（告警弹窗可在任意时刻重复触发跳转）。
 * 取舍：跳转态不落 URL，刷新后不保留（弹窗本就是瞬时上下文）。
 */

type LiveListener = () => void;
const liveListeners = new Set<LiveListener>();
let livePending = false;

/** 告警弹窗「查看实时画面」：请求首页告警面板展开折叠的实时画面 */
export function requestLiveExpand(): void {
  if (liveListeners.size === 0) livePending = true;
  else liveListeners.forEach((fn) => fn());
}

/** 取一次即清（补挂载前到达的请求），返回是否有待处理的意图 */
export function takePendingLiveExpand(): boolean {
  const had = livePending;
  livePending = false;
  return had;
}

/** 订阅后续意图，返回取消函数 */
export function subscribeLiveExpand(fn: LiveListener): () => void {
  liveListeners.add(fn);
  return () => {
    liveListeners.delete(fn);
  };
}

type DataFocusListener = (id: string) => void;
const dataFocusListeners = new Set<DataFocusListener>();
let dataFocusPending: string | null = null;

/** 告警弹窗「查看告警详情」：请求数据中心定位并高亮该条记录（id = 告警截图文件名） */
export function requestFocusDataItem(id: string): void {
  if (dataFocusListeners.size === 0) dataFocusPending = id;
  else dataFocusListeners.forEach((fn) => fn(id));
}

export function takePendingDataFocus(): string | null {
  const id = dataFocusPending;
  dataFocusPending = null;
  return id;
}

export function subscribeDataFocus(fn: DataFocusListener): () => void {
  dataFocusListeners.add(fn);
  return () => {
    dataFocusListeners.delete(fn);
  };
}
