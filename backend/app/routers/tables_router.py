from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List, Optional
from uuid import UUID

from ..database import get_db
from ..models import RestaurantTable, Order
from ..schemas import TableGenerateRequest, TableCreate, TableResponse

router = APIRouter(tags=["tables"])

@router.post("/generate", response_model=List[TableResponse])
def generate_tables(data: TableGenerateRequest, db: Session = Depends(get_db)):
    if data.count < 1 or data.count > 100:
        raise HTTPException(status_code=400, detail="Count must be between 1 and 100")
        
    # Only mark occupied if explicitly specified by frontend active session or table status
    occupied_numbers = set()
    if data.occupied_numbers:
        occupied_numbers.update(data.occupied_numbers)
        
    existing_tables = db.query(RestaurantTable).all()
    
    # Safely delete only unoccupied tables
    for t in existing_tables:
        is_occupied = t.is_occupied or (t.table_number in occupied_numbers)
        if not is_occupied:
            db.delete(t)
    db.flush()
    
    # Query remaining kept tables
    kept_tables = db.query(RestaurantTable).all()
    kept_numbers = {t.table_number for t in kept_tables}
    
    # Generate sequential tables up to count
    for i in range(1, data.count + 1):
        if i not in kept_numbers:
            new_table = RestaurantTable(
                table_number=i,
                name=f"Table {i}",
                is_occupied=(i in occupied_numbers),
                is_active=True
            )
            db.add(new_table)
            
    db.commit()
    
    all_tables = db.query(RestaurantTable).order_by(RestaurantTable.table_number).all()
    return all_tables

@router.get("", response_model=List[TableResponse])
def get_tables(db: Session = Depends(get_db)):
    tables = db.query(RestaurantTable).order_by(RestaurantTable.table_number).all()
    if not tables:
        # Seed default tables 1..10 if database is empty
        for i in range(1, 11):
            db.add(RestaurantTable(
                table_number=i,
                name=f"Table {i}",
                is_occupied=False,
                is_active=True
            ))
        db.commit()
        tables = db.query(RestaurantTable).order_by(RestaurantTable.table_number).all()
    return tables

@router.post("", response_model=TableResponse)
def create_table(data: TableCreate, db: Session = Depends(get_db)):
    clean_name = data.name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Table name cannot be empty")
        
    existing = db.query(RestaurantTable).filter(RestaurantTable.name == clean_name).first()
    if existing:
        return existing
        
    max_num = db.query(func.max(RestaurantTable.table_number)).scalar() or 0
    new_table = RestaurantTable(
        table_number=max_num + 1,
        name=clean_name,
        is_occupied=False,
        is_active=True
    )
    db.add(new_table)
    db.commit()
    db.refresh(new_table)
    return new_table

@router.delete("/{table_id}")
def delete_table(table_id: str, db: Session = Depends(get_db)):
    t = None
    try:
        t = db.query(RestaurantTable).filter(RestaurantTable.id == UUID(table_id)).first()
    except Exception:
        pass
        
    if not t:
        t = db.query(RestaurantTable).filter(
            (RestaurantTable.name == table_id) |
            (RestaurantTable.name == f"Table {table_id}") |
            (RestaurantTable.table_number == int(table_id) if table_id.isdigit() else False)
        ).first()
        
    if not t:
        return {"detail": "Table not found or already deleted"}
        
    if t.is_occupied:
        raise HTTPException(status_code=400, detail="Cannot delete table with active orders")
        
    # Check if there are unsettled orders for this table
    unsettled = db.query(Order).filter(
        Order.table_number == t.table_number,
        Order.is_locked == False
    ).first()
    if unsettled:
        raise HTTPException(status_code=400, detail="Cannot delete table with active unsettled orders")
        
    db.delete(t)
    db.commit()
    return {"detail": "Table deleted successfully"}

@router.put("/{table_id}/status", response_model=TableResponse)
def update_table_status(table_id: str, is_occupied: bool, db: Session = Depends(get_db)):
    t = None
    try:
        t = db.query(RestaurantTable).filter(RestaurantTable.id == UUID(table_id)).first()
    except Exception:
        pass
    if not t:
        t = db.query(RestaurantTable).filter(
            (RestaurantTable.name == table_id) |
            (RestaurantTable.name == f"Table {table_id}") |
            (RestaurantTable.table_number == int(table_id) if table_id.isdigit() else False)
        ).first()
    if not t:
        raise HTTPException(status_code=404, detail="Table not found")
    t.is_occupied = is_occupied
    db.commit()
    db.refresh(t)
    return t
