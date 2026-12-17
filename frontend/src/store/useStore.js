import { create } from 'zustand';

const AUTH_STORAGE_KEY = 'lassitown_auth';
const POS_STORAGE_KEY = 'lassitown_pos_state';
const EMPTY_AUTH = { token: null, user_id: null, role: null, branch_id: null };

function buildDefaultTables() {
  const initialTables = {};
  for (let i = 1; i <= 20; i++) {
    initialTables[i.toString()] = {
      id: i.toString(),
      status: 'BLANK', // 'BLANK' | 'RUNNING_KOT' | 'PRINTED_BILL'
      startTime: null,
      cart: [],
      discount: { type: 'NONE', value: 0 }, // type: 'PERCENT', 'FLAT', 'NONE'
      isNC: false,
      orderConfig: { order_type: 'DINE_IN', table_number: i.toString() }
    };
  }
  initialTables['DIRECT'] = {
    id: 'DIRECT',
    status: 'BLANK',
    startTime: null,
    cart: [],
    discount: { type: 'NONE', value: 0 },
    isNC: false,
    orderConfig: { order_type: 'TAKEAWAY', table_number: '' }
  };
  return initialTables;
}

function isTokenUnexpired(token) {
  try {
    if (!token || typeof token !== 'string') return false;
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    if (payload.exp && payload.exp * 1000 <= Date.now()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function loadPersistedAuth() {
  try {
    if (typeof localStorage === 'undefined') return EMPTY_AUTH;
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return EMPTY_AUTH;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !isTokenUnexpired(parsed.token)) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return EMPTY_AUTH;
    }
    return parsed;
  } catch {
    return EMPTY_AUTH;
  }
}

function loadPersistedPosState() {
  const defaults = {
    tables: buildDefaultTables(),
    activeTableId: 'DIRECT',
    heldOrders: [],
  };
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      tables: parsed?.tables && parsed.tables['DIRECT'] ? parsed.tables : defaults.tables,
      activeTableId: parsed?.activeTableId || 'DIRECT',
      heldOrders: Array.isArray(parsed?.heldOrders) ? parsed.heldOrders : [],
    };
  } catch {
    return defaults;
  }
}

const persistedPos = loadPersistedPosState();

