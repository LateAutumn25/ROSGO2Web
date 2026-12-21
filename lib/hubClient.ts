/**
 * Next.js 服务端 → WS 中枢的内部 HTTP 客户端。
 * 所有状态都在中枢（server/ws-server.ts），Next API 路由是无状态的校验 + 转发层。
 */
export class HubUnreachableError extends Error {
  constructor() {
    super("中枢服务不可用");
    this.name = "HubUnreachableError";
  }
}

/** 中枢返回了非 2xx（例如 INTERNAL_SECRET 不一致的 401、MediaMTX 502）。 */
export class HubRequestError extends Error {
  status: number;
  data: unknown;

  constructor(status: number, data: unknown) {
    const detail = data && typeof data === "object" && "message" in data
      ? String((data as { message?: unknown }).message ?? "")
      : "";
    super(detail || `中枢返回 HTTP ${status}`);
    this.name = "HubRequestError";
    this.status = status;
    this.data = data;
  }
}

const WS_SERVER_URL = process.env.WS_SERVER_URL ?? "http://127.0.0.1:3001";
const INTERNAL_SECRET = process.env.INTERNAL_SECRET ?? "rosgo2-dev-secret";

export interface HubResponse<T = unknown> {
  status: number;
  data: T;
}

export async function hubFetch<T = unknown>(
  path: string,
  init?: { method?: string; body?: unknown; timeoutMs?: number }
): Promise<HubResponse<T>> {
  let res: Response;
  try {
    res = await fetch(`${WS_SERVER_URL}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        "x-internal-secret": INTERNAL_SECRET,
        ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(init?.timeoutMs ?? 5000),
      cache: "no-store",
    });
  } catch {
    throw new HubUnreachableError();
  }
  let data = null as T;
  try {
    data = (await res.json()) as T;
  } catch {
    /* 空响应体 */
  }
  if (!res.ok) throw new HubRequestError(res.status, data);
  return { status: res.status, data };
}
