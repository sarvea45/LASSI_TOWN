import asyncio
import json
import threading
from datetime import datetime
from decimal import Decimal
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Product, ProductVariant, AuditLog, User
from ..schemas import ProductCreate, ProductResponse, ProductBase
from ..auth import get_manager_user, get_current_user

router = APIRouter(prefix="/api/menu", tags=["menu"])

_subscribers_lock = threading.Lock()
_menu_subscribers = set()
_menu_version = 1


def broadcast_menu_event(event: dict):
    """Push a real-time menu change event to all active SSE subscribers."""
    global _menu_version
    with _subscribers_lock:
        _menu_version += 1
        payload = {**event, "version": _menu_version}
        subscribers = list(_menu_subscribers)

    for loop, queue in subscribers:
        try:
            loop.call_soon_threadsafe(queue.put_nowait, payload)
        except Exception:
            pass

class AlchemyEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, UUID):
            return str(obj)
        if isinstance(obj, Decimal):
            return float(obj)
        if isinstance(obj, datetime):
            return obj.isoformat()
        return super().default(obj)

def model_to_dict(model):
    d = {c.name: getattr(model, c.name) for c in model.__table__.columns}
    return json.loads(json.dumps(d, cls=AlchemyEncoder))

def create_audit_log(db: Session, user_id: UUID, action: str, table_name: str, record_id: UUID, old_data: dict, new_data: dict = None):
    audit = AuditLog(
        user_id=user_id,
        action=action,
        table_name=table_name,
        record_id=record_id,
        old_data=old_data,
        new_data=new_data
    )
    db.add(audit)

@router.get("/version")
def get_menu_version():
    return {"version": _menu_version}


@router.get("/events")
async def menu_events(request: Request):
    """Server-Sent Events stream for real-time item availability and menu updates."""
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    entry = (loop, queue)
    with _subscribers_lock:
        _menu_subscribers.add(entry)
        initial_version = _menu_version

    async def event_stream():
        try:
            yield f"data: {json.dumps({'type': 'connected', 'version': initial_version})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield f"data: {json.dumps(event)}\n\n"
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            with _subscribers_lock:
                _menu_subscribers.discard(entry)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/products", response_model=List[ProductResponse])
def get_products(db: Session = Depends(get_db)):
    return db.query(Product).all()

@router.post("/products", response_model=ProductResponse)
def create_product(product: ProductCreate, db: Session = Depends(get_db), current_user: User = Depends(get_manager_user)):
    db_product = Product(category=product.category, name=product.name, is_active=product.is_active)
    db.add(db_product)
    db.flush()
    for variant in product.variants:
        db_variant = ProductVariant(product_id=db_product.id, variant_name=variant.variant_name, base_price=variant.base_price)
        db.add(db_variant)
    db.commit()
    db.refresh(db_product)
    broadcast_menu_event({"type": "menu_updated", "product_id": str(db_product.id)})
    return db_product

@router.put("/products/{product_id}", response_model=ProductResponse)
def update_product(product_id: UUID, product_update: ProductBase, db: Session = Depends(get_db), current_user: User = Depends(get_manager_user)):
    db_product = db.query(Product).filter(Product.id == product_id).first()
    if not db_product:
        raise HTTPException(status_code=404, detail="Product not found")
        
    old_data = model_to_dict(db_product)
    
    db_product.category = product_update.category
    db_product.name = product_update.name
    db_product.is_active = product_update.is_active
    db.flush()
    
    new_data = model_to_dict(db_product)
    
    create_audit_log(db, current_user.id, "UPDATE", "Products", product_id, old_data, new_data)
    db.commit()
    db.refresh(db_product)
    broadcast_menu_event({"type": "menu_updated", "product_id": str(db_product.id)})
    return db_product


class ProductAvailabilityUpdate(BaseModel):
    is_active: Optional[bool] = None


@router.patch("/products/{product_id}/availability", response_model=ProductResponse)
def toggle_product_availability(
    product_id: UUID,
    payload: Optional[ProductAvailabilityUpdate] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Quick ON/OFF toggle for item availability, broadcast in real time."""
    db_product = db.query(Product).filter(Product.id == product_id).first()
    if not db_product:
        raise HTTPException(status_code=404, detail="Product not found")

    old_data = model_to_dict(db_product)
    next_active = (not db_product.is_active) if (payload is None or payload.is_active is None) else payload.is_active

    if db_product.is_active != next_active:
        db_product.is_active = next_active
        db.flush()
        new_data = model_to_dict(db_product)
        create_audit_log(db, current_user.id, "AVAILABILITY", "Products", product_id, old_data, new_data)
        db.commit()
        db.refresh(db_product)
        broadcast_menu_event({
            "type": "availability_changed",
            "product_id": str(db_product.id),
            "name": db_product.name,
            "is_active": bool(db_product.is_active),
        })

    return db_product


class VariantUpdate(BaseModel):
    base_price: Decimal
    
@router.put("/variants/{variant_id}")
def update_variant(variant_id: UUID, variant_update: VariantUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_manager_user)):
    db_var = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first()
    if not db_var:
        raise HTTPException(status_code=404, detail="Variant not found")
        
    old_data = model_to_dict(db_var)
    db_var.base_price = variant_update.base_price
    db.flush()
    new_data = model_to_dict(db_var)
    
    create_audit_log(db, current_user.id, "UPDATE", "ProductVariants", variant_id, old_data, new_data)
    db.commit()
    broadcast_menu_event({"type": "menu_updated", "product_id": str(db_var.product_id)})
    return {"detail": "Variant updated"}

@router.delete("/products/{product_id}")
def delete_product(product_id: UUID, db: Session = Depends(get_db), current_user: User = Depends(get_manager_user)):
    db_product = db.query(Product).filter(Product.id == product_id).first()
    if not db_product:
        raise HTTPException(status_code=404, detail="Product not found")
        
    old_data = model_to_dict(db_product)
    
    # Delete variants first
    db.query(ProductVariant).filter(ProductVariant.product_id == product_id).delete()
    
    create_audit_log(db, current_user.id, "DELETE", "Products", product_id, old_data, None)
    db.delete(db_product)
    db.commit()
    broadcast_menu_event({"type": "menu_updated", "product_id": str(product_id)})
    return {"detail": "Product deleted"}


class CategoryRename(BaseModel):
    old_name: str
    new_name: str

@router.put("/categories/rename")
def rename_category(payload: CategoryRename, db: Session = Depends(get_db), current_user: User = Depends(get_manager_user)):
    products = db.query(Product).filter(Product.category == payload.old_name).all()
    for p in products:
        p.category = payload.new_name
    db.commit()
    broadcast_menu_event({"type": "menu_updated"})
    return {"detail": "Renamed"}

@router.delete("/categories/{category_name}")
def delete_category(category_name: str, db: Session = Depends(get_db), current_user: User = Depends(get_manager_user)):
    products = db.query(Product).filter(Product.category == category_name).all()
    if len(products) > 0:
        raise HTTPException(status_code=400, detail="Cannot delete category because it contains items.")
    return {"detail": "Category deleted"}
