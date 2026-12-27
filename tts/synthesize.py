#!/usr/bin/env python3
"""Synthesize narration using locally provisioned MLX weights.

One-shot mode reads a single narration from stdin. With --serve the loaded model
stays resident: one JSON job per stdin line, one JSON reply per stdout line, until
stdin closes or a job fails.
"""

import argparse
from contextlib import contextmanager
import io
import json
import math
import os
from importlib.metadata import version
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import wave

if __package__:
    from .local_runtime import LOCAL, local_model, use_local_python
    from .catalog import CATALOG, LABELS, PRESETS, index_ready, qwen_ready
else:
    sys.dont_write_bytecode = True
    from local_runtime import LOCAL, local_model, use_local_python
    from catalog import CATALOG, LABELS, PRESETS, index_ready, qwen_ready


TTS_HOME = Path(os.environ.get("FRAMEBAY_TTS_HOME") or Path(__file__).resolve().parents[1] / "data/tts")
PACKAGES = {**dict.fromkeys(CATALOG["qwen"], "mlx-audio"), "indextts_narrator": "mlx-indextts"}
QWEN_INSTRUCTIONS = {
    "neutral": "用自然平静、清晰稳重的日常叙事口吻正常音量讲述，语速适中平稳，在句号和破折号处短促干净停顿，不要刻意吸气、不要夸张和播音腔。",
    "warm": "用温暖柔和、亲切从容的正常音量叙事口吻讲述，语速略缓但不拖沓，吐字清晰温润，在句号和破折号处自然停顿，不要低语、不要气声和叹气。",
    "tense": "用克制沉稳、带有电影悬念感的正常音量叙事口吻讲述，前半段语气收紧冷静，破折号处短暂停顿蓄力，最后一句坚定有力推进，不要低语、不要叹气。",
}
INDEX_EMOTIONS = {
    "neutral": ({"calm": 0.7}, 0.6),
    "warm": ({"happy": 0.18, "calm": 0.70}, 0.55),
    "tense": ({"melancholic": 0.25, "calm": 0.60, "afraid": 0.10}, 0.55),
}
# Average of the existing Piper Chaowen clips, so the engines can share one timeline.
TARGET_LUFS = -19.0
MAX_GAIN_DB = 20.0
PEAK_LIMIT = 10 ** (-1.5 / 20)


@contextmanager
def timed(stage):
    start = time.perf_counter()
    print(f"stage={stage}", file=sys.stderr, flush=True)
    try:
        yield
    finally:
        print(f"{stage}={time.perf_counter() - start:.2f}s", file=sys.stderr, flush=True)


def read_weight(path):
    # Keep only one checkpoint buffer at a time, independent of the SMB page cache.
    buffer = io.BytesIO()
    path = Path(path)
    with timed(f"read[{path.parent.name}/{path.name}]"), path.open("rb") as source:
        shutil.copyfileobj(source, buffer, length=8 * 1024 * 1024)
    buffer.seek(0)
    return buffer


@contextmanager
def memory_weights(mx):
    # Both upstream loaders call mx.load(path) internally, including the Qwen
    # speech tokenizer. Scope the override to model construction.
    load = mx.load

    def load_weight(file, *args, **kwargs):
        if isinstance(file, (str, Path)) and Path(file).suffix == ".safetensors":
            with read_weight(file) as buffer:
                if not args:
                    kwargs["format"] = "safetensors"
                weights = load(buffer, *args, **kwargs)
                mx.eval(weights[0] if isinstance(weights, tuple) else weights)
                return weights
        return load(file, *args, **kwargs)

    mx.load = load_weight
    try:
        yield
    finally:
        mx.load = load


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


