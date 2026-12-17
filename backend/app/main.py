import os
import sys
import uuid
import time
from decimal import Decimal
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from sqlalchemy import text
from .routers import auth_router, menu_router, shift_router, order_router, reports_router, users_router, ledger_router, tables_router, printer_router, notes_router
from .database import engine, Base, SessionLocal
from .models import User, RoleEnum, Product, ProductVariant, RestaurantTable, Note
from .auth import get_password_hash
from .seed import auto_seed_database

app = FastAPI(title="Lassi Town POS API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# API Routers
app.include_router(auth_router.router)
app.include_router(menu_router.router)
app.include_router(shift_router.router)
app.include_router(order_router.router)
app.include_router(reports_router.router)
app.include_router(users_router.router)
app.include_router(ledger_router.router)
app.include_router(tables_router.router, prefix="/api/tables")
app.include_router(tables_router.router, prefix="/tables")
app.include_router(printer_router.router)
app.include_router(notes_router.router)

def wait_for_db(max_retries=30, delay=1):
    """Wait for database to be reachable before bootstrapping."""
    for attempt in range(1, max_retries + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
                print(f">>> [DATABASE] Database connected successfully on attempt {attempt}.")
                return True
        except Exception as e:
            print(f">>> [DATABASE] Waiting for database (attempt {attempt}/{max_retries})...")
            time.sleep(delay)
    print(">>> [DATABASE] Warning: Could not connect to database within timeout.")
    return False

@app.on_event("startup")
def on_startup():
    db_ready = wait_for_db(max_retries=15, delay=1)
    if db_ready:
        auto_seed_database()

# Frontend Static Files & SPA Routing for Standalone Execution
potential_dist_dirs = [
    os.path.join(getattr(sys, "_MEIPASS", ""), "frontend", "dist"),
    os.path.join(os.path.dirname(sys.executable), "_internal", "frontend", "dist"),
    os.path.join(os.path.dirname(sys.executable), "frontend", "dist"),
    os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "frontend", "dist"),
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend", "dist"),
    os.path.join(os.getcwd(), "frontend", "dist"),
    os.path.join(os.getcwd(), "dist"),
]
dist_dir = next((d for d in potential_dist_dirs if os.path.exists(d)), None)

if dist_dir:
    print(f">>> [FRONTEND] Serving static frontend build from: {dist_dir}")
    assets_dir = os.path.join(dist_dir, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("tables/"):
            raise HTTPException(status_code=404, detail="API route not found")
        file_path = os.path.join(dist_dir, full_path)
        if full_path and os.path.isfile(file_path):
            return FileResponse(file_path)
        index_file = os.path.join(dist_dir, "index.html")
        if os.path.exists(index_file):
            return FileResponse(index_file)
        return {"status": "ok", "message": "Lassi Town POS"}
else:
    @app.get("/")
    def read_root():
        return {"status": "ok", "message": "Welcome to Lassi Town POS API"}
