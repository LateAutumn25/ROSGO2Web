# -*- coding: utf-8 -*-
"""
已废弃：服务端 YOLO 识别已关闭（推理迁移至机器狗上的 BOX 开发板），
本文件仅作为 BOX 端实现的参考模板保留，npm scripts / pm2 不再启动本服务。
BOX 端契约见 docs/box-detection-protocol.md，要点：
  1. 拉流 + ultralytics 推理 + 绘制标注框（本文件 推理→标注 部分可直接参考）
  2. 把标注帧编码 H.264 后 RTSP 推流到 服务器:8554/robot/annotated
  3. 每帧 POST /api/detection 上报时间戳/坐标/置信度（与推流帧同源同帧）
  4. 置信度持续 > 阈值时 POST /api/alarm/snapshot 上传标注帧 JPEG（原截图逻辑）
"""
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import cv2
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import cv2

from config import (  # 与 yolo_service.py 同目录，从任意 cwd 启动均可导入
    IMAGE_DIR,
    MODEL_PATH,
    ROOT,
    YOLO_CONF_THRESHOLD,
    YOLO_INFER_INTERVAL,
    YOLO_JPEG_QUALITY,
    YOLO_MJPEG_HOST,
    YOLO_MJPEG_PORT,
    YOLO_RTSP_URL,
    YOLO_SNAPSHOT_INTERVAL,
)

# RTSP 走 TCP 传输（UDP 组播易丢包花屏），opencv-python 自带 FFmpeg 动态库，不依赖系统 ffmpeg
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")

log = print


# ─── 共享状态（HTTP 线程只读，主线程唯一写入）─────────────────────────

class State:
    def __init__(self):
        self.lock = threading.Lock()
        self.latest_jpeg = None  # 最新标注帧 JPEG bytes
        self.seq = 0  # 帧序号（MJPEG 客户端据此跳过重复帧）
        self.last_frame_at = None  # 最近一次成功推理出帧的时间（epoch s）
        self.max_conf = 0.0  # 最近一帧最大置信度
        self.box_count = 0  # 最近一帧检测框数
        self.last_snapshot = None  # 最近截图文件名
        self.last_snapshot_at = None
        self.source = YOLO_RTSP_URL

    def update(self, jpeg: bytes, max_conf: float, box_count: int):
        with self.lock:
            self.latest_jpeg = jpeg
            self.seq += 1
            self.last_frame_at = time.time()
            self.max_conf = max_conf
            self.box_count = box_count

    def snapshot_done(self, name: str):
        with self.lock:
            self.last_snapshot = name
            self.last_snapshot_at = time.time()

    def get_after(self, after_seq: int):
        with self.lock:
            return self.latest_jpeg, self.seq

    def status(self) -> dict:
        with self.lock:
            return {
                "service": "yolo",
                "source": self.source,
                "source_connected": self.latest_jpeg is not None,
                "last_frame_at": self.last_frame_at,
                "max_conf": round(self.max_conf, 3),
                "box_count": self.box_count,
                "conf_threshold": YOLO_CONF_THRESHOLD,
                "snapshot_interval": YOLO_SNAPSHOT_INTERVAL,
                "last_snapshot": self.last_snapshot,
                "last_snapshot_at": self.last_snapshot_at,
                "image_dir": str(IMAGE_DIR),
            }


STATE = State()


# ─── 视频源 ─────────────────────────────────────────────────────────

def open_source(url: str):
    """rtsp/http 流、本地视频文件（相对路径基于项目根）、摄像头索引 "0" 三种输入。"""
    src = url.strip()
    if src.isdigit():
        src = int(src)
    elif not src.lower().startswith(("rtsp://", "http://", "https://", "rtmp://", "udp://")):
        p = Path(src)
        if not p.is_absolute():
            p = ROOT / p
        src = str(p)
    cap = cv2.VideoCapture(src)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # 只保留最新帧，降延迟
    return cap


# ─── 截图（时间命名 + latest.jpg 原子写）─────────────────────────────

def save_snapshot(jpeg: bytes) -> str:
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    name = time.strftime("%Y%m%d_%H%M%S") + ".jpg"
    path = IMAGE_DIR / name
    if path.exists():  # 秒级碰撞（仅截图间隔 <1s 时出现）
        name = time.strftime("%Y%m%d_%H%M%S") + f"_{int(time.time() * 10) % 1000:03d}.jpg"
        path = IMAGE_DIR / name
    path.write_bytes(jpeg)
    # latest.jpg 原子写：先写临时文件再替换，防下游（Next API / 豆包）读到半张图
    tmp = IMAGE_DIR / "latest.jpg.tmp"
    tmp.write_bytes(jpeg)
    os.replace(tmp, IMAGE_DIR / "latest.jpg")
    return name


