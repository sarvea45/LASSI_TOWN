import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, MonitorDot, FileText, Settings, LogOut, StickyNote } from 'lucide-react';
import useStore from '../../store/useStore';

export default function Sidebar() {
  const { clearAuth } = useStore();

  const links = [
    { to: '/', icon: <Home size={22} />, label: 'Home' },
    { to: '/pos', icon: <MonitorDot size={22} />, label: 'Billing' },
    { to: '/notes', icon: <StickyNote size={22} />, label: 'Notes' },
    { to: '/reports', icon: <FileText size={22} />, label: 'Reports' },
    { to: '/settings', icon: <Settings size={22} />, label: 'Settings' }
  ];

  return (
    <div className="w-full h-[60px] md:w-[60px] md:h-screen bg-slate-900 flex flex-row md:flex-col items-center justify-between md:py-4 px-4 md:px-0 shrink-0 shadow-[0_-4px_10px_rgba(0,0,0,0.2)] md:shadow-2xl relative z-50 order-last md:order-first">
      <img src="/app_logo.png" alt="Lassi Town" className="w-10 h-10 rounded-full object-contain shadow-md hidden md:block md:mb-6" />
      
      <div className="flex-1 flex flex-row md:flex-col gap-2 md:gap-6 w-full justify-around md:justify-start items-center">
        {links.map(link => (
          <NavLink 
            key={link.to} 
            to={link.to}
            className={({ isActive }) => 
              `flex justify-center items-center p-3 md:py-3 md:w-full group relative transition-colors ${isActive ? 'text-white md:border-l-2 md:border-t-0 border-t-2 border-orange-500' : 'text-slate-500 hover:text-slate-300'}`
            }
          >
            {link.icon}
            <div className="hidden md:block absolute left-14 bg-slate-800 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 transition-opacity">
              {link.label}
            </div>
          </NavLink>
        ))}
      </div>

      <button 
        onClick={clearAuth} 
        className="text-slate-500 hover:text-red-500 transition-colors group relative p-3 md:w-full flex justify-center"
      >
        <LogOut size={22} />
        <div className="hidden md:block absolute left-14 bg-slate-800 text-white text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 transition-opacity">
          Logout
        </div>
      </button>
    </div>
  );
}
