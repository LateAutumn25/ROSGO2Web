"use client";
/**
 * 设备录入 / 编辑表单浮层（首页「+ 新增」与设备管理「设备设置」共用）。
 * 提交 → POST /api/devices（新增）或 PUT /api/devices（编辑），成功后回调 onSaved 并关闭。
 * 数据写入数据库（当前 lib/repo/store.ts 文件持久化仓储）。
 */
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { DEVICE_CATEGORIES } from "@/lib/repo/types";
import type { Device, DeviceCategory, MapInfo } from "@/lib/repo/types";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 设备图片 ≤2MB（dataURL 存内存）

const inputCls =
  "rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent";

export function DeviceFormModal({
  open,
  onClose,
  device = null,
  onSaved,
  maps,
}: {
  open: boolean;
  onClose: () => void;
  /** 传入设备 = 编辑模式，null = 新增模式 */
  device?: Device | null;
  onSaved: () => void;
  /** 可选地图列表（提供时显示「绑定地图」下拉，供查看轨迹使用） */
  maps?: MapInfo[];
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [category, setCategory] = useState<DeviceCategory>("机器狗");
  const [type, setType] = useState("");
  const [ip, setIp] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [mapId, setMapId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 打开时回填（编辑）或清空（新增）
  useEffect(() => {
    if (!open) return;
    setName(device?.name ?? "");
    setCode(device?.code ?? "");
    setCategory(device?.category ?? "机器狗");
    setType(device?.type ?? "");
    setIp(device?.ip ?? "");
    setImage(device?.image ?? null);
    setMapId(device?.mapId ?? null);
    setError(null);
  }, [open, device]);

  const onPickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setError("仅支持 jpeg / png / webp 图片");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("图片不能超过 2MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result as string);
    reader.onerror = () => setError("图片读取失败，请重试");
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const body = device
        ? { id: device.id, name, code, category, type, ip, image, mapId }
        : { name, code, category, type, ip, image: image ?? undefined, mapId: mapId ?? undefined };
      const res = await fetch("/api/devices", {
        method: device ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data: unknown = await res.json();
      if (!res.ok) {
        const msg =
          typeof data === "object" && data !== null && "message" in data
            ? String((data as { message: unknown }).message)
            : "保存失败";
        throw new Error(msg);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={device ? "设备设置" : "新增设备"}
      footer={
        <>
          <button
            onClick={onClose}
            className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink-muted hover:bg-accent/10 transition-colors"
          >
            取消
          </button>
          <button
            onClick={() => void submit()}
            disabled={saving || !name.trim() || !code.trim() || !type.trim() || !ip.trim()}
            className="rounded-md border border-accent/60 bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/20 disabled:opacity-40"
          >
            {saving ? "保存中…" : "保存"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">设备名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="如 测试1号狗" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">设备编号</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="与机器狗 hello 消息的 robotId 一致，用于判定在线"
            className={inputCls}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-muted">设备分类</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as DeviceCategory)}
              className={inputCls}
            >
              {DEVICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-muted">设备类型</span>
            <input value={type} onChange={(e) => setType(e.target.value)} placeholder="如 四足机器人" className={inputCls} />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">IP 地址</span>
          <input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="如 192.168.123.161" className={inputCls} />
        </label>

        {maps && (
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-muted">绑定地图（查看轨迹用）</span>
            <select
              value={mapId ?? ""}
              onChange={(e) => setMapId(e.target.value || null)}
              className={inputCls}
            >
              <option value="">未绑定</option>
              {maps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* 设备图片（可选） */}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={onPickImage}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs text-ink hover:bg-accent/10 transition-colors"
          >
            {image ? "更换图片" : "选择设备图片（≤2MB）"}
          </button>
          {image && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- 本地 data URL 预览 */}
              <img src={image} alt="设备图片预览" className="max-h-10 rounded object-contain" />
              <button onClick={() => setImage(null)} className="text-xs text-critical hover:underline">
                移除
              </button>
            </>
          )}
        </div>

        {error && <p className="rounded-md border border-critical/40 bg-critical/10 px-3 py-2 text-xs text-critical">{error}</p>}
      </div>
    </Modal>
  );
}
