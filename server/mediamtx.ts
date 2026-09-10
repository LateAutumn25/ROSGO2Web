/**
 * MediaMTX Control API 客户端。
 * 用于动态添加/更新 RTSP 信号源路径（API 默认监听 127.0.0.1:9997）。
 * 注意：Control API 的修改不持久化到 mediamtx.yml，重启后以 yml 为准。
 */

const API_BASE = process.env.MEDIAMTX_API ?? "http://127.0.0.1:9997";
const TIMEOUT_MS = 3000;

/**
 * 拉流与推流共用的「确保路径配置」逻辑：路径存在则 PATCH 更新，不存在则 POST 新增。
 * 路径名含 / 时需要 URL 编码（如 robot%2Fcam）。
 */
async function patchOrAddPath(
  name: string,
  config: { source: string; sourceOnDemand: boolean }
): Promise<{ created: boolean }> {
  const enc = encodeURIComponent(name);
  const getRes = await fetch(`${API_BASE}/v3/config/paths/get/${enc}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (getRes.ok) {
    const patchRes = await fetch(`${API_BASE}/v3/config/paths/patch/${enc}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!patchRes.ok) {
      throw new Error(`MediaMTX 路径更新失败: HTTP ${patchRes.status}`);
    }
    return { created: false };
  }

  if (getRes.status === 404) {
    const addRes = await fetch(`${API_BASE}/v3/config/paths/add/${enc}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, ...config }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!addRes.ok) {
      throw new Error(`MediaMTX 路径创建失败: HTTP ${addRes.status}`);
    }
    return { created: true };
  }

  throw new Error(`MediaMTX API 异常: HTTP ${getRes.status}`);
}

/** 切换到拉流模式：路径指向指定 RTSP 上游源（按需拉流） */
export async function ensurePath(
  name: string,
  sourceUrl: string
): Promise<{ created: boolean }> {
  return patchOrAddPath(name, { source: sourceUrl, sourceOnDemand: true });
}

/** 切回推流模式：恢复 source: publisher（与 mediamtx.yml 一致），等机器人推流 */
export async function restorePublisher(
  name: string
): Promise<{ created: boolean }> {
  return patchOrAddPath(name, { source: "publisher", sourceOnDemand: false });
}

/** 查询路径运行时状态（ready = 有活跃读者/源已就绪） */
export async function getPathState(
  name: string
): Promise<{ ready: boolean }> {
  const res = await fetch(`${API_BASE}/v3/paths/list`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`MediaMTX API 异常: HTTP ${res.status}`);
  const body = (await res.json()) as { items?: { name: string; ready: boolean }[] };
  const item = body.items?.find((i) => i.name === name);
  return { ready: !!item?.ready };
}
