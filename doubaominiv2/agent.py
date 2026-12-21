# -*- coding: utf-8 -*-
"""
doubaominiv2 智能体：轮询 yolo/image/ 的新截图 → 豆包多模态分析 → 写告警 JSON。

产出（报警页 / 智能体页经 Next.js API 路由读取）：
  results/latest.json  —— 最新一条分析结果（报警页第二行展示）
  results/history.json —— 历史分析（新 → 旧，封顶 HISTORY_LIMIT 条）

启动：python doubaominiv2/agent.py（或 npm run doubao）
"""
import json
import os
import re
import time
from datetime import datetime

import requests

import doubao
from config import (
    ALARM_PUSH_ENABLED,
    ALARM_PUSH_MAX_AGE_SEC,
    ALARM_PUSH_TIMEOUT_SEC,
    ALARM_PUSH_URL,
    HISTORY_FILE,
    HISTORY_LIMIT,
    IMAGE_DIR,
    LATEST_FILE,
    POLL_INTERVAL,
    PROCESSED_FILE,
    RESULTS_DIR,
    SNAPSHOT_RETENTION_DAYS,
)

# yolo 截图的时间命名：20260906_143022.jpg（秒级碰撞时带 _xxx 后缀）
TIMESTAMPED_RE = re.compile(r"^\d{8}_\d{6}(_\d{3})?\.jpg$")


def read_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return default


def write_atomic(path, obj):
    """原子写：先写临时文件再替换，防 Next API 读到半截 JSON。"""
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def load_processed(history_names: set[str]) -> set[str]:
    """history 只保留最近 N 条；额外用 processed.json 记住更早分析过的截图，防止重启重复分析。"""
    processed = set(history_names)
    data = read_json(PROCESSED_FILE, [])
    if isinstance(data, list):
        processed.update(name for name in data if isinstance(name, str) and name)
    return processed


def write_processed(processed: set[str]) -> None:
    # 只保留磁盘上仍存在的图片，避免清单无限增长。
    names = sorted(name for name in processed if (IMAGE_DIR / name).is_file())
    write_atomic(PROCESSED_FILE, names)


def push_alarm(result: dict, image_age_sec: float, push_state: dict) -> None:
    """把分析结果推送给 Next /api/alarm/ingest（best-effort，失败不影响落盘）。

    image_age_sec: 截图年龄（秒）。超过 ALARM_PUSH_MAX_AGE_SEC 只落盘不推送 ——
    智能体首启时 yolo/image/ 可能积压大量旧图，若全部推送会形成弹窗风暴。
    push_state: 连续失败日志去重状态（{"failed": bool}），Next 未启动时避免每 2 秒刷屏。
    """
    if not ALARM_PUSH_ENABLED:
        return
    if ALARM_PUSH_MAX_AGE_SEC > 0 and image_age_sec > ALARM_PUSH_MAX_AGE_SEC:
        print(
            f"[doubao] 跳过推送（截图已过期 {image_age_sec:.0f}s "
            f"> {ALARM_PUSH_MAX_AGE_SEC:.0f}s，只落盘）: {result.get('image')}"
        )
        return
    for attempt in range(2):  # 失败重试一次（间隔 1s）后放弃，不阻塞轮询循环
        try:
            resp = requests.post(ALARM_PUSH_URL, json=result, timeout=ALARM_PUSH_TIMEOUT_SEC)
            if resp.status_code == 200:
                if push_state.get("failed"):
                    print("[doubao] 告警推送已恢复")
                push_state["failed"] = False
                print(f"[doubao] 已推送告警（等级 {result['alert_level']}）: {result.get('image')}")
                return
            raise RuntimeError(f"HTTP {resp.status_code}")
        except Exception as e:
            if attempt == 0:
                time.sleep(1)
                continue
            if not push_state.get("failed"):
                print(f"[doubao] 告警推送失败（Next 服务不可达？）: {e}")
            push_state["failed"] = True


def cleanup_old_images(history: list[dict], processed: set[str]) -> None:
    """清理过期截图，但不删除仍被 results/history.json 引用的图片（否则历史条目 404）。"""
    if SNAPSHOT_RETENTION_DAYS <= 0 or not IMAGE_DIR.is_dir():
        return
    referenced = {item.get("image") for item in history if isinstance(item, dict)}
    cutoff = time.time() - SNAPSHOT_RETENTION_DAYS * 86400
    removed = 0
    for p in IMAGE_DIR.glob("*.jpg"):
        if p.name == "latest.jpg" or p.name in referenced:
            continue
        try:
            if p.stat().st_mtime < cutoff:
                p.unlink()
                processed.discard(p.name)
                removed += 1
                print(f"[doubao] 清理过期截图: {p.name}")
        except OSError:
            pass
    if removed:
        write_processed(processed)


def main():
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    history = read_json(HISTORY_FILE, [])
    if not isinstance(history, list):
        history = []
    processed = load_processed(
        {item.get("image") for item in history if isinstance(item, dict) and item.get("image")}
    )
    # 连续失败计数：防坏图反复冲击豆包 API（失败 3 轮后跳过，重启后重置）
    failures: dict[str, int] = {}
    # 告警推送失败日志去重状态（见 push_alarm）
    push_state: dict[str, bool] = {}

    if doubao.MOCK_DOUBAO or not doubao.DOUBAO_API_KEY:
        print("[doubao] 未配置 DOUBAO_API_KEY，使用 mock 分析模式（等级轮换）")
    print(f"[doubao] 智能体已启动，轮询目录: {IMAGE_DIR}")

    try:
        while True:
            if IMAGE_DIR.is_dir():
                for path in sorted(IMAGE_DIR.glob("*.jpg")):
                    name = path.name
                    if name == "latest.jpg" or not TIMESTAMPED_RE.match(name):
                        continue
                    if name in processed:
                        continue
                    if failures.get(name, 0) >= 3:
                        continue

                    print(f"[doubao] 新截图 {name}，提交豆包分析…")
                    result = None
                    for attempt in range(3):
                        try:
                            result = doubao.analyze_image(path.read_bytes())
                            break
                        except Exception as e:
                            print(f"[doubao] 分析失败（第 {attempt + 1} 次）: {e}")
                            time.sleep(2)
                    if result is None:
                        failures[name] = failures.get(name, 0) + 1
                        continue  # 未写入 processed，下轮重试；连续 3 轮失败则跳过

                    image_mtime = path.stat().st_mtime
                    result["image"] = name
                    result["created_at"] = datetime.fromtimestamp(image_mtime).strftime(
                        "%Y-%m-%d %H:%M:%S"
                    )
                    result["analyzed_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

                    write_atomic(LATEST_FILE, result)
                    history = [result] + [
                        h for h in history if h.get("image") != name
                    ][: HISTORY_LIMIT - 1]
                    write_atomic(HISTORY_FILE, history)

                    # 先落盘再推送（弹窗「查看告警详情」依赖 history.json 已有该条）
                    push_alarm(result, time.time() - image_mtime, push_state)

                    processed.add(name)
                    write_processed(processed)
                    failures.pop(name, None)
                    print(f"[doubao] 分析完成（等级 {result['alert_level']}）: {name}")

            cleanup_old_images(history, processed)
            time.sleep(POLL_INTERVAL)
    except KeyboardInterrupt:
        print("[doubao] 收到退出信号，正在停止…")


if __name__ == "__main__":
    main()
