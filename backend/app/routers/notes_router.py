from datetime import datetime
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Note, User
from .order_router import to_utc_iso

router = APIRouter(prefix="/api/notes", tags=["notes"])

VALID_CATEGORIES = {"BOOKING", "TASK", "INSTRUCTION", "GENERAL"}


class NotePayload(BaseModel):
    title: str
    content: Optional[str] = ""
    category: Optional[str] = "GENERAL"
    due_label: Optional[str] = ""
    is_pinned: Optional[bool] = False
    is_done: Optional[bool] = False


class NotePatchPayload(BaseModel):
    is_pinned: Optional[bool] = None
    is_done: Optional[bool] = None


def serialize_note(note: Note) -> dict:
    return {
        "id": str(note.id),
        "title": note.title,
        "content": note.content or "",
        "category": note.category or "GENERAL",
        "due_label": note.due_label or "",
        "is_pinned": bool(note.is_pinned),
        "is_done": bool(note.is_done),
        "created_by": note.created_by or "Staff",
        "created_at": to_utc_iso(note.created_at),
        "updated_at": to_utc_iso(note.updated_at),
    }


@router.get("")
def list_notes(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    notes = (
        db.query(Note)
        .order_by(Note.is_done.asc(), Note.is_pinned.desc(), Note.updated_at.desc())
        .all()
    )
    return [serialize_note(n) for n in notes]


@router.post("")
def create_note(payload: NotePayload, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    clean_title = payload.title.strip()
    if not clean_title:
        raise HTTPException(status_code=400, detail="Note title is required")

    cat = (payload.category or "GENERAL").upper()
    if cat not in VALID_CATEGORIES:
        cat = "GENERAL"

    now = datetime.utcnow()
    note = Note(
        title=clean_title,
        content=(payload.content or "").strip(),
        category=cat,
        due_label=(payload.due_label or "").strip(),
        is_pinned=bool(payload.is_pinned),
        is_done=bool(payload.is_done),
        created_by=current_user.name,
        created_at=now,
        updated_at=now,
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return serialize_note(note)


@router.put("/{note_id}")
def update_note(
    note_id: UUID,
    payload: NotePayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    clean_title = payload.title.strip()
    if not clean_title:
        raise HTTPException(status_code=400, detail="Note title is required")

    cat = (payload.category or note.category or "GENERAL").upper()
    if cat not in VALID_CATEGORIES:
        cat = "GENERAL"

    note.title = clean_title
    note.content = (payload.content or "").strip()
    note.category = cat
    note.due_label = (payload.due_label or "").strip()
    if payload.is_pinned is not None:
        note.is_pinned = payload.is_pinned
    if payload.is_done is not None:
        note.is_done = payload.is_done
    note.updated_at = datetime.utcnow()

    db.commit()
    db.refresh(note)
    return serialize_note(note)


@router.patch("/{note_id}/toggle")
def toggle_note_flags(
    note_id: UUID,
    payload: NotePatchPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")

    if payload.is_pinned is not None:
        note.is_pinned = payload.is_pinned
    if payload.is_done is not None:
        note.is_done = payload.is_done
    note.updated_at = datetime.utcnow()

    db.commit()
    db.refresh(note)
    return serialize_note(note)


@router.delete("/{note_id}")
def delete_note(note_id: UUID, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    note = db.query(Note).filter(Note.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    db.delete(note)
    db.commit()
    return {"detail": "Note deleted"}
