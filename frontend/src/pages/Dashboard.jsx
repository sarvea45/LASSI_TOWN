import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import useStore from '../store/useStore';
import { LogOut, DollarSign, Trash2, StickyNote } from 'lucide-react';
import api from '../api';
import { formatDateTimeAMPM } from '../utils/dateTime';
import NotepadModal from '../components/common/NotepadModal';

export default function Dashboard() {
  const { tables, setActiveTable, setOrderConfig, clearAuth, addTable, syncTables, deleteTable: deleteTableStore } = useStore();
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now());
  const [dbTables, setDbTables] = useState([]);
  const [showAddTableModal, setShowAddTableModal] = useState(false);
  const [newTableId, setNewTableId] = useState('');
  
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [ledgerForm, setLedgerForm] = useState({ amount: '', transaction_type: 'PAYOUT', notes: '' });
  const [ledgerSummary, setLedgerSummary] = useState({
    total_float: 0,
    total_payout: 0,
    total_cash_sales: 0,
    net_petty_cash: 0,
    expected_drawer_cash: 0,
    entries: []
  });
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerMsg, setLedgerMsg] = useState('');
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [openNotesCount, setOpenNotesCount] = useState(0);

  const fetchOpenNotesCount = async () => {
    try {
      const res = await api.getNotes();
      if (Array.isArray(res.data)) {
        setOpenNotesCount(res.data.filter((n) => !n.is_done).length);
      }
    } catch {}
  };

  const fetchTodayLedger = async () => {
    setLedgerLoading(true);
    try {
      const todayStr = new Date().toLocaleDateString('en-CA');
      const res = await api.getLedgerEntries(todayStr, todayStr);
      if (res.data) setLedgerSummary(res.data);
    } catch (err) {
      console.error('Failed to fetch petty cash ledger:', err);
    } finally {
      setLedgerLoading(false);
    }
  };

  const openLedgerModal = () => {
    setLedgerMsg('');
    setShowLedgerModal(true);
    fetchTodayLedger();
  };

  const fetchDbTables = async () => {
    try {
      const res = await api.getTables();
      if (res.data && Array.isArray(res.data)) {
        setDbTables(res.data);
        if (syncTables) syncTables(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch tables:', err);
    }
  };

  const handleLedgerSubmit = async (e) => {
    e.preventDefault();
    if (!ledgerForm.amount) return;
    try {
      await api.addLedgerEntry({
        amount: parseFloat(ledgerForm.amount),
        transaction_type: ledgerForm.transaction_type,
        notes: ledgerForm.notes
      });
      setLedgerForm({ amount: '', transaction_type: 'PAYOUT', notes: '' });
      setLedgerMsg('Entry saved!');
      setTimeout(() => setLedgerMsg(''), 2500);
      await fetchTodayLedger();
    } catch(err) {
      alert('Failed to save entry');
    }
  };

  useEffect(() => {
    fetchDbTables();
    fetchOpenNotesCount();
    const timer = setInterval(() => setNow(Date.now()), 60000); // update every minute
    return () => clearInterval(timer);
  }, []);

  const handleTableClick = (id) => {
    setActiveTable(id);
    navigate('/pos');
  };

  const handleDeleteTable = async (e, key, dbId) => {
    e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete table "${key}"?`)) return;
    try {
      await api.deleteTable(dbId || key);
      await fetchDbTables();
      if (deleteTableStore) deleteTableStore(key);
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || 'Cannot delete table');
    }
  };

  const handleDirectOrder = (type) => {
    setActiveTable('DIRECT');
    setOrderConfig('DIRECT', { order_type: type, table_number: '' });
    navigate('/pos');
  };

  const handleAddTable = async (e) => {
    e.preventDefault();
    if (!newTableId.trim()) return;
    try {
      await api.createTable(newTableId.trim());
      await fetchDbTables();
    } catch (err) {
      addTable(newTableId.trim());
    }
    setShowAddTableModal(false);
    setNewTableId('');
  };

  const calculateAmount = (cart) => {
    if (!cart || !Array.isArray(cart)) return 0;
    const subtotal = cart.reduce((acc, item) => acc + (item.price * item.qty), 0);
    const tax = subtotal * 0.05;
    return subtotal + tax;
  };

  const getElapsedTime = (startTime) => {
    if (!startTime) return '';
    const diffMins = Math.floor((now - startTime) / 60000);
    return `${diffMins} Min`;
  };

  const renderTables = dbTables.length > 0 
    ? dbTables 
    : Object.keys(tables).filter(k => k !== 'DIRECT').map(k => ({
        id: k,
        name: `Table ${k}`,
        table_number: parseInt(k) || null
      }));

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-slate-100 select-none font-sans">
      
      {/* Ledger Modal */}
      {showLedgerModal && (
        <div className="fixed inset-0 bg-black/60 flex justify-center items-center z-[100] p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
              <div>
                <h2 className="text-xl font-black">Petty Cash / Cash Drawer Ledger</h2>
                <p className="text-xs text-slate-400 font-semibold">Record Cash In (Float) & Cash Out (Expenses) for today</p>
              </div>
              <button type="button" onClick={() => setShowLedgerModal(false)} className="text-slate-300 hover:text-white font-bold text-sm px-3 py-1 bg-slate-800 rounded">CLOSE</button>
            </div>

            <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6">
              <form onSubmit={handleLedgerSubmit} className="space-y-4">
                <h3 className="font-black text-slate-700 text-sm uppercase tracking-wider">Add New Entry</h3>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Type</label>
                  <select 
                    value={ledgerForm.transaction_type} 
                    onChange={e => setLedgerForm({...ledgerForm, transaction_type: e.target.value})}
                    className="w-full border border-slate-300 p-2.5 rounded mt-1 font-bold"
                  >
                    <option value="PAYOUT">Cash Out (Expense / Purchase)</option>
                    <option value="FLOAT">Cash In (Opening Float / Change)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Amount (₹)</label>
                  <input 
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={ledgerForm.amount}
                    onChange={e => setLedgerForm({...ledgerForm, amount: e.target.value})}
                    className="w-full border border-slate-300 p-2.5 rounded mt-1 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-500 uppercase">Reason / Item</label>
                  <input 
                    type="text" 
                    value={ledgerForm.notes}
                    onChange={e => setLedgerForm({...ledgerForm, notes: e.target.value})}
                    className="w-full border border-slate-300 p-2.5 rounded mt-1 font-bold"
                    placeholder="e.g. Milk, Ice, Sugar, Opening Float"
                    required
                  />
                </div>
                {ledgerMsg && (
                  <div className="bg-green-50 border border-green-200 text-green-700 font-bold text-xs px-3 py-2 rounded">
                    {ledgerMsg}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button type="submit" className="w-full px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold shadow-sm">
                    Save Petty Cash Entry
                  </button>
                </div>
              </form>

              <div className="flex flex-col border-t md:border-t-0 md:border-l border-slate-200 pt-4 md:pt-0 md:pl-6">
                <div className="flex justify-between items-center mb-3">
                  <h3 className="font-black text-slate-700 text-sm uppercase tracking-wider">Today's Entries</h3>
                  <button type="button" onClick={() => { setShowLedgerModal(false); navigate('/reports'); }} className="text-xs font-bold text-blue-600 hover:underline">
                    Full Reports →
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 mb-3 text-center">
                  <div className="bg-green-50 border border-green-200 rounded p-2">
                    <div className="text-[10px] font-bold text-green-700 uppercase">Cash In</div>
                    <div className="font-black text-green-800 text-sm">₹{(ledgerSummary.total_float || 0).toFixed(2)}</div>
                  </div>
                  <div className="bg-red-50 border border-red-200 rounded p-2">
                    <div className="text-[10px] font-bold text-red-700 uppercase">Cash Out</div>
                    <div className="font-black text-red-800 text-sm">₹{(ledgerSummary.total_payout || 0).toFixed(2)}</div>
                  </div>
                  <div className="bg-blue-50 border border-blue-200 rounded p-2">
                    <div className="text-[10px] font-bold text-blue-700 uppercase">In Drawer</div>
                    <div className="font-black text-blue-900 text-sm">₹{(ledgerSummary.expected_drawer_cash || 0).toFixed(2)}</div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto max-h-64 divide-y divide-slate-100 border border-slate-200 rounded-lg bg-slate-50">
                  {ledgerLoading ? (
                    <div className="p-4 text-center text-xs text-slate-400 font-bold">Loading entries...</div>
                  ) : ledgerSummary.entries.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 font-bold">No petty cash entries recorded today.</div>
                  ) : (
                    ledgerSummary.entries.map((item) => (
                      <div key={item.id} className="p-2.5 bg-white flex justify-between items-center gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${item.transaction_type === 'FLOAT' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                              {item.transaction_type === 'FLOAT' ? 'IN' : 'OUT'}
                            </span>
                            <span className="font-bold text-slate-800 text-xs truncate">{item.notes || 'Manual Entry'}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-semibold mt-0.5">
                            {formatDateTimeAMPM(item.timestamp)} • {item.staff_name}
                          </div>
                        </div>
                        <span className={`font-black text-sm shrink-0 ${item.transaction_type === 'FLOAT' ? 'text-green-700' : 'text-red-600'}`}>
                          {item.transaction_type === 'FLOAT' ? '+' : '-'}₹{item.amount.toFixed(2)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <NotepadModal
        isOpen={showNotesModal}
        onClose={() => setShowNotesModal(false)}
        onNotesCountChange={setOpenNotesCount}
      />

      {/* Add Table Modal */}
      {showAddTableModal && (
        <div className="fixed inset-0 bg-black/60 flex justify-center items-center z-[100]">
          <div className="bg-white rounded p-6 shadow-xl w-80">
            <h2 className="text-xl font-bold mb-4">Add New Table</h2>
            <form onSubmit={handleAddTable}>
              <input 
                type="text" 
                value={newTableId}
                onChange={(e) => setNewTableId(e.target.value)}
                placeholder="Table Number/Name" 
                className="w-full border border-slate-300 p-2 rounded mb-4 focus:outline-none focus:ring-2 focus:ring-blue-500"
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddTableModal(false)} className="px-4 py-2 bg-slate-200 rounded font-bold">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded font-bold">Add</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Header Bar */}
      <header className="shrink-0 border-b border-slate-300 shadow-sm flex flex-wrap md:flex-nowrap justify-between items-center px-2 md:px-6 py-2 md:py-4 gap-2 bg-white">
        <div className="flex items-center gap-6">
          <button onClick={clearAuth} className="p-2 text-slate-400 hover:text-red-500 transition-colors">
            <LogOut size={28} />
          </button>
          <div className="flex flex-col items-start leading-none">
            <div>
              <span className="font-chewy text-purple-700 text-4xl tracking-wide drop-shadow-sm border-white">Lassi</span>
              <span className="font-lilita text-red-500 text-3xl tracking-widest drop-shadow-sm ml-3">TOWN</span>
            </div>
            <span className="text-green-600 text-[9px] font-black tracking-[0.2em] mt-1">~ RESTAURANT POS ~</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 md:gap-3">
          <button onClick={() => setShowNotesModal(true)} className="px-2 py-1 text-sm md:px-4 md:py-2 bg-purple-600 text-white font-bold rounded shadow hover:bg-purple-500 flex items-center gap-1.5">
            <StickyNote size={16} /> Notepad
            {openNotesCount > 0 && (
              <span className="bg-amber-400 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-full">
                {openNotesCount}
              </span>
            )}
          </button>
          <button onClick={openLedgerModal} className="px-2 py-1 text-sm md:px-4 md:py-2 bg-amber-600 text-white font-bold rounded shadow hover:bg-amber-500 flex items-center gap-1">
            <DollarSign size={16} /> Petty Cash
          </button>
          <button onClick={() => handleDirectOrder('DELIVERY')} className="px-2 py-1 text-sm md:px-6 md:py-2 bg-slate-800 text-white font-bold rounded shadow hover:bg-slate-700">
            Delivery
          </button>
          <button onClick={() => handleDirectOrder('TAKEAWAY')} className="px-2 py-1 text-sm md:px-6 md:py-2 bg-slate-800 text-white font-bold rounded shadow hover:bg-slate-700">
            Take Away
          </button>
          <button onClick={() => setShowAddTableModal(true)} className="px-6 py-2 bg-blue-600 text-white font-bold rounded shadow hover:bg-blue-500">
            Add Table +
          </button>
        </div>
      </header>

      {/* Table Grid */}
      <div className="flex-1 overflow-y-auto p-2 md:p-6">
        <div className="grid grid-cols-3 md:grid-cols-5 lg:grid-cols-6 gap-2 md:gap-4 p-2 md:p-6">
          {renderTables.map((tableItem) => {
            const key = tableItem.table_number ? tableItem.table_number.toString() : tableItem.name;
            const t = tables[key] || tables[tableItem.name] || {
              id: key,
              status: tableItem.is_occupied ? 'RUNNING_KOT' : 'BLANK',
              startTime: null,
              cart: []
            };
            const isBlank = t.status === 'BLANK' && (!t.cart || t.cart.length === 0);
            const isRunning = t.status === 'RUNNING_KOT' || (!isBlank && t.status !== 'PRINTED_BILL');
            const isPrinted = t.status === 'PRINTED_BILL';

            let bgClass = 'bg-slate-200 border-transparent hover:bg-slate-300';
            if (isRunning) bgClass = 'bg-green-100 border-green-500 hover:bg-green-200';
            if (isPrinted) bgClass = 'bg-yellow-100 border-yellow-500 hover:bg-yellow-200';

            return (
              <div 
                key={tableItem.id || key}
                onClick={() => handleTableClick(key)}
                className={`relative h-28 rounded-lg shadow-sm flex flex-col justify-center items-center cursor-pointer transition-transform active:scale-95 border-2 ${bgClass}`}
              >
                {!isBlank && (
                  <span className={`absolute top-2 left-2 text-xs font-bold ${isPrinted ? 'text-yellow-800' : 'text-green-800'}`}>
                    {getElapsedTime(t.startTime)}
                  </span>
                )}
                
                <span className={`text-2xl md:text-3xl font-black text-center px-1 ${isBlank ? 'text-slate-500' : (isPrinted ? 'text-yellow-900' : 'text-green-900')}`}>
                  {tableItem.name || `Table ${key}`}
                </span>

                {isBlank && (
                  <button onClick={(e) => handleDeleteTable(e, key, tableItem.id)} className="absolute top-2 right-2 text-slate-400 hover:text-red-500 bg-white/50 rounded p-1 hover:bg-white z-10 transition-colors">
                    <Trash2 size={16} />
                  </button>
                )}

                {!isBlank && (
                  <span className={`absolute bottom-2 right-2 text-sm font-black ${isPrinted ? 'text-yellow-900' : 'text-green-900'}`}>
                    ₹{calculateAmount(t.cart).toFixed(2)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}