def narration_input(voice, raw, reference, assets):
    if reference is not None:
        if voice not in ("qwen3_clone", "indextts_narrator"):
            raise ValueError("此音色不支持参考音频")
        if (not reference.is_absolute() or reference.parent != assets
                or reference.resolve() != reference or not reference.is_file()
                or reference.suffix not in (".wav", ".mp3", ".ogg", ".aac", ".m4a")):
            raise ValueError("参考音频须为本地素材库内的音频文件")
    transcript = None
    if voice == "qwen3_clone":
        if reference is None:
            raise ValueError("Qwen3 Base 克隆需要参考音频")
        try:
            data = json.loads(raw)
        except ValueError as exc:
            raise ValueError("克隆需要从 stdin 传入文案和参考转写 JSON") from exc
        if not isinstance(data, dict) or set(data) != {"text", "referenceText"}:
            raise ValueError("克隆需要 text 文案和 referenceText 参考转写")
        transcript = data["referenceText"]
        if not isinstance(transcript, str) or not transcript.strip() or len(transcript) > 300 or "\x00" in transcript:
            raise ValueError("请填写参考转写，最多 300 字")
        transcript = transcript.strip()
        raw = data["text"]
    if not isinstance(raw, str) or not 1 <= len(raw.strip()) <= 300 or "\x00" in raw:
        raise ValueError("stdin 必须提供 1 到 300 字的有效文案")
    return raw.strip(), transcript


def load_qwen(model_dir, voice):
    import mlx.core as mx

    with timed("load"):
        with timed("imports"):
            from mlx_audio.tts.utils import load_model

        with memory_weights(mx):
            model = load_model(model_dir, lazy=False)
    with timed("warmup"):
        expected = CATALOG["qwen"][voice]["type"]
        if model.config.tts_model_size != "1b7" or model.config.tts_model_type != expected:
            raise RuntimeError("Qwen3 需要匹配的 1.7B 模型")
        if model.speech_tokenizer is None:
            raise RuntimeError("Qwen3 语音分词器加载失败")
        if expected == "base" and (model.speaker_encoder is None or not model.speech_tokenizer.has_encoder):
            raise RuntimeError("Qwen3 Base 缺少克隆所需编码器")
        mx.eval(model.parameters(), model.speech_tokenizer.parameters())
        mx.synchronize()
    return model


def generate_qwen(model, text, instruct, reference, transcript):
    import numpy as np

    with timed("synth"):
        if reference:
            results = model.generate(text=text, lang_code="Chinese",
                                     ref_audio=str(reference), ref_text=transcript)
        else:
            results = model.generate_custom_voice(
                text=text, speaker=CATALOG["qwen"]["qwen3_narrator"]["speaker"], language="Chinese", instruct=instruct
            )
        chunks = [np.asarray(result.audio, dtype=np.float32) for result in results]
        if not chunks:
            raise RuntimeError("Qwen3-TTS 未返回音频")
        return np.concatenate(chunks), model.sample_rate


def load_index(model_dir):
    import mlx.core as mx
    import safetensors.torch
    import torch
    from mlx_indextts.generate_v2 import EMO_NUM, IndexTTSv2
    from mlx_indextts.indextts.s2mel.modules.campplus.DTDNN import CAMPPlus
    from mlx_indextts.indextts.utils.maskgct_utils import build_semantic_codec
    from transformers import AutoFeatureExtractor, Wav2Vec2BertModel

    assets = TTS_HOME / "cache/index-assets"
    if Path(sys.prefix) == LOCAL / "venv":
        assets = local_model(assets)
    if os.getenv("FRAMEBAY_TTS_TRACE") == "1":
        print(f"index assets={assets}", file=sys.stderr, flush=True)

    def load_tensor(path):
        with read_weight(path) as buffer:
            return torch.load(buffer, map_location="cpu", weights_only=True)

    # mlx-indextts 0.2.0 opens vq2emb with safe_open and defers the auxiliary
    # torch models until the first WAV. Supply the same fields from RAM.
    class LocalIndex(IndexTTSv2):
        def _init_vq2emb(self):
            weights = mx.load(model_dir / "vq2emb.safetensors")
            self._vq2emb_codebook = weights["codebook.weight"]
            self._vq2emb_weight = weights["out_project.weight"]
            self._vq2emb_bias = weights["out_project.bias"]
            self._vq2emb_weight_2d = self._vq2emb_weight.squeeze(-1)

        def _load_emotion_matrices(self):
            self.emo_matrix = load_tensor(model_dir / "feat2.pt")
            self.spk_matrix = load_tensor(model_dir / "feat1.pt")
            self.emo_matrix_split = torch.split(self.emo_matrix, EMO_NUM)
            self.spk_matrix_split = torch.split(self.spk_matrix, EMO_NUM)

        def _init_semantic_codec(self):
            self.semantic_codec = build_semantic_codec(self.cfg.semantic_codec)
            with read_weight(assets / "amphion/MaskGCT/semantic_codec/model.safetensors") as buffer:
                self.semantic_codec.load_state_dict(safetensors.torch.load(buffer.getvalue()))
            self.semantic_codec.eval()

        def _init_pytorch_modules(self):
            source = assets / "facebook/w2v-bert-2.0"
            # Transformers 5.27 reads the entire safetensors file as bytes.
            with timed("load[w2v-bert]"):
                self.semantic_model = Wav2Vec2BertModel.from_pretrained(
                    str(source), local_files_only=True, disable_mmap=True
                ).eval()
            stats = load_tensor(model_dir / self.cfg.w2v_stat)
            self.semantic_mean = stats["mean"]
            self.semantic_std = torch.sqrt(stats["var"])
            self.extract_features = AutoFeatureExtractor.from_pretrained(str(source), local_files_only=True)
            self.campplus = CAMPPlus(feat_dim=80, embedding_size=192)
            self.campplus.load_state_dict(load_tensor(assets / "funasr/campplus/campplus_cn_common.bin"))
            self.campplus.eval()

    with memory_weights(mx):
        model = LocalIndex(str(model_dir), device="cpu", memory_limit_gb=6)
        model._ensure_pytorch_modules()
    return model


