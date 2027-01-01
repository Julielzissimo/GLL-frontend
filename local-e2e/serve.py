from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    handler = partial(QuietHandler, directory="web")
    ThreadingHTTPServer(("127.0.0.1", 4179), handler).serve_forever()