const useStore = create((set, get) => ({
  auth: loadPersistedAuth(),
  
  tables: persistedPos.tables,
  activeTableId: persistedPos.activeTableId,
  heldOrders: persistedPos.heldOrders,

  setAuth: (authData) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(authData));
      }
    } catch {}
    set({ auth: authData });
  },
  clearAuth: () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch {}
    set({ auth: EMPTY_AUTH });
  },

  
  deleteTable: (id) => set((state) => {
    const newTables = { ...state.tables };
    delete newTables[id];
    return { tables: newTables };
  }),
  syncTables: (dbTableList) => set((state) => {
    if (!Array.isArray(dbTableList)) return state;
    const newTables = { ...state.tables };
    const validKeys = new Set(['DIRECT']);

    dbTableList.forEach(item => {
      const key = item.name || `Table ${item.table_number}`;
      validKeys.add(key);
      if (item.table_number) validKeys.add(item.table_number.toString());

      const targetKey = item.table_number ? item.table_number.toString() : key;
      if (!newTables[targetKey]) {
        newTables[targetKey] = {
          id: targetKey,
          dbId: item.id,
          name: item.name || `Table ${targetKey}`,
          table_number: item.table_number,
          status: item.is_occupied ? 'RUNNING_KOT' : 'BLANK',
          startTime: null,
          cart: [],
          discount: { type: 'NONE', value: 0 },
          isNC: false,
          orderConfig: { order_type: 'DINE_IN', table_number: targetKey }
        };
      } else {
        newTables[targetKey] = {
          ...newTables[targetKey],
          dbId: item.id,
          name: item.name || newTables[targetKey].name || `Table ${targetKey}`,
          table_number: item.table_number || newTables[targetKey].table_number
        };
      }
    });

    // Remove obsolete empty tables
    Object.keys(newTables).forEach(k => {
      if (k === 'DIRECT') return;
      const t = newTables[k];
      const isStillInDb = validKeys.has(k) || (t.name && validKeys.has(t.name)) || (t.table_number && validKeys.has(t.table_number.toString()));
      if (!isStillInDb && t.status === 'BLANK' && (!t.cart || t.cart.length === 0)) {
        delete newTables[k];
      }
    });

    return { tables: newTables };
  }),
  addTable: (id) => set((state) => {
    if (state.tables[id]) return state;
    return {
      tables: {
        ...state.tables,
        [id]: {
          id,
          status: 'BLANK',
          startTime: null,
          cart: [],
          discount: { type: 'NONE', value: 0 },
          isNC: false,
          orderConfig: { order_type: 'DINE_IN', table_number: id }
        }
      }
    };
  }),

  holdOrder: (tableId) => set((state) => {
    const tableData = state.tables[tableId];
    if (!tableData || tableData.cart.length === 0) return state;
    const held = {
      id: Date.now().toString(),
      timestamp: new Date(),
      originalTable: tableId,
      cart: [...tableData.cart],
      discount: { ...tableData.discount },
      isNC: tableData.isNC,
      orderConfig: { ...tableData.orderConfig }
    };
    return {
      heldOrders: [held, ...state.heldOrders],
      tables: {
        ...state.tables,
        [tableId]: {
          ...state.tables[tableId],
          status: 'BLANK',
          startTime: null,
          cart: [],
          discount: { type: 'NONE', value: 0 },
          isNC: false
        }
      }
    };
  }),

  resumeOrder: (heldOrderId, targetTableId) => set((state) => {
    const orderIndex = state.heldOrders.findIndex(o => o.id === heldOrderId);
    if (orderIndex === -1) return state;
    const held = state.heldOrders[orderIndex];
    
    const newHeldOrders = [...state.heldOrders];
    newHeldOrders.splice(orderIndex, 1);
    
    return {
      heldOrders: newHeldOrders,
      tables: {
        ...state.tables,
        [targetTableId]: {
          ...state.tables[targetTableId],
          status: 'RUNNING_KOT',
          startTime: held.timestamp,
          cart: [...held.cart],
          discount: { ...held.discount },
          isNC: held.isNC,
          orderConfig: { ...held.orderConfig, table_number: targetTableId !== 'DIRECT' ? targetTableId : '' }
        }
      },
      activeTableId: targetTableId
    };
  }),

  setActiveTable: (id) => set({ activeTableId: id }),

  setOrderConfig: (tableId, config) => set((state) => ({
    tables: {
      ...state.tables,
      [tableId]: { ...state.tables[tableId], orderConfig: { ...state.tables[tableId].orderConfig, ...config } }
    }
  })),

  setDiscount: (tableId, type, value) => set((state) => ({
    tables: {
      ...state.tables,
      [tableId]: { ...state.tables[tableId], discount: { type, value } }
    }
  })),

  toggleNC: (tableId) => set((state) => ({
    tables: {
      ...state.tables,
      [tableId]: { ...state.tables[tableId], isNC: !state.tables[tableId].isNC }
    }
  })),

  addToTable: (tableId, item) => set((state) => {
    const table = state.tables[tableId];
    const existingIndex = table.cart.findIndex(i => i.variant_id === item.variant_id && i.special_notes === item.special_notes && !i.printed_in_kot);
    
    let newCart = [...table.cart];
    if (existingIndex >= 0) {
      newCart[existingIndex] = { ...newCart[existingIndex], qty: newCart[existingIndex].qty + 1 };
    } else {
      newCart = [...table.cart, { ...item, qty: 1, printed_in_kot: false }];
    }
    
    return {
      tables: {
        ...state.tables,
        [tableId]: {
          ...table,
          status: table.status === 'BLANK' || table.status === 'PRINTED_BILL' ? 'RUNNING_KOT' : table.status,
          startTime: table.status === 'BLANK' ? Date.now() : table.startTime,
          cart: newCart
        }
      }
    };
  }),

  removeFromTable: (tableId, variant_id, special_notes, printed_in_kot) => set((state) => {
    const table = state.tables[tableId];
    const newCart = table.cart.filter(i => !(i.variant_id === variant_id && i.special_notes === special_notes && i.printed_in_kot === printed_in_kot));
    
    return {
      tables: {
        ...state.tables,
        [tableId]: {
          ...table,
          status: newCart.length === 0 ? 'BLANK' : table.status,
          startTime: newCart.length === 0 ? null : table.startTime,
          cart: newCart,
          discount: newCart.length === 0 ? { type: 'NONE', value: 0 } : table.discount,
          isNC: newCart.length === 0 ? false : table.isNC
        }
      }
    };
  }),

  updateTableQty: (tableId, variant_id, special_notes, printed_in_kot, delta) => set((state) => {
    const table = state.tables[tableId];
    const newCart = table.cart.map(i => {
      if (i.variant_id === variant_id && i.special_notes === special_notes && i.printed_in_kot === printed_in_kot) {
        return { ...i, qty: Math.max(1, i.qty + delta) };
      }
      return i;
    });
    
    return {
      tables: {
        ...state.tables,
        [tableId]: { ...table, cart: newCart }
      }
    };
  }),

  markTableKOTPrinted: (tableId) => set((state) => {
    const table = state.tables[tableId];
    const newCart = table.cart.map(i => ({ ...i, printed_in_kot: true }));
    return {
      tables: {
        ...state.tables,
        [tableId]: { ...table, status: 'RUNNING_KOT', cart: newCart }
      }
    };
  }),

  markTableBillPrinted: (tableId) => set((state) => {
    const table = state.tables[tableId];
    return {
      tables: {
        ...state.tables,
        [tableId]: { ...table, status: 'PRINTED_BILL' }
      }
    };
  }),

  clearTable: (tableId) => set((state) => ({
    tables: {
      ...state.tables,
      [tableId]: {
        ...state.tables[tableId],
        status: 'BLANK',
        startTime: null,
        cart: [],
        discount: { type: 'NONE', value: 0 },
        isNC: false
      }
    }
  }))
}));

useStore.subscribe((state, prevState) => {
  if (
    state.tables !== prevState.tables ||
    state.activeTableId !== prevState.activeTableId ||
    state.heldOrders !== prevState.heldOrders
  ) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          POS_STORAGE_KEY,
          JSON.stringify({
            tables: state.tables,
            activeTableId: state.activeTableId,
            heldOrders: state.heldOrders,
          })
        );
      }
    } catch {}
  }
});

export default useStore;
