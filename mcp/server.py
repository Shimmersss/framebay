#!/usr/bin/env python3
"""视频剪辑工作站的本地 MCP stdio 入口，仅依赖 Python 标准库。"""

import http.client
import json
import math
import os
from pathlib import Path
import re
import sys
from typing import NamedTuple


# The stdio entry point runs with -I. Import only the project catalog by its
# resolved location, without adding the caller's working directory.
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
try:
    from tts.catalog import LABELS, PRESETS, expressive_voices
finally:
    sys.path.pop(0)

VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")


def fields(properties, *required):
    return {"type": "object", "properties": properties, "required": list(required),
            "additionalProperties": False}


def string(description, **constraints):
    return {"type": "string", "description": description, **constraints}


def number(description, minimum, **constraints):
    return {"type": "number", "description": description, "minimum": minimum, **constraints}


# No path separators, escapes, query strings, fragments or dot segments.
ID = r"[A-Za-z0-9_~-][A-Za-z0-9_.~-]*"
ASSET_ID = rf"^({ID})?$"
RATIO = string("画幅", enum=["16:9", "9:16", "1:1"])
STYLE = string("画面风格", enum=["orbit", "dune", "wave"])
SCENE = fields({
    "teach": fields({
        "kind": string("教学模板", enum=["blackboard", "walkthrough", "compare"]),
        "visual": string("图示类型", enum=["steps", "blank", "loop", "tokens", "vectors", "attention",
                                         "bars", "append", "source", "check", "derive", "focus", "diff"]),
        "notes": string("图示各项，以空格斜线空格分隔", maxLength=240),
        "x": number("聚焦横坐标百分比", 0, maximum=100),
        "y": number("聚焦纵坐标百分比", 0, maximum=100),
        "reactions": {"type": "array", "maxItems": 31,
                      "items": string("各句的表情图片 ID，空串沿用上句", pattern=ASSET_ID)},
        "cuts": {"type": "array", "maxItems": 30, "items": number("字幕切点秒数", 0, maximum=60)},
    }, "kind", "visual", "notes"),
    "lesson": fields({
        "partner": string("双人教学中对方的立绘 ID，仅用于 9:16 对话", pattern=ASSET_ID),
        "board": string("教学画面重点，留空按台词生成", maxLength=48),
    }),
    "chat": string("贴图对话位置。title 是角色名，caption 是台词，asset 只接受图片或留空", enum=["left", "right"]),
    "title": string("标题", maxLength=80),
    "caption": string("字幕", maxLength=200),
    "style": STYLE,
    "effect": string("画面效果", enum=["none", "fade", "zoom", "mono", "warm"]),
    "duration": number("镜头秒数，须容纳旁白", 0.5, maximum=60),
    "asset": string("图片或视频素材 ID，可留空", pattern=ASSET_ID),
    "start": number("视频入点秒数", 0),
    "volume": number("视频原声音量，默认保留原声", 0, maximum=1),
    "narration": string("旁白文案，需要合成后填写 audio 才会发声", maxLength=300),
    "audio": string("旁白音频素材 ID，可留空", pattern=ASSET_ID),
})
PROJECT = fields({
    "chatSubtitles": {"type": "boolean", "description": "对话底部随声字幕，默认开启"},
    "name": string("工程名"),
    "ratio": RATIO,
    "resolution": string("导出清晰度，按画面短边计", enum=["720p", "1080p", "4k"], default="1080p"),
    "fps": {"type": "integer", "description": "导出帧率", "enum": [24, 30, 60], "default": 30},
    "music": string("背景音乐素材 ID，可留空", pattern=ASSET_ID),
    "musicVolume": number("背景音乐音量", 0, maximum=1),
    "scenes": {"type": "array", "description": "按播放顺序排列，合计最多 600 秒",
               "items": SCENE, "maxItems": 60},
}, "name", "ratio", "scenes")


class Tool(NamedTuple):
    method: str
    path: str
    description: str
    schema: dict