@contextmanager
def index_reference(reference):
    # librosa here relies on SoundFile, which cannot open every imported AAC/M4A.
    if reference.suffix == ".wav":
        yield reference
        return
    with tempfile.TemporaryDirectory(prefix="framebay-reference-") as directory:
        wav = Path(directory) / "reference.wav"
        subprocess.run([
            "ffmpeg", "-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file",
            "-format_whitelist", "wav,ogg,mp3,mov,aac", "-i", str(reference), "-map", "0:a:0",
            "-t", "16", "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", str(wav)
        ], timeout=20, check=True)
        yield wav


def warm_index(model):
    import mlx.core as mx

    mx.eval(model.gpt.parameters(), model.s2mel_mlx.parameters(), model.bigvgan_mlx.parameters(),
            model._vq2emb_codebook, model._vq2emb_weight, model._vq2emb_weight_2d, model._vq2emb_bias)
    mx.synchronize()


def generate_index(model, reference, text, style):
    import mlx.core as mx

    with index_reference(reference) as wav:
        with timed("reference"):
            model._process_reference_audio(str(wav))
            mx.synchronize()
        with timed("synth"):
            emotion, alpha = INDEX_EMOTIONS[style]
            audio = model.generate(text=text, reference_audio=str(wav), emotion=emotion, emo_alpha=alpha)
            return audio, 22050


def loudness_filter(ffmpeg, source, tempo):
    """Two-pass gain towards TARGET_LUFS. The limiter only catches remaining peaks."""
    report = subprocess.run(
        [ffmpeg, "-hide_banner", "-nostats", "-nostdin", "-i", str(source),
         "-af", ",".join([*tempo, "ebur128"]), "-f", "null", "-"],
        check=True, capture_output=True, text=True, encoding="utf-8", errors="replace",
    ).stderr
    measured = re.findall(r"^\s+I:\s+(-?[\d.]+) LUFS", report, re.M)
    if not measured:
        raise RuntimeError("无法测量配音响度")
    loudness = float(measured[-1])
    # Clips below one 400 ms gating block report the -70 floor. Leave them unchanged.
    gain = 0.0 if loudness <= -70 else max(-MAX_GAIN_DB, min(MAX_GAIN_DB, TARGET_LUFS - loudness))
    limiter = f"alimiter=level=false:limit={PEAK_LIMIT:.4f}:latency=1"
    return ",".join([*tempo, f"volume={gain:.2f}dB", limiter]), loudness, gain


