import os
import sys
import multiprocessing
import uvicorn

# Resolve application root directory (works both frozen and from source)
if getattr(sys, "frozen", False):
    APP_DIR = os.path.dirname(sys.executable)
else:
    APP_DIR = os.path.dirname(os.path.abspath(__file__))

if APP_DIR not in sys.path:
    sys.path.insert(0, APP_DIR)

# When running as the packaged executable, write logs to server.log so
# stdout/stderr never block on a Windows console buffer.
if getattr(sys, "frozen", False):
    try:
        log_path = os.path.join(APP_DIR, "server.log")
        log_file = open(log_path, "a", encoding="utf-8", buffering=1)
        sys.stdout = log_file
        sys.stderr = log_file
    except Exception:
        pass

from backend.app.main import app

if __name__ == "__main__":
    multiprocessing.freeze_support()
    print("=" * 55)
    print("          Lassi Town POS Native Server          ")
    print("=" * 55)
    print(">>> Running on http://127.0.0.1:8000")
    print(">>> Default Admin PIN: 1234")
    print("=" * 55)
    uvicorn.run(app, host="0.0.0.0", port=8000, log_level="info", use_colors=False)
