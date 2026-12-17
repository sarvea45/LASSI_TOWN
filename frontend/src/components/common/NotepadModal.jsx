import React from 'react';
import { StickyNote, X } from 'lucide-react';
import NotepadBoard from './NotepadBoard';

export default function NotepadModal({ isOpen, onClose, onNotesCountChange }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-3 md:p-6">
      <div className="bg-slate-100 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="bg-amber-500 text-slate-950 p-2 rounded-lg">
              <StickyNote size={20} />
            </div>
            <div>
              <h2 className="text-lg font-black leading-tight">POS Notepad — Bookings, Tasks & Instructions</h2>
              <p className="text-xs text-slate-400 font-semibold">Saved on server & shared with all staff and mobile devices</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg font-bold text-xs"
          >
            <X size={16} /> Close
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">
          <NotepadBoard compact onNotesCountChange={onNotesCountChange} />
        </div>
      </div>
    </div>
  );
}
