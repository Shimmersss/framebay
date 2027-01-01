"""Use the bundled imagegen CLI with explicit FrameBay model selection."""
import argparse
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[4]
CLI = Path(os.getenv('CODEX_HOME') or Path.home() / '.codex') / 'skills/.system/imagegen/scripts/image_gen.py'


def image_settings(source, draft):
    field = 'OPENAI_IMAGE_DRAFT_MODEL' if draft else 'OPENAI_IMAGE_MODEL'
    values = {}
    for line in source.splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        pair = re.split(r'[=:：]', line, maxsplit=1)
        if len(pair) == 2:
            name, value = pair
            values[name.strip()] = value.strip().strip("\"'")
    model = values.get(field, '')
    if not re.fullmatch(r'gpt-image-[a-z0-9.-]+', model):
        raise SystemExit(f'请在项目 .env 设置 {field}')
    return model, values.get('OPENAI_API_KEY') or values.get('gpt-image')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--draft', action='store_true')
    parser.add_argument('--image', type=Path, action='append', default=[])
    parser.add_argument('--prompt-file', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--submit', action='store_true')
    args = parser.parse_args()
    config = ROOT / '.env'
    if not config.is_file() or config.is_symlink() or not CLI.is_file():
        raise SystemExit('缺少项目 .env 或本机 imagegen CLI')
    model, key = image_settings(config.read_text(encoding='utf-8-sig'), args.draft)
    if args.out.exists() or args.out.is_symlink() or args.out.suffix.lower() != '.png':
        raise SystemExit('请选择新的 PNG 文件名')
    local_python = Path.home() / '.config/framebay/image-env/bin/python'
    python = str(local_python) if local_python.is_file() else sys.executable
    cmd = [python, '-IB', str(CLI), 'edit' if args.image else 'generate',
           '--model', model, '--size', 'auto', '--quality', 'medium' if args.draft else 'high',
           '--no-augment', '--prompt-file', str(args.prompt_file), '--out', str(args.out)]
    for image in args.image:
        cmd.extend(['--image', str(image)])
    env = {k: v for k, v in os.environ.items() if not k.startswith('OPENAI_')}
    if args.submit:
        if not key or not key.startswith('sk-') or key.startswith('sk-sp-'):
            raise SystemExit('请检查 .env 中的 OpenAI 专用密钥')
        env.update(OPENAI_API_KEY=key, OPENAI_BASE_URL='https://api.openai.com/v1')
    else:
        cmd.append('--dry-run')
    print('图像模型', model, flush=True)
    run = subprocess.run(cmd, env=env, stderr=subprocess.PIPE, text=True)
    if run.returncode:
        # Do not forward provider diagnostics which may contain credentials or private URLs.
        code = re.search(r'Error code: (\d{3})', run.stderr)
        detail = 'HTTP ' + code[1] if code else '请检查 Python 环境、参数与文件'
        raise SystemExit(f'作画失败，{detail}。请核对调用记录后再提交。')


if __name__ == '__main__':
    main()
