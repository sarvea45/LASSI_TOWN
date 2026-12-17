import React, { useState, useEffect } from 'react';
import api from '../api';
import useStore from '../store/useStore';
import useMenuRealtime from '../hooks/useMenuRealtime';
import { Plus, Settings2, Trash2, Edit2, Users, FileText, LayoutGrid, Printer, RefreshCw, ChevronDown } from 'lucide-react';

export default function Settings() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState('');
  const [togglingProductId, setTogglingProductId] = useState(null);
  const [menuToast, setMenuToast] = useState('');
  
  const [settingsTab, setSettingsTab] = useState('MENU'); // MENU, STAFF, or TABLES
  
  const [staff, setStaff] = useState([]);
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState(null);
  const [staffForm, setStaffForm] = useState({ name: '', role: 'CASHIER', pin_code: '', is_active: true });
  const { auth } = useStore();
  const currentUserId = auth.user_id || auth.user?.id;

  // Floor Plan / Table Management State
  const [tableCountInput, setTableCountInput] = useState(8);
  const [tableList, setTableList] = useState([]);
  const [tableLoading, setTableLoading] = useState(false);
  const [showAddSingleTableModal, setShowAddSingleTableModal] = useState(false);
  const [singleTableName, setSingleTableName] = useState('');

  // Printer Setup State
  const [printers, setPrinters] = useState([]);
  const [printerConfig, setPrinterConfig] = useState({
    printer_name: '',
    mode: 'AUTO',
    print_engine: 'GDI',
    auto_cut: true,
    force_gdi_cut: false,
    open_drawer: false,
    resolved_printer: null
  });
  const [printerSaving, setPrinterSaving] = useState(false);
  const [showAdvancedPrinter, setShowAdvancedPrinter] = useState(false);

  const [editingProduct, setEditingProduct] = useState(null);
  const [editFormData, setEditFormData] = useState({});

  const [showAddModal, setShowAddModal] = useState(false);
  const [addFormData, setAddFormData] = useState({
    name: '',
    category: '',
    base_price: '',
    variants: ''
  });

  // Category Manager State
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategory, setEditingCategory] = useState({ old: '', new: '' });
  const [localEmptyCategories, setLocalEmptyCategories] = useState(() => {
    return JSON.parse(localStorage.getItem('custom_categories') || '[]');
  });

  useEffect(() => {
    fetchProducts();
    fetchStaff();
    fetchTableList();
    fetchPrinterInfo();
  }, []);

  const fetchPrinterInfo = async () => {
    try {
      const res = await api.getPrinters();
      setPrinters(res.data?.printers || []);
      if (res.data?.config) {
        setPrinterConfig(res.data.config);
      }
    } catch (err) {
      console.error('Failed to fetch printers:', err);
    }
  };

  const handleSavePrinterConfig = async () => {
    setPrinterSaving(true);
    try {
      const res = await api.savePrinterConfig({
        printer_name: printerConfig.printer_name,
        mode: printerConfig.mode,
        print_engine: printerConfig.print_engine || 'GDI',
        auto_cut: printerConfig.auto_cut,
        force_gdi_cut: Boolean(printerConfig.force_gdi_cut),
        open_drawer: printerConfig.open_drawer
      });
      if (res.data?.config) setPrinterConfig(res.data.config);
      await fetchPrinterInfo();
      alert('Printer settings saved!');
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to save printer settings');
    } finally {
      setPrinterSaving(false);
    }
  };

  const handleTestPrint = async () => {
    try {
      const target = printerConfig.printer_name || printerConfig.resolved_printer;
      const res = await api.testPrint(target, printerConfig.print_engine || 'GDI');
      await fetchPrinterInfo();
      const warnText = res.data?.warning ? `\n\nWARNING: ${res.data.warning}` : '';
      alert(`Test slip sent to "${res.data?.printer}" using ${res.data?.engine} engine!${warnText}`);
    } catch (err) {
      alert(err.response?.data?.detail || 'Test print failed');
    }
  };

  const handleClearQueue = async () => {
    try {
      const target = printerConfig.printer_name || printerConfig.resolved_printer;
      const res = await api.clearPrintQueue(target);
      await fetchPrinterInfo();
      alert(`Cleared print queue for "${res.data?.printer}"!`);
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to clear print queue');
    }
  };

  const fetchTableList = async () => {
    try {
      const res = await api.getTables();
      if (res.data && Array.isArray(res.data)) {
        setTableList(res.data);
        if (res.data.length > 0) {
          setTableCountInput(res.data.length);
        }
      }
    } catch (err) {
      console.error('Failed to fetch tables:', err);
    }
  };

  const handleGenerateTables = async (e) => {
    if (e) e.preventDefault();
    const count = parseInt(tableCountInput);
    if (isNaN(count) || count < 1 || count > 100) {
      alert("Please enter a valid table count between 1 and 100.");
      return;
    }
    if (!window.confirm("This will reset your empty tables to the new count. Proceed?")) {
      return;
    }
    setTableLoading(true);
    try {
      // Preserve tables that currently have active, unsaved carts in POS
      const { tables: storeTables } = useStore.getState();
      const activeNumbers = [];
      Object.keys(storeTables || {}).forEach(k => {
        if (k !== 'DIRECT' && storeTables[k]?.cart?.length > 0) {
          const num = parseInt(k);
          if (!isNaN(num)) activeNumbers.push(num);
        }
      });

      const res = await api.generateTables({ count, occupied_numbers: activeNumbers });
      if (res.data && Array.isArray(res.data)) {
        setTableList(res.data);
        const { syncTables } = useStore.getState();
        if (syncTables) syncTables(res.data);
      }
      alert(`Successfully generated ${count} tables!`);
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to generate tables");
    } finally {
      setTableLoading(false);
    }
  };

  const handleToggleOccupied = async (table) => {
    try {
      await api.updateTableStatus(table.id, !table.is_occupied);
      await fetchTableList();
      const { syncTables } = useStore.getState();
      if (syncTables) {
        syncTables(tableList.map(t => t.id === table.id ? { ...t, is_occupied: !t.is_occupied } : t));
      }
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to update table status");
    }
  };

  const handleDeleteTableItem = async (table) => {
    if (table.is_occupied) {
      alert("Cannot delete an occupied table with active orders.");
      return;
    }
    if (!window.confirm(`Are you sure you want to delete ${table.name}?`)) return;
    try {
      await api.deleteTable(table.id);
      await fetchTableList();
      const { deleteTable: storeDel } = useStore.getState();
      if (storeDel) storeDel(table.table_number?.toString() || table.name);
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to delete table");
    }
  };

  const handleCreateSingleTable = async (e) => {
    e.preventDefault();
    if (!singleTableName.trim()) return;
    try {
      await api.createTable(singleTableName.trim());
      setShowAddSingleTableModal(false);
      setSingleTableName('');
      await fetchTableList();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to create table");
    }
  };
  
  const fetchStaff = async () => {
    try {
      const res = await api.get('/api/users');
      setStaff(res.data);
    } catch(e) {}
  };

  
  const handleDeleteProduct = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete "${name}"? This cannot be undone.`)) return;
    try {
      await api.deleteItem(id);
      setProducts(products.filter(p => p.id !== id));
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete product');
    }
  };

  const handleDeleteStaff = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete "${name}"? This cannot be undone.`)) return;
    try {
      await api.deleteStaff(id);
      setStaff(staff.filter(s => s.id !== id));
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete staff');
    }
  };

  const handleStaffSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingStaffId) {
        await api.put(`/api/users/${editingStaffId}`, staffForm);
      } else {
        await api.post('/api/users', staffForm);
      }
      fetchStaff();
      setShowStaffModal(false);
      setEditingStaffId(null);
      setStaffForm({ name: '', role: 'CASHIER', pin_code: '', is_active: true });
      alert('Staff saved!');
    } catch(err) {
      alert('Failed to save staff');
    }
  };


  useEffect(() => {
    localStorage.setItem('custom_categories', JSON.stringify(localEmptyCategories));
  }, [localEmptyCategories]);

  const fetchProducts = async () => {
    try {
      const res = await api.get('/api/menu/products');
      setProducts(res.data);
      const uniqueCats = [...new Set(res.data.map(p => p.category))];
      
      // Merge with empty local categories
      const allCats = [...new Set([...uniqueCats, ...localEmptyCategories])];
      setCategories(allCats);
      if (allCats.length > 0 && !activeCategory) setActiveCategory(allCats[0]);
    } catch (err) {
      console.error(err);
    }
  };

  const { isLive: isMenuLive } = useMenuRealtime({
    onAvailabilityChange: ({ product_id, is_active }) => {
      setProducts(prev => prev.map(p => (p.id === product_id ? { ...p, is_active } : p)));
    },
    onMenuUpdated: () => {
      fetchProducts();
    }
  });

  const handleToggleProductAvailability = async (product) => {
    const nextActive = !product.is_active;
    setTogglingProductId(product.id);
    setProducts(prev => prev.map(p => (p.id === product.id ? { ...p, is_active: nextActive } : p)));
    try {
      const res = await api.toggleProductAvailability(product.id, nextActive);
      setProducts(prev => prev.map(p => (p.id === product.id ? res.data : p)));
      setMenuToast(`${product.name} marked ${nextActive ? 'IN STOCK (ON)' : 'OUT OF STOCK (OFF)'}`);
      setTimeout(() => setMenuToast(''), 2500);
    } catch (err) {
      setProducts(prev => prev.map(p => (p.id === product.id ? { ...p, is_active: product.is_active } : p)));
      alert(err.response?.data?.detail || 'Failed to update item availability');
    } finally {
      setTogglingProductId(null);
    }
  };

  const handleEditClick = (product) => {
    setEditingProduct(product);
    setEditFormData({
      name: product.name,
      category: product.category,
      is_active: product.is_active,
      variants: product.variants.map(v => ({ id: v.id, base_price: v.base_price, variant_name: v.variant_name }))
    });
  };

  const handleSaveEdit = async () => {
    try {
      await api.put(`/api/menu/products/${editingProduct.id}`, {
        category: editFormData.category,
        name: editFormData.name,
        is_active: editFormData.is_active
      });

      for (const v of editFormData.variants) {
        const originalVar = editingProduct.variants.find(ov => ov.id === v.id);
        if (parseFloat(originalVar.base_price) !== parseFloat(v.base_price)) {
          await api.put(`/api/menu/variants/${v.id}`, {
            base_price: parseFloat(v.base_price)
          });
        }
      }

      setEditingProduct(null);
      fetchProducts();
      alert('Product updated successfully!');
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to update product');
    }
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    try {
      const variantsList = addFormData.variants.split(',').map(v => v.trim()).filter(v => v);
      let variantPayload = [];
      if (variantsList.length > 0) {
        variantPayload = variantsList.map(v => ({ variant_name: v, base_price: parseFloat(addFormData.base_price) }));
      } else {
        variantPayload = [{ variant_name: "Regular", base_price: parseFloat(addFormData.base_price) }];
      }

      await api.post('/api/menu/products', {
        name: addFormData.name,
        category: addFormData.category,
        is_active: true,
        variants: variantPayload
      });

      setShowAddModal(false);
      setAddFormData({ name: '', category: '', base_price: '', variants: '' });
      fetchProducts();
      alert('Product created successfully!');
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to create product');
    }
  };

  // --- Category Management Logic ---
  const handleAddCategory = () => {
    if (!newCategoryName.trim()) return;
    if (categories.includes(newCategoryName)) {
      alert('Category already exists!');
      return;
    }
    setLocalEmptyCategories([...localEmptyCategories, newCategoryName]);
    setCategories([...categories, newCategoryName]);
    setNewCategoryName('');
  };

  const handleRenameCategory = async () => {
    if (!editingCategory.new.trim()) return;
    try {
      await api.put('/api/menu/categories/rename', {
        old_name: editingCategory.old,
        new_name: editingCategory.new
      });
      // Also update local storage if it was empty
      setLocalEmptyCategories(localEmptyCategories.map(c => c === editingCategory.old ? editingCategory.new : c));
      
      setEditingCategory({ old: '', new: '' });
      fetchProducts();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to rename category');
    }
  };

  const handleDeleteCategory = async (catName) => {
    if (!window.confirm(`Are you sure you want to delete the "${catName}" category?`)) return;
    try {
      await api.delete(`/api/menu/categories/${encodeURIComponent(catName)}`);
      setLocalEmptyCategories(localEmptyCategories.filter(c => c !== catName));
      if (activeCategory === catName) setActiveCategory('');
      fetchProducts();
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to delete category');
    }
  };


  return (
    <div className="h-full bg-slate-50 flex flex-col overflow-y-auto">
      <div className="bg-white border-b border-slate-200 px-8 py-6 shrink-0 flex justify-between items-center">
        <div className="flex items-center gap-6">
          <div>
            <h1 className="text-3xl font-black text-slate-900">System Settings</h1>
            <p className="text-slate-500 mt-1 font-semibold">Manage Menu and Staff</p>
          </div>
          
          <div className="flex bg-slate-200 p-1 rounded-lg ml-8 gap-1">
            <button onClick={() => setSettingsTab('MENU')} className={`px-6 py-2 rounded-md font-bold text-sm transition-colors ${settingsTab === 'MENU' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-700'}`}>
              <FileText size={16} className="inline mr-2" /> Menu Catalog
            </button>
            <button onClick={() => setSettingsTab('STAFF')} className={`px-6 py-2 rounded-md font-bold text-sm transition-colors ${settingsTab === 'STAFF' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-700'}`}>
              <Users size={16} className="inline mr-2" /> Staff Management
            </button>
            <button onClick={() => setSettingsTab('TABLES')} className={`px-6 py-2 rounded-md font-bold text-sm transition-colors ${settingsTab === 'TABLES' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-700'}`}>
              <LayoutGrid size={16} className="inline mr-2" /> Table Management
            </button>
            <button onClick={() => { setSettingsTab('PRINTER'); fetchPrinterInfo(); }} className={`px-6 py-2 rounded-md font-bold text-sm transition-colors ${settingsTab === 'PRINTER' ? 'bg-white text-slate-900 shadow' : 'text-slate-500 hover:text-slate-700'}`}>
              <Printer size={16} className="inline mr-2" /> Printer Setup
            </button>
          </div>
        </div>

        {settingsTab === 'MENU' && (
          <div className="flex gap-3">
            <button onClick={() => setShowCategoryModal(true)} className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white font-bold py-2 px-4 rounded shadow-sm">
              <Settings2 size={18} /> Manage Categories
            </button>
            <button onClick={() => setShowAddModal(true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded shadow-sm">
              <Plus size={18} /> Add New Product
            </button>
          </div>
        )}
        
        {settingsTab === 'STAFF' && (
          <div className="flex gap-3">
            <button onClick={() => { setEditingStaffId(null); setStaffForm({ name: '', role: 'CASHIER', pin_code: '', is_active: true }); setShowStaffModal(true); }} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded shadow-sm">
              <Plus size={18} /> Add Staff
            </button>
          </div>
        )}

        {settingsTab === 'TABLES' && (
          <div className="flex gap-3">
            <button onClick={() => setShowAddSingleTableModal(true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded shadow-sm">
              <Plus size={18} /> Add Single Table
            </button>
          </div>
        )}

        {settingsTab === 'PRINTER' && (
          <div className="flex gap-3">
            <button onClick={fetchPrinterInfo} className="flex items-center gap-2 bg-slate-800 hover:bg-slate-900 text-white font-bold py-2 px-4 rounded shadow-sm">
              <RefreshCw size={16} /> Refresh Printers
            </button>
          </div>
        )}
      </div>

      {settingsTab === 'MENU' && (<>
        <div className="flex flex-1 overflow-hidden">
        
        {/* Left Category Sidebar */}
        <div className="w-1/4 bg-white border-r border-slate-200 h-full overflow-y-auto shadow-sm z-10 shrink-0">
          <div className="p-4 bg-slate-50 font-bold text-slate-500 border-b border-slate-200 text-sm uppercase tracking-wider">
            Categories
          </div>
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`w-full text-left px-6 py-4 font-bold border-b border-slate-100 transition-colors ${
                activeCategory === cat ? 'bg-blue-50 text-blue-700 border-l-4 border-l-blue-600' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Right Product Data Table */}
        <div className="flex-1 bg-slate-50 p-8 h-full overflow-y-auto">
          <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-slate-800 text-white font-bold flex justify-between items-center">
              <span>{activeCategory} Products</span>
              <div className="flex items-center gap-3">
                {menuToast && (
                  <span className="text-xs font-bold bg-orange-500 text-white px-3 py-1 rounded-full">
                    {menuToast}
                  </span>
                )}
                <span className={`text-xs font-bold px-2.5 py-1 rounded-full flex items-center gap-1.5 ${isMenuLive ? 'bg-green-500/20 text-green-300' : 'bg-slate-700 text-slate-300'}`}>
                  <span className={`w-2 h-2 rounded-full ${isMenuLive ? 'bg-green-400 animate-pulse' : 'bg-slate-400'}`} />
                  {isMenuLive ? 'Realtime Sync ON' : 'Syncing...'}
                </span>
              </div>
            </div>
            
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-100 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-6 py-4 font-bold">PRODUCT NAME</th>
                  <th className="px-6 py-4 font-bold">VARIANTS & SIZES</th>
                  <th className="px-6 py-4 font-bold text-right">AVAILABILITY (ON/OFF)</th>
                  <th className="px-6 py-4 font-bold text-right">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.filter(p => p.category === activeCategory).map(product => (
                  <tr key={product.id} className={`hover:bg-slate-50 transition-colors ${!product.is_active ? 'bg-slate-50/70' : ''}`}>
                    <td className={`px-6 py-4 font-bold text-base ${product.is_active ? 'text-slate-800' : 'text-slate-400 line-through'}`}>{product.name}</td>
                    <td className={`px-6 py-4 ${!product.is_active ? 'opacity-60' : ''}`}>
                      {product.variants.map(v => (
                        <div key={v.id} className="mb-1 text-slate-600 font-semibold">
                          {v.variant_name} - <span className="text-green-600 font-bold">₹{parseFloat(v.base_price).toFixed(2)}</span>
                        </div>
                      ))}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(product.is_active)}
                        disabled={togglingProductId === product.id}
                        onClick={() => handleToggleProductAvailability(product)}
                        className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full border font-bold text-xs transition-all cursor-pointer disabled:opacity-60 ${
                          product.is_active
                            ? 'bg-green-50 border-green-300 text-green-700 hover:bg-green-100'
                            : 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                        }`}
                        title={product.is_active ? 'Click to turn OFF (Out of Stock)' : 'Click to turn ON (In Stock)'}
                      >
                        <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${product.is_active ? 'bg-green-500' : 'bg-slate-300'}`}>
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${product.is_active ? 'translate-x-4' : 'translate-x-0.5'}`} />
                        </span>
                        <span>{product.is_active ? 'ON · IN STOCK' : 'OFF · OUT'}</span>
                      </button>
                    </td>
                    <td className="px-6 py-4 text-right flex justify-end gap-3 items-center">
                        <button 
                          onClick={() => handleDeleteProduct(product.id, product.name)} 
                          className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1.5 rounded transition-colors"
                          title="Delete Product"
                        >
                          <Trash2 size={18} />
                        </button>
                        <button
                          onClick={() => handleEditClick(product)}
                        className="text-blue-600 font-bold hover:text-blue-800 border border-blue-200 hover:border-blue-300 bg-blue-50 px-4 py-1.5 rounded transition-all"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {products.filter(p => p.category === activeCategory).length === 0 && (
                  <tr>
                    <td colSpan="4" className="text-center py-8 text-slate-400 font-bold">No products found in this category.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Category Manager Modal */}
      {showCategoryModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex justify-center items-center">
          <div className="bg-white md:rounded-xl shadow-2xl w-full h-full md:w-[500px] md:h-auto flex flex-col overflow-hidden animate-fade-in-up">
            <div className="bg-slate-800 text-white px-6 py-4 flex justify-between items-center">
              <h2 className="font-bold text-lg flex items-center gap-2"><Settings2 size={20} /> Manage Categories</h2>
              <button onClick={() => setShowCategoryModal(false)} className="text-slate-400 hover:text-white font-bold text-sm">CLOSE</button>
            </div>
            
            <div className="p-6">
              {/* Add New Category */}
              <div className="flex gap-2 mb-6">
                <input 
                  type="text" 
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category name..."
                  className="flex-1 border border-slate-300 rounded p-2 focus:outline-none focus:ring-2 focus:ring-slate-500 font-bold"
                />
                <button onClick={handleAddCategory} className="bg-slate-800 text-white px-4 py-2 font-bold rounded hover:bg-slate-700">
                  + Add
                </button>
              </div>

              {/* Category List */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="bg-slate-100 px-4 py-2 font-bold text-slate-500 text-xs uppercase border-b border-slate-200">
                  Existing Categories
                </div>
                <div className="max-h-[50vh] overflow-y-auto divide-y divide-slate-100">
                  {categories.map((cat, idx) => (
                    <div key={idx} className="flex justify-between items-center p-3 hover:bg-slate-50">
                      {editingCategory.old === cat ? (
                        <div className="flex-1 flex gap-2">
                          <input 
                            type="text" 
                            value={editingCategory.new}
                            onChange={(e) => setEditingCategory({...editingCategory, new: e.target.value})}
                            className="flex-1 border border-blue-300 rounded px-2 py-1 focus:outline-none text-sm font-bold"
                          />
                          <button onClick={handleRenameCategory} className="text-xs bg-green-600 text-white px-2 py-1 rounded font-bold">Save</button>
                          <button onClick={() => setEditingCategory({old:'', new:''})} className="text-xs bg-slate-200 text-slate-700 px-2 py-1 rounded font-bold">Cancel</button>
                        </div>
                      ) : (
                        <>
                          <span className="font-bold text-slate-800">{cat}</span>
                          <div className="flex items-center gap-2">
                            <button onClick={() => setEditingCategory({old: cat, new: cat})} className="text-blue-500 hover:bg-blue-50 p-1.5 rounded transition-colors"><Edit2 size={16}/></button>
                            <button onClick={() => handleDeleteCategory(cat)} className="text-red-500 hover:bg-red-50 p-1.5 rounded transition-colors"><Trash2 size={16}/></button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                  {categories.length === 0 && (
                    <div className="p-4 text-center text-slate-400 font-bold italic">No categories exist yet.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex justify-center items-center">
          <div className="bg-white md:rounded-xl shadow-2xl w-full h-full md:w-[500px] md:h-auto flex flex-col overflow-hidden animate-fade-in-up">
            <div className="bg-slate-800 text-white px-6 py-4 flex justify-between items-center">
              <h2 className="font-bold text-lg">Edit Product</h2>
              <button onClick={() => setEditingProduct(null)} className="text-slate-400 hover:text-white font-bold text-sm">CLOSE</button>
            </div>
            
            <div className="p-6 overflow-y-auto max-h-[70vh]">
              <div className="mb-4">
                <label className="block text-sm font-bold text-slate-600 mb-1">Product Name</label>
                <input 
                  type="text" 
                  value={editFormData.name} 
                  onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
                  className="w-full border border-slate-300 rounded p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="mb-4">
                <label className="block text-sm font-bold text-slate-600 mb-1">Category</label>
                <select 
                  value={editFormData.category} 
                  onChange={(e) => setEditFormData({ ...editFormData, category: e.target.value })}
                  className="w-full border border-slate-300 rounded p-2 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                >
                  {categories.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div className="mb-6 flex items-center gap-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
                <label className="relative inline-flex items-center cursor-pointer">
                  <input 
                    type="checkbox" 
                    className="sr-only peer" 
                    checked={editFormData.is_active}
                    onChange={(e) => setEditFormData({...editFormData, is_active: e.target.checked})}
                  />
                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-green-500"></div>
                </label>
                <span className="font-bold text-slate-700">Currently in Stock</span>
              </div>
              
              <h3 className="font-bold text-slate-800 mb-3 border-b border-slate-200 pb-2">Pricing & Variants</h3>
              {editFormData.variants.map((v, index) => (
                <div key={v.id} className="flex gap-4 items-center mb-3">
                  <div className="w-1/2 font-semibold text-slate-600">{v.variant_name}</div>
                  <div className="w-1/2 relative">
                    <span className="absolute left-3 top-2 font-bold text-slate-400">₹</span>
                    <input 
                      type="number" 
                      value={v.base_price}
                      onChange={(e) => {
                        const newVariants = [...editFormData.variants];
                        newVariants[index].base_price = e.target.value;
                        setEditFormData({...editFormData, variants: newVariants});
                      }}
                      className="w-full border border-slate-300 rounded p-2 pl-8 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex justify-end gap-3">
              <button onClick={() => setEditingProduct(null)} className="px-5 py-2 font-bold text-slate-600 hover:bg-slate-200 rounded transition-colors">Cancel</button>
              <button onClick={handleSaveEdit} className="px-5 py-2 font-bold bg-green-600 hover:bg-green-700 text-white rounded shadow-sm transition-colors">Save Changes</button>
            </div>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex justify-center items-center">
          <div className="bg-white md:rounded-xl shadow-2xl w-full h-full md:w-[500px] md:h-auto flex flex-col overflow-hidden animate-fade-in-up">
            <div className="bg-blue-600 text-white px-6 py-4 flex justify-between items-center">
              <h2 className="font-bold text-lg flex items-center gap-2"><Plus size={20} /> Add New Product</h2>
              <button onClick={() => setShowAddModal(false)} className="text-blue-200 hover:text-white font-bold text-sm">CLOSE</button>
            </div>
            
            <form onSubmit={handleAddSubmit} className="flex flex-col max-h-[70vh]">
              <div className="p-6 overflow-y-auto">
                <div className="mb-4">
                  <label className="block text-sm font-bold text-slate-600 mb-1">Product Name</label>
                  <input 
                    type="text" 
                    required
                    value={addFormData.name} 
                    onChange={(e) => setAddFormData({ ...addFormData, name: e.target.value })}
                    className="w-full border border-slate-300 rounded p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="e.g. Mango Lassi"
                  />
                </div>

                <div className="mb-4">
                  <label className="block text-sm font-bold text-slate-600 mb-1">Category</label>
                  <input 
                    type="text" 
                    required
                    list="categories"
                    value={addFormData.category} 
                    onChange={(e) => setAddFormData({ ...addFormData, category: e.target.value })}
                    className="w-full border border-slate-300 rounded p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="e.g. Lassis or Type a new one"
                  />
                  <datalist id="categories">
                    {categories.map(c => <option key={c} value={c} />)}
                  </datalist>
                </div>

                <div className="mb-4">
                  <label className="block text-sm font-bold text-slate-600 mb-1">Base Price</label>
                  <div className="relative">
                    <span className="absolute left-3 top-2 font-bold text-slate-400">₹</span>
                    <input 
                      type="number" 
                      required
                      step="0.01"
                      value={addFormData.base_price} 
                      onChange={(e) => setAddFormData({ ...addFormData, base_price: e.target.value })}
                      className="w-full border border-slate-300 rounded p-2 pl-8 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div className="mb-4">
                  <label className="block text-sm font-bold text-slate-600 mb-1">Variants (Optional)</label>
                  <p className="text-xs text-slate-500 mb-2">Comma separated list of sizes or types (e.g., "Regular, Medium, Large"). Leave blank to use "Regular" automatically.</p>
                  <input 
                    type="text" 
                    value={addFormData.variants} 
                    onChange={(e) => setAddFormData({ ...addFormData, variants: e.target.value })}
                    className="w-full border border-slate-300 rounded p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="Regular, Medium, Large"
                  />
                </div>
              </div>

              <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex justify-end gap-3 shrink-0">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-5 py-2 font-bold text-slate-600 hover:bg-slate-200 rounded transition-colors">Cancel</button>
                <button type="submit" className="px-5 py-2 font-bold bg-blue-600 hover:bg-blue-700 text-white rounded shadow-sm transition-colors">Add Product</button>
              </div>
            </form>
          </div>
        </div>
      )}
      </>
      )}

      {settingsTab === 'STAFF' && (
        <div className="flex-1 overflow-y-auto p-8">
          <div className="bg-white rounded shadow-sm border border-slate-200">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-100 text-slate-500 uppercase font-black text-xs">
                <tr>
                  <th className="px-6 py-4">Name</th>
                  <th className="px-6 py-4">Role</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {staff.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4 font-bold text-slate-800">{s.name}</td>
                    <td className="px-6 py-4 font-bold">{s.role}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${s.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {s.is_active ? 'ACTIVE' : 'SUSPENDED'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right flex justify-end gap-4 items-center">
                        {s.id !== currentUserId && (
                          <button 
                            onClick={() => handleDeleteStaff(s.id, s.name)} 
                            className="text-red-500 hover:text-red-700"
                            title="Delete Staff"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                        <button onClick={() => { setEditingStaffId(s.id); setStaffForm({ name: s.name, role: s.role, pin_code: '', is_active: s.is_active }); setShowStaffModal(true); }} className="text-blue-600 hover:text-blue-800 font-bold text-xs uppercase tracking-wider">
                        <Edit2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Table Management Tab */}
      {settingsTab === 'TABLES' && (
        <div className="flex-1 overflow-y-auto p-6 md:p-8 max-w-6xl mx-auto w-full space-y-6">
          {/* Floor Plan Setup Card */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg">
                <LayoutGrid size={24} />
              </div>
              <div>
                <h2 className="text-xl font-black text-slate-800">Floor Plan Setup</h2>
                <p className="text-slate-500 text-sm font-medium">Configure and regenerate the physical dining tables in your cafe</p>
              </div>
            </div>

            <div className="mt-6 p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex-1">
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Total Tables Count
                </label>
                <div className="flex items-center gap-3">
                  <input 
                    type="number"
                    min="1"
                    max="100"
                    value={tableCountInput}
                    onChange={(e) => setTableCountInput(e.target.value)}
                    className="w-32 border border-slate-300 rounded-lg p-2.5 font-black text-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  />
                  <button 
                    onClick={handleGenerateTables}
                    disabled={tableLoading}
                    className="bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold py-2.5 px-6 rounded-lg shadow-sm transition-all flex items-center gap-2"
                  >
                    {tableLoading ? 'Generating...' : 'Generate Tables'}
                  </button>
                </div>
              </div>
              <div className="text-xs text-slate-500 font-semibold md:max-w-xs">
                ⚠️ Empty tables will be regenerated sequentially (Table 1, Table 2, etc.). Any tables with active, unsettled orders are safely preserved.
              </div>
            </div>
          </div>

          {/* Current Tables Floor Plan List */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-black text-slate-800">Active Floor Plan ({tableList.length} Tables)</h3>
                <p className="text-slate-500 text-xs font-semibold">Live table layout as seen on the main dashboard</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {tableList.map((t) => (
                <div 
                  key={t.id} 
                  className={`border rounded-lg p-3 flex flex-col justify-between h-24 relative transition-shadow hover:shadow-md ${
                    t.is_occupied ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <span className="font-black text-slate-800 text-base">{t.name}</span>
                    {!t.is_occupied ? (
                      <button 
                        onClick={() => handleDeleteTableItem(t)}
                        className="text-slate-400 hover:text-red-600 p-1 rounded transition-colors"
                        title="Delete Table"
                      >
                        <Trash2 size={16} />
                      </button>
                    ) : (
                      <button 
                        onClick={() => handleToggleOccupied(t)}
                        className="text-[10px] bg-amber-200 hover:bg-amber-300 text-amber-800 font-bold px-1.5 py-0.5 rounded cursor-pointer transition-colors"
                        title="Click to mark table Available"
                      >
                        BUSY (Free)
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${t.is_occupied ? 'bg-amber-500' : 'bg-green-500'}`}></span>
                    <span className="text-[11px] font-bold text-slate-500 uppercase">
                      {t.is_occupied ? 'Occupied' : 'Available'}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {tableList.length === 0 && (
              <div className="py-12 text-center text-slate-400 font-bold">
                No tables generated yet. Use the generator above to set up your floor plan.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Printer Setup Tab */}
      {settingsTab === 'PRINTER' && (() => {
        const activePrinterName = printerConfig.printer_name || printerConfig.resolved_printer;
        const activePrinterObj = printers.find(p => p.name === activePrinterName);
        const isDirectReady = printerConfig.mode !== 'BROWSER' && Boolean(printerConfig.resolved_printer);
        const hasIssue = Boolean(activePrinterObj?.port_warning || activePrinterObj?.is_offline);
        return (
        <div className="flex-1 overflow-y-auto p-6 md:p-8 max-w-2xl mx-auto w-full">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 md:p-7 space-y-6">
            {/* Simple Header + Ready Status */}
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="flex items-center gap-3.5">
                <div className={`p-3 rounded-xl ${isDirectReady && !hasIssue ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-700'}`}>
                  <Printer size={24} />
                </div>
                <div>
                  <h2 className="text-xl font-black text-slate-900">Receipt Printer</h2>
                  <p className="text-sm font-semibold text-slate-500">
                    {activePrinterName ? activePrinterName : 'Browser Print'}
                  </p>
                </div>
              </div>
              <span className={`px-3.5 py-1.5 rounded-full text-xs font-black shrink-0 ${
                hasIssue
                  ? 'bg-red-100 text-red-700'
                  : isDirectReady
                  ? 'bg-green-100 text-green-700'
                  : 'bg-amber-100 text-amber-800'
              }`}>
                {hasIssue ? 'Check Printer' : isDirectReady ? 'Ready' : 'Browser Mode'}
              </span>
            </div>

            {/* Only surface warning when there is an actual printer/port problem */}
            {activePrinterObj?.port_warning && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 font-bold">
                ⚠️ {activePrinterObj.port_warning}
              </div>
            )}

            {/* Clean Core Settings */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">Printer</label>
                <select
                  value={printerConfig.printer_name || ''}
                  onChange={(e) => setPrinterConfig({ ...printerConfig, printer_name: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl p-3 font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Auto-Detect Thermal Printer</option>
                  {printers.map(p => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5">Print Method</label>
                <select
                  value={printerConfig.mode || 'AUTO'}
                  onChange={(e) => setPrinterConfig({ ...printerConfig, mode: e.target.value })}
                  className="w-full border border-slate-300 rounded-xl p-3 font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="AUTO">Automatic (Direct Thermal, Browser Fallback)</option>
                  <option value="DIRECT">Direct Thermal Printer Only</option>
                  <option value="BROWSER">Browser Print Dialog</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-sm text-slate-800 cursor-pointer hover:bg-slate-100 transition-colors">
                  <span>Auto-Cut Paper</span>
                  <input
                    type="checkbox"
                    checked={Boolean(printerConfig.auto_cut)}
                    onChange={(e) => setPrinterConfig({ ...printerConfig, auto_cut: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>
                <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-sm text-slate-800 cursor-pointer hover:bg-slate-100 transition-colors">
                  <span>Open Cash Drawer</span>
                  <input
                    type="checkbox"
                    checked={Boolean(printerConfig.open_drawer)}
                    onChange={(e) => setPrinterConfig({ ...printerConfig, open_drawer: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>
              </div>
            </div>

            {/* Primary Actions */}
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                onClick={handleSavePrinterConfig}
                disabled={printerSaving}
                className="flex-1 min-w-[160px] bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white font-bold py-3 px-6 rounded-xl shadow-sm transition-colors"
              >
                {printerSaving ? 'Saving...' : 'Save Settings'}
              </button>
              <button
                onClick={handleTestPrint}
                className="bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-6 rounded-xl shadow-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Printer size={18} /> Test Print
              </button>
            </div>

            {/* Optional Collapsible Advanced Section */}
            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowAdvancedPrinter(prev => !prev)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-400 hover:text-slate-700 py-1 transition-colors"
              >
                <span>Advanced Options &amp; Troubleshooting</span>
                <ChevronDown size={16} className={`transition-transform ${showAdvancedPrinter ? 'rotate-180' : ''}`} />
              </button>

              {showAdvancedPrinter && (
                <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Driver Engine</label>
                    <select
                      value={printerConfig.print_engine || 'GDI'}
                      onChange={(e) => setPrinterConfig({ ...printerConfig, print_engine: e.target.value })}
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="GDI">Windows Driver (GDI)</option>
                      <option value="RAW">Raw ESC/POS Pass-Through</option>
                    </select>
                  </div>

                  <label className="flex items-center justify-between font-bold text-xs text-slate-700 cursor-pointer">
                    <span>Force Hardware Cut Between KOT &amp; Bill (GDI)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(printerConfig.force_gdi_cut)}
                      onChange={(e) => setPrinterConfig({ ...printerConfig, force_gdi_cut: e.target.checked })}
                      className="w-4 h-4 accent-blue-600"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 text-xs text-slate-500 font-semibold">
                    <span>
                      {activePrinterObj
                        ? `Port: ${activePrinterObj.port || 'Unknown'} • Queue: ${activePrinterObj.jobs}`
                        : 'No physical port detected'}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearQueue}
                      className="bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold py-1.5 px-3 rounded-lg"
                    >
                      Clear Queue
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Add Single Table Modal */}
      {showAddSingleTableModal && (
        <div className="fixed inset-0 bg-black/60 flex justify-center items-center z-[100]">
          <div className="bg-white rounded-xl p-6 shadow-xl w-80">
            <h2 className="text-xl font-bold mb-4">Add Single Table</h2>
            <form onSubmit={handleCreateSingleTable}>
              <input 
                type="text" 
                value={singleTableName}
                onChange={(e) => setSingleTableName(e.target.value)}
                placeholder="e.g. Table 9 or Patio 1" 
                className="w-full border border-slate-300 p-2.5 rounded-lg mb-4 focus:outline-none focus:ring-2 focus:ring-blue-500 font-bold"
                autoFocus
                required
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAddSingleTableModal(false)} className="px-4 py-2 bg-slate-200 rounded-lg font-bold">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold">Add Table</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff Modal */}
      {showStaffModal && (
        <div className="fixed inset-0 bg-black/60 flex justify-center items-center z-[100]">
          <div className="bg-white rounded p-6 shadow-xl w-96">
            <h2 className="text-xl font-black text-slate-800 mb-4">{editingStaffId ? 'Edit Staff' : 'Add Staff'}</h2>
            <form onSubmit={handleStaffSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase">Name</label>
                <input type="text" required value={staffForm.name} onChange={e => setStaffForm({...staffForm, name: e.target.value})} className="w-full border p-2 rounded mt-1 font-bold" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase">Role</label>
                <select value={staffForm.role} onChange={e => setStaffForm({...staffForm, role: e.target.value})} className="w-full border p-2 rounded mt-1 font-bold">
                  <option value="CASHIER">CASHIER</option>
                  <option value="MANAGER">MANAGER</option>
                  <option value="OWNER">OWNER</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase">PIN Code (4-digits)</label>
                <input type="password" required={!editingStaffId} minLength="4" maxLength="4" placeholder={editingStaffId ? 'Leave blank to keep unchanged' : '****'} value={staffForm.pin_code} onChange={e => setStaffForm({...staffForm, pin_code: e.target.value})} className="w-full border p-2 rounded mt-1 font-bold tracking-widest text-lg text-center" />
              </div>
              <div className="flex items-center gap-2 mt-4">
                <input type="checkbox" checked={staffForm.is_active} onChange={e => setStaffForm({...staffForm, is_active: e.target.checked})} id="is_active" className="w-4 h-4 cursor-pointer" />
                <label htmlFor="is_active" className="text-sm font-bold text-slate-700 cursor-pointer select-none">Active / Allowed to Login</label>
              </div>
              <div className="flex justify-end gap-2 pt-4">
                <button type="button" onClick={() => setShowStaffModal(false)} className="px-4 py-2 bg-slate-200 rounded font-bold">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded font-bold">Save Staff</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

