# -*- coding: utf-8 -*-
"""yolo 服务配置：所有路径基于项目根（ROOT），Windows / Linux 通用。

环境变量加载顺序与项目其他进程对齐：先 .env.local 再 .env
（从任意目录启动都生效，因为 ROOT 由 __file__ 解析而来）。
"""
import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:  # 未安装 python-dotenv 时忽略（仅失去 .env 加载能力）
    load_dotenv = None

# 项目根目录（yolo/ 的上级）
ROOT = Path(__file__).resolve().parent.parent

if load_dotenv is not None:
    load_dotenv(ROOT / ".env.local")
    load_dotenv(ROOT / ".env")

# 模型文件：优先 modal/best.pt，缺失回退 best.onnx
MODEL_PATH = ROOT / "modal" / "best.pt"
if not MODEL_PATH.exists():
    MODEL_PATH = ROOT / "modal" / "best.onnx"

# 拉流地址：默认经 MediaMTX 拉 robot/cam（与 index 视频同源）；
# 支持 rtsp:// http:// 等流地址、本地视频文件路径（相对路径基于项目根）、摄像头索引 "0"
YOLO_RTSP_URL = os.getenv("YOLO_RTSP_URL", "rtsp://127.0.0.1:8554/robot/cam")

# 置信度阈值：≥ 此值触发截图
YOLO_CONF_THRESHOLD = float(os.getenv("YOLO_CONF_THRESHOLD", "0.6"))

# 持续超过阈值时截图间隔（秒）
YOLO_SNAPSHOT_INTERVAL = float(os.getenv("YOLO_SNAPSHOT_INTERVAL", "10"))

# MJPEG 服务监听地址与端口（0.0.0.0 允许局域网其他设备观看，仅本机可改 127.0.0.1）
YOLO_MJPEG_HOST = os.getenv("YOLO_MJPEG_HOST", "0.0.0.0")
YOLO_MJPEG_PORT = int(os.getenv("YOLO_MJPEG_PORT", "8000"))

# 跳帧推理间隔（1 = 每帧推理；CPU 较慢时可调大降负载）
YOLO_INFER_INTERVAL = int(os.getenv("YOLO_INFER_INTERVAL", "1"))

# 标注帧 JPEG 质量（60-95）
YOLO_JPEG_QUALITY = int(os.getenv("YOLO_JPEG_QUALITY", "80"))

# 截图存放目录（时间命名 + latest.jpg）
IMAGE_DIR = ROOT / "yolo" / "image"