TOOLS = {
    "list_assets": Tool("GET", "/api/assets", "列出本地素材及其 ID、类型、时长和相对 URL，音频附本机试听链接。", fields({})),
    "get_project": Tool("GET", "/api/project", "读取当前工程。", fields({})),
    "list_project_templates": Tool("GET", "/api/templates",
                                   "只读列出内置动效模板及完整 project，无需素材，不会替换当前工程。", fields({})),
    "save_project": Tool("PUT", "/api/project", "用完整工程覆盖当前工程，返回保存结果。", PROJECT),
    "create_story": Tool("POST", "/api/story", "将文案拆成分镜，返回未保存的工程。", fields({
        "text": string("按换行或句子拆分的文案", pattern=r"\S"),
        "style": STYLE,
        "ratio": RATIO,
    }, "text")),
    "list_voices": Tool("GET", "/api/voices", "只读列出本地音色 ID、引擎版本、许可提示、就绪状态与原因、参考音频和转写要求、styles 及中文 styleLabels。", fields({})),
    "synthesize_voice": Tool("POST", "/api/voice", "本地合成配音，返回音频素材和本机试听链接 previewUrl。将素材 ID 写入镜头 audio。", fields({
        "text": string("配音文案", pattern=r"\S", maxLength=300),
        "voice": string("按 list_voices 选择已就绪的音色 ID，同时指定引擎", default="chaowen",
                        enum=["chaowen", "xiao_ya", "qwen3_narrator", "qwen3_clone", "indextts_narrator", *PRESETS]),
        "referenceAssetId": string("list_assets 的 3–15 秒音频 ID，仅用本地自生成、自有或明确获授权声音。"
                                   "qwen3_clone 必填，indextts_narrator 可选", pattern=rf"^{ID}$"),
        "referenceText": string("参考音频的准确转写，仅 qwen3_clone 使用且必填", pattern=r"\S", maxLength=300),
        "style": string("按 list_voices 选择该音色的风格", default="neutral", enum=list(LABELS)),
        "speed": number("语速倍率", 0.75, maximum=1.5, default=1),
    }, "text")),
    "submit_render": Tool("POST", "/api/render", "提交完整工程渲染，返回任务 id 和状态。", PROJECT),
    "get_job": Tool("GET", "/api/jobs/", "查询渲染状态与百分比，完成后返回相对 URL。", fields({
        "id": string("submit_render 返回的任务 ID", pattern=rf"^{ID}$"),
    }, "id")),
}


def synthesis_schema(root=ROOT):
    schema = TOOLS["synthesize_voice"].schema
    expressive = expressive_voices(root)
    styles = list(LABELS) if expressive else ["neutral"]
    labels = "、".join(f"{key}（{LABELS[key]}）" for key in styles)
    style = string(f"按 list_voices 选择该音色支持的风格。{labels}", default="neutral", enum=styles)
    result = {**schema, "properties": {**schema["properties"], "style": style}, "allOf": [
        {"if": {"required": ["voice"], "properties": {"voice": {"const": "qwen3_clone"}}},
         "then": {"required": ["referenceAssetId", "referenceText"]},
         "else": {"not": {"required": ["referenceText"]}}},
        {"if": {"required": ["referenceAssetId"]},
         "then": {"required": ["voice"], "properties": {
             "voice": {"enum": ["qwen3_clone", "indextts_narrator"]}}}},
    ]}
    if expressive:
        # Omitting voice selects Piper. Only explicitly named capable voices
        # can be paired with a non-neutral style.
        result["if"] = {"required": ["style"], "properties": {"style": {"enum": [s for s in styles if s != "neutral"]}}}
        result["then"] = {"required": ["voice"], "properties": {"voice": {"enum": expressive}}}
    return result


def synthesis_timeout(seconds):
    if re.fullmatch(r"[0-9]{1,7}", seconds) and 0 < int(seconds) <= 2147483:
        return int(seconds) + 60
    return 960


class ToolError(Exception):
    pass


