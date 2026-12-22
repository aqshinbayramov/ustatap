import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Wrench, Menu, X, LogOut, User, LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  function handleLogout() {
    logout();
    setOpen(false);
    navigate('/');
  }

  const linkClass = ({ isActive }) =>
    `px-3 py-2 rounded-lg text-sm font-medium transition ${
      isActive
        ? 'bg-blue-600 text-white shadow-sm'
        : 'text-slate-700 hover:bg-slate-100 hover:text-blue-600'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xl font-extrabold tracking-tight text-slate-900">
              Usta<span className="text-blue-600">TAP</span>
            </span>
            <p className="text-[11px] text-slate-500 -mt-1 hidden sm:block">
              Peşəkar Usta & Həll Platforması
            </p>
          </div>
        </Link>

        {/* Desktop Menu */}
        <nav className="hidden md:flex items-center gap-2">
          <NavLink to="/" className={linkClass}>
            Ana Səhifə
          </NavLink>
          <NavLink to="/ustalar" className={linkClass}>
            Ustalar
          </NavLink>
          <NavLink to="/problemler" className={linkClass}>
            Müştəri Problemləri
          </NavLink>

          {user && user.role !== 'ADMIN' && (
            <NavLink to="/panel" className={linkClass}>
              Şəxsi Kabinet
            </NavLink>
          )}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {user && user.role !== 'ADMIN' ? (
            <>
              <div className="flex items-center gap-2 bg-slate-100 px-3 py-1.5 rounded-full text-sm">
                <User className="w-4 h-4 text-blue-600" />
                <span className="font-medium text-slate-800">{user.full_name}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold">
                  {user.role === 'MASTER' ? 'Usta' : 'Müştəri'}
                </span>
              </div>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50 transition"
              >
                <LogOut className="w-4 h-4" />
                Çıxış
              </button>
            </>
          ) : (
            <Link
              to="/giris"
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-semibold shadow-sm transition"
            >
              <LogIn className="w-4 h-4" />
              Giriş / Qeydiyyat
            </Link>
          )}
        </div>

        {/* Mobile Toggle */}
        <button
          onClick={() => setOpen(!open)}
          className="md:hidden p-2 rounded-lg text-slate-700 hover:bg-slate-100"
          aria-label="Menyu"
        >
          {open ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      {/* Mobile Menu */}
      {open && (
        <div className="md:hidden bg-white border-b border-slate-200 px-4 pt-2 pb-4 space-y-2">
          <NavLink to="/" onClick={() => setOpen(false)} className={`block ${linkClass({ isActive: false })}`}>
            Ana Səhifə
          </NavLink>
          <NavLink to="/ustalar" onClick={() => setOpen(false)} className={`block ${linkClass({ isActive: false })}`}>
            Ustalar
          </NavLink>
          <NavLink to="/problemler" onClick={() => setOpen(false)} className={`block ${linkClass({ isActive: false })}`}>
            Müştəri Problemləri
          </NavLink>
          {user && user.role !== 'ADMIN' ? (
            <>
              <NavLink to="/panel" onClick={() => setOpen(false)} className={`block ${linkClass({ isActive: false })}`}>
                Şəxsi Kabinet ({user.full_name})
              </NavLink>
              <button
                onClick={handleLogout}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50"
              >
                Çıxış et
              </button>
            </>
          ) : (
            <Link
              to="/giris"
              onClick={() => setOpen(false)}
              className="block text-center bg-blue-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold"
            >
              Giriş / Qeydiyyat
            </Link>
          )}
        </div>
      )}
    </header>
  );
}