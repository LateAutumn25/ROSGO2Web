/** 启动 yolo YOLOv8 识别服务（MJPEG :8000 + 截图 → yolo/image/）。 */
import { spawnPython } from "./python-spawn.mjs";

spawnPython("yolo/yolo_service.py", "yolo");
