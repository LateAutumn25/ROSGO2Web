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

# 历史条数上限（history.json 新 → 旧）
HISTORY_LIMIT = int(os.getenv("DOUBAO_HISTORY_LIMIT", "50"))

# 目录轮询间隔（秒）
POLL_INTERVAL = float(os.getenv("DOUBAO_POLL_INTERVAL", "2"))

# 过期截图清理天数（0 表示不清理）
SNAPSHOT_RETENTION_DAYS = float(os.getenv("DOUBAO_SNAPSHOT_RETENTION_DAYS", "7"))
