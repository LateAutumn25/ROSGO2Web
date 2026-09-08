"use client";
import { useEffect } from "react";
import type { SensorRecord } from "@/types";
import { BATTERY_STATUS_LABELS, ROBOT_STATE_LABELS, fmt, motorName } from "@/lib/format";
import { BatteryGauge } from "@/components/ui/BatteryGauge";
import { ImuChart, useImuBuffer, useChartTicker } from "@/components/ui/ImuChart";

/** 小型姿态指示器（指示器而非图表）：地平线随横滚旋转，中心点随俯仰偏移 */
function AttitudeIndicator({ roll, pitch }: { roll: number; pitch: number }) {
  const clampPitch = Math.max(-20, Math.min(20, pitch));
  const offsetY = (clampPitch / 20) * 16;
  return (
    <svg viewBox="0 0 72 72" className="h-16 w-16" role="img" aria-label="姿态指示器">
      <circle cx="36" cy="36" r="34" fill="none" stroke="var(--color-border)" strokeWidth="2" />
      <g transform={`rotate(${-roll} 36 36)`}>
        <line x1="6" y1="36" x2="66" y2="36" stroke="var(--color-accent)" strokeWidth="2.5" />
        <line x1="24" y1="29" x2="24" y2="43" stroke="var(--color-accent)" strokeWidth="2" opacity="0.5" />
        <line x1="48" y1="29" x2="48" y2="43" stroke="var(--color-accent)" strokeWidth="2" opacity="0.5" />
      </g>
      <circle cx="36" cy={36 + offsetY} r="3" fill="var(--color-ink)" />
    </svg>
  );
}

function StatRow({ label, value, unit, hint }: { label: string; value: string; unit?: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-sm">
      <span className="text-ink-muted">{label}</span>
      <span className="num text-ink">
        {value}
        {unit && <span className="ml-1 text-xs text-ink-muted">{unit}</span>}
        {hint && <span className="ml-1.5 text-xs text-warn">{hint}</span>}
      </span>
    </div>
  );
}

export function TelemetryPanel({ sensor }: { sensor: SensorRecord | null }) {
  const { ref: imuRef, push } = useImuBuffer();
  useChartTicker(500); // 曲线随时间右移

  // 收到传感器数据就推入 IMU 缓冲
  useEffect(() => {
    if (!sensor) return;
    push(sensor.receivedAt, sensor.data.imu.roll, sensor.data.imu.pitch, sensor.data.imu.yaw);
  }, [sensor, push]);

  if (!sensor) {
    return (
      <section className="panel bg-surface border border-border rounded-lg p-4 min-h-72 flex items-center justify-center">
        <p className="text-sm text-ink-muted">等待传感器数据…（机器人通过 POST /api/sensors 上报）</p>
      </section>
    );
  }

  const d = sensor.data;
  const battery = d.battery;
  const charging = battery.status === "charging" || battery.current > 0; //充电为正，放电为负
  const motors = d.motors ?? [];
  const stateLabel = d.state ? ROBOT_STATE_LABELS[d.state] ?? d.state : null;
  const batteryStatusLabel = battery.status ? BATTERY_STATUS_LABELS[battery.status] ?? battery.status : null;

  return (
    <section className="panel bg-surface border border-border rounded-lg p-4">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-ink-muted tracking-wide">遥测数据</h2>
        {stateLabel && (
          <span className="rounded border border-accent/50 bg-accent/10 px-2 py-0.5 text-xs text-accent">
            {stateLabel}
          </span>
        )}
        {batteryStatusLabel && (
          <span className="num text-xs text-ink-muted">{batteryStatusLabel}</span>
        )}
        <span className="num ml-auto text-xs text-ink-muted">
          更新于 {new Date(sensor.receivedAt).toLocaleTimeString("zh-CN", { hour12: false })}
        </span>
      </header>

      {/* IMU 实时曲线（roll/pitch/yaw 三路） */}
      <ImuChart points={imuRef.current} />

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* 电池 + 电源 */}
        <div className="rounded-md border border-border bg-surface-2/50 p-4">
          <BatteryGauge percentage={battery.percentage} charging={charging} />
          <div className="mt-3 space-y-1.5">
            <StatRow label="电压" value={fmt(battery.voltage)} unit="V" />
            <StatRow label="电流" value={fmt(battery.current)} unit="A" hint={charging ? "充电中" : undefined} />
            <StatRow label="电池温度" value={fmt(battery.temperature)} unit="°C" />
          </div>
        </div>

        {/* IMU 读数（姿态 + 加速度 xyz）+ 速度 + 位置 */}
        <div className="rounded-md border border-border bg-surface-2/50 p-4 space-y-3">
          <div className="flex items-center gap-4">
            <AttitudeIndicator roll={d.imu.roll} pitch={d.imu.pitch} />
            <div className="flex-1 space-y-1.5">
              <StatRow label="横滚" value={fmt(d.imu.roll)} unit="°" />
              <StatRow label="俯仰" value={fmt(d.imu.pitch)} unit="°" />
              <StatRow label="偏航" value={fmt(d.imu.yaw)} unit="°" />
            </div>
          </div>
          {d.imu.accel && (
            <div className="border-t border-border pt-3 space-y-1.5">
              <StatRow label="加速度 x" value={fmt(d.imu.accel.x, 2)} unit="m/s²" />
              <StatRow label="加速度 y" value={fmt(d.imu.accel.y, 2)} unit="m/s²" />
              <StatRow label="加速度 z" value={fmt(d.imu.accel.z, 2)} unit="m/s²" />
            </div>
          )}
          <div className="border-t border-border pt-3 space-y-1.5">
            <StatRow label="线速度" value={fmt(d.velocity.linear, 2)} unit="m/s" />
            <StatRow label="角速度" value={fmt(d.velocity.angular, 2)} unit="rad/s" />
            {d.position && (
              <StatRow
                label="位置"
                value={`${fmt(d.position.x, 2)}, ${fmt(d.position.y, 2)}, ${fmt(d.position.z, 2)}`}
                unit="m"
              />
            )}
          </div>
        </div>
      </div>

      {/* 电机状态 */}
      {motors.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-2 text-xs font-semibold text-ink-muted tracking-wide">
            电机状态（{motors.length}）
          </h3>
          <div className="max-h-56 overflow-y-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-surface-2">
                <tr className="text-left text-xs text-ink-muted">
                  <th className="px-3 py-2 font-normal">电机</th>
                  <th className="px-3 py-2 font-normal">扭矩 N·m</th>
                  <th className="px-3 py-2 font-normal">温度 °C</th>
                  <th className="px-3 py-2 font-normal">状态</th>
                </tr>
              </thead>
              <tbody>
                {motors.map((m) => (
                  <tr
                    key={m.id}
                    className={`border-t border-border/60 ${m.fault ? "bg-critical/10" : ""}`}
                  >
                    <td className="px-3 py-1.5">
                      <span className="text-ink">{motorName(m)}</span>
                      <span className="num ml-2 text-xs text-ink-muted">{m.id}</span>
                    </td>
                    <td className="num px-3 py-1.5 text-ink">{fmt(m.torque, 2)}</td>
                    <td className="num px-3 py-1.5 text-ink">{fmt(m.temperature, 1)}</td>
                    <td className="px-3 py-1.5">
                      {m.fault ? (
                        <span className="inline-flex items-center gap-1.5 text-ink">
                          <span
                            className="led"
                            style={{
                              background: "var(--color-critical)",
                              boxShadow: "0 0 6px var(--color-critical)",
                            }}
                          />
                          故障
                        </span>
                      ) : (
                        <span className="text-ink-muted">正常</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
