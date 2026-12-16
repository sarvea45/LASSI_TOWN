"""
Standalone backup service — runs in the lassitown_backup Docker container.
Scheduled backup at 4:00 AM daily + runs once on container startup.
Also serves as a fallback if the shift-close backup didn't run.
"""
import time
import schedule
from app.utils.backup_utils import run_backup


# Schedule the backup for 4:00 AM every day
schedule.every().day.at("04:00").do(run_backup)

if __name__ == "__main__":
    print("Backup service started. Running every day at 04:00 AM.")
    print("Backups also run automatically when a shift is closed via the POS.")
    # Run once on startup to ensure it works
    run_backup()

    while True:
        schedule.run_pending()
        time.sleep(60)
