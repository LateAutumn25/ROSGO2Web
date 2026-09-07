/** 启动 doubaominiv2 智能体服务（轮询 yolo/image/ → 豆包分析 → results/*.json）。 */
import { spawnPython } from "./python-spawn.mjs";

spawnPython("doubaominiv2/agent.py", "doubao");
