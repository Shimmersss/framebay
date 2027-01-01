"""One interactive Token Plan shot for FrameBay."""
import argparse
import base64
import getpass
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request

ROOT = Path(__file__).resolve().parents[4]
OUTPUT = ROOT / 'data' / 'generated'
KEY = Path.home() / '.config' / 'framebay' / 'token-plan.key'
API = 'https://token-plan.cn-beijing.maas.aliyuncs.com/api/v1'
LIMIT = 512 * 1024 * 1024
WAN = ('happywan', 'wan3.0-video')
HORSE_I2V = 'happyhorse-1.1-i2v'
HORSE_T2V = 'happyhorse-1.1-t2v'
HORSE_R2V = 'happyhorse-1.1-r2v'
REFERENCE_LIMITS = {'happywan': 50, 'wan3.0-video': 10, HORSE_R2V: 9}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


http = build_opener(ProxyHandler({}), NoRedirect())


def checked_key(value):
    if not re.fullmatch(r'sk-sp-[A-Za-z0-9_-]+(?:[.][A-Za-z0-9_-]+)*', value.strip()):
        raise SystemExit('需要 Token Plan 专用 Key（sk-sp- 开头）')
    return value.strip()


def setup():
    if not sys.stdin.isatty():
        raise SystemExit('请在本机终端输入密钥')
    key = checked_key(getpass.getpass('Token Plan Key（输入隐藏）> '))
    KEY.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=KEY.parent, delete=False, mode='w') as f:
        f.write(key)
    os.replace(f.name, KEY)
    print('已保存到本机用户配置。TOKEN_PLAN_API_KEY 环境变量优先。')


def credential():
    if os.getenv('TOKEN_PLAN_API_KEY'):
        return checked_key(os.environ['TOKEN_PLAN_API_KEY'])
    env = ROOT / '.env'
    if not KEY.exists() and env.is_file() and not env.is_symlink():
        values = []
        for line in env.read_text(encoding='utf-8-sig').splitlines():
            if line.strip().startswith('#'):
                continue
            value = re.split(r'[=:：]', line, maxsplit=1)[-1].strip().strip("\"'")
            if value.startswith('sk-sp-'):
                values.append(value)
        if len(values) == 1:
            return checked_key(values[0])
    if not KEY.is_file() or KEY.is_symlink() or KEY.stat().st_mode & 0o077:
        raise SystemExit('请先运行「配置生视频.command」或设置 TOKEN_PLAN_API_KEY')
    return checked_key(KEY.read_text())


def image_url(path, model, submit):
    """Send the explicitly selected local still inline, never through public hosting."""
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 20 * 1024**2:
        raise SystemExit('请选择不超过 20 MiB 的本地图片文件')
    data = path.read_bytes()
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        fmt = 'png'
    elif data.startswith(b'\xff\xd8\xff'):
        fmt = 'jpeg'
    elif data.startswith(b'RIFF') and data[8:12] == b'WEBP':
        fmt = 'webp'
    else:
        raise SystemExit('首尾帧和参考图仅支持 JPEG、PNG、WebP')
    size = subprocess.check_output([
        'ffprobe', '-v', 'error', '-protocol_whitelist', 'pipe', '-f', fmt + '_pipe',
        '-show_entries', 'stream=width,height', '-of', 'csv=p=0', 'pipe:0'],
        input=data, timeout=15, stderr=subprocess.DEVNULL)
    width, height = map(int, size.strip().split(b','))
    small, large = sorted((width, height))
    minimum, aspect = (300, 2.5) if model == HORSE_I2V else (240, 8)
    if model == HORSE_R2V:
        if small < 400:
            raise SystemExit('HappyHorse 参考图短边至少 400 像素')
    elif small < minimum or large > 8000 or large > aspect * small:
        raise SystemExit(f'图片边长需在 {minimum}–8000 像素，长短边比不超过 {aspect}')
    if not submit:
        return f'<{fmt} {width}x{height} {len(data)} bytes>'
    return f'data:image/{fmt};base64,' + base64.b64encode(data).decode('ascii')


def payload(prompt, model, ratio, seconds, resolution, *, first=None, last=None,
            references=(), audio=None, submit=False):
    prompt = prompt.strip()
    if not prompt or len(prompt) > 1500:
        raise SystemExit('请提供 1 到 1500 字的独立画面描述')
    if last and not first:
        raise SystemExit('尾帧需要配合首帧使用')
    if references and (first or last):
        raise SystemExit('参考图不能与首尾帧混用')
    if model == HORSE_R2V and not references:
        raise SystemExit('HappyHorse R2V 需要 --reference 参考图')
    limit = REFERENCE_LIMITS.get(model)
    if limit and len(references) > limit:
        raise SystemExit(f'{model} 最多接受 {limit} 张参考图')
    if audio is not None and model not in WAN:
        raise SystemExit('HappyHorse 使用模型默认音轨，不能指定 --audio 或 --no-audio')
    if model == HORSE_I2V and (not first or last or references):
        raise SystemExit('HappyHorse I2V 只接受一张首帧')
    if model == HORSE_T2V and (first or references):
        raise SystemExit('请切换至 happyhorse-1.1-i2v')
    if first and ratio:
        raise SystemExit('首帧决定画幅，请省略 --ratio')
    params = dict(duration=seconds, resolution=resolution)
    if not first:
        params['ratio'] = ratio or '16:9'
    elif model in WAN:
        params['ratio'] = 'adaptive'
    if model in WAN:
        params['audio'] = True if audio is None else audio
    if model == 'happywan':
        params['reference_task_type'] = 'reference' if references else 'auto'
    if model in (HORSE_I2V, HORSE_R2V):
        params['watermark'] = False
    inputs = dict(prompt=prompt)
    frames = [('first_frame', first), ('last_frame', last)]
    frames.extend(('reference_image', ref) for ref in references)
    if first or references:
        inputs['media'] = [dict(type=role, url=image_url(file, model, submit))
                           for role, file in frames if file]
    return dict(model=model, input=inputs, parameters=params)


