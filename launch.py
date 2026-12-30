"""Open the local workshop in the default browser (Python 3)."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import webbrowser

ROOT = Path(__file__).resolve().parent
ASSETS = {".html", ".js", ".css", ".svg", ".jpg", ".png", ".webp", ".ico",
          ".wav", ".mp4", ".vtt", ".woff2", ".txt"}


class WorkshopHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".vtt": "text/vtt", ".js": "text/javascript", ".css": "text/css",
        ".woff2": "font/woff2", ".svg": "image/svg+xml", ".webp": "image/webp",
        ".wav": "audio/wav", ".mp4": "video/mp4",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def send_head(self):
        if self.path.split("?", 1)[0] == "/":
            self.path = "/index.html"
        try:
            file = Path(self.translate_path(self.path)).resolve()
            parts = file.relative_to(ROOT).parts
            if (len(parts) > 1 and parts[0] not in {"css", "js", "media", "fonts"}):
                self.send_error(404)
                return None
            if (file.suffix.lower() in ASSETS and not any(p.startswith(".") for p in parts)
                    and file.is_file()):
                return super().send_head()
        except (ValueError, OSError, RuntimeError):
            pass
        self.send_error(404)
        return None


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 0), WorkshopHandler) as server:
        url = f"http://127.0.0.1:{server.server_port}/"
        print(url, flush=True)
        if "--no-open" not in sys.argv:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