# ─── HTTP 服务（MJPEG + 状态）───────────────────────────────────────

class Handler(BaseHTTPRequestHandler):
    server_version = "YOLOService/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):  # 静默访问日志
        pass

    def do_OPTIONS(self):  # CORS 预检（备用）
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/yolo/annotated":
            self._serve_mjpeg()
        elif path == "/yolo/status":
            self._serve_json(STATE.status())
        else:
            self.send_error(404, "unknown path, try /yolo/annotated or /yolo/status")

    def _serve_json(self, obj: dict):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _serve_mjpeg(self):
        """multipart/x-mixed-replace 流：只搬运主线程产出的最新帧，不重复发送。"""
        self.send_response(200)
        self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        last_seq = -1
        try:
            while True:
                jpeg, seq = STATE.get_after(last_seq)
                if jpeg is not None and seq != last_seq:
                    last_seq = seq
                    self.wfile.write(
                        b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: %d\r\n\r\n" % len(jpeg)
                    )
                    self.wfile.write(jpeg)
                    self.wfile.write(b"\r\n")
                time.sleep(0.03)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass  # 客户端断开：结束本线程即可


# ─── 主循环：拉流 → 推理 → 标注 → MJPEG/截图（唯一生产者）────────────

def main():
    from ultralytics import YOLO

    if not MODEL_PATH.exists():
        raise SystemExit(f"[错误] 未找到模型文件：{MODEL_PATH}（期望 modal/best.pt 或 best.onnx）")

    log(f"[yolo] 加载模型 {MODEL_PATH}")
    model = YOLO(str(MODEL_PATH))
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)

    server = ThreadingHTTPServer((YOLO_MJPEG_HOST, YOLO_MJPEG_PORT), Handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    log(f"[yolo] MJPEG 服务已启动: http://{YOLO_MJPEG_HOST}:{YOLO_MJPEG_PORT}/yolo/annotated")
    log(f"[yolo] 拉流地址: {YOLO_RTSP_URL}（阈值 {YOLO_CONF_THRESHOLD}，截图间隔 {YOLO_SNAPSHOT_INTERVAL}s）")

    cap = open_source(YOLO_RTSP_URL)
    fail = 0
    frame_no = 0
    last_snapshot_ts = 0.0

    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                fail += 1
                delay = min(2 * fail, 10)
                log(f"[yolo] 读取视频帧失败（第 {fail} 次），{delay}s 后重试")
                if fail >= 5:  # 连续失败则重开视频源
                    try:
                        cap.release()
                    except Exception:
                        pass
                    cap = open_source(YOLO_RTSP_URL)
                    fail = 0
                time.sleep(delay)
                continue
            fail = 0
            frame_no += 1

            # 跳帧推理（CPU 慢时降负载）
            if YOLO_INFER_INTERVAL > 1 and frame_no % YOLO_INFER_INTERVAL != 0:
                continue

            results = model(frame, conf=YOLO_CONF_THRESHOLD, verbose=False)
            annotated = results[0].plot()

            ok2, jpeg_buf = cv2.imencode(
                ".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, YOLO_JPEG_QUALITY]
            )
            if not ok2:
                continue
            jpeg = jpeg_buf.tobytes()

            boxes = results[0].boxes
            max_conf = float(max(boxes.conf)) if boxes is not None and len(boxes) else 0.0
            STATE.update(jpeg, max_conf, len(boxes) if boxes is not None else 0)

            # 置信度持续 > 阈值：每隔 YOLO_SNAPSHOT_INTERVAL 秒抓一张（首次立即抓）
            if max_conf > YOLO_CONF_THRESHOLD and time.time() - last_snapshot_ts >= YOLO_SNAPSHOT_INTERVAL:
                name = save_snapshot(jpeg)
                last_snapshot_ts = time.time()
                STATE.snapshot_done(name)
                log(f"[yolo] 已截图（置信度 {max_conf:.2f}）: {name}")

    except KeyboardInterrupt:
        log("[yolo] 收到退出信号，正在停止…")
    finally:
        try:
            cap.release()
        except Exception:
            pass
        server.shutdown()
        log("[yolo] 已退出")


if __name__ == "__main__":
    main()
