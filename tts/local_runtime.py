"""Optional per-machine snapshots for the NAS-hosted inference worker."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys

LOCAL = (Path.home() / "Library/Application Support/FrameBay/tts-v1").resolve()


def use_local_python(voice):
    if voice == "mambo":
        env = LOCAL / "mambo/venv"
        if os.getenv("FRAMEBAY_TTS_LOCAL") == "0":
            raise RuntimeError("本机曼波模型已禁用")
        if Path(sys.prefix).resolve() != env:
            python = env / "bin/python3"
            os.execv(str(python), [str(python), "-B", *sys.argv])
        return
    if voice not in ("qwen3_clone", "qwen3_narrator", "genshin", "spark", "indextts_narrator"):
        return
    if os.getenv("FRAMEBAY_TTS_LOCAL") == "0" or Path(sys.prefix) == LOCAL / "venv":
        return
    python = LOCAL / "venv/bin/python3"
    if (LOCAL / (voice + ".ready")).is_file() and os.access(python, os.X_OK):
        os.execv(str(python), [str(python), "-B", *sys.argv])


def stamp(path):
    stat = path.stat()
    return [stat.st_size, stat.st_mtime_ns]


def local_model(source):
    if os.getenv("FRAMEBAY_TTS_LOCAL") == "0":
        return source
    target = LOCAL / "models" / source.name
    try:
        manifest = json.loads((target / ".verified.json").read_text())
        if manifest["source"] == str(source) and manifest["files"] and all(
            stamp(source / name) == values[0] and stamp(target / name) == values[1]
            for name, values in manifest["files"].items()
        ):
            return target
    except (OSError, ValueError, KeyError, TypeError, IndexError):
        pass
    return source


def prepare(source):
    target = LOCAL / "models" / source.name
    if local_model(source) == target:
        return
    if target.exists():
        raise FileExistsError(f"请先核对已有的本机副本，未覆盖 {target}")
    if source.name == "index-assets":
        from catalog import CATALOG
        files = [source / name.removeprefix("cache/index-assets/") for name in CATALOG["indexAssets"]
                 if name.startswith("cache/index-assets/")]
    elif source.name == "GenshinVoice":
        files = [source / name for name in (
            "G_809000.pth", "configs/genshin.json", "models.py", "modules.py", "commons.py",
            "attentions.py", "transforms.py", "text/__init__.py", "text/cleaners.py", "text/symbols.py")]
    else:
        files = [p for folder in (source, source / "speech_tokenizer") if folder.is_dir() for p in folder.iterdir()
                 if not p.name.startswith(".") and p.is_file()]
    if shutil.disk_usage(LOCAL).free < sum(p.stat().st_size for p in files) + 5 * 2**30:
        raise OSError("本机磁盘空间不足")
    manifest = {}
    for path in files:
        name = str(path.relative_to(source))
        dest = target / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        before = stamp(path)
        digest = hashlib.sha256()
        with path.open("rb") as reader, dest.open("xb") as writer:
            while block := reader.read(8 * 1024 * 1024):
                digest.update(block)
                writer.write(block)
        with dest.open("rb") as reader:
            if before != stamp(path) or hashlib.file_digest(reader, "sha256").digest() != digest.digest():
                raise OSError(f"复制校验失败 {name}")
        manifest[name] = [before, stamp(dest), digest.hexdigest()]
        print(source.name, name, digest.hexdigest(), flush=True)
    (target / ".verified.json").write_text(json.dumps({"source": str(source), "files": manifest}))


if __name__ == "__main__":
    from catalog import CATALOG
    data = Path(__file__).resolve().parents[1] / "data"
    models = data / "tts/models"
    paths = {k: [models / v["dir"]] for k, v in CATALOG["qwen"].items()}
    paths["genshin"] = [data / "GenshinVoice"]
    paths["indextts_narrator"] = [models / CATALOG["index"], data / "tts/cache/index-assets"]
    paths["design"] = [models / "Qwen3-TTS-12Hz-1.7B-VoiceDesign-8bit"]
    paths["legacy"] = [models / "Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit"]
    for voice in ("chaowen", "xiao_ya"):
        paths[voice] = [data / "models" / f"vits-piper-zh_CN-{voice}-medium-int8"]
    for voice in sys.argv[1:]:
        for source in paths[voice]:
            if not source.is_dir():
                raise FileNotFoundError(source)
            prepare(source)
