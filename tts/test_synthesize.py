"""Checks that need no model: job validation, the serve protocol and real FFmpeg loudness."""

import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tts import synthesize  # noqa: E402

FFMPEG = shutil.which("ffmpeg")


def ffmpeg(*args):
    return subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-nostdin", *map(str, args)],
                          check=True, capture_output=True, text=True).stderr


def levels(path):
    report = ffmpeg("-i", path, "-af", "ebur128=peak=sample", "-f", "null", "-")
    return (float(re.findall(r"^\s+I:\s+(\S+) LUFS", report, re.M)[-1]),
            float(re.findall(r"^\s+Peak:\s+(\S+) dBFS", report, re.M)[-1]))


class Loudness(unittest.TestCase):
    def test_real_narration_reaches_target_without_clipping(self):
        with tempfile.TemporaryDirectory() as directory:
            for change, tempo in ((-14, []), (0, []), (6, []), (-8, ["atempo=1.25"])):
                with self.subTest(change=change, tempo=tempo):
                    source, final = Path(directory) / "source.wav", Path(directory) / "final.wav"
                    ffmpeg("-y", "-i", ROOT / "evidence/voice.wav", "-af", f"volume={change}dB",
                           "-c:a", "pcm_f32le", source)
                    filters, _, _ = synthesize.loudness_filter(FFMPEG, source, tempo)
                    ffmpeg("-y", "-i", source, "-af", filters, "-c:a", "pcm_s16le", final)
                    loudness, peak = levels(final)
                    self.assertAlmostEqual(loudness, synthesize.TARGET_LUFS, delta=0.6)
                    self.assertLessEqual(peak, -1.4)

    def test_silence_is_not_amplified(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "silence.wav"
            ffmpeg("-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "1", source)
            self.assertEqual(synthesize.loudness_filter(FFMPEG, source, [])[2], 0)


class Jobs(unittest.TestCase):
    def job(self, voice="qwen3_narrator", **changes):
        job = {"text": "雨停了。", "style": "neutral", "speed": 1, "output": "/tmp/framebay-unused.wav", **changes}
        return synthesize.serve_job(voice, json.dumps(job).encode())

    def test_qwen_preset_uses_private_reference_and_fixed_seed(self):
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory).resolve()
            folder = home / "presets"
            folder.mkdir()
            audio = folder / "mambo_clear.ref.wav"
            (folder / "mambo_clear.txt").write_text("早上好。", encoding="utf-8")
            with patch.object(synthesize, "TTS_HOME", home):
                with self.assertRaises(ValueError):
                    self.job("qwen3_clone", preset="mambo_clear")
                shutil.copyfile(ROOT / "evidence/voice.wav", audio)
                job = self.job("qwen3_clone", preset="mambo_clear")
                self.assertEqual(job["reference"], audio)
                self.assertEqual(job["transcript"], "早上好。")
                self.assertEqual(job["seed"], 512)
                with self.assertRaises(ValueError):
                    self.job("qwen3_clone", preset="mambo_clear", seed=0)

    def test_mambo_preset(self):
        from tts.mambo import segments
        job = self.job("mambo", preset="mambo_zh", speed=1.08)
        self.assertIsNone(job["reference"])
        self.assertEqual(list(segments("AI 和 AIGC")), ["诶艾和 AIGC"])
        for fields in ({}, {"preset": "spark_paimon"}, {"preset": "mambo_zh", "style": "warm"},
                       {"preset": "mambo_zh", "referenceAudio": "untrusted.wav"}):
            with self.assertRaises(ValueError):
                self.job("mambo", **fields)
        text = "看一下这个例子。" * 40
        parts = list(segments(text))
        self.assertEqual("".join(parts), text)
        self.assertTrue(all(0 < len(part) <= 85 for part in parts))

    def test_valid_and_invalid_jobs(self):
        self.assertEqual(self.job(style="warm")["text"], "雨停了。")
        for changes in ({"style": "loud"}, {"speed": 2}, {"speed": True}, {"speed": "1"}, {"text": " "},
                        {"text": "字" * 301}, {"output": "relative.wav"}, {"output": "/missing/a.wav"},
                        {"output": "/tmp/a.mp3"}, {"referenceAudio": "/tmp/a.wav"}):
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.job(**changes)
        for changes in ({}, {"style": "warm"}):
            with self.assertRaises(ValueError):
                self.job("qwen3_clone", **changes)

    def test_fixed_voices_cannot_supply_paths_or_override_the_speaker(self):
        self.assertEqual(self.job("spark", preset="spark_furina")["speaker"], "芙宁娜")
        self.assertEqual(self.job("spark", preset="spark_paimon")["speaker"], "派蒙")
        with self.assertRaises(ValueError):
            self.job("spark", preset="genshin_00")
        self.assertEqual(self.job("genshin", preset="genshin_00")["speakerId"], 0)
        self.assertEqual(self.job("genshin", preset="genshin_52")["speakerId"], 52)
        for patch in ({"preset": "genshin_53"}, {"preset": "../genshin_00"}, {"preset": "original_01"},
                      {"preset": "genshin_00", "style": "warm"}, {"preset": "genshin_00", "speakerId": 1},
                      {"preset": "genshin_00", "referenceAudio": "/tmp/other.wav"}):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                self.job("genshin", **patch)
        with self.assertRaises(ValueError):
            self.job("qwen3_clone", preset="original_01", referenceText="不应覆盖")

    def test_serve_replies_nothing_for_a_rejected_job(self):
        done = subprocess.run([sys.executable, "-B", ROOT / "tts/synthesize.py", "--voice", "qwen3_narrator", "--serve"],
                              input=json.dumps({"text": "", "style": "neutral", "speed": 1, "output": "/tmp/a.wav"}) + "\n",
                              capture_output=True, text=True)
        self.assertEqual((done.returncode, done.stdout), (1, ""))
        self.assertIn("ValueError", done.stderr)


if __name__ == "__main__":
    unittest.main()
