import json
import logging
import os
import sys
from datetime import datetime
from escpos.printer import Dummy

logger = logging.getLogger(__name__)

VIRTUAL_PRINTER_KEYWORDS = (
    "microsoft print to pdf",
    "onenote",
    "microsoft xps",
    "fax",
    "adobe pdf",
    "foxit",
    "cutepdf",
    "nitro pdf",
    "bullzip",
)

THERMAL_PRIORITY_KEYWORDS = (
    "rp3200",
    "rp-3200",
    "tvse",
    "tvs",
    "pos-80",
    "pos80",
    "thermal",
    "receipt",
    "epson",
    "xprinter",
    "bixolon",
    "star",
)


def _get_app_dir() -> str:
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))


def get_printer_config_path() -> str:
    return os.path.join(_get_app_dir(), "printer_config.json")


def is_virtual_printer(name: str) -> bool:
    low = (name or "").lower()
    return any(k in low for k in VIRTUAL_PRINTER_KEYWORDS)


def is_recommended_thermal(name: str) -> bool:
    low = (name or "").lower()
    return any(k in low for k in THERMAL_PRIORITY_KEYWORDS)


def list_windows_printers() -> dict:
    """Enumerate all installed Windows printers with port, driver, offline status, and job count."""
    if sys.platform != "win32":
        return {"printers": [], "default_printer": None}

    import ctypes
    from ctypes import wintypes

    winspool = ctypes.WinDLL("winspool.drv", use_last_error=True)

    class PRINTER_INFO_2W(ctypes.Structure):
        _fields_ = [
            ("pServerName", wintypes.LPWSTR),
            ("pPrinterName", wintypes.LPWSTR),
            ("pShareName", wintypes.LPWSTR),
            ("pPortName", wintypes.LPWSTR),
            ("pDriverName", wintypes.LPWSTR),
            ("pComment", wintypes.LPWSTR),
            ("pLocation", wintypes.LPWSTR),
            ("pDevMode", ctypes.c_void_p),
            ("pSepFile", wintypes.LPWSTR),
            ("pPrintProcessor", wintypes.LPWSTR),
            ("pDatatype", wintypes.LPWSTR),
            ("pParameters", wintypes.LPWSTR),
            ("pSecurityDescriptor", ctypes.c_void_p),
            ("Attributes", wintypes.DWORD),
            ("Priority", wintypes.DWORD),
            ("DefaultPriority", wintypes.DWORD),
            ("StartTime", wintypes.DWORD),
            ("UntilTime", wintypes.DWORD),
            ("Status", wintypes.DWORD),
            ("cJobs", wintypes.DWORD),
            ("AveragePPM", wintypes.DWORD),
        ]

    PRINTER_ENUM_LOCAL = 0x00000002
    PRINTER_ENUM_CONNECTIONS = 0x00000004
    PRINTER_ATTRIBUTE_WORK_OFFLINE = 0x00000400
    flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS

    default_printer = None
    buf_len = wintypes.DWORD(0)
    winspool.GetDefaultPrinterW(None, ctypes.byref(buf_len))
    if buf_len.value > 0:
        def_buf = ctypes.create_unicode_buffer(buf_len.value)
        if winspool.GetDefaultPrinterW(def_buf, ctypes.byref(buf_len)):
            default_printer = def_buf.value

    needed = wintypes.DWORD(0)
    returned = wintypes.DWORD(0)
    winspool.EnumPrintersW(flags, None, 2, None, 0, ctypes.byref(needed), ctypes.byref(returned))
    printers = []
    if needed.value > 0:
        buf = ctypes.create_string_buffer(needed.value)
        ok = winspool.EnumPrintersW(flags, None, 2, buf, needed.value, ctypes.byref(needed), ctypes.byref(returned))
        if ok:
            arr = ctypes.cast(buf, ctypes.POINTER(PRINTER_INFO_2W))
            for i in range(returned.value):
                info = arr[i]
                name = info.pPrinterName
                if not name:
                    continue
                port = info.pPortName or ""
                is_offline = bool(info.Attributes & PRINTER_ATTRIBUTE_WORK_OFFLINE) or bool(info.Status & 0x00000080)
                is_paused = bool(info.Status & 0x00000001)
                port_warning = None
                if not is_virtual_printer(name):
                    if port.upper().startswith("LPT") or port.upper().startswith("COM1") or port.upper() in ("FILE:", "NUL:"):
                        port_warning = f"Port is {port} — if connected via USB, change Port to USB001/USB002 in Windows Printer Properties."
                    elif is_offline:
                        port_warning = "Printer is marked Offline in Windows. Check USB cable & power."
                    elif is_paused:
                        port_warning = "Printer is Paused in Windows."

                printers.append({
                    "name": name,
                    "port": port,
                    "driver": info.pDriverName or "",
                    "jobs": int(info.cJobs),
                    "is_offline": is_offline,
                    "is_paused": is_paused,
                    "port_warning": port_warning,
                    "is_default": (name == default_printer),
                    "is_virtual": is_virtual_printer(name),
                    "is_recommended": is_recommended_thermal(name) and not is_virtual_printer(name),
                })

    return {"printers": printers, "default_printer": default_printer}


