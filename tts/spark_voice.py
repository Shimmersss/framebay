"""Offline Spark-TTS inference for fixed Chinese speaker checkpoints."""
import json
import re
import shutil


class SparkEngine:
    def __init__(self, root, publish):
        import mlx.core as mx
        from mlx_audio.tts.models.spark.bicodec import BiCodec

        self.root = root
        self.publish = publish
        self.codec = BiCodec.load_from_checkpoint(str(root / 'BiCodec'))
        self.codec.eval()
        mx.eval(self.codec.parameters())
        self.speaker = None

    def load(self, speaker):
        import mlx.core as mx
        from mlx_audio.tts.models.spark.spark import ModelConfig, Qwen2Model
        from transformers import AutoTokenizer

        if speaker == self.speaker:
            return
        self.speaker = self.model = None
        mx.clear_cache()
        path = self.root / speaker
        config = ModelConfig.from_dict(json.loads((path / 'config.json').read_text()))
        model = Qwen2Model(config)
        weights = model.sanitize(mx.load(str(path / 'model.safetensors')))
        model.load_weights(list(weights.items()), strict=True)
        model.eval()
        mx.eval(model.parameters())
        self.tokenizer = AutoTokenizer.from_pretrained(str(path), local_files_only=True)
        self.model = model
        self.speaker = speaker

    def synthesize(self, text):
        import mlx.core as mx
        import numpy as np
        from mlx_audio.lm.generate import generate_step
        from mlx_audio.lm.sample_utils import make_sampler

        # Both global and semantic tokens come from the fine-tuned weights.
        prompt = f'<|task_tts|><|start_content|>{text}<|end_content|><|start_global_token|>'
        ids = mx.array(self.tokenizer.encode(prompt))
        # BiCodec needs exactly 32 global codes. Reject incomplete generations
        # before the speaker projection and retry with a less random sampler.
        for temp in (0.62, 0.45, 0.25):
            tokens = []
            for token, _ in generate_step(ids, self.model, max_tokens=1024,
                                          sampler=make_sampler(temp=temp, top_k=50)):
                if token == self.tokenizer.eos_token_id:
                    break
                tokens.append(token)
            else:
                continue
            output = self.tokenizer.decode(tokens, skip_special_tokens=False)
            globals_ = re.findall(r'bicodec_global_(\d+)', output)
            semantic = re.findall(r'bicodec_semantic_(\d+)', output)
            if len(globals_) == 32 and semantic:
                break
        else:
            raise RuntimeError('Spark 语音编码不完整，请缩短文案')
        codes = mx.array([int(v) for v in semantic], dtype=mx.int32)
        speaker = mx.array([int(v) for v in globals_], dtype=mx.int32)
        wav = self.codec.detokenize(codes[None, :], speaker[None, None, :])
        return np.asarray(wav.squeeze(), dtype=np.float32)

    def speak(self, job):
        import mlx.core as mx
        import numpy as np

        self.load(job['speaker'])
        text = job['text']
        if '<|' in text:
            raise ValueError('文案包含保留标记')
        pieces = []
        for sentence in re.split(r'(?<=[。！？!?])|\n+', text):
            sentence = sentence.strip()
            if not sentence:
                continue
            while len(sentence) > 55:
                boundary = max(sentence.rfind(c, 10, 55) for c in '，,；;、 ')
                end = boundary + 1 if boundary >= 0 else 55
                pieces.append(sentence[:end])
                sentence = sentence[end:]
            pieces.append(sentence)
        audio = []
        for part in pieces:
            if not any(ch.isalnum() for ch in part):
                continue
            if audio:
                audio.append(np.zeros(1920, dtype=np.float32))
            samples = self.synthesize(part)
            fade = min(100, len(samples) // 2)
            if not fade:
                raise ValueError('无有效音频')
            ramp = np.linspace(0, 1, fade, dtype=np.float32)
            samples = samples.copy()
            samples[:fade] *= ramp
            samples[-fade:] *= ramp[::-1]
            audio.append(samples)
        if not audio:
            raise ValueError('需要可朗读的文字')
        self.publish(np.concatenate(audio), 16000, job['speed'], job['output'], shutil.which('ffmpeg'))
        mx.clear_cache()
