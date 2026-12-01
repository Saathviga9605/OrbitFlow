"""Serve the built UI on this computer only, with no internet and no AI server: python scripts/serve_stage.py

Uses only the Python standard library. Opens the exhibition stage full screen in Chrome or Edge.
A supervisor runs the server as a child process. It restarts the server if it exits or stops answering,
and records starts, stops and errors in logs/stage.log.
"""
import http.server
import logging
import logging.handlers
import os
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import urllib.request
import webbrowser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dashboard", "frontend", "dist")
PORT = 4180
URL = f"http://127.0.0.1:{PORT}/stage.html"
LOG = os.path.join(ROOT, "logs", "stage.log")
PORT_BUSY = 3
# Shared with the child, so the health check can't be answered by another copy of the stage
RUN_ID = os.environ.setdefault("ORBITFLOW_STAGE_ID", str(os.getpid()))
log = logging.getLogger("stage")


def setup_log():
    """Only the supervisor writes the file: two writers would break log rotation on Windows."""
    log.setLevel(logging.INFO)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
    handlers = [logging.StreamHandler()]
    try:
        os.makedirs(os.path.dirname(LOG), exist_ok=True)
        handlers.append(logging.handlers.RotatingFileHandler(LOG, maxBytes=500_000, backupCount=3, encoding="utf-8"))
    except OSError as e:
        print(f"Could not open {LOG} ({e}). Continuing without a log file.")
    for h in handlers:
        h.setFormatter(fmt)
        log.addHandler(h)


class Handler(http.server.SimpleHTTPRequestHandler):
    # Set explicitly: Windows can register .js as text/plain, which browsers refuse to run as a module
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".woff": "font/woff"}

    def __init__(self, *a, **k):
        super().__init__(*a, directory=DIST, **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Stage-Id", RUN_ID)
        super().end_headers()

    def log_message(self, *a):
        pass

    def log_error(self, fmt, *a):   # failed requests only; normal ones stay silent
        print(f"request failed: {self.path if hasattr(self, 'path') else '?'}: {fmt % a}", file=sys.stderr, flush=True)


class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = False   # on Windows, reuse would let two servers share the port
    daemon_threads = True

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], ConnectionError):   # a closed browser tab is not a fault
            traceback.print_exc()
            sys.stderr.flush()


def open_browser():
    bases = [os.environ.get(k) for k in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")]
    for rel in (r"Google\Chrome\Application\chrome.exe", r"Microsoft\Edge\Application\msedge.exe"):
        for b in filter(None, bases):
            exe = os.path.join(b, rel)
            if os.path.exists(exe):
                profile = os.path.join(tempfile.gettempdir(), "orbitflow-stage-profile")
                subprocess.Popen([exe, "--kiosk", f"--user-data-dir={profile}", "--no-first-run", "--no-default-browser-check", URL])
                return
    webbrowser.open(URL)


def serve():
    """Child process: the web server. It exits when the supervisor goes away (its stdin closes)."""
    def watch_parent():
        os.read(0, 1)
        os._exit(0)
    threading.Thread(target=watch_parent, daemon=True).start()
    try:
        srv = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        os._exit(PORT_BUSY)
    # os._exit: a normal exit can hang on Windows while the thread above is waiting on stdin
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        os._exit(0)
    except BaseException:
        traceback.print_exc()
        sys.stderr.flush()
    os._exit(1)


def healthy():
    try:
        # no proxy: a venue proxy setting must never capture this local check
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(URL, timeout=4) as r:
            return r.status == 200 and r.headers.get("X-Stage-Id") == RUN_ID
    except Exception:
        return False


def start_child():
    child = subprocess.Popen([sys.executable, "-u", os.path.abspath(__file__), "--serve"],
                             stdin=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")

    def copy_errors():
        for line in child.stderr:
            log.error("server: %s", line.rstrip())
    threading.Thread(target=copy_errors, daemon=True).start()
    log.info("server started (process %s)", child.pid)
    return child


def run_child(on_ready):
    """Run one server until it exits or stops answering. Returns its exit code, or None if it was hung."""
    child = start_child()
    misses, ready, next_check = 0, False, time.monotonic() + 0.5
    try:
        while child.poll() is None:
            time.sleep(0.25)
            if time.monotonic() < next_check:
                continue
            if healthy():
                if child.poll() is not None:
                    break   # something else answered: this server never got the port
                misses = 0
                if not ready:
                    ready = True
                    on_ready()
            else:
                misses += 1
                if misses >= 3:
                    log.error("server is not answering; restarting it")
                    return None
            next_check = time.monotonic() + (5 if ready else 1)
        return child.returncode
    finally:
        if child.poll() is None:
            child.kill()
        child.wait()


def main():
    if "--serve" in sys.argv:
        serve()
    if not os.path.exists(os.path.join(DIST, "stage.html")):
        sys.exit("The stage is not built. In dashboard/frontend, run: npx vite build")
    setup_log()
    print(f"OrbitFlow Stage: {URL}")
    print("Keep this window open. Alt+F4 closes the stage; Ctrl+C here stops the server.")
    print(f"Log: {LOG}")
    opened = False

    def on_ready():
        nonlocal opened
        log.info("server is answering")
        if not opened and "--no-browser" not in sys.argv:
            open_browser()
        opened = True

    try:
        while True:
            code = run_child(on_ready)
            if code == PORT_BUSY and not opened:
                log.error("port %s is already in use", PORT)
                sys.exit(f"Port {PORT} is already in use. Close the other OrbitFlow Stage window, then try again.")
            log.warning("server stopped (%s); restarting", "not answering" if code is None else f"exit code {code}")
            time.sleep(1)
    except KeyboardInterrupt:
        log.info("stopped with Ctrl+C")


if __name__ == "__main__":
    main()
