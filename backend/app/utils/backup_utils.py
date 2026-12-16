import os
import subprocess
from datetime import datetime, timedelta


BACKUP_DIR = "/backups"


def run_backup():
    """Run a pg_dump backup. Called on shift close and on scheduled timer."""
    db_host = os.environ.get("DB_HOST", "db")
    db_port = os.environ.get("DB_PORT", "5432")
    db_user = os.environ.get("POSTGRES_USER", "lassi_user")
    db_password = os.environ.get("POSTGRES_PASSWORD", "lassi_password")
    db_name = os.environ.get("POSTGRES_DB", "lassitown")

    os.environ["PGPASSWORD"] = db_password

    if not os.path.exists(BACKUP_DIR):
        os.makedirs(BACKUP_DIR)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_file = os.path.join(BACKUP_DIR, f"lassitown_backup_{timestamp}.sql")

    print(f"[{datetime.now()}] Starting backup to {backup_file}...")

    cmd = [
        "pg_dump",
        "-h", db_host,
        "-p", db_port,
        "-U", db_user,
        "-d", db_name,
        "-F", "c",  # custom format for pg_restore
        "-f", backup_file
    ]

    try:
        subprocess.run(cmd, check=True, timeout=120)
        size_kb = os.path.getsize(backup_file) / 1024
        print(f"[{datetime.now()}] Backup successful! ({size_kb:.1f} KB)")
        cleanup_old_backups()
        return {"status": "ok", "file": backup_file, "size_kb": round(size_kb, 1)}
    except subprocess.CalledProcessError as e:
        print(f"[{datetime.now()}] Backup failed: {e}")
        return {"status": "error", "detail": str(e)}
    except subprocess.TimeoutExpired:
        print(f"[{datetime.now()}] Backup timed out after 120s")
        return {"status": "error", "detail": "Backup timed out"}


def cleanup_old_backups(days_to_keep=30):
    """Delete backup files older than days_to_keep."""
    print(f"[{datetime.now()}] Cleaning up backups older than {days_to_keep} days...")
    cutoff_date = datetime.now() - timedelta(days=days_to_keep)

    if not os.path.exists(BACKUP_DIR):
        return

    for filename in os.listdir(BACKUP_DIR):
        if filename.startswith("lassitown_backup_") and filename.endswith(".sql"):
            filepath = os.path.join(BACKUP_DIR, filename)
            file_modified = datetime.fromtimestamp(os.path.getmtime(filepath))

            if file_modified < cutoff_date:
                os.remove(filepath)
                print(f"  Deleted old backup: {filename}")
