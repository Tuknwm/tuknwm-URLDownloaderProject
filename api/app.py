import os
import re
import subprocess
import tempfile
import time
from flask import Flask, request, jsonify, Response
import yt_dlp

_env = os.path.join(os.path.dirname(__file__), '.env')
if os.path.exists(_env):
    for _line in open(_env):
        _line = _line.strip()
        if _line and not _line.startswith('#') and '=' in _line:
            _k, _v = _line.split('=', 1)
            os.environ.setdefault(_k.strip(), _v.strip())

app = Flask(__name__)

FFMPEG = os.environ.get('FFMPEG_PATH', '/usr/bin/ffmpeg')
ALLOWED_ORIGINS = {'https://kurokyu.web.id', 'https://tuknwm-urldownloader.vercel.app', 'http://localhost:5173', 'http://localhost:3000'}


@app.after_request
def add_cors(r):
    origin = request.headers.get('Origin', '')
    if origin in ALLOWED_ORIGINS:
        r.headers['Access-Control-Allow-Origin'] = origin
    r.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    return r


def safe_filename(title, ext):
    name = re.sub(r'[^\w\s-]', '', title or 'video').strip().replace(' ', '_')[:60]
    return f'{name}.{ext}'


def progress_path(job):
    return f'/tmp/progress_{job}' if re.fullmatch(r'[\w-]{1,64}', job or '') else None


def set_progress(job, pct):
    path = progress_path(job)
    if path:
        with open(path, 'w') as f:
            f.write(str(pct))


def progress_hook(job):
    done = [0]

    def hook(d):
        # video+audio formats download as separate parts; spread 0-99% across them
        n = len(d.get('info_dict', {}).get('requested_formats') or [None])
        if d['status'] == 'finished':
            done[0] += 1
            part = 0
        elif d['status'] == 'downloading':
            total = d.get('total_bytes') or d.get('total_bytes_estimate')
            part = d.get('downloaded_bytes', 0) / total if total else 0
        else:
            return
        set_progress(job, min(99, int((done[0] + part) / n * 100)))
    return hook


