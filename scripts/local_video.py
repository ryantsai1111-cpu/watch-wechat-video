#!/usr/bin/env python3
"""Turn a video or audio file on disk into a timestamped transcript plus picture sheets.

  python local_video.py FILE [FILE ...] [--out DIR] [--model large-v3] [--lang zh] [--sheets-only]

Needs ffmpeg. The transcript also needs: pip install faster-whisper (downloads a model on first use).
"""
import argparse, json, subprocess, sys
from pathlib import Path


def stamp(s, srt=False):
    ms = round(s * 1000); h, ms = divmod(ms, 3600000); m, ms = divmod(ms, 60000); sec, ms = divmod(ms, 1000)
    return f'{h:02}:{m:02}:{sec:02},{ms:03}' if srt else f'{h * 60 + m}:{sec:02}'


def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,disposition', '-of', 'json', str(path)], capture_output=True, text=True)
    if r.returncode: sys.exit(f'{path}: {r.stderr.strip()}')
    j = json.loads(r.stdout); kinds = {s['codec_type'] for s in j['streams'] if not s.get('disposition', {}).get('attached_pic')}
    return float(j['format']['duration']), kinds


def sheets(path, out, dur):
    """3x4 sheets, one picture every 5 s (sparser for long videos). Cell time = (sheet * 12 + cell) * every."""
    every = max(2, min(5, dur / 12), dur / 240)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(path), '-vf',
                    f'fps=1/{every}:round=up:start_time=0,scale=480:480:force_original_aspect_ratio=decrease,tile=3x4:padding=4', '-q:v', '4', str(out / 'sheet_%03d.jpg')], check=True)
    n = len(list(out.glob('sheet_*.jpg')))
    print(f'{n} sheets, one picture every {every:.1f}s, read left to right then down')


def transcript(path, out, model, lang):
    try: from faster_whisper import WhisperModel
    except ImportError: sys.exit('Transcript skipped: run "pip install faster-whisper" first.')
    try: w = WhisperModel(model, device='auto', compute_type='auto')
    except Exception as e: sys.exit(f'Transcript skipped: could not load model {model}: {str(e)[:300]}')
    segs, info = w.transcribe(str(path), language=lang, vad_filter=True)
    print(f'language {info.language} ({info.language_probability:.0%})')
    with open(out / 'transcript.txt', 'w', encoding='utf-8') as t, open(out / 'transcript.srt', 'w', encoding='utf-8') as s:
        for i, g in enumerate(segs, 1):
            t.write(f'[{stamp(g.start)}] {g.text.strip()}\n'); s.write(f'{i}\n{stamp(g.start, True)} --> {stamp(g.end, True)}\n{g.text.strip()}\n\n')


if __name__ == '__main__':
    a = argparse.ArgumentParser(); a.add_argument('files', nargs='+', type=Path); a.add_argument('--out', type=Path, default=Path('video-notes'))
    a.add_argument('--model', default='large-v3'); a.add_argument('--lang'); a.add_argument('--sheets-only', action='store_true'); a = a.parse_args()
    for n, f in enumerate(a.files, 1):
        out = a.out / (f.stem if len(a.files) == 1 else f'{n:02}_{f.stem}'); out.mkdir(parents=True, exist_ok=True)
        for old in out.glob('sheet_*.jpg'): old.unlink()
        dur, kinds = probe(f); print(f'{f.name}: {stamp(dur)}, {", ".join(sorted(kinds))} -> {out}')
        if 'video' in kinds: sheets(f, out, dur)
        if 'audio' in kinds and not a.sheets_only: transcript(f, out, a.model, a.lang)
        elif 'audio' not in kinds: print('no sound track, so no transcript')