def resolve_best_printer(configured_name: str = "") -> str | None:
    """Resolve the target physical/thermal Windows printer."""
    info = list_windows_printers()
    printers = info["printers"]
    names = [p["name"] for p in printers]

    if configured_name and configured_name in names:
        return configured_name

    for p in printers:
        if p["is_recommended"]:
            return p["name"]

    for p in printers:
        if p["is_default"] and not p["is_virtual"]:
            return p["name"]

    for p in printers:
        if not p["is_virtual"]:
            return p["name"]

    return None


def load_printer_config() -> dict:
    path = get_printer_config_path()
    default_cfg = {
        "printer_name": "",
        "mode": "AUTO",        # AUTO | DIRECT | BROWSER
        "print_engine": "GDI", # GDI (Windows driver graphics/text) | RAW (direct ESC/POS bytes)
        "auto_cut": True,
        "force_gdi_cut": False,
        "open_drawer": False,
    }
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
                default_cfg.update({k: data[k] for k in default_cfg if k in data})
        except Exception as e:
            logger.warning(f"Failed to read printer_config.json: {e}")

    resolved = resolve_best_printer(default_cfg.get("printer_name", ""))
    default_cfg["resolved_printer"] = resolved
    return default_cfg


def save_printer_config(cfg: dict) -> dict:
    current = load_printer_config()
    for key in ("printer_name", "mode", "print_engine", "auto_cut", "force_gdi_cut", "open_drawer"):
        if key in cfg and cfg[key] is not None:
            current[key] = cfg[key]
    to_save = {
        "printer_name": current["printer_name"],
        "mode": current["mode"],
        "print_engine": current["print_engine"],
        "auto_cut": bool(current["auto_cut"]),
        "force_gdi_cut": bool(current.get("force_gdi_cut", False)),
        "open_drawer": bool(current["open_drawer"]),
    }
    with open(get_printer_config_path(), "w", encoding="utf-8") as f:
        json.dump(to_save, f, indent=2)
    return load_printer_config()


