"""Real stdio subprocess tests and offline checks of the HTTP request builder."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import server

sys.path.insert(0, str(server.ROOT))
try:
    from tts.catalog import qwen_ready
    from tts.synthesize import INDEX_EMOTIONS, QWEN_INSTRUCTIONS, narration_input
finally:
    sys.path.pop(0)


ENTRY = Path(__file__).resolve().with_name("server.py")
INITIALIZED = {"jsonrpc": "2.0", "method": "notifications/initialized"}


def request(i, method, **params):
    return {"jsonrpc": "2.0", "id": i, "method": method, "params": params}


def initialize(version="2025-11-25"):
    return request(0, "initialize", protocolVersion=version, capabilities={},
                   clientInfo={"name": "stdio-test", "version": "1"})


class StdioTests(unittest.TestCase):
    def exchange(self, *messages):
        lines = [m if isinstance(m, bytes) else json.dumps(m, ensure_ascii=False).encode("utf-8")
                 for m in messages]
        proc = subprocess.run(
            [sys.executable, "-I", "-B", str(ENTRY)], input=b"\n".join(lines) + b"\n",
            capture_output=True, timeout=10, check=True,
        )
        self.assertEqual(proc.stderr, b"")
        self.assertTrue(proc.stdout.endswith(b"\n"))
        return [json.loads(line) for line in proc.stdout.split(b"\n")[:-1]]

    def test_lifecycle(self):
        before, init, ping, pending, ready, repeat = self.exchange(
            request(1, "tools/list"), initialize("unknown-version"), request("ping", "ping"),
            request(2, "tools/list"), INITIALIZED, request(3, "ping"), initialize(),
        )
        self.assertEqual(before["error"]["code"], -32002)
        self.assertEqual(init["result"]["protocolVersion"], "2025-11-25")
        self.assertEqual(init["result"]["capabilities"], {"tools": {"listChanged": False}})
        self.assertEqual(ping, {"jsonrpc": "2.0", "id": "ping", "result": {}})
        self.assertEqual(pending["error"]["code"], -32002)
        self.assertEqual(ready["result"], {})
        self.assertEqual(repeat["error"]["code"], -32600)

    def test_discovery(self):
        init, listing = self.exchange(initialize("2025-06-18"), INITIALIZED, request(1, "tools/list"))
        self.assertEqual(init["result"]["protocolVersion"], "2025-06-18")
        tools = listing["result"]["tools"]
        self.assertEqual(len(tools), 9)
        schemas = {tool["name"]: tool["inputSchema"] for tool in tools}
        self.assertEqual(set(schemas), {"list_assets", "get_project", "save_project", "create_story",
                                        "synthesize_voice", "submit_render", "get_job", "list_project_templates",
                                        "list_voices"})
        self.assertEqual(schemas["list_project_templates"], {
            "type": "object", "properties": {}, "required": [], "additionalProperties": False,
        })
        self.assertEqual(schemas["list_voices"], schemas["list_project_templates"])
        discovery = next(t for t in tools if t["name"] == "list_voices")
        self.assertTrue(discovery["annotations"]["readOnlyHint"])
        for schema in schemas.values():
            self.assertEqual(schema["type"], "object")
            self.assertFalse(schema["additionalProperties"])
        project = schemas["save_project"]
        self.assertEqual(project, schemas["submit_render"])
        self.assertEqual(project["required"], ["name", "ratio", "scenes"])
        scenes = project["properties"]["scenes"]
        self.assertEqual(scenes["maxItems"], 60)
        self.assertFalse(scenes["items"]["additionalProperties"])
        self.assertEqual(set(scenes["items"]["properties"]), {
            "title", "caption", "style", "effect", "duration", "asset",
            "start", "volume", "narration", "audio", "chat", "lesson", "teach",
        })
        lesson = scenes["items"]["properties"]["lesson"]
        self.assertEqual(set(lesson["properties"]), {"partner", "board"})
        self.assertFalse(lesson["additionalProperties"])
        self.assertEqual(lesson["properties"]["board"]["maxLength"], 48)
        self.assertEqual(scenes["items"]["properties"]["chat"]["enum"], ["left", "right"])
        voice = schemas["synthesize_voice"]
        self.assertEqual(voice["required"], ["text"])
        params = voice["properties"]
        self.assertEqual(params["text"]["maxLength"], 300)
        self.assertEqual(params["speed"]["maximum"], 1.5)
        self.assertEqual(params["voice"]["default"], "chaowen")
        self.assertEqual(params["voice"]["enum"],
                         ["chaowen", "xiao_ya", "qwen3_narrator", "qwen3_clone", "indextts_narrator", *server.PRESETS])
        self.assertEqual(len(server.PRESETS), 64)
        self.assertEqual(server.PRESETS["mambo_clear"]["engine"], "qwen3")
        self.assertEqual(server.PRESETS["mambo_zh"]["engine"], "mambo")
        self.assertIn("3–15", params["referenceAssetId"]["description"])
        self.assertEqual(params["referenceText"]["maxLength"], 300)
        clone, refs = voice["allOf"]
        self.assertEqual(clone["if"]["properties"]["voice"]["const"], "qwen3_clone")
        self.assertEqual(clone["then"]["required"], ["referenceAssetId", "referenceText"])
        self.assertEqual(refs["then"]["properties"]["voice"]["enum"], ["qwen3_clone", "indextts_narrator"])
        self.assertEqual(voice, server.synthesis_schema())
        self.assertIn("neutral（自然）", params["style"]["description"])
        self.assertEqual(params["style"]["default"], "neutral")

    def test_protocol_errors_and_recovery(self):
        replies = self.exchange(
            b"{", b"\xff", b'{"id":NaN}', request(1, "initialize"), initialize("2024-11-05"),
            INITIALIZED, request(2, "upload"), request(3, "tools/call", name="read_file"),
            request(4, "tools/call", name="get_job", arguments=[]), request(5, "ping"),
        )
        self.assertEqual(replies[4]["result"]["protocolVersion"], "2024-11-05")
        self.assertEqual([r["error"]["code"] for r in replies if "error" in r],
                         [-32700, -32700, -32700, -32602, -32601, -32602, -32602])
        self.assertEqual(replies[-1]["result"], {})

    def test_march_batch(self):
        init, batch = self.exchange(initialize("2025-03-26"), [INITIALIZED, request(1, "ping")])
        self.assertEqual(init["result"]["protocolVersion"], "2025-03-26")
        self.assertEqual(batch, [{"jsonrpc": "2.0", "id": 1, "result": {}}])

    def test_invalid_arguments(self):
        cases = [
            ("list_assets", {"url": "http://example.invalid"}, "url"),
            ("get_project", {"path": "/tmp/file"}, "path"),
            ("list_project_templates", {"id": "signal-study"}, "id"),
            ("save_project", {"name": "测试", "ratio": "16:9"}, "scenes"),
            ("create_story", {"text": "第一句。", "style": "bad"}, "style"),
            ("list_voices", {"path": "/tmp/file"}, "path"),
            ("synthesize_voice", {"text": "测试", "speed": True}, "speed"),
            ("synthesize_voice", {"text": "字" * 301}, "text"),
            ("synthesize_voice", {"text": "测试", "voice": "../tts"}, "voice"),
            ("synthesize_voice", {"text": "测试", "style": "--output"}, "style"),
            ("synthesize_voice", {"text": "测试", "style": "warm"}, "style"),
            ("synthesize_voice", {"text": "测试", "voice": "xiao_ya", "style": "tense"}, "style"),
            ("synthesize_voice", {"text": "测试", "command": "echo"}, "command"),
            ("synthesize_voice", {"text": "句", "voice": "qwen3_clone"}, "referenceAssetId"),
            ("synthesize_voice", {"text": "句", "voice": "qwen3_clone", "referenceAssetId": "abc"}, "referenceText"),
            ("synthesize_voice", {"text": "句", "voice": "qwen3_clone", "style": "warm"}, "style"),
            ("synthesize_voice", {"text": "句", "referenceAssetId": "abc"}, "referenceAssetId"),
            ("synthesize_voice", {"text": "句", "voice": "indextts_narrator", "referenceText": "原声"}, "referenceText"),
            ("synthesize_voice", {"text": "句", "voice": "indextts_narrator", "referenceAssetId": "../a"}, "referenceAssetId"),
            ("submit_render", {"name": "测试", "ratio": "1:1", "scenes": [{"audio": "../a"}]},
             "scenes[0].audio"),
            ("get_job", {"id": "../project"}, "id"),
        ]
        calls = [request(i, "tools/call", name=name, arguments=args)
                 for i, (name, args, _) in enumerate(cases, 1)]
        replies = self.exchange(initialize(), INITIALIZED, *calls)[1:]
        self.assertEqual(len(replies), len(cases))
        for i, (reply, (_, _, field)) in enumerate(zip(replies, cases), 1):
            self.assertEqual(reply["id"], i)
            self.assertTrue(reply["result"]["isError"])
            self.assertIn(field, reply["result"]["content"][0]["text"])


class RequestTests(unittest.TestCase):
    def test_routes_and_bodies(self):
        project = {"name": "轨迹", "ratio": "16:9", "music": "", "musicVolume": 0,
                   "scenes": [{"title": "向光而行", "duration": 4, "asset": "img-01.png",
                               "volume": 1, "start": 0, "audio": "voice_1", "effect": "fade"}]}
        cases = [
            ("list_assets", {}, "GET", "/api/assets"),
            ("list_voices", {}, "GET", "/api/voices"),
            ("get_project", {}, "GET", "/api/project"),
            ("list_project_templates", {}, "GET", "/api/templates"),
            ("save_project", project, "PUT", "/api/project"),
            ("create_story", {"text": "一\n二", "style": "wave", "ratio": "9:16"}, "POST", "/api/story"),
            ("synthesize_voice", {"text": "一", "voice": "chaowen", "speed": 0.75}, "POST", "/api/voice"),
            ("submit_render", project, "POST", "/api/render"),
            ("get_job", {"id": "render-A_1"}, "GET", "/api/jobs/render-A_1"),
        ]
        for name, args, method, path in cases:
            with self.subTest(name=name):
                verb, route, body = server.prepare_request(name, args)
                self.assertEqual((verb, route), (method, path))
                if method == "GET":
                    self.assertIsNone(body)
                else:
                    self.assertEqual(json.loads(body), args)

    def test_path_boundaries(self):
        for bad in ("", ".", "..", "/x", "a/b", "a\\b", "%2e%2e", "x?y", "x#y", "x\n",
                    "https://example.invalid", "file:///tmp/x", "a\r\nb", "x\x00"):
            with self.subTest(bad=bad), self.assertRaises(server.ToolError):
                server.prepare_request("get_job", {"id": bad})
            if bad:
                with self.subTest(asset=bad), self.assertRaises(server.ToolError):
                    server.prepare_request("save_project", {"name": "片", "ratio": "1:1",
                                                            "music": bad, "scenes": [{}]})

    def test_teaching_project(self):
        teach = {"kind": "blackboard", "visual": "bars", "notes": "甲 60 / 乙 40", "cuts": [1]}
        for name in ("save_project", "submit_render"):
            def check(spec):
                return server.prepare_request(name, {"name": "示例", "ratio": "9:16", "scenes": [
                    {"teach": spec, "duration": 3, "caption": "甲\n乙"}]})
            check(teach)
            for patch in ({"x": -1}, {"kind": "html"}, {"visual": "js"}, {"cuts": [True]},
                          {"notes": "a"*241}, {"file": "file:///a"}):
                with self.assertRaises(server.ToolError):
                    check(dict(teach, **patch))

    def test_project_limits(self):
        project = {"name": "片", "ratio": "9:16", "scenes": [{"duration": 10}] * 60}
        for name in ("submit_render", "save_project"):
            server.prepare_request(name, project)
            server.prepare_request(name, dict(project, chatSubtitles=False))
            with self.assertRaises(server.ToolError):
                server.prepare_request(name, dict(project, chatSubtitles=1))
            server.prepare_request(name, dict(project, scenes=[{}, {"duration": 0.5, "audio": ""}]))
            for scenes in ([{}] * 61, [{"duration": 60}] * 10 + [{"duration": 0.5}],
                           [{"duration": 60.1}], [{"duration": 0.49}], [{"duration": True}],
                           [{"start": -1}], [{"title": "字" * 81}], [{"caption": "字" * 201}],
                           [{"narration": "字" * 301}], [{"effect": "bad"}], [{"volume": 1.01}],
                           [{"asset": "/tmp/a"}], [{"url": "file:///a"}], [None]):
                with self.subTest(name=name, scenes=scenes), self.assertRaises(server.ToolError):
                    server.prepare_request(name, dict(project, scenes=scenes))

    def test_local_style_discovery(self):
        # Only exercise the file checks. These paths never reach the HTTP client.
        data = server.ROOT / "data"
        data.mkdir(exist_ok=True)
        root = Path(tempfile.mkdtemp(prefix="verify-mcp-catalog-", dir=data))
        home = root / "data/tts"
        catalog = json.loads((server.ROOT / "tts/catalog.json").read_text())

        def write(path, value="x"):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(value)

        def check_schema(*voices):
            schema = server.synthesis_schema(root)
            style = schema["properties"]["style"]
            self.assertEqual(style["enum"], ["neutral", "warm", "tense"] if voices else ["neutral"])
            if voices:
                self.assertIn("warm（温暖）、tense（有张力）", style["description"])
                self.assertEqual(schema["if"]["properties"]["style"]["enum"], ["warm", "tense"])
                self.assertEqual(schema["then"]["required"], ["voice"])
                self.assertEqual(schema["then"]["properties"]["voice"]["enum"], list(voices))
            else:
                self.assertNotIn("then", schema)

        write(root / "tts/synthesize.py")
        python = home / "venv/bin/python3"
        python.parent.mkdir(parents=True)
        python.symlink_to(sys.executable)
        write(home / "qwen3_narrator.ready", "")
        self.assertEqual(set(QWEN_INSTRUCTIONS), {"neutral", "warm", "tense"})
        self.assertEqual(set(INDEX_EMOTIONS), set(QWEN_INSTRUCTIONS))
        def qwen_files(variant, size="1b7", bits=8):
            folder = home / "models" / variant["dir"]
            config = {"tts_model_type": variant["type"], "tts_model_size": size,
                      "quantization": {"bits": bits}, "talker_config": {"spk_id": {"serena": 3066}},
                      "speaker_encoder_config": {"size": 1}}
            write(folder / "config.json", json.dumps(config))
            for filename in catalog["qwenFiles"]:
                write(folder / filename)
            write(folder / "speech_tokenizer/config.json", '{"encoder_config":{"size":1}}')
            return folder

        qwen_files({"dir": "Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit", "type": "custom_voice"}, "0b6", 4)
        check_schema()
        self.assertFalse(qwen_ready(home, "qwen3_narrator"))
        base = catalog["qwen"]["qwen3_clone"]
        qwen_files(base)
        self.assertTrue(qwen_ready(home, "qwen3_clone"))
        check_schema()
        custom = catalog["qwen"]["qwen3_narrator"]
        folder = qwen_files(custom)
        write(folder / ".cache/huggingface/download/model.safetensors.metadata", "a" * 40)
        write(home / "qwen3_narrator.ready", "model_revision=" + "b" * 40)
        check_schema()
        write(home / "qwen3_narrator.ready", "model_revision=" + "a" * 40)
        self.assertTrue(all(QWEN_INSTRUCTIONS.values()))
        self.assertTrue(qwen_ready(home, "qwen3_narrator"))
        check_schema("qwen3_narrator")
        for filename in catalog["indexFiles"]:
            write(home / "models" / catalog["index"] / filename)
        for filename in catalog["indexAssets"]:
            write(home / filename)
        check_schema("qwen3_narrator")
        write(home / "indextts_narrator.ready")
        check_schema("qwen3_narrator", "indextts_narrator")
        write(folder / "config.json", "{}")
        check_schema("indextts_narrator")

    def test_audio_preview_is_only_for_local_asset_urls(self):
        audio = {"id": "ref-123", "kind": "audio", "url": "/assets/ref-123"}
        self.assertEqual(server.with_preview(audio)["previewUrl"], "http://127.0.0.1:47831/assets/ref-123")
        for asset in [dict(audio, kind="video"), dict(audio, url="https://example.invalid/other"),
                      dict(audio, id="../file", url="/assets/../file"), dict(audio, url="/assets/other")]:
            self.assertNotIn("previewUrl", server.with_preview(asset))

    def test_reference_contract(self):
        args = {"text": "新文案", "voice": "qwen3_clone", "referenceAssetId": "clip-1", "referenceText": "原声"}
        method, path, body = server.prepare_request("synthesize_voice", args)
        self.assertEqual((method, path, json.loads(body)), ("POST", "/api/voice", args))
        index = {"text": "新文案", "voice": "indextts_narrator", "referenceAssetId": "clip-1", "style": "warm"}
        self.assertEqual(json.loads(server.prepare_request("synthesize_voice", index)[2]), index)
        for invalid in ("", "../x", "a/b", "a\\b", "https://host/a", "/var/a", "%2e", ["a"]):
            with self.subTest(invalid=invalid), self.assertRaises(server.ToolError):
                server.prepare_request("synthesize_voice", dict(args, referenceAssetId=invalid))
        for invalid in (" ", "字" * 301, None, "a\0b"):
            with self.assertRaises(server.ToolError):
                server.prepare_request("synthesize_voice", dict(args, referenceText=invalid))

        # Exercise adapter parsing only. No imports of inference packages.
        root = server.ROOT / "evidence"
        sample = root / "voice.wav"
        payload = json.dumps({"text": args["text"], "referenceText": args["referenceText"]})
        self.assertEqual(narration_input("qwen3_clone", payload, sample, root), ("新文案", "原声"))
        self.assertEqual(narration_input("indextts_narrator", "旁白", sample, root), ("旁白", None))
        self.assertEqual(narration_input("qwen3_narrator", "旁白", None, root), ("旁白", None))
        for raw, reference in [(payload, None), ("{}", sample), ("旁白", sample), (payload, root.parent / "API.md")]:
            with self.assertRaises(ValueError):
                narration_input("qwen3_clone", raw, reference, root)

    def test_synthesis_timeout(self):
        self.assertEqual(server.synthesis_timeout("1200"), 1260)
        for invalid in ("", "0", "-1", "1.5", "2147484", "bad"):
            self.assertEqual(server.synthesis_timeout(invalid), 960)

    def test_voice_and_story(self):
        for name in ("create_story", "synthesize_voice"):
            for args in ({}, {"text": " \n"}, {"text": 1}, {"text": "文", "target": "x"}):
                with self.assertRaises(server.ToolError):
                    server.prepare_request(name, args)
        text = "雨停了。先听一听，屋檐还在滴水。别急——等那盏灯亮起来，我们就出发。"
        for args in ({"text": text}, {"text": text, "voice": "xiao_ya", "speed": 1.5},
                     {"text": text, "voice": "qwen3_narrator", "style": "neutral"},
                     {"text": text, "voice": "qwen3_narrator", "style": "warm"},
                     {"text": text, "voice": "indextts_narrator", "style": "tense"}):
            method, path, body = server.prepare_request("synthesize_voice", args)
            self.assertEqual((method, path, json.loads(body)), ("POST", "/api/voice", args))
        for speed in (0.74, 1.51, False, "1.0", float("inf")):
            with self.assertRaises(server.ToolError):
                server.prepare_request("synthesize_voice", {"text": "文", "speed": speed})


if __name__ == "__main__":
    unittest.main()
