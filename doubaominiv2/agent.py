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

import doubao
from config import (
    HISTORY_FILE,
    HISTORY_LIMIT,
    IMAGE_DIR,
    LATEST_FILE,
    POLL_INTERVAL,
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


def cleanup_old_images():
    if SNAPSHOT_RETENTION_DAYS <= 0 or not IMAGE_DIR.is_dir():
        return
    cutoff = time.time() - SNAPSHOT_RETENTION_DAYS * 86400
    for p in IMAGE_DIR.glob("*.jpg"):
        if p.name == "latest.jpg":
            continue
        try:
            if p.stat().st_mtime < cutoff:
                p.unlink()
                print(f"[doubao] 清理过期截图: {p.name}")
        except OSError:
            pass


def main():
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    history = read_json(HISTORY_FILE, [])
    processed = {item.get("image") for item in history if isinstance(item, dict)}
    # 连续失败计数：防坏图反复冲击豆包 API（失败 3 轮后跳过，重启后重置）
    failures: dict[str, int] = {}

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

                    result["image"] = name
                    result["created_at"] = datetime.fromtimestamp(
                        path.stat().st_mtime
                    ).strftime("%Y-%m-%d %H:%M:%S")
                    result["analyzed_at"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

                    write_atomic(LATEST_FILE, result)
                    history = [result] + [
                        h for h in history if h.get("image") != name
                    ][: HISTORY_LIMIT - 1]
                    write_atomic(HISTORY_FILE, history)

                    processed.add(name)
                    failures.pop(name, None)
                    print(f"[doubao] 分析完成（等级 {result['alert_level']}）: {name}")

            cleanup_old_images()
            time.sleep(POLL_INTERVAL)
    except KeyboardInterrupt:
        print("[doubao] 收到退出信号，正在停止…")


if __name__ == "__main__":
    main()
