"""Offline Mandarin preset for the pinned MamboTTS v1.2.1 / GPT-SoVITS v2 pack."""
from contextlib import redirect_stdout
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import time


def verify(root):
    # The upstream loader uses torch.load on checkpoints. Check before importing it.
    files = json.loads(Path(__file__).with_name("mambo-files.json").read_text())
    for name, expected in files.items():
        path = root / name
        if not path.resolve().is_relative_to(root):
            raise ValueError("曼波文件超出模型目录")
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise ValueError(f"曼波文件校验失败 {path.name}")


def offline(event, args):
    if event in {"socket.connect", "socket.getaddrinfo"}:
        raise OSError("曼波配音仅允许使用本机资源")


def segments(text):
    """Keep short clauses together, but bound the semantic decoder's context."""
    # The v2 English frontend pronounces standalone AI as one word.
    text = re.sub(r"(?<![A-Za-z]) *AI *(?![A-Za-z])", "诶艾", text)
    while len(text) > 85:
        cuts = [m.end() for m in re.finditer(r"[。！？；，、,!?\n]", text[:85])]
        end = cuts[-1] if cuts and cuts[-1] >= 25 else 85
        yield text[:end].strip()
        text = text[end:].strip()
    if text:
        yield text


class MamboEngine:
    def __init__(self, root, publish):
        start = time.perf_counter()
        self.publish = publish
        self.ffmpeg = shutil.which("ffmpeg")
        if not self.ffmpeg:
            raise RuntimeError("曼波需要 FFmpeg")
        verify(root)
        engine = root / "runtime/GPT-SoVITS"
        models = engine / "GPT_SoVITS/pretrained_models"
        voice = root / "gpt-model"
        os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_DATASETS_OFFLINE="1",
                          GRADIO_ANALYTICS_ENABLED="False", DO_NOT_TRACK="1", OMP_NUM_THREADS="1",
                          TOKENIZERS_PARALLELISM="false", TQDM_DISABLE="1",
                          NLTK_DATA=str(root / "nltk_data"), XDG_CACHE_HOME=str(root / "cache"),
                          is_g2pw="False", version="v2", language="zh_CN")
        # Upstream resolves configuration relative to cwd. This worker is dedicated
        # to one voice, and FrameBay validates all output paths as absolute.
        os.chdir(engine)
        # Avoid probing the NAS for every third-party import.
        project_dir = str(Path(__file__).parent)
        if project_dir in sys.path:
            sys.path.remove(project_dir)
        sys.path[:0] = [str(engine), str(engine / "GPT_SoVITS")]
        sys.addaudithook(offline)
        import torch
        torch.set_num_threads(4)
        from TTS_infer_pack.TTS import TTS, TTS_Config
        # The upstream mixed-language splitter otherwise downloads a large
        # detector on first use. Pin the bundled model even for Latin acronyms.
        import fast_langdetect.infer as detect
        detector = Path(detect.__file__).parent / "resources/lid.176.ftz"
        detect._default_detector = detect.LangDetector(detect.LangDetectConfig(custom_model_path=str(detector)))

        self.model = TTS(TTS_Config({"version": "v2", "custom": {
            "version": "v2", "device": "cpu", "is_half": False,
            "t2s_weights_path": str(voice / "manbo-e10.ckpt"),
            "vits_weights_path": str(voice / "manbo_e8_s168.pth"),
            "bert_base_path": str(models / "chinese-roberta-wwm-ext-large"),
            "cnhuhbert_base_path": str(models / "chinese-hubert-base"),
        }}))
        self.options = dict(ref_audio_path=str(voice / "refer.wav"),
                            prompt_text="大家好，欢迎来到我的频道，今天给大家分享一个有趣的内容",
                            prompt_lang="all_zh", text_lang="all_zh", text_split_method="cut0",
                            top_k=5, top_p=1, temperature=1, batch_size=1, speed_factor=1.0,
                            split_bucket=False, return_fragment=False, fragment_interval=0.22,
                            seed=2026, parallel_infer=False, repetition_penalty=1.35)
        print(f"mambo load={time.perf_counter()-start:.2f}s", file=sys.stderr, flush=True)

    def speak(self, job):
        import numpy as np
        import torch

        start = time.perf_counter()
        chunks = []
        # Upstream prints reference and user transcripts to stdout.
        with open(os.devnull, "w") as sink, redirect_stdout(sink), torch.inference_mode():
            for text in segments(job["text"]):
                count = len(chunks)
                for rate, pcm in self.model.run({**self.options, "text": text}):
                    if rate != 32000 or pcm.dtype != np.int16 or not pcm.any():
                        raise RuntimeError("曼波未生成有效的 32 kHz 语音")
                    chunks.append(pcm.astype(np.float32) / 32768)
                if len(chunks) == count:
                    raise RuntimeError("曼波未返回当前分段的语音")
        self.publish(np.concatenate(chunks), 32000, job["speed"], job["output"], self.ffmpeg)
        print(f"mambo clip={time.perf_counter()-start:.2f}s", file=sys.stderr, flush=True)
