from datetime import date, datetime, timedelta
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user, get_manager_user
from ..database import get_db
from ..models import CashLedger, TransactionTypeEnum, User
from .order_router import local_naive_to_utc_naive, to_utc_iso

router = APIRouter(prefix="/api/ledger", tags=["ledger"])


class LedgerEntry(BaseModel):
    amount: float
    transaction_type: str  # 'FLOAT' or 'PAYOUT'
    notes: str


@router.get("")
def get_ledger_entries(
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetch petty cash (FLOAT / PAYOUT) entries and drawer cash summary for a date range."""
    if not start_date:
        start_date = date.today().isoformat()
    if not end_date:
        end_date = start_date

    start_dt = local_naive_to_utc_naive(datetime.strptime(start_date, "%Y-%m-%d"))
    end_dt = local_naive_to_utc_naive(datetime.strptime(end_date, "%Y-%m-%d") + timedelta(days=1))

    rows = (
        db.query(CashLedger, User.name.label("staff_name"))
        .outerjoin(User, CashLedger.user_id == User.id)
        .filter(CashLedger.timestamp >= start_dt, CashLedger.timestamp < end_dt)
        .order_by(CashLedger.timestamp.desc())
        .all()
    )

    total_float = 0.0
    total_payout = 0.0
    total_cash_sales = 0.0
    entries = []

    for entry, staff_name in rows:
        amt = float(entry.amount or 0)
        if entry.transaction_type == TransactionTypeEnum.FLOAT:
            total_float += amt
        elif entry.transaction_type == TransactionTypeEnum.PAYOUT:
            total_payout += amt
        elif entry.transaction_type == TransactionTypeEnum.SALE:
            total_cash_sales += amt

        if entry.transaction_type in (TransactionTypeEnum.FLOAT, TransactionTypeEnum.PAYOUT):
            entries.append({
                "id": str(entry.id),
                "transaction_type": entry.transaction_type,
                "amount": amt,
                "category": entry.category,
                "notes": entry.notes or "",
                "staff_name": staff_name or "Staff",
                "timestamp": to_utc_iso(entry.timestamp),
            })

    return {
        "total_float": round(total_float, 2),
        "total_payout": round(total_payout, 2),
        "total_cash_sales": round(total_cash_sales, 2),
        "net_petty_cash": round(total_float - total_payout, 2),
        "expected_drawer_cash": round(total_float + total_cash_sales - total_payout, 2),
        "entries": entries,
    }


@router.post("")
def add_ledger_entry(entry: LedgerEntry, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    t_type = TransactionTypeEnum.FLOAT if entry.transaction_type == 'FLOAT' else TransactionTypeEnum.PAYOUT
    db_entry = CashLedger(
        user_id=current_user.id,
        transaction_type=t_type,
        amount=entry.amount,
        category="Manual Entry",
        notes=entry.notes
    )
    db.add(db_entry)
    db.commit()
    db.refresh(db_entry)
    return {
        "status": "success",
        "entry": {
            "id": str(db_entry.id),
            "transaction_type": db_entry.transaction_type,
            "amount": float(db_entry.amount or 0),
            "category": db_entry.category,
            "notes": db_entry.notes or "",
            "staff_name": current_user.name,
            "timestamp": to_utc_iso(db_entry.timestamp),
        },
    }


@router.delete("/{entry_id}")
def delete_ledger_entry(
    entry_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_manager_user),
):
    db_entry = db.query(CashLedger).filter(CashLedger.id == entry_id).first()
    if not db_entry:
        raise HTTPException(status_code=404, detail="Ledger entry not found")
    if db_entry.transaction_type == TransactionTypeEnum.SALE:
        raise HTTPException(status_code=400, detail="Cannot delete order sale ledger entry")
    db.delete(db_entry)
    db.commit()
    return {"detail": "Ledger entry deleted"}