def validate(value, schema, path="arguments"):
    """Validate the subset of JSON Schema used in TOOLS before any I/O."""
    kind = schema["type"]
    if kind == "object":
        if not isinstance(value, dict):
            raise ToolError(f"{path} 必须是对象")
        properties = schema["properties"]
        for key in schema["required"]:
            if key not in value:
                raise ToolError(f"缺少 {path}.{key}")
        for key, item in value.items():
            if key not in properties:
                raise ToolError(f"{path} 不支持字段 {key!r}")
            validate(item, properties[key], f"{path}.{key}")
    elif kind == "array":
        if not isinstance(value, list) or len(value) > schema["maxItems"]:
            raise ToolError(f"{path} 必须是最多 {schema['maxItems']} 项的数组")
        for index, item in enumerate(value):
            validate(item, schema["items"], f"{path}[{index}]")
    elif kind == "string":
        if not isinstance(value, str):
            raise ToolError(f"{path} 必须是字符串")
        if "maxLength" in schema and len(value) > schema["maxLength"]:
            raise ToolError(f"{path} 最多 {schema['maxLength']} 字")
        if "enum" in schema and value not in schema["enum"]:
            raise ToolError(f"{path} 只接受 {', '.join(schema['enum'])}")
        if "pattern" in schema:
            pattern = schema["pattern"]
            if pattern == r"\S":
                if not value.strip():
                    raise ToolError(f"{path} 不能为空白")
            elif not re.fullmatch(pattern, value):
                raise ToolError(f"{path} 必须是有效 ID，不能使用路径或 URL")
    elif kind == "boolean":
        if type(value) is not bool:
            raise ToolError(f"{path} 必须是布尔值")
    elif kind == "number":
        if type(value) not in (int, float) or (isinstance(value, float) and not math.isfinite(value)):
            raise ToolError(f"{path} 必须是有限数字")
        if value < schema["minimum"]:
            raise ToolError(f"{path} 不能小于 {schema['minimum']}")
        if "maximum" in schema and value > schema["maximum"]:
            raise ToolError(f"{path} 不能大于 {schema['maximum']}")
    else:
        raise RuntimeError("Unsupported schema type")


def prepare_request(name, arguments):
    tool = TOOLS[name]
    validate(arguments, tool.schema)
    if name == "synthesize_voice":
        voice = arguments.get("voice", "chaowen")
        if voice not in ("qwen3_narrator", "indextts_narrator") and arguments.get("style", "neutral") != "neutral":
            raise ToolError("该音色的 style 仅支持 neutral（自然）")
        if voice == "qwen3_clone":
            if "referenceAssetId" not in arguments:
                raise ToolError("缺少参考音频素材 ID referenceAssetId")
            if "referenceText" not in arguments or "\x00" in arguments["referenceText"]:
                raise ToolError("请填写有效的参考转写 referenceText")
        elif "referenceText" in arguments:
            raise ToolError("此音色不接受参考转写 referenceText")
        elif voice != "indextts_narrator" and "referenceAssetId" in arguments:
            raise ToolError("此音色不支持参考音频 referenceAssetId")
    if tool.schema is PROJECT:
        # API.md leaves the default duration of an omitted field to the workstation.
        if math.fsum(scene.get("duration", 0) for scene in arguments["scenes"]) > 600:
            raise ToolError("镜头总时长不能超过 600 秒")
    path = tool.path
    if name == "get_job":
        path += arguments["id"]
    body = None if tool.method == "GET" else encode(arguments)
    return tool.method, path, body


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def reject_constant(_):
    raise ValueError("Invalid JSON number")


def decode(data):
    return json.loads(data.decode("utf-8"), parse_constant=reject_constant)


def call_api(name, arguments):
    method, path, body = prepare_request(name, arguments)
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    # HTTPConnection connects directly. No proxy discovery, URL opener or retries.
    # Allow the local model timeout plus media probing and registration.
    timeout = (synthesis_timeout(os.environ.get("FRAMEBAY_TTS_TIMEOUT_SECONDS", ""))
               if name == "synthesize_voice" else 120)
    connection = http.client.HTTPConnection("127.0.0.1", 47831, timeout=timeout)
    try:
        connection.request(method, path, body, headers)
        with connection.getresponse() as response:
            status = response.status
            if 300 <= status < 400:
                raise ToolError(f"HTTP {status}，已拒绝重定向")
            try:
                result = decode(response.read())
                if not isinstance(result, dict):
                    raise ValueError
                encode(result)  # Check for non-finite numbers and invalid Unicode.
            except (ValueError, RecursionError) as exc:
                raise ToolError(f"HTTP {status}，主服务没有返回有效的 JSON 对象") from exc
            if not 200 <= status < 300:
                detail = result.get("error")
                raise ToolError(f"HTTP {status}，{detail if isinstance(detail, str) else '请求失败'}")
            return result
    except TimeoutError as exc:
        raise ToolError("主服务超时，请先核对任务或工程状态再重试") from exc
    except (OSError, http.client.HTTPException) as exc:
        raise ToolError("无法与主服务通信，请检查 127.0.0.1:47831") from exc
    finally:
        connection.close()


