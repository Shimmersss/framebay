"""Local VITS inference. Only import the installed model code in this worker."""
import json
import os
from pathlib import Path
import re
import shutil
import sys


class GenshinEngine:
    def __init__(self, home, publish):
        root = home.parent / "GenshinVoice"
        from local_runtime import LOCAL, local_model
        packages = root / "local-packages"
        if Path(sys.prefix) == LOCAL / "venv":
            root = local_model(root)
            packages = LOCAL / "genshin-packages"
        if os.getenv("FRAMEBAY_TTS_TRACE") == "1":
            print(f"weights={root}", file=sys.stderr, flush=True)
        sys.path[:0] = [str(root), str(packages)]
        import torch
        from models import SynthesizerTrn
        from text.symbols import symbols

        torch.set_num_threads(4)
        cfg = json.loads((root / "configs/genshin.json").read_text(encoding="utf-8"))
        self.data = data = cfg["data"]
        self.model = SynthesizerTrn(
            len(symbols), data["filter_length"] // 2 + 1,
            cfg["train"]["segment_size"] // data["hop_length"],
            n_speakers=data["n_speakers"], **cfg["model"])
        weights = torch.load(root / "G_809000.pth", map_location="cpu", weights_only=True)
        self.model.load_state_dict(weights["model"], strict=True)
        self.model.eval()
        self.publish = publish

    def speak(self, job):
        import cn2an
        import commons
        import torch
        from text import text_to_sequence

        text = re.sub(r"\d+(?:\.\d+)?", lambda m: cn2an.an2cn(m.group()), job["text"])
        tokens = text_to_sequence(text, self.data["text_cleaners"])
        if self.data["add_blank"]:
            tokens = commons.intersperse(tokens, 0)
        with torch.inference_mode():
            audio = self.model.infer(
                torch.LongTensor([tokens]), torch.LongTensor([len(tokens)]),
                sid=torch.LongTensor([job["speakerId"]]), noise_scale=.667,
                noise_scale_w=.8, length_scale=1.2)[0][0, 0].float().numpy()
        self.publish(audio, self.data["sampling_rate"], job["speed"], job["output"], shutil.which("ffmpeg"))