def clear_printer_queue(printer_name: str):
    """Purge all stuck print jobs on a Windows printer."""
    if sys.platform != "win32":
        return
    import ctypes
    from ctypes import wintypes

    winspool = ctypes.WinDLL("winspool.drv", use_last_error=True)

    class PRINTER_DEFAULTSW(ctypes.Structure):
        _fields_ = [
            ("pDatatype", wintypes.LPWSTR),
            ("pDevMode", ctypes.c_void_p),
            ("DesiredAccess", wintypes.DWORD),
        ]

    PRINTER_ALL_ACCESS = 0x000F000C
    PRINTER_CONTROL_PURGE = 3
    winspool.OpenPrinterW.argtypes = [wintypes.LPWSTR, ctypes.POINTER(wintypes.HANDLE), ctypes.POINTER(PRINTER_DEFAULTSW)]
    winspool.OpenPrinterW.restype = wintypes.BOOL
    winspool.SetPrinterW.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
    winspool.SetPrinterW.restype = wintypes.BOOL
    winspool.ClosePrinter.argtypes = [wintypes.HANDLE]
    winspool.ClosePrinter.restype = wintypes.BOOL

    defaults = PRINTER_DEFAULTSW(None, None, PRINTER_ALL_ACCESS)
    h_printer = wintypes.HANDLE()
    if not winspool.OpenPrinterW(printer_name, ctypes.byref(h_printer), ctypes.byref(defaults)):
        # Retry with default access
        if not winspool.OpenPrinterW(printer_name, ctypes.byref(h_printer), None):
            err = ctypes.get_last_error()
            raise RuntimeError(f"Could not open printer '{printer_name}' (error {err}).")
    try:
        if not winspool.SetPrinterW(h_printer, 0, None, PRINTER_CONTROL_PURGE):
            err = ctypes.get_last_error()
            raise RuntimeError(f"Failed to purge print queue (error {err}).")
    finally:
        winspool.ClosePrinter(h_printer)


def send_raw_to_windows_printer(printer_name: str, raw_bytes: bytes, doc_name: str = "Lassi Town POS"):
    """Send raw ESC/POS bytes directly to a Windows printer via winspool.drv (no PDF dialog)."""
    if sys.platform != "win32":
        raise RuntimeError("Direct Windows spooler printing is only supported on Windows.")

    import ctypes
    from ctypes import wintypes

    winspool = ctypes.WinDLL("winspool.drv", use_last_error=True)

    class DOC_INFO_1W(ctypes.Structure):
        _fields_ = [
            ("pDocName", wintypes.LPWSTR),
            ("pOutputFile", wintypes.LPWSTR),
            ("pDatatype", wintypes.LPWSTR),
        ]

    winspool.OpenPrinterW.argtypes = [wintypes.LPWSTR, ctypes.POINTER(wintypes.HANDLE), ctypes.c_void_p]
    winspool.OpenPrinterW.restype = wintypes.BOOL
    winspool.StartDocPrinterW.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(DOC_INFO_1W)]
    winspool.StartDocPrinterW.restype = wintypes.DWORD
    winspool.StartPagePrinter.argtypes = [wintypes.HANDLE]
    winspool.StartPagePrinter.restype = wintypes.BOOL
    winspool.WritePrinter.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
    winspool.WritePrinter.restype = wintypes.BOOL
    winspool.EndPagePrinter.argtypes = [wintypes.HANDLE]
    winspool.EndPagePrinter.restype = wintypes.BOOL
    winspool.EndDocPrinter.argtypes = [wintypes.HANDLE]
    winspool.EndDocPrinter.restype = wintypes.BOOL
    winspool.ClosePrinter.argtypes = [wintypes.HANDLE]
    winspool.ClosePrinter.restype = wintypes.BOOL

    h_printer = wintypes.HANDLE()
    if not winspool.OpenPrinterW(printer_name, ctypes.byref(h_printer), None):
        err = ctypes.get_last_error()
        raise RuntimeError(f"Could not open printer '{printer_name}' (Windows error {err}).")

    try:
        doc_info = DOC_INFO_1W(doc_name, None, "RAW")
        job_id = winspool.StartDocPrinterW(h_printer, 1, ctypes.byref(doc_info))
        if job_id == 0:
            err = ctypes.get_last_error()
            raise RuntimeError(f"StartDocPrinterW failed for '{printer_name}' (Windows error {err}).")
        try:
            if not winspool.StartPagePrinter(h_printer):
                err = ctypes.get_last_error()
                raise RuntimeError(f"StartPagePrinter failed (Windows error {err}).")
            try:
                written = wintypes.DWORD(0)
                buf = ctypes.create_string_buffer(raw_bytes, len(raw_bytes))
                if not winspool.WritePrinter(h_printer, buf, len(raw_bytes), ctypes.byref(written)):
                    err = ctypes.get_last_error()
                    raise RuntimeError(f"WritePrinter failed (Windows error {err}).")
            finally:
                winspool.EndPagePrinter(h_printer)
        finally:
            winspool.EndDocPrinter(h_printer)
    finally:
        winspool.ClosePrinter(h_printer)


