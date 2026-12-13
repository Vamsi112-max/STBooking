import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ArrowRight, Bot, LogOut, Menu, MousePointerClick, Sparkles, X, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('manual'); // manual | ai | auto

  const handleLogout = () => {
    logout();
    setOpen(false);
    navigate('/login');
  };

  const selectMode = (nextMode) => {
    setMode(nextMode);
    window.dispatchEvent(new CustomEvent('tp:booking-mode', { detail: { mode: nextMode } }));
    setOpen(false);
  };

  const linkClass = ({ isActive }) =>
    `px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
      isActive
        ? 'bg-blue-600 text-white shadow-sm'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
    }`;

  const modeBtnClass = (id) =>
    `inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition ${
      mode === id
        ? id === 'auto'
          ? 'bg-emerald-600 text-white shadow-sm'
          : id === 'ai'
          ? 'bg-indigo-600 text-white shadow-sm'
          : 'bg-slate-900 text-white shadow-sm'
        : 'text-slate-600 hover:text-slate-900 hover:bg-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/events"
            className="bg-slate-900 text-white font-bold text-sm px-3.5 py-1.5 rounded-lg shadow-sm hover:bg-slate-800 transition tracking-tight shrink-0"
          >
            TicketPulse
          </Link>

          <nav className="hidden lg:flex items-center gap-1 bg-slate-100/90 border border-slate-200 rounded-xl p-1">
            <NavLink to="/events" className={linkClass}>
              Events
            </NavLink>
            {user && (
              <NavLink to="/bookings" className={linkClass}>
                My Bookings
              </NavLink>
            )}
            {isAdmin && (
              <NavLink to="/admin" className={linkClass}>
                Admin
              </NavLink>
            )}
          </nav>
        </div>

        {/* Center/Top Booking Mode Switcher: Manual | AI-Based | Automated */}
        <div className="hidden md:flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1">
          <button type="button" onClick={() => selectMode('manual')} className={modeBtnClass('manual')}>
            <MousePointerClick className="w-3.5 h-3.5" />
            Manual
          </button>
          <button type="button" onClick={() => selectMode('ai')} className={modeBtnClass('ai')}>
            <Sparkles className="w-3.5 h-3.5" />
            AI-Based
          </button>
          <button type="button" onClick={() => selectMode('auto')} className={modeBtnClass('auto')}>
            <Zap className="w-3.5 h-3.5" />
            Automated Booking
          </button>
        </div>

        <div className="hidden md:flex items-center gap-3">
          {user ? (
            <>
              <div className="text-right hidden xl:block">
                <p className="text-xs font-semibold text-slate-800">{user.email}</p>
                <p className="text-[10px] uppercase tracking-wider font-bold text-blue-600">{user.role}</p>
              </div>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                Logout
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="text-xs font-semibold text-slate-600 hover:text-slate-900 transition">
                Login
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition shadow-sm"
              >
                Get started
                <span className="w-4 h-4 rounded-full bg-white text-slate-900 flex items-center justify-center">
                  <ArrowRight className="w-2.5 h-2.5" />
                </span>
              </Link>
            </>
          )}
        </div>

        <button
          onClick={() => setOpen(!open)}
          className="md:hidden p-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-700"
          aria-label="Toggle menu"
        >
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {open && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
          {/* Mobile Booking Mode Switcher */}
          <div className="grid grid-cols-3 gap-1 bg-slate-100 border border-slate-200 rounded-xl p-1">
            <button type="button" onClick={() => selectMode('manual')} className={modeBtnClass('manual')}>
              Manual
            </button>
            <button type="button" onClick={() => selectMode('ai')} className={modeBtnClass('ai')}>
              AI-Based
            </button>
            <button type="button" onClick={() => selectMode('auto')} className={modeBtnClass('auto')}>
              Automated
            </button>
          </div>

          <div className="flex flex-col gap-1">
            <NavLink to="/events" onClick={() => setOpen(false)} className={linkClass}>
              Events
            </NavLink>
            {user && (
              <NavLink to="/bookings" onClick={() => setOpen(false)} className={linkClass}>
                My Bookings
              </NavLink>
            )}
            {isAdmin && (
              <NavLink to="/admin" onClick={() => setOpen(false)} className={linkClass}>
                Admin
              </NavLink>
            )}
          </div>
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            {user ? (
              <>
                <div>
                  <p className="text-xs font-semibold text-slate-800">{user.email}</p>
                  <p className="text-[10px] uppercase text-blue-600 font-bold">{user.role}</p>
                </div>
                <button onClick={handleLogout} className="btn-secondary !py-1.5 !px-3 text-xs">
                  <LogOut className="w-3.5 h-3.5" /> Logout
                </button>
              </>
            ) : (
              <div className="flex gap-2 w-full">
                <Link to="/login" onClick={() => setOpen(false)} className="btn-secondary flex-1 text-xs">
                  Login
                </Link>
                <Link to="/register" onClick={() => setOpen(false)} className="btn-primary flex-1 text-xs">
                  Get started
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
