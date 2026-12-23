"""Run on the original demo workspace only. Creates actual audio and render assets."""
import json
import os
import sys
import subprocess
import time
from pathlib import Path

if os.environ.get("CODEX_SANDBOX") == "seatbelt":
    sys.exit("Codex macOS 沙盒内禁止实机渲染联调，请停止重试并交由主脑协调复核")

proc = subprocess.Popen([sys.executable, "-I", "-B", "mcp/server.py"], stdin=subprocess.PIPE,
                        stdout=subprocess.PIPE, text=True)
counter = 0


def rpc(method, params):
    global counter
    counter += 1
    msg = {"jsonrpc": "2.0", "method": method, "params": params}
    if not method.startswith("notifications/"):
        msg["id"] = counter
    print(json.dumps(msg), file=proc.stdin, flush=True)
    if "id" in msg:
        reply = json.loads(proc.stdout.readline())
        assert "error" not in reply, reply
        return reply["result"]


def call(tool, **args):
    result = rpc("tools/call", {"name": tool, "arguments": args})
    assert not result["isError"], result
    return result["structuredContent"]


rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                   "clientInfo": {"name": "framebay-test", "version": "1"}})
rpc("notifications/initialized", {})
tools = [t["name"] for t in rpc("tools/list", {})["tools"]]
print(tools)
assert len(tools) == 9 and set(tools) == {
    "list_assets", "get_project", "list_project_templates", "save_project",
    "create_story", "list_voices", "synthesize_voice", "submit_render", "get_job",
}
assets = call("list_assets")["assets"]
current = call("get_project")
assert current["name"] == "远方的回声" and current["music"]
voices = {v["id"]: v for v in call("list_voices")["voices"]}
presets = json.loads(Path("tts/presets.json").read_text())
assert voices.keys() == set(presets) | {"chaowen", "xiao_ya", "qwen3_narrator", "qwen3_clone", "indextts_narrator"}
assert voices["chaowen"]["available"] and "neutral" in voices["chaowen"]["styles"]
assert voices["qwen3_clone"]["requiresReferenceText"] and voices["qwen3_clone"]["requiresReference"]
assert voices["indextts_narrator"]["supportsReference"]
template = call("list_project_templates")["templates"][0]
assert template["id"] == "signal-study" and template["name"] == "信号之间 · 动效模板"
project = template["project"]
assert project["ratio"] == "16:9" and project["music"] == ""
assert [s["style"] for s in project["scenes"]] == ["dune", "wave", "orbit"]
assert all(s["asset"] == s["audio"] == "" and s["narration"].strip() for s in project["scenes"])
assert call("get_project") == current
assert call("list_assets")["assets"] == assets
if "--save-identical" in sys.argv:
    assert call("save_project", **current) == current
p = call("create_story", text="信号之间。\n回声|从远方传来。")
intro = next(a for a in assets if a["name"] == "信号之间.mp4")
clip = next(a for a in assets if a["name"] == "远方的回声.mp4")
voice = call("synthesize_voice", text="信号之间。", voice="chaowen")
assert voice["previewUrl"] == "http://127.0.0.1:47831" + voice["url"]
p["music"] = current["music"]
p["scenes"][0].update(asset=intro["id"], start=.4, duration=4.5, title="", audio=voice["id"], effect="none")
p["scenes"][1].update(asset=clip["id"], start=4, duration=3.5, title="", caption="", narration="", effect="warm", volume=.86)
job = call("submit_render", **p)
for _ in range(240):
    time.sleep(.5)
    job = call("get_job", id=job["id"])
    if job["status"] in ("done", "error"):
        break
print(job)
assert job["status"] == "done", job
assert call("get_project") == current
file = Path("data" + job["url"])
info = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
    "stream=codec_name,width,height,duration,nb_frames", "-of", "json", file]))
print(info)
assert [x["codec_name"] for x in info["streams"]] == ["h264", "aac"]
assert all(abs(float(x["duration"]) - 8) < .05 for x in info["streams"])
proc.stdin.close()
assert proc.wait() == 0
