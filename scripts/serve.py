"""Preview the static site with GitHub Pages-style custom 404 responses."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from functools import partial
import argparse
import re
ROOT=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        self.video_bytes_remaining = None
        path = Path(self.translate_path(self.path))
        requested = self.headers.get('Range', '')
        match = re.fullmatch(r'bytes=(\d*)-(\d*)', requested)
        if (path.parent != ROOT / 'assets' / 'cinematic' or path.suffix not in ('.mp4', '.webm')
                or not path.is_file() or not match or not any(match.groups())):
            return super().send_head()

        total = path.stat().st_size
        first, last = match.groups()
        start = int(first) if first else max(0, total - int(last))
        end = min(total - 1, int(last)) if first and last else total - 1
        if start > end:
            self.send_response(416)
            self.send_header('Content-Range', f'bytes */{total}')
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None

        stream = path.open('rb')
        stream.seek(start)
        self.video_bytes_remaining = end - start + 1
        self.send_response(206)
        self.send_header('Content-Type', self.guess_type(str(path)))
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Range', f'bytes {start}-{end}/{total}')
        self.send_header('Content-Length', str(self.video_bytes_remaining))
        self.end_headers()
        return stream

    def copyfile(self, source, outputfile):
        remaining = self.video_bytes_remaining
        if remaining is None:
            return super().copyfile(source, outputfile)
        while remaining and (chunk := source.read(min(remaining, 64 * 1024))):
            outputfile.write(chunk)
            remaining -= len(chunk)

    def send_error(self,code,message=None,explain=None):
        if code!=404:
            return super().send_error(code,message,explain)
        content=(ROOT/'404.html').read_bytes()
        self.send_response(404)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Content-Length',str(len(content)))
        self.end_headers()
        if self.command!='HEAD':self.wfile.write(content)
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8766);args=parser.parse_args()
    ThreadingHTTPServer(('127.0.0.1',args.port),partial(Handler,directory=str(ROOT))).serve_forever()
