# -*- coding: utf-8 -*-
"""doubaominiv2 智能体配置：所有路径基于项目根（ROOT），Windows / Linux 通用。

.env 加载优先级：doubaominiv2/.env > 项目根 .env.local > 项目根 .env
（python-dotenv 默认不覆盖已存在的变量，故先加载本文件夹的 .env）。
"""
import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:  # 未安装 python-dotenv 时忽略（仅失去 .env 加载能力）
    load_dotenv = None

# 项目根目录（doubaominiv2/ 的上级）
ROOT = Path(__file__).resolve().parent.parent

if load_dotenv is not None:
    load_dotenv(ROOT / "doubaominiv2" / ".env")
    load_dotenv(ROOT / ".env.local")
    load_dotenv(ROOT / ".env")

# 火山方舟 API Key（严禁提交到仓库 / 写入前端 NEXT_PUBLIC_*）
DOUBAO_API_KEY = os.getenv("DOUBAO_API_KEY", "")

DOUBAO_BASE_URL = os.getenv("DOUBAO_BASE_URL", "https://ark.cn-beijing.volces.com/api/v3")
DOUBAO_MODEL = os.getenv("DOUBAO_MODEL", "doubao-seed-2-0-mini-260428")

# 无 key 时自动进入 mock 模式（便于前端联调）；显式置 1 可强制 mock
MOCK_DOUBAO = os.getenv("MOCK_DOUBAO", "0") == "1"

# 截图来源目录（yolo 服务产出，时间命名 *.jpg）
IMAGE_DIR = ROOT / "yolo" / "image"

# 分析结果目录与文件
RESULTS_DIR = ROOT / "doubaominiv2" / "results"
LATEST_FILE = RESULTS_DIR / "latest.json"
HISTORY_FILE = RESULTS_DIR / "history.json"
# 已分析截图清单（超出 history 条数上限后仍防止重启重复分析）
PROCESSED_FILE = RESULTS_DIR / "processed.json"

# 历史条数上限（history.json 新 → 旧）
HISTORY_LIMIT = int(os.getenv("DOUBAO_HISTORY_LIMIT", "50"))

# 目录轮询间隔（秒）
POLL_INTERVAL = float(os.getenv("DOUBAO_POLL_INTERVAL", "2"))

# 过期截图清理天数（0 表示不清理）
SNAPSHOT_RETENTION_DAYS = float(os.getenv("DOUBAO_SNAPSHOT_RETENTION_DAYS", "7"))

# ─── 告警推送（分析完成 → Next /api/alarm/ingest → 中枢广播 → 全站弹窗）──
# best-effort：推送失败不影响 results/*.json 落盘与轮询展示
ALARM_PUSH_URL = os.getenv("ALARM_PUSH_URL", "http://127.0.0.1:3000/api/alarm/ingest")
ALARM_PUSH_ENABLED = os.getenv("ALARM_PUSH_ENABLED", "1") == "1"
# 截图年龄超过该秒数只落盘不推送（防智能体首启把 yolo/image/ 积压旧图推成弹窗风暴；0 = 不限制）
ALARM_PUSH_MAX_AGE_SEC = float(os.getenv("ALARM_PUSH_MAX_AGE_SEC", "120"))
ALARM_PUSH_TIMEOUT_SEC = float(os.getenv("ALARM_PUSH_TIMEOUT_SEC", "3"))

# 可选：mock 模式强制指定等级（绿/黄/红/紫），便于验证弹窗四色；留空则按原逻辑轮换
MOCK_DOUBAO_LEVEL = os.getenv("MOCK_DOUBAO_LEVEL", "")
