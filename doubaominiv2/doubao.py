# -*- coding: utf-8 -*-
"""豆包 miniv2 多模态客户端：图片 → 告警 JSON（alert_level / description / suggestion）。

与 lib/doubaoClient.ts 保持同一解析规范：
  ① 剥 ```json 代码围栏 → ② 取第一个 { 到最后一个 } 切片 json.loads
  → ③ 等级中英文归一化（绿黄红紫），全失败回退「黄 + 人工复核」。
"""
import base64
import json
import re
import time

import requests

from config import (
    DOUBAO_API_KEY,
    DOUBAO_BASE_URL,
    DOUBAO_MODEL,
    MOCK_DOUBAO,
    MOCK_DOUBAO_LEVEL,
)

# ─── 提示词：要求严格输出 JSON ──────────────────────────────────────

PROMPT = (
    "你是 Go2 机器狗巡逻监控的智能警报分析员。请分析图片中的内容，判断是否存在异常或危险，"
    "并严格只输出一个 JSON 对象（不要输出任何其他文字、解释或代码块标记），格式如下：\n"
    '{"alert_level": "绿", "description": "图片内容描述（中文，30-80 字）", "suggestion": "建议操作（中文）"}\n'
    "警报等级含义（从低到高）：\n"
    "绿：画面正常，无异常；\n"
    "黄：有轻微异常或需要留意的情况；\n"
    "红：危险情况，需要立即处置；\n"
    "紫：极端危险，重大紧急事件。\n"
    "description 需覆盖但不限于：人员摔倒、火灾风险、建筑倒塌、人员聚集、可疑人员、设备损坏、"
    "交通障碍、动物闯入、积水、烟雾、明火等场景。\n"
    "suggestion 需给出可执行建议，例如是否需要报警 110、人员救助 120、火灾救援 119 或人工复核。"
)

# ─── 等级归一化 ─────────────────────────────────────────────────────

LEVEL_ALIASES = {
    "绿": "绿", "绿色": "绿", "正常": "绿", "green": "绿",
    "黄": "黄", "黄色": "黄", "yellow": "黄",
    "红": "红", "红色": "红", "red": "红",
    "紫": "紫", "紫色": "紫", "purple": "紫",
}


def normalize_level(raw) -> str | None:
    if not isinstance(raw, str):
        return None
    return LEVEL_ALIASES.get(raw.strip().lower() if raw.isascii() else raw.strip())


def parse_reply(text: str) -> dict:
    """三层容错解析模型输出为告警 JSON（与 TS 版 lib/doubaoClient.ts 同一规范）。"""
    cleaned = re.sub(r"```(?:json)?", "", text).strip()

    obj = None
    try:
        obj = json.loads(cleaned)
    except ValueError:
        m = re.search(r"\{.*\}", cleaned, re.S)
        if m:
            try:
                obj = json.loads(m.group(0))
            except ValueError:
                obj = None

    if isinstance(obj, dict):
        level = normalize_level(obj.get("alert_level") or obj.get("level") or obj.get("等级"))
        desc = obj.get("description") or obj.get("desc") or obj.get("内容描述") or obj.get("图片内容描述")
        sug = obj.get("suggestion") or obj.get("action") or obj.get("建议操作")
        if level is not None and isinstance(desc, str) and isinstance(sug, str):
            return {
                "alert_level": level,
                "description": desc.strip() or "未识别出具体内容",
                "suggestion": sug.strip() or "建议人工复核",
            }

    # 全失败兜底：黄级 + 原文截断 + 人工复核
    return {
        "alert_level": "黄",
        "description": text.strip()[:500] or "模型未返回有效内容",
        "suggestion": "建议人工复核",
    }


def extract_output_text(data: dict) -> str:
    """responses API：拼接 output[] 中所有 output_text。"""
    output = data.get("output")
    if isinstance(output, list):
        texts = []
        for item in output:
            if isinstance(item, dict):
                content = item.get("content")
                if isinstance(content, list):
                    for c in content:
                        if isinstance(c, dict) and c.get("type") in ("output_text", "text") and c.get("text"):
                            texts.append(str(c["text"]))
        if texts:
            return "\n".join(texts)
    # 兜底：兼容常见返回字段
    for key in ("text", "content", "message"):
        v = data.get(key)
        if isinstance(v, str):
            return v
    return json.dumps(data, ensure_ascii=False)


# ─── 主调用 ─────────────────────────────────────────────────────────

def analyze_image(jpeg_bytes: bytes) -> dict:
    """分析一张 JPEG 图片，返回 {alert_level, description, suggestion}。"""
    if MOCK_DOUBAO or not DOUBAO_API_KEY:
        return mock_analyze()

    b64 = base64.b64encode(jpeg_bytes).decode("ascii")
    payload = {
        "model": DOUBAO_MODEL,
        "input": [
            {
                "role": "user",
                "content": [
                    {"type": "input_image", "image_url": f"data:image/jpeg;base64,{b64}"},
                    {"type": "input_text", "text": PROMPT},
                ],
            }
        ],
    }
    url = DOUBAO_BASE_URL.rstrip("/") + "/responses"
    headers = {"Authorization": f"Bearer {DOUBAO_API_KEY}", "Content-Type": "application/json"}

    last_err: Exception | None = None
    for attempt in range(2):  # 网络错误 / 429 / 5xx 各重试一次
        try:
            resp = requests.post(url, json=payload, headers=headers, timeout=60)
        except requests.RequestException as e:
            last_err = e
            time.sleep(2)
            continue
        if resp.status_code == 200:
            return parse_reply(extract_output_text(resp.json()))
        last_err = RuntimeError(f"HTTP {resp.status_code}: {resp.text[:200]}")
        if resp.status_code not in (429, 500, 502, 503, 504):
            break  # 4xx 等不重试
        time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"豆包调用失败：{last_err}")


# ─── mock 模式（无 key 联调）：等级轮换，覆盖 UI 四色徽章 ────────────

_MOCK_COUNTER = 0

_MOCK_SCENES = {
    "绿": ("画面正常，未发现异常情况", "无需处置，继续常规巡逻"),
    "黄": ("画面中发现人员聚集，存在轻微秩序风险", "建议持续关注，必要时人工复核"),
    "红": ("检测到人员摔倒，疑似受伤倒地", "建议立即拨打 120 请求人员救助，并安排人员前往现场"),
    "紫": ("画面中出现明火与浓烟，存在火灾重大风险", "建议立即拨打 119 火灾救援，同时报警 110 疏散人群"),
}


def mock_analyze() -> dict:
    global _MOCK_COUNTER
    if MOCK_DOUBAO_LEVEL in _MOCK_SCENES:
        # 环境变量强制指定等级（联调弹窗四色用），不轮换
        level = MOCK_DOUBAO_LEVEL
    else:
        levels = ["绿", "黄", "红", "紫"]
        level = levels[_MOCK_COUNTER % len(levels)]
        _MOCK_COUNTER += 1
    description, suggestion = _MOCK_SCENES[level]
    return {"alert_level": level, "description": description, "suggestion": suggestion}
