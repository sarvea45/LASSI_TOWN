import React, { useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Circle, Edit2, Pin, Plus, Search, StickyNote, Trash2 } from 'lucide-react';
import api from '../../api';
import { formatDateTimeAMPM } from '../../utils/dateTime';

const CATEGORY_META = {
  BOOKING: { label: 'Booking / Reservation', badge: 'bg-purple-100 text-purple-700 border-purple-200' },
  TASK: { label: 'Task', badge: 'bg-blue-100 text-blue-700 border-blue-200' },
  INSTRUCTION: { label: 'Instruction', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  GENERAL: { label: 'General Note', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
};

const EMPTY_FORM = {
  title: '',
  category: 'BOOKING',
  due_label: '',
  content: '',
  is_pinned: false,
};

export default function NotepadBoard({ compact = false, onNotesCountChange }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterCat, setFilterCat] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const syncCount = (list) => {
    if (onNotesCountChange) {
      onNotesCountChange(list.filter((n) => !n.is_done).length);
    }
  };

  const fetchNotes = async () => {
    setLoading(true);
    try {
      const res = await api.getNotes();
      const list = Array.isArray(res.data) ? res.data : [];
      setNotes(list);
      syncCount(list);
    } catch (err) {
      console.error('Failed to load notes:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotes();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || saving) return;
    setSaving(true);
    try {
      if (editingId) {
        await api.updateNote(editingId, form);
      } else {
        await api.createNote(form);
      }
      setForm(EMPTY_FORM);
      setEditingId(null);
      await fetchNotes();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to save note');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (note) => {
    setEditingId(note.id);
    setForm({
      title: note.title,
      category: note.category || 'GENERAL',
      due_label: note.due_label || '',
      content: note.content || '',
      is_pinned: Boolean(note.is_pinned),
    });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleToggle = async (note, field) => {
    try {
      const res = await api.toggleNote(note.id, { [field]: !note[field] });
      const updated = notes
        .map((n) => (n.id === note.id ? res.data : n))
        .sort((a, b) => Number(a.is_done) - Number(b.is_done) || Number(b.is_pinned) - Number(a.is_pinned));
      setNotes(updated);
      syncCount(updated);
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to update note');
    }
  };

  const handleDelete = async (note) => {
    if (!window.confirm(`Delete note "${note.title}"?`)) return;
    try {
      await api.deleteNote(note.id);
      const updated = notes.filter((n) => n.id !== note.id);
      setNotes(updated);
      syncCount(updated);
      if (editingId === note.id) handleCancelEdit();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete note');
    }
  };

  const filteredNotes = notes.filter((note) => {
    if (filterCat !== 'ALL' && note.category !== filterCat) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (note.title || '').toLowerCase().includes(q) ||
      (note.content || '').toLowerCase().includes(q) ||
      (note.due_label || '').toLowerCase().includes(q)
    );
  });

  const openCount = notes.filter((n) => !n.is_done).length;

  return (
    <div className={`grid grid-cols-1 ${compact ? 'lg:grid-cols-12 gap-5' : 'lg:grid-cols-12 gap-6'}`}>
      {/* Left: Add / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-3.5 h-fit"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="font-black text-slate-800 text-base flex items-center gap-2">
            <StickyNote size={18} className="text-amber-500" />
            {editingId ? 'Edit Note' : 'New Booking / Note'}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={handleCancelEdit}
              className="text-xs font-bold text-slate-500 hover:text-slate-800"
            >
              Cancel Edit
            </button>
          )}
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Category</label>
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="w-full border border-slate-300 rounded-lg p-2.5 text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
          >
            <option value="BOOKING">Booking / Table Reservation</option>
            <option value="TASK">Task / To-Do</option>
            <option value="INSTRUCTION">Staff Instruction</option>
            <option value="GENERAL">General Note</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Title / Guest Name *</label>
          <input
            type="text"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="e.g. Table 4 - Rahul Birthday (6 pax)"
            className="w-full border border-slate-300 rounded-lg p-2.5 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Date / Time / Table (Optional)</label>
          <input
            type="text"
            value={form.due_label}
            onChange={(e) => setForm({ ...form, due_label: e.target.value })}
            placeholder="e.g. Today 7:30 PM • Table 4"
            className="w-full border border-slate-300 rounded-lg p-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Details / Instructions</label>
          <textarea
            rows={4}
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            placeholder="Phone number, advance paid, special cake/less-sugar instructions, inventory reminder..."
            className="w-full border border-slate-300 rounded-lg p-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500 resize-y"
          />
        </div>

        <label className="flex items-center gap-2 text-sm font-bold text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={Boolean(form.is_pinned)}
            onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })}
            className="w-4 h-4 accent-amber-500"
          />
          Pin to top
        </label>

        <button
          type="submit"
          disabled={saving}
          className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-black py-2.5 px-4 rounded-lg shadow-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
        >
          <Plus size={18} />
          {saving ? 'Saving...' : editingId ? 'Update Note' : 'Save Note'}
        </button>
      </form>

      {/* Right: Filter + Notes List */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm flex flex-col sm:flex-row gap-3 justify-between items-stretch sm:items-center">
          <div className="flex flex-wrap gap-1.5">
            {[
              { key: 'ALL', label: `All (${notes.length})` },
              { key: 'BOOKING', label: 'Bookings' },
              { key: 'TASK', label: 'Tasks' },
              { key: 'INSTRUCTION', label: 'Instructions' },
              { key: 'GENERAL', label: 'General' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterCat(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  filterCat === tab.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-56">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search notes..."
              className="w-full border border-slate-300 rounded-lg pl-8 pr-3 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        <div className="flex items-center justify-between px-1 text-xs font-bold text-slate-500">
          <span>{openCount} Active {openCount === 1 ? 'Note / Booking' : 'Notes / Bookings'}</span>
          <span>Synced across Counter & Mobile</span>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-400 font-bold">
            Loading notes...
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-400 font-bold">
            No bookings, tasks, or notes match your filter yet.
          </div>
        ) : (
          <div className={`space-y-3 ${compact ? 'max-h-[58vh] overflow-y-auto pr-1' : ''}`}>
            {filteredNotes.map((note) => {
              const meta = CATEGORY_META[note.category] || CATEGORY_META.GENERAL;
              return (
                <div
                  key={note.id}
                  className={`bg-white border rounded-xl p-4 shadow-sm transition-all ${
                    note.is_done
                      ? 'border-slate-200 opacity-65 bg-slate-50'
                      : note.is_pinned
                      ? 'border-amber-300 ring-1 ring-amber-200'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded border uppercase ${meta.badge}`}>
                          {meta.label}
                        </span>
                        {note.is_pinned && !note.is_done && (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-100 text-amber-800 flex items-center gap-1">
                            <Pin size={10} /> PINNED
                          </span>
                        )}
                        {note.due_label && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 flex items-center gap-1">
                            <CalendarClock size={12} className="text-slate-500" />
                            {note.due_label}
                          </span>
                        )}
                      </div>

                      <h4 className={`font-black text-base ${note.is_done ? 'line-through text-slate-500' : 'text-slate-900'}`}>
                        {note.title}
                      </h4>

                      {note.content && (
                        <p className="text-sm text-slate-600 whitespace-pre-wrap mt-1.5 leading-relaxed">
                          {note.content}
                        </p>
                      )}

                      <div className="text-[11px] text-slate-400 font-semibold mt-2.5">
                        Updated {formatDateTimeAMPM(note.updated_at)} • By {note.created_by}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggle(note, 'is_done')}
                        title={note.is_done ? 'Mark as Active' : 'Mark as Completed'}
                        className={`p-1.5 rounded-lg transition-colors ${
                          note.is_done ? 'text-green-600 bg-green-50 hover:bg-green-100' : 'text-slate-400 hover:text-green-600 hover:bg-green-50'
                        }`}
                      >
                        {note.is_done ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(note, 'is_pinned')}
                        title={note.is_pinned ? 'Unpin' : 'Pin to top'}
                        className={`p-1.5 rounded-lg transition-colors ${
                          note.is_pinned ? 'text-amber-600 bg-amber-50 hover:bg-amber-100' : 'text-slate-400 hover:text-amber-600 hover:bg-amber-50'
                        }`}
                      >
                        <Pin size={17} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(note)}
                        title="Edit Note"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(note)}
                        title="Delete Note"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
