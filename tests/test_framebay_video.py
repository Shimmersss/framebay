"""Local request and media tests. No network or subscription needed."""
import base64
import json
from pathlib import Path
import runpy
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
tool = ROOT / '.agents/skills/framebay-video/scripts/video.py'
payload = runpy.run_path(str(tool))['payload']
frame = ROOT / 'evidence/desktop.png'
wide = ROOT / 'docs/images/framebay.jpg'


class VideoInputs(unittest.TestCase):
    def test_cli_default_action_workflow(self):
        preview = subprocess.check_output(
            [sys.executable, '-IB', str(tool), 'generate',
             '--reference', str(frame), '--reference', str(wide), '--reference', str(frame)],
            input='起步、腾空、落地。仅保留脚步声，无配乐或对白。', text=True)
        request = json.loads(preview)
        self.assertEqual(request['model'], 'wan3.0-video')
        self.assertEqual(request['parameters'], dict(duration=5, resolution='720P',
                                                    ratio='16:9', audio=True))
        media = request['input']['media']
        self.assertEqual([m['type'] for m in media], ['reference_image'] * 3)
        self.assertEqual([m['url'].split()[0] for m in media], ['<png', '<jpeg', '<png'])

    def test_text_defaults(self):
        request = payload('夜雨', 'happywan', None, 5, '720P')
        self.assertEqual(request['input'], {'prompt': '夜雨'})
        self.assertEqual(request['parameters']['ratio'], '16:9')

    def test_single_image(self):
        for model in ('happywan', 'wan3.0-video', 'happyhorse-1.1-i2v'):
            with self.subTest(model=model):
                preview = payload('起步', model, None, 3, '720P', first=frame)
                self.assertNotIn('base64', json.dumps(preview))
                request = payload('起步', model, None, 3, '720P', first=frame, submit=True)
                media, = request['input']['media']
                self.assertEqual(media['type'], 'first_frame')
                prefix, data = media['url'].split(',')
                self.assertEqual(prefix, 'data:image/png;base64')
                self.assertEqual(base64.b64decode(data, validate=True), frame.read_bytes())
                if model == 'happyhorse-1.1-i2v':
                    self.assertNotIn('ratio', request['parameters'])
                else:
                    self.assertEqual(request['parameters']['ratio'], 'adaptive')
                    self.assertTrue(request['parameters']['audio'])

    def test_sound_defaults_and_opt_out(self):
        for model in ('happywan', 'wan3.0-video'):
            self.assertTrue(payload('脚步', model, None, 3, '720P')['parameters']['audio'])
            self.assertFalse(payload('无声', model, None, 3, '720P', audio=False)['parameters']['audio'])
        with self.assertRaises(SystemExit):
            payload('无声', 'happyhorse-1.1-r2v', None, 3, '720P', references=[frame], audio=False)

    def test_roles(self):
        for model in ('happywan', 'wan3.0-video'):
            pair = payload('起步', model, None, 3, '720P', first=frame, last=wide)
            self.assertEqual([m['type'] for m in pair['input']['media']], ['first_frame', 'last_frame'])
            refs = payload('图1到图2', model, '16:9', 3, '720P', references=[frame, wide])
            self.assertEqual([m['type'] for m in refs['input']['media']], ['reference_image'] * 2)
            self.assertTrue(refs['input']['media'][1]['url'].startswith('<jpeg '))
            if model == 'happywan':
                self.assertEqual(refs['parameters']['reference_task_type'], 'reference')

    def test_reference_limits_and_audio(self):
        for model, limit in [('happywan', 50), ('wan3.0-video', 10), ('happyhorse-1.1-r2v', 9)]:
            with self.subTest(model=model):
                req = payload('测试', model, '16:9', 3, '720P', references=[wide] * limit,
                              audio=None if model == 'happyhorse-1.1-r2v' else True)
                self.assertEqual(len(req['input']['media']), limit)
                if model == 'happyhorse-1.1-r2v':
                    self.assertNotIn('audio', req['parameters'])
                else:
                    self.assertTrue(req['parameters']['audio'])
                with self.assertRaises(SystemExit):
                    payload('测试', model, None, 3, '720P', references=[wide] * (limit + 1))

    def test_incompatible_inputs(self):
        for model, args in [('happyhorse-1.1-i2v', {}), ('happyhorse-1.1-i2v', dict(first=wide)),
                            ('happyhorse-1.1-i2v', dict(first=frame, last=frame)),
                            ('happyhorse-1.1-t2v', dict(first=frame)),
                            ('happyhorse-1.1-r2v', {}),
                            ('happyhorse-1.1-r2v', dict(references=[frame], audio=True)),
                            ('happyhorse-1.1-r2v', dict(first=wide, references=[wide])),
                            ('happywan', dict(first=frame, references=[wide])),
                            ('wan3.0-video', dict(last=frame)),
                            ('happywan', dict(first=ROOT / 'README.md'))]:
            with self.subTest(model=model, args=args), self.assertRaises(SystemExit):
                payload('起步', model, None, 3, '720P', **args)


if __name__ == '__main__':
    unittest.main()
