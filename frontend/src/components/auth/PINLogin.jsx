import React, { useState, useEffect } from 'react';
import api from '../../api';
import useStore from '../../store/useStore';

export default function PINLogin() {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const setAuth = useStore((state) => state.setAuth);

  const handlePress = (num) => {
    if (loading) return;
    if (pin.length < 4) setPin(pin + num);
  };

  const handleDel = () => {
    if (loading) return;
    setPin(prev => prev.slice(0, -1));
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (loading) return;
      if (e.key >= '0' && e.key <= '9') {
        setPin(prev => prev.length < 4 ? prev + e.key : prev);
      } else if (e.key === 'Backspace') {
        handleDel();
      } else if (e.key === 'Enter') {
        if (pin.length === 4) handleLogin();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pin, loading]);

  const handleLogin = async () => {
    if (pin.length !== 4 || loading) return;
    try {
      setLoading(true);
      setError('');
      const res = await api.post('/api/auth/login/pos', { pin_code: pin });
      
      // Parse JWT payload for basic user info
      const token = res.data.access_token;
      const base64Url = token.split('.')[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(window.atob(base64));
      
      setAuth({
        token,
        user_id: payload.user_id,
        role: payload.role,
        branch_id: payload.branch_id
      });
    } catch (err) {
      console.error('POS Login Error:', err);
      if (!err.response) {
        setError('Server is starting up... Please wait 5-10 seconds and try again.');
      } else if (err.response.status === 401) {
        setError('Invalid PIN. (Default Admin PIN is 1234)');
      } else if (err.response.status >= 500) {
        setError('Database initializing... Please wait a few seconds and try again.');
      } else {
        setError(err.response?.data?.detail || 'Login failed. Please retry.');
      }
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      <div className="bg-white p-8 rounded-xl shadow-lg max-w-sm w-full">
        <div className="flex justify-center mb-3">
          <img src="/app_logo.png" alt="Lassi Town Logo" className="w-16 h-16 object-contain rounded-full shadow-sm" />
        </div>
        <h2 className="text-2xl font-bold text-center mb-6 text-gray-800">Lassi Town POS</h2>
        
        <div className="flex justify-center mb-6">
          <div className="flex gap-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className={`w-4 h-4 rounded-full border-2 ${i < pin.length ? 'bg-blue-600 border-blue-600' : 'border-gray-300'}`} />
            ))}
          </div>
        </div>

        {error && <p className="text-red-500 text-sm text-center mb-4 font-medium px-2">{error}</p>}

        <div className="grid grid-cols-3 gap-4 mb-4">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
            <button
              key={num}
              disabled={loading}
              onClick={() => handlePress(num.toString())}
              className="h-16 text-2xl font-semibold bg-gray-50 rounded-lg shadow active:bg-gray-200 touch-manipulation disabled:opacity-50"
            >
              {num}
            </button>
          ))}
          <button 
            onClick={handleDel} 
            disabled={loading}
            className="h-16 text-xl font-semibold bg-red-50 text-red-600 rounded-lg shadow active:bg-red-100 touch-manipulation disabled:opacity-50"
          >
            DEL
          </button>
          <button 
            onClick={() => handlePress('0')} 
            disabled={loading}
            className="h-16 text-2xl font-semibold bg-gray-50 rounded-lg shadow active:bg-gray-200 touch-manipulation disabled:opacity-50"
          >
            0
          </button>
          <button 
            onClick={handleLogin}
            disabled={pin.length !== 4 || loading}
            className="h-16 text-lg font-semibold bg-blue-600 text-white rounded-lg shadow disabled:opacity-50 active:bg-blue-700 touch-manipulation flex items-center justify-center"
          >
            {loading ? '...' : 'GO'}
          </button>
        </div>

        <p className="text-xs text-center text-gray-400 mt-2">Default Admin PIN: 1234</p>
      </div>
    </div>
  );
}
