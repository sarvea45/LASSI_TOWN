import time
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import List, Optional

from ..auth import get_current_user, get_manager_user
from ..models import User
from ..utils.printer import (
    list_windows_printers,
    load_printer_config,
    save_printer_config,
    resolve_best_printer,
    clear_printer_queue,
    send_raw_to_windows_printer,
    send_gdi_to_windows_printer,
    build_kot_escpos,
    build_bill_escpos,
    build_test_escpos,
    build_kot_lines,
    build_bill_lines,
    build_test_lines,
)

router = APIRouter(prefix="/api/printer", tags=["printer"])


class PrinterConfigPayload(BaseModel):
    printer_name: Optional[str] = ""
    mode: Optional[str] = "AUTO"         # AUTO | DIRECT | BROWSER
    print_engine: Optional[str] = "GDI"  # GDI | RAW
    auto_cut: Optional[bool] = True
    force_gdi_cut: Optional[bool] = False
    open_drawer: Optional[bool] = False


class PrinterTestPayload(BaseModel):
    printer_name: Optional[str] = None
    print_engine: Optional[str] = None


class PrintItemPayload(BaseModel):
    name: str
    qty: int = 1
    price: float = 0.0
    special_notes: Optional[str] = ""


class PrintJobPayload(BaseModel):
    token_no: Optional[str] = "DIRECT"
    display_id: Optional[str] = None
    order_type: Optional[str] = "TAKEAWAY"
    table_number: Optional[str] = ""
    payment_method: Optional[str] = "CASH"
    is_nc: bool = False
    raw_subtotal: float = 0.0
    discount_amount: float = 0.0
    cgst: float = 0.0
    sgst: float = 0.0
    total: float = 0.0
    items: List[PrintItemPayload] = []
    include_bill: bool = False
    bill_items: Optional[List[PrintItemPayload]] = None


def _check_printer_warnings(target: str) -> Optional[str]:
    info = list_windows_printers()
    for p in info["printers"]:
        if p["name"] == target:
            return p.get("port_warning")
    return None


@router.get("/printers")
def get_printers(current_user: User = Depends(get_current_user)):
    win_info = list_windows_printers()
    config = load_printer_config()
    return {
        "printers": win_info["printers"],
        "default_printer": win_info["default_printer"],
        "config": config,
    }


@router.post("/config")
def update_printer_config(payload: PrinterConfigPayload, current_user: User = Depends(get_manager_user)):
    if payload.mode and payload.mode not in ("AUTO", "DIRECT", "BROWSER"):
        raise HTTPException(status_code=400, detail="Invalid printer mode. Use AUTO, DIRECT, or BROWSER.")
    if payload.print_engine and payload.print_engine not in ("GDI", "RAW"):
        raise HTTPException(status_code=400, detail="Invalid print engine. Use GDI or RAW.")
    updated = save_printer_config(payload.model_dump())
    return {"status": "ok", "config": updated}


@router.post("/clear-queue")
def purge_queue(payload: PrinterTestPayload, current_user: User = Depends(get_manager_user)):
    cfg = load_printer_config()
    target = payload.printer_name or cfg.get("resolved_printer") or resolve_best_printer()
    if not target:
        raise HTTPException(status_code=400, detail="No printer selected.")
    try:
        clear_printer_queue(target)
        return {"status": "ok", "printer": target}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/test")
def test_print(payload: PrinterTestPayload, current_user: User = Depends(get_manager_user)):
    cfg = load_printer_config()
    target = payload.printer_name or cfg.get("resolved_printer") or resolve_best_printer()
    engine = payload.print_engine or cfg.get("print_engine", "GDI")
    if not target:
        raise HTTPException(
            status_code=400,
            detail="No physical thermal printer found in Windows. Install the TVSE RP3200 Lite driver first.",
        )

    warning = _check_printer_warnings(target)
    try:
        if engine == "RAW":
            raw = build_test_escpos(target, auto_cut=cfg.get("auto_cut", True))
            send_raw_to_windows_printer(target, raw, doc_name="Lassi Town POS Test Print")
        else:
            lines = build_test_lines(target, "Windows Driver (GDI)")
            send_gdi_to_windows_printer(target, lines, doc_name="Lassi Town POS Test Print")
        return {"status": "ok", "printer": target, "engine": engine, "warning": warning}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Test print failed on '{target}': {e}")


