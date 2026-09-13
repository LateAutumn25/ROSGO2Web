/**
 * 已废弃：服务端 YOLO 识别已关闭，推理迁移至 BOX 开发板（标注帧 RTSP 推流 +
 * POST /api/detection 元数据 + POST /api/alarm/snapshot 抓帧，见 docs/box-detection-protocol.md）。
 * 本文件与 yolo/ 仅作为 BOX 端实现的参考模板保留，npm scripts 不再引用。
 */
import { spawnPython } from "./python-spawn.mjs";

spawnPython("yolo/yolo_service.py", "yolo");
