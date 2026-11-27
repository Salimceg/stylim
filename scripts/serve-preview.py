"""Serve Expo's static export with extensionless routes on localhost."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'apps/mobile/dist'


class ExpoPreviewHandler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        translated = super().translate_path(path)
        target = Path(translated)
        if not target.exists() and not target.suffix:
            html = Path(translated + '.html')
            if html.is_file():
                return str(html)
        return translated

    def list_directory(self, path):
        self.send_error(404, 'File not found')
        return None


if __name__ == '__main__':
    if not (ROOT / 'index.html').is_file():
        raise SystemExit('Web export missing. Run npm run export -w @stylim/mobile first.')
    server = ThreadingHTTPServer(('127.0.0.1', 8081), partial(ExpoPreviewHandler, directory=str(ROOT)))
    print('STYLIM preview: http://127.0.0.1:8081', flush=True)
    server.serve_forever()
