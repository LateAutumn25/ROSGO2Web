"use client";
/**
 * 地图导入表单浮层（首页「+ 新增」与地图管理「添加（导入地图）」共用）。
 * 提交 → POST /api/maps：名称 + 地图类型（普通图片 / 3D激光点云）+
 * 普通图片地图需导入地图图片（jpeg/png/webp ≤2MB）；点云地图可上传预览图，
 * 点云文件（.pcd/.ply/.las）当前仅记录文件名（3D 渲染预留）。
 * 线路长度 / 点数量 / 点密度 / 面积 / 建图时间为选填（无则显示 "--"）。
 * TODO(MySQL)：数据库建成后图片/点云文件改存文件/OSS，maps 表内仅存 URL。
 * TODO(3D)：点云渲染接入（three.js 等）后，pointCloudFile 改为存储真实文件引用。
 */
import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { MAP_TYPES } from "@/lib/repo/types";
import type { MapType } from "@/lib/repo/types";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 地图图片 ≤2MB（dataURL 存内存）

const inputCls =
  "rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent";

/** 可选的数字字段：空字符串 = 不填；非数字报错 */
function parseOptionalNumber(raw: string): number | string | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : raw; // 非法输入原样返回，提交时由调用方报错
}

export function MapImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const [name, setName] = useState("");
  const [mapType, setMapType] = useState<MapType>("普通图片");
  const [image, setImage] = useState<string | null>(null);
  const [pointCloudFile, setPointCloudFile] = useState<string | null>(null);
  const [lineLength, setLineLength] = useState("");
  const [pointCount, setPointCount] = useState("");
  const [pointDensity, setPointDensity] = useState("");
  const [area, setArea] = useState("");
  const [buildTime, setBuildTime] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pointCloudInputRef = useRef<HTMLInputElement>(null);

  // 打开时重置表单
  useEffect(() => {
    if (!open) return;
    setName("");
    setMapType("普通图片");
    setImage(null);
    setPointCloudFile(null);
    setLineLength("");
    setPointCount("");
    setPointDensity("");
    setArea("");
    setBuildTime("");
    setError(null);
  }, [open]);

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

  const onPickPointCloud = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    if (!/\.(pcd|ply|las)$/i.test(file.name)) {
      setError("仅支持 .pcd / .ply / .las 点云文件");
      return;
    }
    // 当前仅记录文件名与大小（不做真实上传存储），3D 渲染接入后改为上传
    setPointCloudFile(`${file.name}（${(file.size / 1024 / 1024).toFixed(1)}MB）`);
  };

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      if (mapType === "普通图片" && !image) throw new Error("请选择地图图片");
      const numbers = {
        lineLength: parseOptionalNumber(lineLength),
        pointCount: parseOptionalNumber(pointCount),
        pointDensity: parseOptionalNumber(pointDensity),
        area: parseOptionalNumber(area),
      };
      for (const [key, v] of Object.entries(numbers)) {
        if (typeof v === "string") throw new Error(`${key} 必须是数字`);
      }
      const res = await fetch("/api/maps", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          mapType,
          image: image ?? undefined,
          pointCloudFile: pointCloudFile ?? undefined,
          ...numbers,
          buildTime: buildTime.trim() || undefined,
        }),
      });
      const data: unknown = await res.json();
      if (!res.ok) {
        const msg =
          typeof data === "object" && data !== null && "message" in data
            ? String((data as { message: unknown }).message)
            : "导入失败";
        throw new Error(msg);
      }
      onImported();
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
      title="导入地图"
      wide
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
            disabled={saving || !name.trim() || (mapType === "普通图片" && !image)}
            className="rounded-md border border-accent/60 bg-accent/10 px-3 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/20 disabled:opacity-40"
          >
            {saving ? "导入中…" : "导入"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">地图名称</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="如 车间A平面图" className={inputCls} />
        </label>

        {/* 地图类型：普通图片 / 3D激光点云 */}
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">地图类型</span>
          <select
            value={mapType}
            onChange={(e) => setMapType(e.target.value as MapType)}
            className={inputCls}
          >
            {MAP_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>

        {/* 地图图片：普通图片必填，点云可传预览图（可选） */}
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
            {image
              ? "更换图片"
              : mapType === "普通图片"
                ? "选择地图图片（≤2MB，必填）"
                : "上传预览图（≤2MB，可选）"}
          </button>
          {image && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- 本地 data URL 预览 */}
              <img src={image} alt="地图图片预览" className="max-h-10 rounded object-contain" />
              <button onClick={() => setImage(null)} className="text-xs text-critical hover:underline">
                移除
              </button>
            </>
          )}
        </div>

        {/* 3D 激光点云文件（点云地图专用，当前仅记录文件名） */}
        {mapType === "3D激光点云" && (
          <div className="flex items-center gap-2">
            <input
              ref={pointCloudInputRef}
              type="file"
              accept=".pcd,.ply,.las"
              className="hidden"
              onChange={onPickPointCloud}
            />
            <button
              onClick={() => pointCloudInputRef.current?.click()}
              className="rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs text-ink hover:bg-accent/10 transition-colors"
            >
              {pointCloudFile ? "更换点云文件" : "选择点云文件（.pcd/.ply/.las）"}
            </button>
            {pointCloudFile && (
              <>
                <span className="num truncate text-xs text-ink-muted">{pointCloudFile}</span>
                <button onClick={() => setPointCloudFile(null)} className="text-xs text-critical hover:underline">
                  移除
                </button>
              </>
            )}
          </div>
        )}

        {/* 地图信息（选填，无则显示 "--"） */}
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-muted">线路长度（m，选填）</span>
            <input value={lineLength} onChange={(e) => setLineLength(e.target.value)} placeholder="如 120.5" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-muted">点数量（选填）</span>
            <input value={pointCount} onChange={(e) => setPointCount(e.target.value)} placeholder="如 3200" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-muted">点密度（个/m，选填）</span>
            <input value={pointDensity} onChange={(e) => setPointDensity(e.target.value)} placeholder="如 26.6" className={inputCls} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-ink-muted">面积（m²，选填）</span>
            <input value={area} onChange={(e) => setArea(e.target.value)} placeholder="如 800" className={inputCls} />
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-ink-muted">建图时间（选填）</span>
          <input value={buildTime} onChange={(e) => setBuildTime(e.target.value)} placeholder="如 2026-09-14 10:00" className={inputCls} />
        </label>

        {error && <p className="rounded-md border border-critical/40 bg-critical/10 px-3 py-2 text-xs text-critical">{error}</p>}
      </div>
    </Modal>
  );
}
