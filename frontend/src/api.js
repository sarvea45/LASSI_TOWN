import axios from 'axios';
import useStore from './store/useStore';

const getBaseUrl = () => {
  // If running via Vite dev server on port 3000, call backend on 8000
  if (window.location.port === '3000') {
    return 'http://localhost:8000';
  }
  // When served directly by FastAPI (port 8000) or via Cloudflare tunnel / LAN
  return '';
};

const api = axios.create({
  baseURL: getBaseUrl()
});

api.interceptors.request.use(config => {
  const token = useStore.getState().auth.token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});


// Menu & Realtime Helpers
api.getBaseUrl = getBaseUrl;
api.toggleProductAvailability = (id, isActive) =>
  api.patch(`/api/menu/products/${id}/availability`, typeof isActive === 'boolean' ? { is_active: isActive } : {});
api.getMenuVersion = () => api.get('/api/menu/version');

// Table Management Helpers
api.generateTables = (count) => api.post('/api/tables/generate', typeof count === 'object' ? count : { count });
api.getTables = () => api.get('/api/tables');
api.createTable = (name) => api.post('/api/tables', { name });
api.deleteTable = (id) => api.delete(`/api/tables/${id}`);
api.updateTableStatus = (id, isOccupied) => api.put(`/api/tables/${id}/status?is_occupied=${isOccupied}`);

// Deletion Helpers
api.deleteCategory = (id) => api.delete(`/api/menu/categories/${id}`);
api.deleteItem = (id) => api.delete(`/api/menu/products/${id}`);
api.deleteStaff = (id) => api.delete(`/api/users/${id}`);

// Direct Thermal Printer Helpers
api.getPrinters = () => api.get('/api/printer/printers');
api.savePrinterConfig = (cfg) => api.post('/api/printer/config', cfg);
api.testPrint = (printerName, printEngine) => api.post('/api/printer/test', { printer_name: printerName || null, print_engine: printEngine || null });
api.clearPrintQueue = (printerName) => api.post('/api/printer/clear-queue', { printer_name: printerName || null });
api.printKOTDirect = (payload) => api.post('/api/printer/kot', payload);
api.printBillDirect = (payload) => api.post('/api/printer/bill', payload);

export default api;