def api(key, path, body=None):
    headers = {'Authorization': 'Bearer ' + key}
    data = None
    if body is not None:
        headers.update({'X-DashScope-Async': 'enable', 'Content-Type': 'application/json'})
        data = json.dumps(body).encode()
    with http.open(Request(API + path, data, headers), timeout=60) as r:
        return json.load(r)['output']


def task_id(value):
    if not re.fullmatch('[a-zA-Z0-9_-]{1,128}', value):
        raise SystemExit('任务 ID 无效')
    return value


def probe(path):
    info = subprocess.check_output([
        'ffprobe', '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mov',
        '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration',
        '-of', 'json', str(path)], stderr=subprocess.DEVNULL, timeout=30)
    obj = json.loads(info)
    stream = obj['streams'][0]
    if min(stream['width'], stream['height']) <= 0 or not float(obj['format']['duration']) > 0:
        raise SystemExit('视频尺寸或时长无效')
    return obj


def download(url, target):
    parsed = urlsplit(url)
    if parsed.scheme != 'https' or not (parsed.hostname or '').endswith(('.aliyuncs.com', '.aliyuncs.com.cn')):
        raise SystemExit('返回的下载域名不在阿里云白名单内')
    with tempfile.TemporaryDirectory(dir=OUTPUT) as folder:
        path = Path(folder) / 'clip.mp4'
        with http.open(url, timeout=120) as r, path.open('wb') as tmp:
            size = 0
            while chunk := r.read(1024 * 1024):
                size += len(chunk)
                if size > LIMIT:
                    raise SystemExit('视频超过 512 MiB，请保留任务 ID')
                tmp.write(chunk)
            if size != int(r.headers.get('Content-Length', size)):
                raise SystemExit('下载不完整，请续查')
        info = probe(path)
        os.replace(path, target)
        return info


def finish(key, ident):
    target = OUTPUT / f'{ident}.mp4'
    print('任务 ID', ident, flush=True)
    if target.exists():
        print(target, probe(target))
        return
    for _ in range(90):
        result = api(key, '/tasks/' + ident)
        state = result['task_status']
        if state == 'SUCCEEDED':
            print(target, download(result['video_url'], target))
            return
        if state not in ('PENDING', 'RUNNING'):
            raise SystemExit('任务已停止，请在千问平台核对状态和额度')
        time.sleep(10)
    raise SystemExit('仍在生成，使用 resume 和任务 ID 续查')


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='action', required=True)
    sub.add_parser('setup')
    sub.add_parser('check')
    sub.add_parser('resume').add_argument('id', type=task_id)
    generate = sub.add_parser('generate')
    generate.add_argument('--model', choices=[*WAN, HORSE_T2V, HORSE_I2V, HORSE_R2V], default='wan3.0-video')
    generate.add_argument('--ratio', choices=['16:9', '9:16', '1:1'])
    generate.add_argument('--first-frame', type=Path)
    generate.add_argument('--last-frame', type=Path)
    generate.add_argument('--reference', action='append', type=Path, default=[])
    generate.add_argument('--audio', action=argparse.BooleanOptionalAction,
                          help='HappyWan / Wan 3.0 默认开启原生声音，可用 --no-audio 关闭')
    generate.add_argument('--seconds', type=int, choices=range(3, 16), default=5)
    generate.add_argument('--resolution', choices=['480P', '720P', '1080P'], default='720P')
    generate.add_argument('--submit', action='store_true')
    args = parser.parse_args()
    if args.action == 'setup':
        return setup()
    if not shutil.which('ffprobe'):
        raise SystemExit('缺少 ffprobe')
    if args.action == 'check':
        credential()
        return print('本地密钥格式和 ffprobe 检查通过，未联网')
    if args.action == 'generate':
        body = payload(sys.stdin.read(1501), args.model, args.ratio, args.seconds, args.resolution,
                       first=args.first_frame, last=args.last_frame, references=args.reference,
                       audio=args.audio, submit=args.submit)
        if not args.submit:
            return print(json.dumps(body, ensure_ascii=False))
    key = credential()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    if args.action == 'resume':
        ident = args.id
    else:
        result = api(key, '/services/aigc/video-generation/video-synthesis', body)
        ident = task_id(result['task_id'])
    finish(key, ident)


if __name__ == '__main__':
    try:
        main()
    except HTTPError as error:
        try:
            code = json.load(error).get('code', '')
        except (OSError, ValueError, AttributeError):
            code = ''
        if not isinstance(code, str) or not re.fullmatch(r'[A-Za-z.0-9_]{1,70}', code):
            code = ''
        sys.exit(f'HTTP {error.code} {code}，请核对权限和任务记录，勿重复提交')
    except (OSError, ValueError, KeyError, TypeError, IndexError, subprocess.SubprocessError):
        sys.exit('请求、存储或视频校验失败。已有任务 ID 请续查，否则先核对平台记录。')