@app.route('/progress')
def progress():
    # one SSE stream per download instead of client polling (polling tripped the host's anti-bot)
    path = progress_path(request.args.get('job', ''))

    def stream():
        misses = 0
        while True:
            try:
                with open(path) as f:
                    pct = int(f.read())
            except (TypeError, OSError, ValueError):
                pct = None
                misses += 1
                if misses > 60:  # server never reported: tell client to give up
                    pct = -1
            if pct is not None and (pct >= 100 or pct < 0):
                if path and os.path.exists(path):
                    os.unlink(path)
                yield f'data: {pct}\n\n'
                return
            yield f'data: {0 if pct is None else pct}\n\n'
            time.sleep(0.7)

    return Response(stream(), mimetype='text/event-stream',
                    headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'})


@app.route('/info')
def info():
    url = request.args.get('url', '').strip()
    if not url:
        return jsonify({'error': 'missing url'}), 400

    try:
        with yt_dlp.YoutubeDL({'quiet': True, 'no_warnings': True}) as ydl:
            meta = ydl.extract_info(url, download=False)
    except Exception as e:
        return jsonify({'error': str(e)}), 400

    # all video formats with height
    formats = [
        {
            'id': f['format_id'],
            'label': f'{f.get("height", "?")}p',
            'height': f.get('height') or 0,
            'url': f['url'],
            'ext': f.get('ext', 'mp4'),
        }
        for f in meta.get('formats', [])
        if f.get('vcodec') not in (None, 'none') and f.get('height')
    ]
    formats.sort(key=lambda f: f['height'], reverse=True)
    seen = set()
    formats = [f for f in formats if not (f['height'] in seen or seen.add(f['height']))]

    # best audio
    audio = next(
        (f for f in meta.get('formats', [])
         if f.get('acodec') != 'none' and f.get('vcodec') == 'none'),
        None
    )

    return jsonify({
        'title': meta.get('title', ''),
        'channel': meta.get('uploader') or meta.get('channel', ''),
        'duration': meta.get('duration', 0),
        'thumbnail': meta.get('thumbnail', ''),
        'formats': formats,
        'audio_url': audio['url'] if audio else None,
        'audio_ext': audio.get('ext', 'mp3') if audio else 'mp3',
    })


@app.route('/download')
def download():
    url = request.args.get('url', '').strip()
    fmt_id = request.args.get('fmt_id', 'bestvideo+bestaudio').strip()
    title = request.args.get('title', 'video').strip()
    job = request.args.get('job', '')

    if not url:
        return jsonify({'error': 'missing url'}), 400

    filename = safe_filename(title, 'mp4')

    def generate():
        with tempfile.NamedTemporaryFile(suffix='.mp4', delete=False, dir='/tmp') as tmp:
            tmp_path = tmp.name
        try:
            ydl_opts = {
                'format': fmt_id,
                'outtmpl': tmp_path + '.%(ext)s',
                'ffmpeg_location': os.path.dirname(FFMPEG),
                'quiet': True,
                'no_warnings': True,
                'merge_output_format': 'mp4',
                'progress_hooks': [progress_hook(job)],
            }
            try:
                with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                    ydl.download([url])
            except Exception:
                set_progress(job, -1)
                raise
            set_progress(job, 100)

            actual = tmp_path + '.mp4'
            with open(actual, 'rb') as f:
                while chunk := f.read(1024 * 256):
                    yield chunk
        finally:
            for p in [tmp_path, tmp_path + '.mp4', tmp_path + '.webm', tmp_path + '.mkv']:
                if os.path.exists(p):
                    os.unlink(p)

    return Response(
        generate(),
        mimetype='video/mp4',
        headers={
            'Content-Disposition': f'attachment; filename="{filename}"',
            'X-Accel-Buffering': 'no',
        }
    )


@app.route('/download-audio')
def download_audio():
    url = request.args.get('url', '').strip()
    title = request.args.get('title', 'audio').strip()
    job = request.args.get('job', '')
    if not url:
        return jsonify({'error': 'missing url'}), 400
    filename = safe_filename(title, 'mp3')

    is_tiktok = 'tiktok.com' in url

    with tempfile.NamedTemporaryFile(delete=False, dir='/tmp') as tmp:
        tmp_path = tmp.name

    try:
        ydl_opts = {
            'format': 'best' if is_tiktok else 'bestaudio/best',
            'outtmpl': tmp_path + '.%(ext)s',
            'ffmpeg_location': os.path.dirname(FFMPEG),
            'quiet': True,
            'no_warnings': True,
            'postprocessors': [{'key': 'FFmpegExtractAudio', 'preferredcodec': 'mp3'}],
            'progress_hooks': [progress_hook(job)],
        }
        if is_tiktok:
            ydl_opts['extractor_args'] = {'tiktok': {'api_hostname': ['api22-normal-c-useast2a.tiktok.com']}}
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.download([url])
        set_progress(job, 100)
    except Exception as e:
        set_progress(job, -1)
        for ext in ['.mp3', '.webm', '.m4a', '.opus', '.ogg', '']:
            p = tmp_path + ext
            if os.path.exists(p):
                os.unlink(p)
        return jsonify({'error': str(e)}), 500

    def generate():
        try:
            actual = tmp_path + '.mp3'
            with open(actual, 'rb') as f:
                while chunk := f.read(1024 * 256):
                    yield chunk
        finally:
            for ext in ['.mp3', '.webm', '.m4a', '.opus', '.ogg', '']:
                p = tmp_path + ext
                if os.path.exists(p):
                    os.unlink(p)

    return Response(
        generate(),
        mimetype='audio/mpeg',
        headers={
            'Content-Disposition': f'attachment; filename="{filename}"',
            'X-Accel-Buffering': 'no',
        }
    )


if __name__ == '__main__':
    app.run()
