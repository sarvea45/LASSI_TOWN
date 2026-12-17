import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api';
import useStore from '../store/useStore';
import useMenuRealtime from '../hooks/useMenuRealtime';
import { formatTimeAMPM } from '../utils/dateTime';
import { ArrowLeft, Plus, Minus, Trash2, UtensilsCrossed, Search, Pause, Activity, ListOrdered, RefreshCw, Scissors, Gift, StickyNote } from 'lucide-react';
import NotepadModal from '../components/common/NotepadModal';

export default function POS() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCategory, setActiveCategory] = useState('');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showMobileCart, setShowMobileCart] = useState(false);
  const [toast, setToast] = useState('');
  
  // Modals
  const [showSettleModal, setShowSettleModal] = useState(false);
  const [amountReceived, setAmountReceived] = useState('');
  
  const [showDiscountModal, setShowDiscountModal] = useState(false);
  const [discountType, setDiscountTypeModal] = useState('PERCENT'); // PERCENT or FLAT
  const [discountValue, setDiscountValueModal] = useState('');

  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitCount, setSplitCount] = useState(2);

  const [paymentMethod, setPaymentMethod] = useState('CASH');
  
  const searchInputRef = useRef(null);
  const navigate = useNavigate();

  const { 
    tables, activeTableId, 
    addToTable, removeFromTable, updateTableQty, clearTable, setOrderConfig,
    markTableKOTPrinted, markTableBillPrinted, setDiscount, toggleNC,
    heldOrders, holdOrder, resumeOrder
  } = useStore();

  const [showLiveView, setShowLiveView] = useState(false);
  const [showOrdersDrawer, setShowOrdersDrawer] = useState(false);
  const [todayOrders, setTodayOrders] = useState([]);
  const [directPrinterActive, setDirectPrinterActive] = useState(false);
  const [togglingProductId, setTogglingProductId] = useState(null);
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

  const fetchPrinterStatus = async () => {
    try {
      const res = await api.getPrinters();
      const cfg = res.data?.config || {};
      const active = cfg.mode !== 'BROWSER' && Boolean(cfg.resolved_printer);
      setDirectPrinterActive(active);
      return active;
    } catch (e) {
      return false;
    }
  };

  const fetchTodayOrders = async () => {
    try {
      const res = await api.get('/api/orders/daily');
      setTodayOrders(res.data.transactions);
    } catch (e) { console.error(e); }
  };

  const handleHold = () => {
    if (cart.length === 0) return;
    holdOrder(activeTableId);
    setToast('Order placed on Hold');
    setTimeout(() => setToast(''), 2000);
    navigate('/');
  };

  const activeData = tables[activeTableId] || tables['DIRECT'];
  const cart = activeData.cart || [];
  const orderConfig = activeData.orderConfig;
  const isNC = activeData.isNC || false;
  const discount = activeData.discount || { type: 'NONE', value: 0 };

  useEffect(() => {
    fetchProducts();
    fetchPrinterStatus();
    fetchOpenNotesCount();
    if (searchInputRef.current) searchInputRef.current.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (selectedProduct || showSettleModal || showDiscountModal || showSplitModal || showNotesModal) return; 
      if (e.key === 'F4') { e.preventDefault(); handleKOT(); }
      if (e.key === 'F8') { e.preventDefault(); handleKOTOnly(); }
      if (e.key === 'F9') { e.preventDefault(); openSettleModal(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart, selectedProduct, showSettleModal, showDiscountModal, showSplitModal, showNotesModal]);

  const fetchProducts = async () => {
    try {
      const res = await api.get('/api/menu/products');
      setProducts(res.data);
      const uniqueCats = [...new Set(res.data.map(p => p.category))];
      setCategories(uniqueCats);
      setActiveCategory(prev => (prev && uniqueCats.includes(prev)) ? prev : (uniqueCats[0] || ''));
    } catch (err) {
      console.error(err);
    }
  };

  const { isLive: isMenuLive } = useMenuRealtime({
    onAvailabilityChange: ({ product_id, name, is_active }) => {
      setProducts(prev => prev.map(p => (p.id === product_id ? { ...p, is_active } : p)));
      setToast(`${name || 'Item'} is now ${is_active ? 'IN STOCK (ON)' : 'OUT OF STOCK (OFF)'}`);
      setTimeout(() => setToast(''), 2500);
    },
    onMenuUpdated: () => {
      fetchProducts();
    }
  });

  const handleToggleAvailability = async (e, product) => {
    e.stopPropagation();
    const nextActive = !product.is_active;
    setTogglingProductId(product.id);
    setProducts(prev => prev.map(p => (p.id === product.id ? { ...p, is_active: nextActive } : p)));
    try {
      const res = await api.toggleProductAvailability(product.id, nextActive);
      setProducts(prev => prev.map(p => (p.id === product.id ? res.data : p)));
      setToast(`${product.name} marked ${nextActive ? 'IN STOCK (ON)' : 'OUT OF STOCK (OFF)'}`);
      setTimeout(() => setToast(''), 2000);
    } catch (err) {
      setProducts(prev => prev.map(p => (p.id === product.id ? { ...p, is_active: product.is_active } : p)));
      setToast(err.response?.data?.detail || 'Failed to update item availability');
      setTimeout(() => setToast(''), 2500);
    } finally {
      setTogglingProductId(null);
    }
  };

  const handleProductClick = (product) => {
    if (!product.is_active) {
      setToast(`${product.name} is OUT OF STOCK. Turn ON its switch to sell.`);
      setTimeout(() => setToast(''), 2000);
      return;
    }
    if (product.variants.length === 1) {
      addToTable(activeTableId, {
        variant_id: product.variants[0].id,
        name: product.name,
        price: parseFloat(product.variants[0].base_price),
        special_notes: ''
      });
    } else if (product.variants.length > 1) {
      setSelectedProduct(product);
    }
  };

  const handleVariantSelect = (variant) => {
    addToTable(activeTableId, {
      variant_id: variant.id,
      name: `${selectedProduct.name}`,
      price: parseFloat(variant.base_price),
      special_notes: variant.variant_name
    });
    setSelectedProduct(null);
    if (searchInputRef.current) searchInputRef.current.focus();
  };

  const getRelevanceScore = (product, query) => {
    if (!query) return 0;
    const q = query.trim().toLowerCase();
    const pName = product.name.toLowerCase();
    const pCat = product.category.toLowerCase();
    const variantNames = product.variants.map(v => v.variant_name.toLowerCase()).join(' ');

    if (pName === q) return 100;
    if (pCat === q) return 80;
    if (pName.startsWith(q)) return 75;
    if (pCat.includes(q)) return 60;

    const searchTarget = pName + " " + variantNames;
    const words = q.split(/\s+/);
    if (words.every(w => searchTarget.includes(w))) return 50;
    
    return 0;
  };

  const getFilteredProducts = () => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return products
        .filter(p => p.category === activeCategory)
        .sort((a, b) => Number(b.is_active) - Number(a.is_active));
    }
    
    // Score all matching products (keep active items ranked before out-of-stock items)
    const scored = products
      .map(p => ({ product: p, score: getRelevanceScore(p, q) }))
      .filter(item => item.score > 0);
      
    scored.sort((a, b) => {
      if (b.product.is_active !== a.product.is_active) {
        return Number(b.product.is_active) - Number(a.product.is_active);
      }
      return b.score - a.score;
    });
    
    return scored.map(item => item.product);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = searchQuery.trim().toLowerCase();
      if (!q) return;
      
      const filtered = getFilteredProducts();
      if (filtered.length > 0) {
        const topItem = filtered[0];
        if (getRelevanceScore(topItem, q) === 100) {
          handleProductClick(topItem);
          setSearchQuery('');
          if (searchInputRef.current) searchInputRef.current.focus();
        } else {
          setToast('No exact match found (Score 100). Please select manually.');
          setTimeout(() => setToast(''), 2000);
        }
      } else {
        setToast('No items found.');
        setTimeout(() => setToast(''), 2000);
      }
    }
  };

  // Math
  const rawSubtotal = cart.reduce((acc, item) => acc + (item.price * item.qty), 0);
  let discountAmount = 0;
  if (discount.type === 'PERCENT') discountAmount = rawSubtotal * (discount.value / 100);
  if (discount.type === 'FLAT') discountAmount = discount.value;
  
  const subtotal = Math.max(0, rawSubtotal - discountAmount);
  const cgst = subtotal * 0.025;
  const sgst = subtotal * 0.025;
  let total = subtotal + cgst + sgst;
  
  if (isNC) {
    total = 0; // Non-Chargeable drops total to 0
  }

  const getLiveMetrics = () => {
    let activeTablesCount = 0;
    let totalUnsettled = 0;
    let kotItems = 0;
    let pendingTakeawayDelivery = (heldOrders || []).length;
    const activeTableList = [];

    // Calculate from heldOrders too with optional chaining
    (heldOrders || []).forEach(ho => {
      let hoSub = 0;
      (ho?.cart || []).forEach(item => { hoSub += ((item?.price || 0) * (item?.qty || 0)); });
      let hoNet = hoSub * 1.05; // rough tax
      totalUnsettled += hoNet;
      activeTableList.push({
        id: 'HELD ' + (ho?.id || '').slice(-4),
        order_type: ho?.orderConfig?.order_type || 'UNKNOWN',
        startTime: ho?.timestamp ? new Date(ho.timestamp).getTime() : Date.now(),
        netTotal: hoNet || 0,
        status: 'ON HOLD'
      });
    });

    Object.values(tables || {}).forEach(t => {
      if (t?.cart?.length > 0) {
        if (t.id !== 'DIRECT') activeTablesCount++;
        else pendingTakeawayDelivery++;
        
        let tableSubtotal = 0;
        t.cart.forEach(item => {
          tableSubtotal += ((item?.price || 0) * (item?.qty || 0));
          if (item?.printed_in_kot) kotItems += (item?.qty || 0);
        });

        let discountAmt = 0;
        const discType = t?.discount?.type || 'NONE';
        const discVal = t?.discount?.value || 0;
        
        if (discType === 'PERCENT') discountAmt = tableSubtotal * (discVal / 100);
        if (discType === 'FLAT') discountAmt = discVal;
        
        let subAfterDiscount = Math.max(0, tableSubtotal - discountAmt);
        
        let tableNet = subAfterDiscount * 1.05;
        if (t?.isNC) tableNet = 0;
        
        totalUnsettled += (tableNet || 0);

        activeTableList.push({
          id: t?.id || 'UNKNOWN',
          order_type: t?.orderConfig?.order_type || 'UNKNOWN',
          startTime: t?.startTime || Date.now(),
          netTotal: tableNet || 0,
          status: t?.status || 'UNKNOWN'
        });
      }
    });

    return { activeTablesCount, totalUnsettled, kotItems, pendingTakeawayDelivery, activeTableList };
  };

  const liveMetrics = React.useMemo(() => {
    if (!showLiveView) return null;
    return getLiveMetrics();
  }, [showLiveView, tables, heldOrders]);

  const doPrint = (itemsToPrint, printMode = 'BILL_ONLY', displayId = null, billItemsOverride = null, existingWindow = null) => {
    const billItemsList = billItemsOverride || itemsToPrint;
    if (itemsToPrint.length === 0 && billItemsList.length === 0) return;
    const printWindow = existingWindow || window.open('', '_blank', 'width=400,height=600');
    if (!printWindow) {
      alert("Popup blocked! Please allow popups for this site to print receipts.");
      return;
    }
    
    const now = new Date();
    const dateStr = `${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear().toString().slice(-2)} ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
    
    const tokenNo = activeTableId !== 'DIRECT' ? `T-${activeTableId}` : "DIRECT";
    const billNo = displayId || "ESTIMATE";
    const cashierName = "Admin";
    const kotTotalQty = itemsToPrint.reduce((acc, item) => acc + item.qty, 0);
    const totalQty = billItemsList.reduce((acc, item) => acc + item.qty, 0);
    const dashedLine = `<div style="border-top: 1px dashed #000; margin: 5px 0;"></div>`;
    const includeKOT = printMode === 'BOTH' || printMode === 'KOT_ONLY';
    const includeBill = printMode === 'BOTH' || printMode === 'BILL_ONLY';

    let kotItemsHtml = '';
    if (includeKOT) {
      kotItemsHtml = itemsToPrint.map(item => `
        <div style="display: flex; justify-content: space-between;">
          <span style="flex: 1; text-align: left;">${item.name}</span>
          <span style="flex: 0 0 30%; text-align: center;">${item.special_notes || '-'}</span>
          <span style="flex: 0 0 15%; text-align: right;">${item.qty}</span>
        </div>
      `).join('');
    }

    let billItemsHtml = '';
    if (includeBill) {
      billItemsHtml = billItemsList.map((item, idx) => `
        <div style="display: flex; justify-content: space-between; margin-bottom: 4px; font-size: 15px; font-weight: bold;">
          <span style="flex: 0 0 10%; text-align: left;">${idx + 1}</span>
          <span style="flex: 1; text-align: left;">${item.name}</span>
          <span style="flex: 0 0 14%; text-align: center;">${item.qty}</span>
          <span style="flex: 0 0 21%; text-align: right;">${item.price.toFixed(2)}</span>
          <span style="flex: 0 0 22%; text-align: right;">${(item.price * item.qty).toFixed(2)}</span>
        </div>
      `).join('');
    }

    printWindow.document.open();
    printWindow.document.write(`
      <html>
        <head>
          <title>Receipt</title>
          <style>
              @page { margin: 0; }
              body { font-family: 'Courier New', Courier, monospace; width: 80mm; margin: 0 auto; padding: 10px; font-size: 14px; line-height: 1.3; color: #000; background: #fff; }
              .center { text-align: center; }
              .bold { font-weight: bold; }
              .flex-between { display: flex; justify-content: space-between; }
              @media print { 
                @page { margin: 0; }
                body { 
                  width: 80mm !important; 
                  margin: 0 !important; 
                  padding: 0 !important; 
                  color: #000 !important;
                  background: #fff !important;
                  -webkit-print-color-adjust: exact;
                }
                .page-break { page-break-after: always; } 
                nav, button, header, footer, .no-print { display: none !important; }
              }
            </style>
        </head>
        <body>
          ${!includeKOT ? '' : `
          <div class="center">
            <div>${dateStr}</div>
            <div class="bold" style="font-size: 16px; margin-top: 5px;">KOT - ${tokenNo}</div>
            <div style="margin-top: 5px;">${orderConfig.order_type === 'DINE_IN' ? 'Dine In' : 'Takeaway'}</div>
            ${orderConfig.order_type === 'DINE_IN' ? `<div class="bold">Table No: ${orderConfig.table_number || 'N/A'}</div>` : ''}
          </div>
          ${dashedLine}
          <div style="display: flex; justify-content: space-between; font-weight: bold;">
            <span style="flex: 1; text-align: left;">Item</span>
            <span style="flex: 0 0 30%; text-align: center;">Special Note</span>
            <span style="flex: 0 0 15%; text-align: right;">Qty.</span>
          </div>
          ${dashedLine}
          ${kotItemsHtml}
          ${dashedLine}
          <div class="flex-between bold"><span></span><span>Total Qty: ${kotTotalQty}</span></div>
          `}
          
          ${!includeBill ? '' : `
          ${includeKOT ? '<br><br><div style="page-break-after: always;"></div>' : ''}
          <div style="font-size: 15px;">
          <div class="center bold" style="font-size: 24px; text-transform: uppercase;">Lassi town</div>
          <div class="center" style="font-size: 13px; margin: 5px 0;">D.no 10-57/1, Near SKBR Collage Road,<br>Amalapuram, Edarapalle-533201.</div>
          <div class="center bold" style="font-size: 13px;">G.S.T - 37CSKPN0627A1ZZ</div>
          ${isNC ? `<div class="center bold" style="font-size: 18px; margin-top: 5px;">*** NON-CHARGEABLE (NC) ***</div>` : ''}
          ${!displayId && !isNC ? `<div class="center bold" style="font-size: 18px; margin-top: 5px;">*** ESTIMATE ***</div>` : ''}
          ${dashedLine}
          <div style="font-size: 14px;">Name: </div>
          ${dashedLine}
          <div style="display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 14px; font-weight: bold;">
            <span style="flex: 1;">Date: ${dateStr.split(' ')[0]} ${dateStr.split(' ')[1]}</span>
            <span style="flex: 1; text-align: right;">${orderConfig.order_type === 'DINE_IN' ? 'Dine In' : 'Takeaway'}: ${orderConfig.table_number || ''}</span>
          </div>
          <div style="display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 14px; font-weight: bold;">
            <span style="flex: 1;">Cashier: ${cashierName}</span>
            <span style="flex: 1; text-align: right;">Bill No.: ${billNo}</span>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 14px; font-weight: bold;">
            <span style="flex: 1;">Token No.: ${tokenNo}</span><span style="flex: 1;"></span>
          </div>
          ${dashedLine}
          <div style="display: flex; justify-content: space-between; font-weight: bold; font-size: 15px;">
            <span style="flex: 0 0 10%; text-align: left;">No.</span>
            <span style="flex: 1; text-align: left;">Item</span>
            <span style="flex: 0 0 14%; text-align: center;">Qty</span>
            <span style="flex: 0 0 21%; text-align: right;">Price</span>
            <span style="flex: 0 0 22%; text-align: right;">Amt</span>
          </div>
          ${dashedLine}
          ${billItemsHtml}
          ${dashedLine}
          <div class="flex-between bold" style="font-size: 15px;">
            <span>Total Qty: ${totalQty}</span>
            <span>Sub Total ₹${rawSubtotal.toFixed(2)}</span>
          </div>
          ${discountAmount > 0 ? `
          <div class="flex-between bold" style="font-size: 14px;">
            <span>Discount</span>
            <span>-${discountAmount.toFixed(2)}</span>
          </div>
          ` : ''}
          <div class="flex-between bold" style="font-size: 14px;">
            <span>CGST (2.5%)</span>
            <span>${cgst.toFixed(2)}</span>
          </div>
          <div class="flex-between bold" style="font-size: 14px;">
            <span>SGST (2.5%)</span>
            <span>${sgst.toFixed(2)}</span>
          </div>
          ${dashedLine}
          <div class="flex-between bold" style="font-size: 20px; margin: 4px 0;">
            <span></span>
            <span>Grand Total ₹${total.toFixed(2)}</span>
          </div>
          ${dashedLine}
          <div class="center bold" style="margin-top: 10px; font-size: 15px;">
            ${!displayId ? 'NOT PAID' : 'Thank you<br>Visit again..!'}
          </div>
          </div>
          `}
        </body>
      </html>
    `);
    printWindow.document.close();
    
    // YIELD THE THREAD: Allow React to clear the UI before hijacking the browser with the print dialog
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
      printWindow.close();
      window.focus(); // RESTORE FOCUS to the POS window
    }, 300);
  };

  const buildPrintPayload = (itemsList, extra = {}) => ({
    token_no: activeTableId !== 'DIRECT' ? `T-${activeTableId}` : 'DIRECT',
    display_id: null,
    order_type: orderConfig.order_type,
    table_number: orderConfig.table_number ? String(orderConfig.table_number) : '',
    payment_method: isNC ? 'CASH' : paymentMethod,
    is_nc: isNC,
    raw_subtotal: rawSubtotal,
    discount_amount: discountAmount,
    cgst,
    sgst,
    total,
    items: itemsList.map(i => ({
      name: i.name,
      qty: i.qty,
      price: Number(i.price || 0),
      special_notes: i.special_notes || ''
    })),
    ...extra
  });

  const handleKOT = async () => {
    const unprinted = cart.filter(i => !i.printed_in_kot);
    if (unprinted.length === 0) {
      setToast('No new items to KOT!');
      setTimeout(() => setToast(''), 2000);
      return;
    }

    if (directPrinterActive) {
      try {
        const res = await api.printKOTDirect(buildPrintPayload(unprinted, {
          include_bill: true,
          bill_items: cart.map(i => ({
            name: i.name,
            qty: i.qty,
            price: Number(i.price || 0),
            special_notes: i.special_notes || ''
          }))
        }));
        if (res.data?.printed_directly) {
          markTableKOTPrinted(activeTableId);
          setToast(`KOT & Bill sent to ${res.data.printer}`);
          setTimeout(() => setToast(''), 2500);
          return;
        }
      } catch (err) {
        alert(err.response?.data?.detail || 'Direct KOT & Bill print failed. Opening browser print instead.');
      }
    }

    markTableKOTPrinted(activeTableId);
    setToast('KOT & Bill Printed');
    setTimeout(() => setToast(''), 2000);
    doPrint(unprinted, 'BOTH', null, cart);
  };

  const handleKOTOnly = async () => {
    const unprinted = cart.filter(i => !i.printed_in_kot);
    if (unprinted.length === 0) {
      setToast('No new items to KOT!');
      setTimeout(() => setToast(''), 2000);
      return;
    }

    if (directPrinterActive) {
      try {
        const res = await api.printKOTDirect(buildPrintPayload(unprinted, { include_bill: false }));
        if (res.data?.printed_directly) {
          markTableKOTPrinted(activeTableId);
          setToast(`KOT sent to ${res.data.printer}`);
          setTimeout(() => setToast(''), 2500);
          return;
        }
      } catch (err) {
        alert(err.response?.data?.detail || 'Direct KOT print failed. Opening browser print instead.');
      }
    }

    markTableKOTPrinted(activeTableId);
    setToast('KOT Printed');
    setTimeout(() => setToast(''), 2000);
    doPrint(unprinted, 'KOT_ONLY');
  };

  const handleSettle = async () => {
    if (cart.length === 0) return;
    try {
      const payload = {
        order_type: orderConfig.order_type,
        table_number: orderConfig.order_type === 'DINE_IN' ? parseInt(orderConfig.table_number) || null : null,
        order_source: 'IN_STORE',
        payment_method: isNC ? 'CASH' : paymentMethod,
        discount_amount: discountAmount,
        is_nc: isNC,
        items: cart.map(i => ({ variant_id: i.variant_id, qty: i.qty, special_notes: i.special_notes }))
      };

      const res = await api.post('/api/orders', payload);

      // 1. Close modal if open
      setShowSettleModal(false);

      // 2. Clear the active cart state
      clearTable(activeTableId);

      // 3. Reset table status to unoccupied (if applicable)
      if (activeTableId !== 'DIRECT') {
        try {
          await api.updateTableStatus(activeTableId, false);
        } catch (e) {
          console.error('Failed to update table status:', e);
        }
      }

      // 4. Show success toast notification
      setToast(`Order ${res.data?.display_id || ''} settled successfully!`);
      setTimeout(() => setToast(''), 2500);

      // 5. Navigate back to dashboard/floor plan
      navigate('/');
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed to settle order');
    }
  };

  const openSettleModal = () => {
    if (cart.length === 0) return;
    setPaymentMethod('CASH');
    setAmountReceived('');
    setShowSettleModal(true);
  };

  const handleSettleConfirm = handleSettle;

  const applyDiscount = () => {
    const val = parseFloat(discountValue);
    if (!isNaN(val) && val >= 0) {
      setDiscount(activeTableId, discountType, val);
    }
    setShowDiscountModal(false);
  };

  return (
    <div className="flex flex-col h-full bg-slate-200 select-none font-sans relative">
      
      {/* Top Petpooja Navigation Bar */}
      <header className="shrink-0 flex flex-wrap md:flex-nowrap items-center justify-between px-2 md:px-4 py-2 bg-slate-900 text-white z-10 shadow min-h-[56px] gap-2">
        <div className="font-bold text-lg text-orange-500 whitespace-nowrap tracking-wide uppercase">
          {activeTableId === 'DIRECT' ? `DIRECT (${orderConfig.order_type})` : `TABLE ${activeTableId}`}
        </div>

        <div className="flex-1 max-w-xl mx-4 relative">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              ref={searchInputRef}
              type="text" 
              placeholder="Search Item / Short Code (e.g. 101)" 
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setActiveCategory('All'); }}
              onKeyDown={handleSearchKeyDown}
              className="w-full bg-slate-800 border-none text-white px-10 py-2 rounded shadow-inner focus:outline-none focus:ring-2 focus:ring-orange-500 placeholder-slate-500 font-bold"
            />
          </div>
        </div>

        {/* Top Right Utilities */}
        <div className="flex gap-2">
          <button onClick={handleHold} className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 px-3 py-1 rounded text-xs font-bold transition-colors">
            <Pause size={14} /> Hold
          </button>
          <button 
            onClick={() => setShowLiveView(true)} 
            className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 px-3 py-1 rounded text-xs font-bold transition-colors text-green-400"
          >
            <Activity size={14} /> Live View
          </button>
          <button 
            onClick={() => {
              fetchTodayOrders();
              setShowOrdersDrawer(true);
            }}
            className="flex items-center gap-1 bg-slate-800 hover:bg-slate-700 px-3 py-1 rounded text-xs font-bold transition-colors text-blue-400"
          >
            <ListOrdered size={14} /> Orders
          </button>
          <button
            onClick={() => setShowNotesModal(true)}
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 px-3 py-1 rounded text-xs font-bold transition-colors text-amber-300"
            title="Bookings, Tasks & Instructions Notepad"
          >
            <StickyNote size={14} /> Notepad
            {openNotesCount > 0 && (
              <span className="bg-amber-400 text-slate-950 text-[10px] font-black px-1.5 rounded-full">
                {openNotesCount}
              </span>
            )}
          </button>
          <button 
            onClick={async () => {
              await Promise.all([fetchProducts(), fetchTodayOrders()]);
              setToast('Local data synced with server');
              setTimeout(() => setToast(''), 2000);
            }} 
            className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 px-3 py-1 rounded text-xs font-bold transition-colors text-orange-400"
            title={isMenuLive ? 'Real-time item sync active' : 'Click to sync manually'}
          >
            <span className={`w-2 h-2 rounded-full ${isMenuLive ? 'bg-green-400 animate-pulse' : 'bg-slate-500'}`} />
            <RefreshCw size={14} /> Sync
          </button>
        </div>
      </header>

      {/* Body Split */}
      <div className="flex flex-col md:flex-row flex-1 overflow-hidden relative pb-16 md:pb-0">
        
        {/* Column 1: Category Sidebar */}
        <div className="hidden md:flex w-1/5 bg-slate-50 border-r border-slate-300 flex-col h-full overflow-y-auto scrollbar-hide shrink-0">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => { setActiveCategory(cat); setSearchQuery(''); }}
              className={`w-full text-left py-4 px-4 uppercase text-sm transition-colors border-b border-slate-200 shadow-sm ${
                activeCategory === cat 
                  ? 'bg-white border-l-4 border-red-600 text-black font-black' 
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 font-bold'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Column 2: Product Grid */}
        <div className="flex-1 bg-slate-200 h-full overflow-y-auto p-2">
          <div className="md:hidden flex overflow-x-auto gap-2 pb-2 mb-2 scrollbar-hide shrink-0">
              {categories.map(cat => (
                <button
                  key={cat + 'mob'}
                  onClick={() => setActiveCategory(cat)}
                  className={`whitespace-nowrap px-4 py-2 min-h-[44px] text-sm font-bold rounded-full ${activeCategory === cat ? 'bg-red-600 text-white' : 'bg-white text-slate-600 border border-slate-300'}`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2 content-start pb-24 md:pb-20">
            {getFilteredProducts().map(product => (
              <div
                key={product.id}
                role="button"
                tabIndex={0}
                onClick={() => handleProductClick(product)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleProductClick(product);
                  }
                }}
                className={`border text-xs font-bold flex flex-col justify-between p-2 h-24 transition-all shadow-sm rounded-sm cursor-pointer ${
                  product.is_active
                    ? 'bg-white border-slate-300 hover:bg-slate-50 active:scale-95'
                    : 'bg-slate-100 border-red-200 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between w-full gap-1">
                  {!product.is_active ? (
                    <span className="text-[9px] font-black text-red-600 bg-red-100 px-1.5 py-0.5 rounded uppercase tracking-tight">
                      Out
                    </span>
                  ) : product.variants.length === 1 ? (
                    <span className="text-[10px] text-slate-600 font-bold">₹{product.variants[0].base_price}</span>
                  ) : (
                    <span className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded">{product.variants.length} Var</span>
                  )}

                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(product.is_active)}
                    disabled={togglingProductId === product.id}
                    onClick={(e) => handleToggleAvailability(e, product)}
                    title={product.is_active ? 'Item ON — Click to mark Out of Stock' : 'Item OFF — Click to mark In Stock'}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black border transition-colors shrink-0 disabled:opacity-60 ${
                      product.is_active
                        ? 'bg-green-100 border-green-300 text-green-800 hover:bg-green-200'
                        : 'bg-red-100 border-red-300 text-red-700 hover:bg-red-200'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${product.is_active ? 'bg-green-600' : 'bg-red-500'}`} />
                    {product.is_active ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex-1 flex items-center justify-center text-center px-0.5">
                  <span className={`leading-tight line-clamp-2 ${product.is_active ? 'text-slate-900' : 'text-slate-500 line-through'}`}>
                    {product.name}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Column 3: Cart Sidebar (Right 30%) */}
          <div className={`${showMobileCart ? 'fixed inset-0 z-50 flex' : 'hidden'} md:flex md:relative w-full md:w-[30%] md:min-w-[400px] bg-white border-l border-slate-300 flex-col h-full shrink-0 z-20`}>
            {/* Mobile Cart Close Button */}
            <div className="md:hidden flex justify-between items-center bg-slate-900 text-white p-3">
               <span className="font-bold">Current Cart</span>
               <button onClick={() => setShowMobileCart(false)} className="px-4 py-2 bg-slate-700 rounded font-bold text-sm min-h-[44px]">Close / Back to Menu</button>
            </div>
          
          {toast && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-6 py-2 rounded shadow-2xl font-bold z-50">
              {toast}
            </div>
          )}

          {/* Top Tabs */}
          <div className="flex shrink-0 border-b border-slate-300">
            {['DINE_IN', 'DELIVERY', 'TAKEAWAY'].map(type => (
              <button
                key={type}
                onClick={() => setOrderConfig(activeTableId, { order_type: type })}
                className={`flex-1 py-2 text-xs font-black uppercase transition-colors ${
                  orderConfig.order_type === type ? 'bg-red-600 text-white shadow-inner' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {type.replace('_', ' ')}
              </button>
            ))}
          </div>

          {/* Cart Table Header */}
          <div className="flex px-3 py-2 bg-slate-200 border-b border-slate-300 text-[10px] font-black text-slate-700 shrink-0">
            <div className="flex-1">ITEMS</div>
            <div className="w-20 text-center">NOTES</div>
            <div className="w-20 text-center">QTY</div>
            <div className="w-16 text-right">PRICE</div>
          </div>

          {/* Cart Items List */}
          <div className="flex-1 overflow-y-auto">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400">
                <UtensilsCrossed size={48} className="mb-4 opacity-20" />
                <p className="text-sm font-bold">No Item Selected.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {cart.map((item, idx) => (
                  <div key={idx} className={`flex px-3 py-2 items-center hover:bg-slate-50 transition-colors ${item.printed_in_kot ? 'opacity-60' : 'bg-yellow-50'}`}>
                    <div className="flex-1 text-xs font-bold text-slate-900 leading-tight pr-1">
                      {item.name}
                      <button onClick={() => removeFromTable(activeTableId, item.variant_id, item.special_notes, item.printed_in_kot)} className="block text-red-500 mt-1 hover:text-red-700"><Trash2 size={12} /></button>
                    </div>
                    <div className="w-20 text-[10px] text-center text-slate-600 font-bold overflow-hidden text-ellipsis whitespace-nowrap">
                      {item.special_notes || '-'}
                    </div>
                    <div className="w-20 flex items-center justify-center gap-1">
                      <button onClick={() => updateTableQty(activeTableId, item.variant_id, item.special_notes, item.printed_in_kot, -1)} className="w-6 h-6 flex items-center justify-center bg-slate-200 rounded text-slate-700 font-bold hover:bg-slate-300"><Minus size={12} /></button>
                      <span className="font-bold text-sm w-4 text-center">{item.qty}</span>
                      <button onClick={() => updateTableQty(activeTableId, item.variant_id, item.special_notes, item.printed_in_kot, 1)} className="w-6 h-6 flex items-center justify-center bg-slate-200 rounded text-slate-700 font-bold hover:bg-slate-300"><Plus size={12} /></button>
                    </div>
                    <div className="w-16 text-right font-black text-slate-900 text-sm">
                      {(item.price * item.qty).toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Action Zone (Bottom) */}
          <div className="shrink-0 bg-slate-100 border-t border-slate-300 flex flex-col">
            
            <div className="px-3 py-2 border-b border-slate-200 flex justify-between items-center bg-white relative">
               <div className="text-[11px] text-slate-500 font-black">
                 SUB: ₹{rawSubtotal.toFixed(2)} 
                 {discountAmount > 0 && <span className="text-red-500 ml-1">(-₹{discountAmount.toFixed(2)})</span>} 
                 <br/> TAX: ₹{(cgst+sgst).toFixed(2)}
               </div>
               <div className="text-2xl font-black text-red-600 flex flex-col items-end">
                 {isNC && <span className="text-xs bg-red-100 text-red-600 px-2 rounded mb-1">NC APPLIED</span>}
                 ₹{total.toFixed(2)}
               </div>
            </div>

            {/* Row 1: Action Utils */}
            <div className="flex px-2 pt-2 gap-2">
              <button 
                onClick={() => setShowDiscountModal(true)} 
                className="flex-1 bg-white border border-slate-300 text-slate-700 py-1.5 rounded text-xs font-bold hover:bg-slate-50 flex items-center justify-center gap-1"
              >
                <span className="font-bold">%</span> Discount
              </button>
              <button 
                onClick={() => toggleNC(activeTableId)} 
                className={`flex-1 border py-1.5 rounded text-xs font-bold flex items-center justify-center gap-1 transition-colors ${isNC ? 'bg-red-600 text-white border-red-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}
              >
                <Gift size={14}/> NC
              </button>
              <button 
                onClick={() => { if (cart.length > 0) { setSplitCount(2); setShowSplitModal(true); } }}
                disabled={cart.length === 0}
                className="flex-1 bg-white border border-slate-300 text-slate-700 py-1.5 rounded text-xs font-bold hover:bg-slate-50 disabled:opacity-50 flex items-center justify-center gap-1"
              >
                <Scissors size={14}/> Split
              </button>
            </div>

            {/* Row 2: Massive Primary Actions */}
            <div className="grid grid-cols-3 gap-2 p-2">
              <button 
                onClick={handleKOT} 
                disabled={cart.length === 0} 
                className="bg-orange-500 text-white py-3 rounded font-black text-sm hover:bg-orange-600 active:scale-95 shadow disabled:opacity-50 flex flex-col items-center justify-center leading-tight"
              >
                <span>KOT & Print</span>
                <span className="text-[10px] opacity-80">(F4)</span>
              </button>
              <button 
                onClick={handleKOTOnly} 
                disabled={cart.length === 0} 
                className="bg-blue-600 text-white py-3 rounded font-black text-sm hover:bg-blue-700 active:scale-95 shadow disabled:opacity-50 flex flex-col items-center justify-center leading-tight"
              >
                <span>KOT</span>
                <span className="text-[10px] opacity-80">(F8)</span>
              </button>
              <button 
                onClick={openSettleModal} 
                disabled={cart.length === 0} 
                className="bg-green-600 text-white py-3 rounded font-black text-sm hover:bg-green-700 active:scale-95 shadow disabled:opacity-50 flex flex-col items-center justify-center leading-tight"
              >
                <span>Settle</span>
                <span className="text-[10px] opacity-80">(F9)</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Settle/Tender Modal */}
      {showSettleModal && (
        <div className="fixed inset-0 bg-slate-900/80 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white md:rounded-xl w-full h-full md:max-w-lg md:h-auto shadow-2xl overflow-hidden flex flex-col">
            <div className="bg-slate-100 border-b border-slate-200 px-6 py-4 flex justify-between items-center">
              <h2 className="text-xl font-black text-slate-800">Settle Bill</h2>
              <button onClick={() => setShowSettleModal(false)} className="text-slate-500 hover:text-red-500 font-bold">CLOSE</button>
            </div>
            
            <div className="p-6 flex flex-col gap-6">
              <div className="text-center">
                <div className="text-sm text-slate-500 font-bold mb-1">GRAND TOTAL DUE</div>
                <div className="text-6xl font-black text-slate-900">₹{total.toFixed(2)}</div>
              </div>

              {!isNC && (
                <>
                  <div className="flex gap-2">
                    {['CASH', 'CARD', 'UPI'].map(method => (
                      <button
                        key={method}
                        onClick={() => setPaymentMethod(method)}
                        className={`flex-1 py-3 text-sm font-bold rounded border-2 ${
                          paymentMethod === method 
                            ? 'bg-blue-600 text-white border-blue-600 shadow-md' 
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {method}
                      </button>
                    ))}
                  </div>

                  {paymentMethod === 'CASH' && (
                    <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
                      <label className="text-xs font-bold text-slate-500 mb-2 block">AMOUNT RECEIVED</label>
                      <input 
                        type="number" 
                        value={amountReceived}
                        onChange={(e) => setAmountReceived(e.target.value)}
                        className="w-full text-2xl font-bold p-3 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 outline-none mb-3"
                        placeholder="0.00"
                      />
                      <div className="grid grid-cols-4 gap-2">
                        <button onClick={() => setAmountReceived((total).toFixed(2))} className="bg-white border border-slate-300 rounded py-2 text-sm font-bold hover:bg-slate-100">Exact</button>
                        <button onClick={() => setAmountReceived('500')} className="bg-white border border-slate-300 rounded py-2 text-sm font-bold hover:bg-slate-100">₹500</button>
                        <button onClick={() => setAmountReceived('1000')} className="bg-white border border-slate-300 rounded py-2 text-sm font-bold hover:bg-slate-100">₹1000</button>
                        <button onClick={() => setAmountReceived('2000')} className="bg-white border border-slate-300 rounded py-2 text-sm font-bold hover:bg-slate-100">₹2000</button>
                      </div>

                      {parseFloat(amountReceived) >= total && (
                        <div className="mt-4 text-center bg-green-100 border border-green-300 rounded p-3">
                          <div className="text-xs text-green-700 font-bold">CHANGE TO RETURN</div>
                          <div className="text-3xl font-black text-green-800">₹{(parseFloat(amountReceived) - total).toFixed(2)}</div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              <button 
                onClick={handleSettle}
                className="w-full bg-green-600 hover:bg-green-700 text-white py-4 rounded-lg font-black text-xl shadow-lg transition-transform active:scale-95"
              >
                Confirm Settlement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Split Bill Modal */}
      {showSplitModal && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white md:rounded-lg w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="bg-slate-800 text-white px-4 py-3 font-bold flex justify-between items-center">
              <span className="flex items-center gap-2"><Scissors size={16} /> Split Bill</span>
              <button onClick={() => setShowSplitModal(false)} className="text-slate-400 hover:text-white font-bold">X</button>
            </div>
            <div className="p-5 bg-slate-50 space-y-4">
              <div className="text-center">
                <div className="text-xs font-bold text-slate-500 uppercase">Total Bill</div>
                <div className="text-3xl font-black text-slate-900">₹{total.toFixed(2)}</div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase block mb-2">Split Equally Between</label>
                <div className="grid grid-cols-5 gap-2 mb-3">
                  {[2, 3, 4, 5, 6].map(n => (
                    <button
                      key={n}
                      onClick={() => setSplitCount(n)}
                      className={`py-2 rounded font-black text-sm border ${splitCount === n ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min="2"
                  max="50"
                  value={splitCount}
                  onChange={(e) => setSplitCount(Math.max(2, parseInt(e.target.value) || 2))}
                  className="w-full border border-slate-300 rounded p-2 text-center font-bold text-lg bg-white"
                />
              </div>
              <div className="bg-green-100 border border-green-300 rounded-lg p-4 text-center">
                <div className="text-xs font-bold text-green-700 uppercase">Per Person ({splitCount} Ways)</div>
                <div className="text-3xl font-black text-green-800">₹{(total / Math.max(2, splitCount)).toFixed(2)}</div>
              </div>
              <button
                onClick={() => setShowSplitModal(false)}
                className="w-full bg-slate-800 hover:bg-slate-700 text-white py-2.5 rounded font-bold text-sm"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discount Modal */}
      {showDiscountModal && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white md:rounded-lg w-full h-full md:max-w-sm md:h-auto shadow-2xl overflow-hidden">
            <div className="bg-slate-800 text-white px-4 py-3 font-bold flex justify-between items-center">
              <span>Apply Discount</span>
              <button onClick={() => setShowDiscountModal(false)} className="text-slate-400 hover:text-white font-bold">X</button>
            </div>
            
            <div className="p-4 bg-slate-50 space-y-4">
              <div className="flex border border-slate-300 rounded overflow-hidden">
                <button 
                  onClick={() => setDiscountTypeModal('PERCENT')}
                  className={`flex-1 py-2 text-sm font-bold ${discountType === 'PERCENT' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'}`}
                >
                  Percentage (%)
                </button>
                <button 
                  onClick={() => setDiscountTypeModal('FLAT')}
                  className={`flex-1 py-2 text-sm font-bold ${discountType === 'FLAT' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'}`}
                >
                  Flat Amount (₹)
                </button>
              </div>

              <input 
                type="number" 
                value={discountValue}
                onChange={(e) => setDiscountValueModal(e.target.value)}
                className="w-full text-xl font-bold p-3 border border-slate-300 rounded outline-none focus:ring-2 focus:ring-blue-500"
                placeholder={discountType === 'PERCENT' ? "e.g. 10" : "e.g. 150"}
              />

              <button 
                onClick={applyDiscount}
                className="w-full bg-green-600 text-white py-3 rounded font-bold text-sm shadow hover:bg-green-700"
              >
                Apply Discount
              </button>
              <button 
                onClick={() => { setDiscount(activeTableId, 'NONE', 0); setShowDiscountModal(false); }}
                className="w-full bg-slate-200 text-slate-700 py-2 rounded font-bold text-sm hover:bg-slate-300 mt-2"
              >
                Remove Discount
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Variant Selection Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white md:rounded-lg w-full h-full md:max-w-sm md:h-auto shadow-2xl overflow-hidden">
            <div className="bg-slate-900 text-white px-4 py-3 font-bold flex justify-between items-center">
              <span>{selectedProduct.name}</span>
            </div>
            
            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2 bg-slate-100">
              {selectedProduct.variants.map(variant => (
                <button
                  key={variant.id}
                  onClick={() => handleVariantSelect(variant)}
                  className="w-full py-3 px-4 flex justify-between items-center bg-white border border-slate-300 rounded hover:border-slate-500 text-left font-bold text-sm shadow-sm"
                >
                  <span className="text-slate-800">{variant.variant_name}</span>
                  <span className="text-red-600">₹{variant.base_price}</span>
                </button>
              ))}
            </div>

            <div className="p-4 bg-white border-t border-slate-200">
              <button 
                onClick={() => setSelectedProduct(null)}
                className="w-full py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded text-sm transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
            {showLiveView && liveMetrics && (
          <div className="fixed inset-0 bg-black/80 z-50 flex justify-end">
            <div className="w-full md:w-[500px] bg-slate-900 h-full shadow-2xl flex flex-col text-slate-100">
              <div className="bg-black/40 p-5 flex justify-between items-center border-b border-slate-800 shrink-0">
                <h2 className="font-black text-2xl flex items-center gap-2 text-green-400">
                  <Activity size={24} /> REAL-TIME FLOOR
                </h2>
                <button onClick={() => setShowLiveView(false)} className="text-slate-400 hover:text-white font-bold text-sm bg-slate-800 px-3 py-1 rounded">CLOSE</button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-5">
                <div className="grid grid-cols-2 gap-4 mb-8">
                  <div className="bg-slate-800 rounded-lg p-5 border border-slate-700 flex flex-col justify-center items-center">
                    <div className="text-slate-400 text-xs font-bold tracking-widest uppercase mb-1">Unsettled Revenue</div>
                    <div className="text-4xl font-black text-red-500">₹{liveMetrics.totalUnsettled.toFixed(2)}</div>
                  </div>
                  <div className="bg-slate-800 rounded-lg p-5 border border-slate-700 flex flex-col justify-center items-center">
                    <div className="text-slate-400 text-xs font-bold tracking-widest uppercase mb-1">Active Tables</div>
                    <div className="text-4xl font-black text-blue-400">{liveMetrics.activeTablesCount}</div>
                  </div>
                  <div className="bg-slate-800 rounded-lg p-5 border border-slate-700 flex flex-col justify-center items-center">
                    <div className="text-slate-400 text-xs font-bold tracking-widest uppercase mb-1">Cooking (KOT)</div>
                    <div className="text-4xl font-black text-orange-400">{liveMetrics.kotItems}</div>
                  </div>
                  <div className="bg-slate-800 rounded-lg p-5 border border-slate-700 flex flex-col justify-center items-center">
                    <div className="text-slate-400 text-xs font-bold tracking-widest uppercase mb-1">Pending/Held</div>
                    <div className="text-4xl font-black text-purple-400">{liveMetrics.pendingTakeawayDelivery}</div>
                  </div>
                </div>

                <h3 className="text-xs font-bold tracking-widest text-slate-500 uppercase border-b border-slate-800 pb-2 mb-4">Active Carts Snapshot</h3>
                <div className="space-y-3">
                  {liveMetrics.activeTableList.sort((a, b) => a.startTime - b.startTime).map((t, idx) => (
                    <div key={idx} className="bg-slate-800 p-4 rounded border border-slate-700 flex justify-between items-center">
                      <div>
                        <div className="font-black text-lg text-white">
                          {t.id === 'DIRECT' ? `DIRECT (${t.order_type})` : t.id.startsWith('HELD') ? t.id : `Table ${t.id}`}
                        </div>
                        <div className="text-xs font-bold text-slate-400">
                          {t.startTime ? Math.floor((Date.now() - t.startTime)/60000) + ' min ago' : 'Just now'} • {t.status}
                        </div>
                      </div>
                      <div className="text-2xl font-black text-green-400">
                        ₹{t.netTotal.toFixed(2)}
                      </div>
                    </div>
                  ))}
                  {liveMetrics.activeTableList.length === 0 && (
                    <div className="text-slate-500 font-bold text-center italic py-10">No active tables. Floor is empty.</div>
                  )}
                </div>
              </div>
            </div>
          </div>
      )}
      {/* Orders Drawer Modal */}
      {showOrdersDrawer && (
        <div className="fixed inset-0 bg-black/60 z-50 flex justify-end">
          <div className="w-full md:w-[400px] bg-slate-50 h-full shadow-2xl flex flex-col">
            <div className="bg-slate-800 text-white p-4 flex justify-between items-center shrink-0">
              <h2 className="font-bold text-lg flex items-center gap-2"><ListOrdered size={20} /> Orders & Held Carts</h2>
              <button onClick={() => setShowOrdersDrawer(false)} className="text-slate-400 hover:text-white font-bold text-sm">CLOSE</button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4">
              {/* Held Orders Section */}
              <div className="mb-6">
                <h3 className="font-black text-slate-500 uppercase text-xs mb-3 flex justify-between">
                  <span>Held Orders</span>
                  <span className="bg-slate-200 text-slate-700 px-2 rounded-full">{heldOrders.length}</span>
                </h3>
                {heldOrders.length === 0 ? (
                  <p className="text-sm text-slate-400 italic">No orders currently on hold.</p>
                ) : (
                  <div className="space-y-3">
                    {heldOrders.map((ho) => (
                      <div key={ho.id} className="bg-white p-3 rounded shadow-sm border border-slate-200">
                        <div className="flex justify-between items-start mb-2">
                          <div>
                            <span className="font-bold text-slate-800 text-sm">{ho.orderConfig.order_type === 'DINE_IN' ? `Table ${ho.originalTable}` : ho.orderConfig.order_type}</span>
                            <div className="text-xs text-slate-500">{formatTimeAMPM(ho.timestamp)}</div>
                          </div>
                          <span className="font-black text-green-700">₹{ho.cart.reduce((sum, item) => sum + (item.price * item.qty), 0).toFixed(2)}</span>
                        </div>
                        <div className="text-xs text-slate-500 mb-3 line-clamp-1">{ho.cart.map(i => `${i.qty}x ${i.name}`).join(', ')}</div>
                        <button 
                          onClick={() => {
                            resumeOrder(ho.id, activeTableId);
                            setShowOrdersDrawer(false);
                          }}
                          className="w-full bg-blue-100 text-blue-700 font-bold text-xs py-2 rounded hover:bg-blue-200 transition-colors"
                        >
                          Resume to Active Table ({activeTableId})
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Today's Settled Orders */}
              <div>
                <h3 className="font-black text-slate-500 uppercase text-xs mb-3 flex justify-between">
                  <span>Today's Settled</span>
                  <span className="bg-slate-200 text-slate-700 px-2 rounded-full">{todayOrders.length}</span>
                </h3>
                {todayOrders.length === 0 ? (
                  <p className="text-sm text-slate-400 italic">No orders settled today.</p>
                ) : (
                  <div className="space-y-2">
                    {todayOrders.map((tx, idx) => (
                      <div key={idx} className="bg-white p-3 rounded shadow-sm border border-slate-200 flex justify-between items-center">
                        <div>
                          <div className="font-bold text-slate-800 text-sm">{tx.display_id}</div>
                          <div className="text-xs text-slate-500">{formatTimeAMPM(tx.created_at)}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-black text-slate-800">₹{tx.net_total.toFixed(2)}</div>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            tx.payment_method === 'CASH' ? 'bg-green-100 text-green-700' :
                            tx.payment_method === 'THIRD_PARTY' ? 'bg-orange-100 text-orange-700' :
                            'bg-purple-100 text-purple-700'
                          }`}>
                            {tx.payment_method}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Floating Bottom Bar for Mobile */}
        {!showMobileCart && (
          <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-300 p-2 z-40 shadow-[0_-4px_10px_rgba(0,0,0,0.1)]">
            <button 
              onClick={() => setShowMobileCart(true)}
              className="w-full min-h-[50px] bg-orange-600 text-white rounded-lg shadow-lg font-black flex items-center justify-between px-4 text-sm"
            >
              <div className="flex items-center gap-2">
                <span className="text-xl">🛒</span>
                <span className="bg-white text-orange-600 px-2 py-0.5 rounded-full text-xs">{cart.length} ITEMS</span>
              </div>
              <div className="flex items-center gap-2">
                <span>₹{total.toFixed(2)}</span>
                <span>➔</span>
              </div>
            </button>
          </div>
        )}

        <NotepadModal
          isOpen={showNotesModal}
          onClose={() => setShowNotesModal(false)}
          onNotesCountChange={setOpenNotesCount}
        />

    </div>
  );
}