def error(request_id, code, message):
    return {"jsonrpc": "2.0", "id": request_id, "error": {"code": code, "message": message}}


def with_preview(asset):
    if (isinstance(asset, dict) and asset.get("kind") == "audio"
            and isinstance(asset.get("id"), str) and re.fullmatch(ID, asset["id"])
            and asset.get("url") == "/assets/" + asset["id"]):
        return {**asset, "previewUrl": "http://127.0.0.1:47831" + asset["url"]}
    return asset


def tool_result(name, arguments, version):
    try:
        data = call_api(name, arguments)
    except ToolError as exc:
        return {"isError": True, "content": [{"type": "text", "text": str(exc)}]}
    if name == "synthesize_voice":
        data = with_preview(data)
    elif name == "list_assets" and isinstance(data.get("assets"), list):
        data["assets"] = [with_preview(asset) for asset in data["assets"]]
    result = {"isError": False, "content": [{"type": "text", "text": encode(data).decode("utf-8")}]}
    if version in ("2025-11-25", "2025-06-18"):
        result["structuredContent"] = data
    return result


class Session:
    def __init__(self):
        self.version = None
        self.ready = False

    def handle(self, message):
        if self.version == "2025-03-26" and isinstance(message, list) and message:
            replies = [self.request(item) for item in message]
            return [reply for reply in replies if reply is not None] or None
        return self.request(message)

    def request(self, message):
        if (not isinstance(message, dict) or message.get("jsonrpc") != "2.0"
                or not isinstance(message.get("method"), str)):
            return error(None, -32600, "Invalid Request")
        method = message["method"]
        params = message.get("params", {})
        if "id" not in message:
            if method == "notifications/initialized" and self.version and isinstance(params, dict):
                self.ready = True
            return None
        request_id = message["id"]
        if type(request_id) not in (int, str):
            return error(None, -32600, "Invalid request id")
        if not isinstance(params, dict):
            return error(request_id, -32602, "Expected params object")

        if method == "initialize":
            if self.version:
                return error(request_id, -32600, "Already initialized")
            version = params.get("protocolVersion")
            info = params.get("clientInfo")
            if (not isinstance(version, str) or not isinstance(params.get("capabilities"), dict)
                    or not isinstance(info, dict) or not isinstance(info.get("name"), str)
                    or not isinstance(info.get("version"), str)):
                return error(request_id, -32602, "Expected protocolVersion, capabilities and clientInfo")
            self.version = version if version in VERSIONS else VERSIONS[0]
            result = {"protocolVersion": self.version, "capabilities": {"tools": {"listChanged": False}},
                      "serverInfo": {"name": "video-workstation", "version": "1.0.0"}}
        elif method == "ping":
            result = {}
        elif not self.ready:
            return error(request_id, -32002, "Complete initialize and notifications/initialized first")
        elif method == "tools/list":
            result = {"tools": [
                {"name": name, "description": tool.description,
                 "inputSchema": synthesis_schema() if name == "synthesize_voice" else tool.schema,
                 **({"annotations": {"readOnlyHint": True}} if tool.method == "GET" else {})}
                for name, tool in TOOLS.items()
            ]}
        elif method == "tools/call":
            name = params.get("name")
            arguments = params.get("arguments", {})
            if not isinstance(name, str) or name not in TOOLS:
                return error(request_id, -32602, "Unknown tool")
            if not isinstance(arguments, dict):
                return error(request_id, -32602, "Expected arguments object")
            result = tool_result(name, arguments, self.version)
        else:
            return error(request_id, -32601, "Method not found")
        return {"jsonrpc": "2.0", "id": request_id, "result": result}


def main():
    session = Session()
    for line in sys.stdin.buffer:
        try:
            message = decode(line)
            encode(message)  # Reject invalid Unicode before dispatching side effects.
        except (ValueError, RecursionError):
            reply = error(None, -32700, "Parse error")
        else:
            try:
                reply = session.handle(message)
            except Exception as exc:
                print(f"Internal error ({type(exc).__name__})", file=sys.stderr, flush=True)
                request_id = message.get("id") if isinstance(message, dict) else None
                reply = error(request_id, -32603, "Internal error")
        if reply is not None:
            sys.stdout.buffer.write(encode(reply) + b"\n")
            sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()
