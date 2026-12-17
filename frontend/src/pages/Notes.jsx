import React from 'react';
import { StickyNote } from 'lucide-react';
import NotepadBoard from '../components/common/NotepadBoard';

export default function Notes() {
  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto h-screen overflow-y-auto bg-slate-100">
      <div className="flex items-center gap-3 mb-6">
        <div className="bg-amber-500 text-slate-950 p-3 rounded-xl shadow-sm">
          <StickyNote size={26} />
        </div>
        <div>
          <h1 className="text-3xl font-black text-slate-900">Bookings & Notepad</h1>
          <p className="text-slate-500 font-semibold text-sm">
            Keep track of table reservations, shift instructions, and café to-do tasks
          </p>
        </div>
      </div>

      <NotepadBoard />
    </div>
  );
}
