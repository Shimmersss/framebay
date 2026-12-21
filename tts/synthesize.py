#!/usr/bin/env python3
"""Synthesize one UTF-8 narration using locally provisioned MLX weights."""

import argparse
import math
import os
from importlib.metadata import version
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import wave


TTS_HOME = Path("<项目目录>/data/tts")
MODELS = {
    "qwen3_narrator": ("Qwen3-TTS-12Hz-0.6B-CustomVoice-4bit", "mlx-audio"),
    "indextts_narrator": ("mlx-indextts2-standard-8bit", "mlx-indextts"),
}


def configure_offline_cache():
    cache = TTS_HOME / "cache"
    os.environ.update(
        HF_HOME=str(cache / "huggingface"),
        HF_HUB_CACHE=str(cache / "huggingface" / "hub"),
        HF_XET_CACHE=str(cache / "huggingface" / "xet"),
        HF_HUB_OFFLINE="1",
        HF_HUB_DISABLE_TELEMETRY="1",
        TRANSFORMERS_OFFLINE="1",
        INDEXTTS_HF_CACHE=str(cache / "index-assets"),
        XDG_CACHE_HOME=str(cache),
        NUMBA_CACHE_DIR=str(cache / "numba"),
    )
    sys.dont_write_bytecode = True


def generate_qwen(model_dir, text):
    import numpy as np
    from mlx_audio.tts.utils import load_model

    model = load_model(model_dir)
    chunks = []
    for result in model.generate_custom_voice(text=text, speaker="Vivian", language="Chinese"):
        chunks.append(np.asarray(result.audio, dtype=np.float32))
    if not chunks:
        raise RuntimeError("Qwen3-TTS 未返回音频")
    return np.concatenate(chunks), model.sample_rate


def generate_index(model_dir, reference, text):
    from mlx_indextts.generate_v2 import IndexTTSv2

    model = IndexTTSv2(str(model_dir), device="cpu", memory_limit_gb=6)
    audio = model.generate(text=text, reference_audio=str(reference))
    return audio, 22050


def publish_wav(audio, sample_rate, speed, output, ffmpeg):
    import numpy as np
    import soundfile as sf

    if audio.ndim != 1 or not audio.size or not np.isfinite(audio).all():
        raise RuntimeError("引擎未返回有效的单声道音频")

    with tempfile.TemporaryDirectory(prefix=".framebay-tts-", dir=output.parent) as directory:
        native = Path(directory) / "native.wav"
        sf.write(native, audio, sample_rate, subtype="PCM_16")
        final = native
        if ffmpeg:
            final = Path(directory) / "atempo.wav"
            subprocess.run(
                [
                    ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(native),
                    "-af", f"atempo={speed}", "-c:a", "pcm_s16le", str(final),
                ],
                check=True,
            )

        with wave.open(str(final), "rb") as wav:
            duration = wav.getnframes() / wav.getframerate()
            pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2")
        if not pcm.any():
            raise RuntimeError("输出 WAV 为静音或无采样")
        rms = float(np.sqrt(np.mean((pcm.astype(np.float64) / 32768) ** 2)))
        size = final.stat().st_size
        if os.path.lexists(output):
            raise FileExistsError(output)
        os.replace(final, output)
    return duration, size, 20 * math.log10(rms)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--voice", required=True, choices=MODELS)
    parser.add_argument("--style", required=True, choices=("neutral", "warm"))
    parser.add_argument("--speed", required=True, type=float)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    if args.style == "warm":
        parser.error(f"{args.voice} 当前只支持 neutral")
    if not 0.75 <= args.speed <= 1.5:
        parser.error("--speed 必须在 0.75 到 1.5 之间")
    if not args.output.is_absolute() or args.output.suffix.lower() != ".wav":
        parser.error("--output 必须是绝对 WAV 路径")
    if not args.output.parent.is_dir() or os.path.lexists(args.output):
        parser.error("--output 的父目录必须存在，且输出路径必须未使用")
    ffmpeg = None
    if args.speed != 1.0:
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            parser.error("调整语速需要 ffmpeg")

    try:
        text = sys.stdin.buffer.read().decode("utf-8").strip()
        if not 1 <= len(text) <= 300 or "\x00" in text:
            parser.error("stdin 必须提供 1 到 300 字的有效文案")
        model_name, package = MODELS[args.voice]
        model_dir = TTS_HOME / "models" / model_name
        if not model_dir.is_dir():
            raise FileNotFoundError(f"缺少本地模型目录 {model_dir}")
        reference = TTS_HOME / "indextts_reference.wav"
        if args.voice == "indextts_narrator" and not reference.is_file():
            raise FileNotFoundError(f"缺少 IndexTTS 参考音频 {reference}")

        configure_offline_cache()
        import mlx.core as mx

        if not mx.metal.is_available():
            raise RuntimeError("MLX Metal 不可用")
        mx.set_default_device(mx.gpu)
        print(f"{args.voice} {package}={version(package)} mlx={version('mlx')} "
              f"model={model_name} style={args.style} speed={args.speed:g}", file=sys.stderr, flush=True)
        start = time.perf_counter()
        if args.voice == "qwen3_narrator":
            audio, sample_rate = generate_qwen(model_dir, text)
        else:
            audio, sample_rate = generate_index(model_dir, reference, text)
        synth_time = time.perf_counter() - start
        duration, size, rms_dbfs = publish_wav(audio, sample_rate, args.speed, args.output, ffmpeg)
        print(f"wav={size} bytes duration={duration:.3f}s rms={rms_dbfs:.2f}dBFS "
              f"load_and_synth={synth_time:.2f}s elapsed={time.perf_counter() - start:.2f}s "
              f"mlx_peak={mx.get_peak_memory() / 2**30:.2f}GiB", file=sys.stderr)
    except Exception as error:
        print(f"{args.voice} {type(error).__name__}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