def send_gdi_to_windows_printer(printer_name: str, styled_lines: list, doc_name: str = "Lassi Town POS"):
    """
    Print formatted receipt lines directly through the Windows Printer Driver via GDI (gdi32.dll).
    Uses the exact same driver pipeline as Windows 'Print Test Page' — works with GDI-only
    drivers like TVSE RP3200 Lite without opening any browser/PDF dialog.
    styled_lines: list of tuples (text, bold: bool, align: 'left'|'center'|'right', size_pt: int)
    """
    if sys.platform != "win32":
        raise RuntimeError("Windows GDI printing is only supported on Windows.")

    import ctypes
    from ctypes import wintypes

    gdi32 = ctypes.WinDLL("gdi32.dll", use_last_error=True)

    class DOCINFOW(ctypes.Structure):
        _fields_ = [
            ("cbSize", ctypes.c_int),
            ("lpszDocName", wintypes.LPCWSTR),
            ("lpszOutput", wintypes.LPCWSTR),
            ("lpszDatatype", wintypes.LPCWSTR),
            ("fwType", wintypes.DWORD),
        ]

    class SIZE(ctypes.Structure):
        _fields_ = [("cx", wintypes.LONG), ("cy", wintypes.LONG)]

    gdi32.CreateDCW.argtypes = [wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.LPCWSTR, ctypes.c_void_p]
    gdi32.CreateDCW.restype = wintypes.HDC
    gdi32.DeleteDC.argtypes = [wintypes.HDC]
    gdi32.DeleteDC.restype = wintypes.BOOL
    gdi32.GetDeviceCaps.argtypes = [wintypes.HDC, ctypes.c_int]
    gdi32.GetDeviceCaps.restype = ctypes.c_int
    gdi32.StartDocW.argtypes = [wintypes.HDC, ctypes.POINTER(DOCINFOW)]
    gdi32.StartDocW.restype = ctypes.c_int
    gdi32.EndDoc.argtypes = [wintypes.HDC]
    gdi32.EndDoc.restype = ctypes.c_int
    gdi32.StartPage.argtypes = [wintypes.HDC]
    gdi32.StartPage.restype = ctypes.c_int
    gdi32.EndPage.argtypes = [wintypes.HDC]
    gdi32.EndPage.restype = ctypes.c_int
    gdi32.CreateFontW.argtypes = [
        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD,
        wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.LPCWSTR,
    ]
    gdi32.CreateFontW.restype = wintypes.HFONT
    gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
    gdi32.SelectObject.restype = wintypes.HGDIOBJ
    gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    gdi32.DeleteObject.restype = wintypes.BOOL
    gdi32.TextOutW.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int, wintypes.LPCWSTR, ctypes.c_int]
    gdi32.TextOutW.restype = wintypes.BOOL
    gdi32.GetTextExtentPoint32W.argtypes = [wintypes.HDC, wintypes.LPCWSTR, ctypes.c_int, ctypes.POINTER(SIZE)]
    gdi32.GetTextExtentPoint32W.restype = wintypes.BOOL

    hdc = gdi32.CreateDCW("WINSPOOL", printer_name, None, None)
    if not hdc:
        err = ctypes.get_last_error()
        raise RuntimeError(f"Could not create printer DC for '{printer_name}' (error {err}).")

    try:
        HORZRES = 8
        LOGPIXELSX = 88
        LOGPIXELSY = 90
        horz_res = max(300, gdi32.GetDeviceCaps(hdc, HORZRES))
        dpi_y = max(150, gdi32.GetDeviceCaps(hdc, LOGPIXELSY))
        margin_x = max(6, int(horz_res * 0.02))

        di = DOCINFOW(ctypes.sizeof(DOCINFOW), doc_name, None, None, 0)
        if gdi32.StartDocW(hdc, ctypes.byref(di)) <= 0:
            err = ctypes.get_last_error()
            raise RuntimeError(f"StartDocW failed for '{printer_name}' (error {err}).")

        try:
            if gdi32.StartPage(hdc) <= 0:
                raise RuntimeError("StartPage failed.")
            try:
                y = margin_x
                font_cache = {}
                for text, bold, align, pt in styled_lines:
                    px_height = -max(14, int(dpi_y * pt / 72.0))
                    weight = 700 if bold else 400
                    key = (px_height, weight)
                    if key not in font_cache:
                        # FIXED_PITCH | FF_MODERN = 0x31
                        font_cache[key] = gdi32.CreateFontW(
                            px_height, 0, 0, 0, weight,
                            0, 0, 0, 0, 0, 0, 0, 0x31, "Consolas"
                        )
                    hfont = font_cache[key]
                    old_font = gdi32.SelectObject(hdc, hfont)
                    line_str = text or " "
                    sz = SIZE()
                    gdi32.GetTextExtentPoint32W(hdc, line_str, len(line_str), ctypes.byref(sz))

                    if align == "center":
                        x = max(margin_x, (horz_res - sz.cx) // 2)
                    elif align == "right":
                        x = max(margin_x, horz_res - margin_x - sz.cx)
                    else:
                        x = margin_x

                    gdi32.TextOutW(hdc, x, y, line_str, len(line_str))
                    gdi32.SelectObject(hdc, old_font)
                    y += max(abs(px_height) + 6, sz.cy + 4)

                for hfont in font_cache.values():
                    gdi32.DeleteObject(hfont)
            finally:
                gdi32.EndPage(hdc)
        finally:
            gdi32.EndDoc(hdc)
    finally:
        gdi32.DeleteDC(hdc)


def _safe_ascii(text: str) -> str:
    return (text or "").replace("₹", "Rs.").encode("ascii", "replace").decode("ascii")


def build_kot_lines(payload: dict) -> list:
    now_str = datetime.now().strftime("%d/%m/%y %H:%M")
    token_no = payload.get("token_no") or "DIRECT"
    order_type = "Dine In" if payload.get("order_type") == "DINE_IN" else (payload.get("order_type") or "Takeaway")
    table_no = payload.get("table_number")

    lines = [
        (now_str, False, "center", 9),
        (f"KOT - {token_no}", True, "center", 13),
        (order_type, False, "center", 9),
    ]
    if payload.get("order_type") == "DINE_IN" and table_no:
        lines.append((f"Table No: {table_no}", True, "center", 10))
    lines.append(("-" * 40, False, "left", 8))
    lines.append((f"{'Item':<20} {'Note':<12} {'Qty':>5}", True, "left", 8))
    lines.append(("-" * 40, False, "left", 8))

    total_qty = 0
    for item in payload.get("items", []):
        name = (item.get("name") or "Item")[:19]
        note = (item.get("special_notes") or "-")[:11]
        qty = int(item.get("qty", 1))
        total_qty += qty
        lines.append((f"{name:<20} {note:<12} {qty:>5}", False, "left", 8))

    lines.append(("-" * 40, False, "left", 8))
    lines.append((f"Total Qty: {total_qty}", True, "right", 9))
    lines.append((" ", False, "left", 9))
    return lines


def build_bill_lines(payload: dict) -> list:
    now_str = datetime.now().strftime("%d/%m/%y %I:%M %p")
    token_no = payload.get("token_no") or "DIRECT"
    bill_no = payload.get("display_id") or "ESTIMATE"
    order_type = "Dine In" if payload.get("order_type") == "DINE_IN" else (payload.get("order_type") or "Takeaway")
    table_no = payload.get("table_number") or ""
    is_nc = bool(payload.get("is_nc", False))

    lines = [
        ("LASSI TOWN", True, "center", 18),
        ("D.no 10-57/1, Near SKBR College Rd,", False, "center", 10),
        ("Amalapuram, Edarapalle-533201.", False, "center", 10),
        ("G.S.T - 37CSKPN0627A1ZZ", True, "center", 10),
    ]
    if is_nc:
        lines.append(("*** NON-CHARGEABLE (NC) ***", True, "center", 11))
    elif not payload.get("display_id"):
        lines.append(("*** ESTIMATE ***", True, "center", 11))

    lines.extend([
        ("-" * 32, False, "left", 11),
        (f"Date: {now_str}", False, "left", 10),
        (f"{order_type}: {table_no}  Token: {token_no}", False, "left", 10),
        (f"Bill: {bill_no}  Cashier: Admin", False, "left", 10),
        ("-" * 32, False, "left", 11),
        (f"{'Item':<13} {'Qt':>2} {'Rate':>7} {'Amt':>7}", True, "left", 11),
        ("-" * 32, False, "left", 11),
    ])

    total_qty = 0
    for item in payload.get("items", []):
        name = (item.get("name") or "Item")[:13]
        qty = int(item.get("qty", 1))
        price = float(item.get("price", 0.0))
        amt = qty * price
        total_qty += qty
        lines.append((f"{name:<13} {qty:>2} {price:>7.2f} {amt:>7.2f}", True, "left", 11))

    raw_subtotal = float(payload.get("raw_subtotal", 0.0))
    discount = float(payload.get("discount_amount", 0.0))
    cgst = float(payload.get("cgst", 0.0))
    sgst = float(payload.get("sgst", 0.0))
    total = float(payload.get("total", 0.0))

    lines.append(("-" * 32, False, "left", 11))
    lines.append((f"Qty: {total_qty:<4}   SubTotal: {raw_subtotal:>9.2f}", True, "left", 11))
    if discount > 0:
        lines.append((f"{'Discount:':<21} -{discount:>9.2f}", False, "left", 11))
    lines.append((f"{'CGST (2.5%):':<22} {cgst:>9.2f}", False, "left", 11))
    lines.append((f"{'SGST (2.5%):':<22} {sgst:>9.2f}", False, "left", 11))
    lines.append(("-" * 32, False, "left", 11))
    lines.append((f"Grand Total: Rs.{total:.2f}", True, "right", 14))
    lines.append(("-" * 32, False, "left", 11))
    lines.append((f"{'NOT PAID' if not payload.get('display_id') else 'Thank you! Visit again..!'}", True, "center", 11))
    lines.append((" ", False, "left", 10))
    return lines


def build_test_lines(printer_name: str, engine_name: str) -> list:
    return [
        ("LASSI TOWN POS", True, "center", 14),
        ("Thermal Printer Test Print", False, "center", 9),
        ("-" * 40, False, "left", 8),
        (f"Printer: {printer_name}", False, "left", 8),
        (f"Engine:  {engine_name}", False, "left", 8),
        (f"Time:    {datetime.now().strftime('%d/%m/%Y %H:%M:%S')}", False, "left", 8),
        ("Status:  Connected & Ready!", True, "left", 9),
        ("-" * 40, False, "left", 8),
        (" ", False, "left", 9),
    ]


def build_kot_escpos(payload: dict, auto_cut: bool = True) -> bytes:
    """Format 80mm KOT slip into ESC/POS bytes."""
    p = Dummy()
    p._raw(b"\x1b@")  # Initialize printer
    now_str = datetime.now().strftime("%d/%m/%y %H:%M")
    token_no = payload.get("token_no") or "DIRECT"
    order_type = "Dine In" if payload.get("order_type") == "DINE_IN" else (payload.get("order_type") or "Takeaway")
    table_no = payload.get("table_number")

    p.set(align="center", bold=False, custom_size=False, width=1, height=1)
    p.text(f"{now_str}\n")
    p.set(align="center", bold=True, custom_size=True, width=2, height=2)
    p.text(f"KOT - {_safe_ascii(token_no)}\n")
    p.set(align="center", bold=False, custom_size=False, width=1, height=1)
    p.text(f"{_safe_ascii(order_type)}\n")
    if payload.get("order_type") == "DINE_IN" and table_no:
        p.set(align="center", bold=True)
        p.text(f"Table No: {_safe_ascii(str(table_no))}\n")
        p.set(align="center", bold=False)

    p.set(align="left", bold=False)
    p.text("-" * 42 + "\n")
    p.set(align="left", bold=True)
    p.text(f"{'Item':<22} {'Note':<13} {'Qty':>5}\n")
    p.set(align="left", bold=False)
    p.text("-" * 42 + "\n")

    total_qty = 0
    for item in payload.get("items", []):
        name = _safe_ascii(item.get("name") or "Item")[:21]
        note = _safe_ascii(item.get("special_notes") or "-")[:12]
        qty = int(item.get("qty", 1))
        total_qty += qty
        p.text(f"{name:<22} {note:<13} {qty:>5}\n")

    p.text("-" * 42 + "\n")
    p.set(align="right", bold=True)
    p.text(f"Total Qty: {total_qty}\n\n\n\n")
    p.set(align="left", bold=False)
    if auto_cut:
        p._raw(b"\x1bd\x04\x1dV\x42\x00")
    return p.output


def build_bill_escpos(payload: dict, auto_cut: bool = True, open_drawer: bool = False) -> bytes:
    """Format 80mm Customer Bill into ESC/POS bytes with large customer-friendly text."""
    p = Dummy()
    p._raw(b"\x1b@")  # Initialize printer
    now_str = datetime.now().strftime("%d/%m/%y %I:%M %p")
    token_no = payload.get("token_no") or "DIRECT"
    bill_no = payload.get("display_id") or "ESTIMATE"
    order_type = "Dine In" if payload.get("order_type") == "DINE_IN" else (payload.get("order_type") or "Takeaway")
    table_no = payload.get("table_number") or ""
    is_nc = bool(payload.get("is_nc", False))

    p.set(align="center", bold=True, custom_size=True, width=2, height=2)
    p.text("LASSI TOWN\n")
    p.set(align="center", bold=False, custom_size=False, width=1, height=1)
    p.text("D.no 10-57/1, Near SKBR College Road,\n")
    p.text("Amalapuram, Edarapalle-533201.\n")
    p.set(align="center", bold=True, custom_size=True, width=1, height=2)
    p.text("G.S.T - 37CSKPN0627A1ZZ\n")
    if is_nc:
        p.text("*** NON-CHARGEABLE (NC) ***\n")
    elif not payload.get("display_id"):
        p.text("*** ESTIMATE ***\n")

    p.set(align="left", bold=False, custom_size=False, width=1, height=1)
    p.text("-" * 42 + "\n")
    p.set(align="left", bold=True, custom_size=True, width=1, height=2)
    p.text(f"Date: {now_str}\n")
    p.text(f"{_safe_ascii(order_type)}: {_safe_ascii(str(table_no))}  Token: {_safe_ascii(token_no)}\n")
    p.text(f"Bill: {_safe_ascii(bill_no)}  Cashier: Admin\n")
    p.set(align="left", bold=False, custom_size=False, width=1, height=1)
    p.text("-" * 42 + "\n")
    p.set(align="left", bold=True, custom_size=True, width=1, height=2)
    p.text(f"{'Item':<20} {'Qty':>4} {'Rate':>7} {'Amt':>8}\n")
    p.set(align="left", bold=False, custom_size=False, width=1, height=1)
    p.text("-" * 42 + "\n")

    total_qty = 0
    p.set(align="left", bold=True, custom_size=True, width=1, height=2)
    for item in payload.get("items", []):
        name = _safe_ascii(item.get("name") or "Item")[:19]
        qty = int(item.get("qty", 1))
        price = float(item.get("price", 0.0))
        amt = qty * price
        total_qty += qty
        p.text(f"{name:<20} {qty:>4} {price:>7.2f} {amt:>8.2f}\n")

    raw_subtotal = float(payload.get("raw_subtotal", 0.0))
    discount = float(payload.get("discount_amount", 0.0))
    cgst = float(payload.get("cgst", 0.0))
    sgst = float(payload.get("sgst", 0.0))
    total = float(payload.get("total", 0.0))

    p.set(align="left", bold=False, custom_size=False, width=1, height=1)
    p.text("-" * 42 + "\n")
    p.set(align="left", bold=True, custom_size=True, width=1, height=2)
    p.text(f"Total Qty: {total_qty:<10} Sub Total: {raw_subtotal:>9.2f}\n")
    if discount > 0:
        p.text(f"{'Discount:':<29} -{discount:>11.2f}\n")
    p.set(align="left", bold=False, custom_size=True, width=1, height=2)
    p.text(f"{'CGST (2.5%):':<30} {cgst:>11.2f}\n")
    p.text(f"{'SGST (2.5%):':<30} {sgst:>11.2f}\n")
    p.set(align="left", bold=False, custom_size=False, width=1, height=1)
    p.text("-" * 42 + "\n")
    p.set(align="right", bold=True, custom_size=True, width=2, height=2)
    p.text(f"TOTAL: Rs.{total:.2f}\n")
    p.set(align="center", bold=False, custom_size=False, width=1, height=1)
    p.text("-" * 42 + "\n")
    p.set(align="center", bold=True, custom_size=True, width=1, height=2)
    p.text(f"{'NOT PAID' if not payload.get('display_id') else 'Thank you! Visit again..!'}\n\n\n\n")

    if auto_cut:
        p._raw(b"\x1bd\x04\x1dV\x42\x00")
    if open_drawer and payload.get("payment_method", "CASH") == "CASH":
        p._raw(b"\x1bp\x00\x19\xfa")
    return p.output


def build_test_escpos(printer_name: str, auto_cut: bool = True) -> bytes:
    p = Dummy()
    p._raw(b"\x1b@")
    p.set(align="center", bold=True, custom_size=True, width=2, height=2)
    p.text("LASSI TOWN POS\n")
    p.set(align="center", bold=False, custom_size=False, width=1, height=1)
    p.text("Direct Thermal Printer Test\n")
    p.text("-" * 42 + "\n")
    p.set(align="left", bold=False)
    p.text(f"Printer: {_safe_ascii(printer_name)}\n")
    p.text(f"Time:    {datetime.now().strftime('%d/%m/%Y %H:%M:%S')}\n")
    p.text("Status:  Connected & Printing Directly!\n")
    p.text("-" * 42 + "\n\n\n\n")
    if auto_cut:
        p._raw(b"\x1bd\x04\x1dV\x42\x00")
    return p.output


def print_receipt_job(order_data: dict):
    """Background print hook for settled orders when direct thermal printing is desired."""
    try:
        cfg = load_printer_config()
        target = cfg.get("resolved_printer")
        if cfg.get("mode") == "BROWSER" or not target:
            logger.info(f"Order {order_data.get('display_id')} saved (no direct printer configured).")
            return
        logger.info(f"Order {order_data.get('display_id')} processed with printer {target}.")
    except Exception as e:
        logger.error(f"Error during printing job: {e}")