@router.post("/kot")
def print_kot_direct(payload: PrintJobPayload, current_user: User = Depends(get_current_user)):
    cfg = load_printer_config()
    mode = cfg.get("mode", "AUTO")
    engine = cfg.get("print_engine", "GDI")
    target = cfg.get("resolved_printer")

    if mode == "BROWSER":
        return {"printed_directly": False, "fallback_browser": True, "reason": "Browser mode enabled"}
    if not target:
        if mode == "DIRECT":
            raise HTTPException(
                status_code=400,
                detail="No thermal printer detected. Install the TVSE RP3200 Lite driver or switch to Browser Print in Settings.",
            )
        return {"printed_directly": False, "fallback_browser": True, "reason": "No physical printer detected"}

    try:
        data = payload.model_dump()
        force_gdi_cut = bool(cfg.get("force_gdi_cut", False)) and bool(cfg.get("auto_cut", True))
        if engine == "RAW":
            raw = build_kot_escpos(data, auto_cut=cfg.get("auto_cut", True))
            send_raw_to_windows_printer(target, raw, doc_name=f"KOT {payload.token_no}")
            if payload.include_bill:
                time.sleep(0.25)
                bill_data = {**data, "items": data.get("bill_items") or data.get("items", [])}
                bill_raw = build_bill_escpos(
                    bill_data,
                    auto_cut=cfg.get("auto_cut", True),
                    open_drawer=cfg.get("open_drawer", False),
                )
                send_raw_to_windows_printer(target, bill_raw, doc_name=f"Bill {payload.display_id or payload.token_no}")
        else:
            lines = build_kot_lines(data)
            send_gdi_to_windows_printer(target, lines, doc_name=f"KOT {payload.token_no}")
            if force_gdi_cut:
                try:
                    send_raw_to_windows_printer(target, b"\x1bd\x03\x1dV\x42\x00", doc_name="KOT Cut")
                except Exception:
                    pass
            if payload.include_bill:
                time.sleep(0.25)
                bill_data = {**data, "items": data.get("bill_items") or data.get("items", [])}
                bill_lines = build_bill_lines(bill_data)
                send_gdi_to_windows_printer(target, bill_lines, doc_name=f"Bill {payload.display_id or payload.token_no}")
                if force_gdi_cut:
                    try:
                        send_raw_to_windows_printer(target, b"\x1bd\x03\x1dV\x42\x00", doc_name="Bill Cut")
                    except Exception:
                        pass
        return {"printed_directly": True, "fallback_browser": False, "printer": target, "engine": engine}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to print KOT on '{target}': {e}")


@router.post("/bill")
def print_bill_direct(payload: PrintJobPayload, current_user: User = Depends(get_current_user)):
    cfg = load_printer_config()
    mode = cfg.get("mode", "AUTO")
    engine = cfg.get("print_engine", "GDI")
    target = cfg.get("resolved_printer")

    if mode == "BROWSER":
        return {"printed_directly": False, "fallback_browser": True, "reason": "Browser mode enabled"}
    if not target:
        if mode == "DIRECT":
            raise HTTPException(
                status_code=400,
                detail="No thermal printer detected. Install the TVSE RP3200 Lite driver or switch to Browser Print in Settings.",
            )
        return {"printed_directly": False, "fallback_browser": True, "reason": "No physical printer detected"}

    try:
        data = payload.model_dump()
        if engine == "RAW":
            raw = build_bill_escpos(
                data,
                auto_cut=cfg.get("auto_cut", True),
                open_drawer=cfg.get("open_drawer", False),
            )
            send_raw_to_windows_printer(target, raw, doc_name=f"Bill {payload.display_id or payload.token_no}")
        else:
            lines = build_bill_lines(data)
            send_gdi_to_windows_printer(target, lines, doc_name=f"Bill {payload.display_id or payload.token_no}")
            if bool(cfg.get("force_gdi_cut", False)) and bool(cfg.get("auto_cut", True)):
                try:
                    send_raw_to_windows_printer(target, b"\x1bd\x03\x1dV\x42\x00", doc_name="Bill Cut")
                except Exception:
                    pass
            if cfg.get("open_drawer", False) and payload.payment_method == "CASH":
                try:
                    send_raw_to_windows_printer(target, b"\x1bp\x00\x19\xfa", doc_name="Cash Drawer Kick")
                except Exception:
                    pass
        return {"printed_directly": True, "fallback_browser": False, "printer": target, "engine": engine}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to print Bill on '{target}': {e}")
