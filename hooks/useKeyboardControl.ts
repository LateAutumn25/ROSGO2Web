"use client";
/**
 * 键盘控制：WASD/方向键移动、Q/E 转向、X 急停。
 * 按下 = 持续 move（duration:0），全部方向键松开 = stop。
 * 输入框聚焦时不触发（避免在 RTSP 地址输入框中打字时误操作）。
 */
import { useEffect, useRef } from "react";
import type { ControlCommand } from "@/types";
import { DIRECTIONS, KEY_TO_DIRECTION, STOP_KEY, buildMove } from "@/lib/controlMappings";

export function useKeyboardControl(opts: {
  enabled: boolean;
  maxLin: number;
  maxAng: number;
  onCommand: (cmd: ControlCommand) => void;
}) {
  const ref = useRef(opts);
  useEffect(() => {
    ref.current = opts;
  });

  useEffect(() => {
    const pressed = new Set<string>();

    const isTyping = () => {
      const el = document.activeElement;
      return (
        !!el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          (el as HTMLElement).isContentEditable)
      );
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (!ref.current.enabled || isTyping()) return;
      const key = ev.key.toLowerCase();
      if (key === STOP_KEY) {
        ref.current.onCommand({ type: "estop", params: {} });
        ev.preventDefault();
        return;
      }
      const dirId = KEY_TO_DIRECTION[key];
      if (!dirId) return;
      if (pressed.has(dirId)) return;
      pressed.add(dirId);
      ev.preventDefault();
      const d = DIRECTIONS.find((x) => x.id === dirId);
      if (d) ref.current.onCommand(buildMove(d, ref.current.maxLin, ref.current.maxAng));
    };

    const onKeyUp = (ev: KeyboardEvent) => {
      const dirId = KEY_TO_DIRECTION[ev.key.toLowerCase()];
      if (!dirId) return;
      if (!pressed.has(dirId)) return;
      pressed.delete(dirId);
      // 所有方向键都松开 → 停止
      if (pressed.size === 0) {
        ref.current.onCommand({ type: "stop", params: {} });
      }
    };

    const onBlur = () => pressed.clear();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
}