def publish_wav(audio, sample_rate, speed, output, ffmpeg):
    import numpy as np
    import soundfile as sf

    if audio.ndim != 1 or not audio.size or not np.isfinite(audio).all():
        raise RuntimeError("引擎未返回有效的单声道音频")

    with tempfile.TemporaryDirectory(prefix=".framebay-tts-", dir=output.parent) as directory:
        native = Path(directory) / "native.wav"
        # Float keeps peaks above full scale intact until the limiter.
        sf.write(native, audio, sample_rate, subtype="FLOAT")
        final = Path(directory) / "final.wav"
        filters, loudness, gain = loudness_filter(ffmpeg, native, [] if speed == 1 else [f"atempo={speed}"])
        subprocess.run(
            [
                ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(native),
                "-af", filters, "-ar", str(sample_rate), "-c:a", "pcm_s16le", str(final),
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
    print(f"wav={size} bytes duration={duration:.3f}s rms={20 * math.log10(rms):.2f}dBFS "
          f"loudness={loudness:.1f}LUFS gain={gain:+.1f}dB", file=sys.stderr, flush=True)


def check_job(voice, style, speed, output, raw, reference):
    """Validate one job without touching the model. Raises ValueError."""
    if style not in LABELS:
        raise ValueError("无效的风格")
    if type(speed) not in (int, float) or not 0.75 <= speed <= 1.5:
        raise ValueError("语速必须在 0.75 到 1.5 之间")
    if not output.is_absolute() or output.suffix.lower() != ".wav":
        raise ValueError("输出必须是绝对 WAV 路径")
    if not output.parent.is_dir() or os.path.lexists(output):
        raise ValueError("输出的父目录必须存在，且输出路径必须未使用")
    if voice == "qwen3_clone" and style != "neutral":
        raise ValueError("Qwen3 Base 克隆仅支持 neutral（自然）")
    text, transcript = narration_input(voice, raw, reference, Path.cwd() / "data/assets")
    return {"style": style, "speed": speed, "output": output,
            "text": text, "transcript": transcript, "reference": reference}


def serve_job(voice, line):
    job = json.loads(line)
    if "preset" in job or voice in ("genshin", "spark", "mambo"):
        preset = job.get("preset")
        entry = PRESETS.get(preset)
        expected = {"qwen3_clone": "qwen3", "genshin": "genshin", "spark": "spark", "mambo": "mambo"}.get(voice)
        if (not entry or entry["engine"] != expected or job["style"] != "neutral"
                or set(job) != {"text", "style", "speed", "output", "preset"}):
            raise ValueError("无效的预设音色参数")
        result = check_job(preset, job["style"], job["speed"], Path(job["output"]), job["text"], None)
        if voice == "mambo":
            return result
        if voice == "spark":
            return {**result, "speaker": entry["label"]}
        if voice == "genshin":
            return {**result, "speakerId": entry["speakerId"]}
        folder = TTS_HOME / "presets"
        wav = folder / (preset + (".ref.wav" if entry.get("separateReference") else ".wav"))
        txt = folder / (preset + ".txt")
        if any(path.resolve() != path or not path.is_file() for path in (wav, txt)):
            raise ValueError("预设样本缺失或使用了链接")
        with wave.open(str(wav)) as audio:
            if not 3 <= audio.getnframes() / audio.getframerate() <= 15:
                raise ValueError("预设样本须为 3–15 秒")
        transcript = txt.read_text(encoding="utf-8").strip()
        if not 1 <= len(transcript) <= 300 or "\x00" in transcript:
            raise ValueError("无效的预设转写")
        return {**result, "reference": wav, "transcript": transcript, "seed": entry.get("seed")}
    raw = job["text"]
    if voice == "qwen3_clone":
        raw = json.dumps({"text": raw, "referenceText": job.get("referenceText")})
    reference = job.get("referenceAudio")
    return check_job(voice, job["style"], job["speed"], Path(job["output"]), raw,
                     Path(reference) if reference else None)


class Engine:
    """One loaded model. The process serves a single voice for its whole life."""

    def __init__(self, voice):
        self.voice = voice
        self.ffmpeg = shutil.which("ffmpeg")
        if not self.ffmpeg:
            raise FileNotFoundError("统一响度和调整语速需要 ffmpeg")
        self.qwen = voice in CATALOG["qwen"]
        if self.qwen:
            model_name = CATALOG["qwen"][voice]["dir"]
            if not qwen_ready(TTS_HOME, voice):
                raise FileNotFoundError(f"{model_name} 权重、分词器或配置未就绪")
        else:
            model_name = CATALOG["index"]
            if not index_ready(TTS_HOME):
                raise FileNotFoundError("IndexTTS 本地权重、辅助资源或参考音频未就绪")
            # MLX 0.33 reads these on first use. Limit only the Index worker.
            os.environ.setdefault("MLX_MAX_OPS_PER_BUFFER", "10")
            os.environ.setdefault("MLX_MAX_MB_PER_BUFFER", "20")
        model_dir = TTS_HOME / "models" / model_name

        configure_offline_cache()
        import mlx.core as mx

        if not mx.metal.is_available():
            raise RuntimeError("MLX Metal 不可用")
        mx.set_default_device(mx.gpu)
        package = PACKAGES[voice]
        print(f"{voice} {package}={version(package)} mlx={version('mlx')} model={model_name}",
              file=sys.stderr, flush=True)
        if Path(sys.prefix) == LOCAL / "venv":
            model_dir = local_model(model_dir)
        if os.getenv("FRAMEBAY_TTS_TRACE") == "1":
            print(f"weights={model_dir}", file=sys.stderr, flush=True)
        if self.qwen:
            self.model = load_qwen(model_dir, voice)
        else:
            with timed("load"):
                self.model = load_index(model_dir)
            with timed("warmup"):
                warm_index(self.model)

    def speak(self, job):
        import mlx.core as mx

        start = time.perf_counter()
        if self.qwen:
            instruct = QWEN_INSTRUCTIONS[job["style"]] if self.voice == "qwen3_narrator" else None
            if job.get("seed") is not None:
                mx.random.seed(job["seed"])
            audio, sample_rate = generate_qwen(self.model, job["text"], instruct, job["reference"], job["transcript"])
        else:
            reference = job["reference"] or TTS_HOME / "indextts_reference.wav"
            audio, sample_rate = generate_index(self.model, reference, job["text"], job["style"])
        publish_wav(audio, sample_rate, job["speed"], job["output"], self.ffmpeg)
        # Return scratch buffers to the system while the weights wait for the next clip.
        mx.clear_cache()
        print(f"clip={time.perf_counter() - start:.2f}s style={job['style']} speed={job['speed']:g} "
              f"mlx_active={mx.get_active_memory() / 2**30:.2f}GiB mlx_peak={mx.get_peak_memory() / 2**30:.2f}GiB",
              file=sys.stderr, flush=True)


def serve(voice):
    # Model libraries print to stdout. Keep the original stream for replies only.
    with os.fdopen(os.dup(1), "w", encoding="utf-8") as replies:
        os.dup2(2, 1)
        engine = None
        for line in sys.stdin.buffer:
            job = serve_job(voice, line)
            if engine is None and voice == "mambo":
                from mambo import MamboEngine
                engine = MamboEngine(LOCAL / "mambo", publish_wav)
            if engine is None and voice == "genshin":
                from genshin import GenshinEngine
                engine = GenshinEngine(TTS_HOME, publish_wav)
            if engine is None and voice == "spark":
                from spark_voice import SparkEngine
                configure_offline_cache()
                engine = SparkEngine(LOCAL / "spark-zh", publish_wav)
            engine = engine or Engine(voice)
            engine.speak(job)
            print('{"ok":true}', file=replies, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--voice", required=True, choices=[*PACKAGES, "genshin", "spark", "mambo"])
    parser.add_argument("--serve", action="store_true", help="常驻模式，从 stdin 逐行接收 JSON 任务")
    parser.add_argument("--style", choices=LABELS)
    parser.add_argument("--speed", type=float)
    parser.add_argument("--reference-audio", type=Path, help="服务解析的本地音频素材绝对路径")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    use_local_python(args.voice)
    single = (args.style, args.speed, args.output)
    if args.voice in ("genshin", "spark", "mambo") and not args.serve:
        parser.error("角色配音 需要通过 --serve 选择角色")
    if args.serve:
        if any(value is not None for value in (*single, args.reference_audio)):
            parser.error("--serve 只与 --voice 一起使用")
    elif any(value is None for value in single):
        parser.error("需要 --style、--speed 和 --output")

    try:
        if args.serve:
            serve(args.voice)
            return 0
        try:
            job = check_job(args.voice, args.style, args.speed, args.output,
                            sys.stdin.buffer.read().decode("utf-8"), args.reference_audio)
        except ValueError as error:
            parser.error(str(error))
        Engine(args.voice).speak(job)
    except Exception as error:
        print(f"{args.voice} {type(error).__name__}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
