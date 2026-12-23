"""Local model discovery. No MLX imports, network requests or weight reads."""

import json
import os
import re
from pathlib import Path

CATALOG = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
PRESETS = json.loads(Path(__file__).with_name("presets.json").read_text(encoding="utf-8"))
LABELS = CATALOG["styleLabels"]


def present(path):
    try:
        return path.is_file() and os.access(path, os.R_OK) and path.stat().st_size > 0
    except OSError:
        return False


def qwen_ready(home, voice):
    variant = CATALOG["qwen"][voice]
    root = home / "models" / variant["dir"]
    try:
        config = json.loads((root / "config.json").read_text(encoding="utf-8"))
        if (config["tts_model_type"] != variant["type"] or config["tts_model_size"] != "1b7"
                or config["quantization"]["bits"] != 8
                or not all(present(root / name) for name in CATALOG["qwenFiles"])):
            return False
        if voice == "qwen3_clone":
            tokenizer = json.loads((root / "speech_tokenizer/config.json").read_text(encoding="utf-8"))
            return bool(config["speaker_encoder_config"] and tokenizer["encoder_config"])
        return type(config["talker_config"]["spk_id"][variant["speaker"].lower()]) is int
    except (OSError, KeyError, ValueError, TypeError):
        return False


def index_ready(home):
    root = home / "models" / CATALOG["index"]
    return (all(present(root / name) for name in CATALOG["indexFiles"])
            and all(present(home / name) for name in CATALOG["indexAssets"]))


def revision_matches(home, voice, marker):
    """Check an explicit verification revision when the local HF download records one."""
    metadata = home / "models" / CATALOG["qwen"][voice]["dir"] / ".cache/huggingface/download/model.safetensors.metadata"
    try:
        verified = re.search(r"^model_revision=([0-9a-f]{40})$", marker.read_text(encoding="utf-8"), re.M)
        if not verified or not metadata.is_file():
            return True
        actual = metadata.read_text(encoding="utf-8").partition("\n")[0]
        return not re.fullmatch("[0-9a-f]{40}", actual) or verified[1] == actual
    except (OSError, ValueError):
        return False


def expressive_voices(root):
    """Match service readiness at discovery time. POST rechecks the live catalog."""
    home = root / "data/tts"
    ids = []
    python = home / "venv/bin/python3"
    if not (python.is_file() and os.access(python, os.X_OK) and present(root / "tts/synthesize.py")):
        return ids
    for voice in ("qwen3_narrator", "indextts_narrator"):
        marker = home / (voice + ".ready")
        if not marker.is_file() or not os.access(marker, os.R_OK):
            continue
        if voice == "qwen3_narrator":
            if qwen_ready(home, voice) and revision_matches(home, voice, marker):
                ids.append(voice)
        elif index_ready(home):
            ids.append(voice)
    return ids
