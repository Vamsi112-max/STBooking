import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Mail, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const { login } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const u = await login(email, password);
      addToast(`Welcome back, ${u.email}!`, 'success');
      navigate(u.role === 'ADMIN' ? '/admin' : '/events');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12">
      <div className="glass-card w-full max-w-md p-6 sm:p-8">
        <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-widest mb-2">
          <Sparkles className="w-4 h-4" /> Secure Access
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-1">Sign in to TicketPulse</h1>
        <p className="text-sm text-slate-500 mb-6">Book live Indian events with real-time seat holds.</p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Email ID</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-dark pl-10"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-slate-700">Password</label>
              <Link to="/forgot-password" className="text-xs font-medium text-blue-600 hover:text-blue-500">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="input-dark pl-10"
              />
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        {/* 1-Click Demo Quick-Fill */}
        <div className="mt-5 pt-4 border-t border-slate-200 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 text-center">
            Quick Demo Access
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setEmail('user@ticketpulse.dev');
                setPassword('user123');
              }}
              className="btn-secondary !py-2 text-xs"
            >
              Demo User
            </button>
            <button
              type="button"
              onClick={() => {
                setEmail('admin@ticketpulse.dev');
                setPassword('admin123');
              }}
              className="btn-secondary !py-2 text-xs"
            >
              Demo Admin
            </button>
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-slate-200 text-center text-sm text-slate-500">
          New to TicketPulse?{' '}
          <Link to="/register" className="text-blue-600 hover:text-blue-500 font-semibold">
            Create an account
          </Link>
        </div>
      </div>
    </div>
  );
}
