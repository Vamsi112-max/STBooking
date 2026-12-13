import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, Lock, Mail } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';

export default function ForgotPasswordPage() {
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState('request'); // request | reset
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devOtp, setDevOtp] = useState(null);
  const [busy, setBusy] = useState(false);

  const handleRequest = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.forgotPassword(email);
      setDevOtp(res.dev_otp_preview || null);
      addToast(res.message, 'success');
      setStep('reset');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.resetPassword(email, otp, newPassword);
      addToast(res.message, 'success');
      navigate('/login');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-12">
      <div className="glass-card w-full max-w-md p-6 sm:p-8 space-y-5">
        <div>
          <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-widest mb-2">
            <KeyRound className="w-4 h-4" /> Password Recovery
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            {step === 'request' ? 'Forgot Password' : 'Reset Your Password'}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {step === 'request'
              ? 'Enter your registered email ID to receive a reset OTP.'
              : `Enter the OTP sent to ${email} and choose a new password.`}
          </p>
        </div>

        {step === 'request' ? (
          <form onSubmit={handleRequest} className="space-y-4">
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
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? 'Sending Reset OTP...' : 'Send Reset OTP'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="space-y-4">
            {devOtp && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-blue-800">
                <strong>Email Outbox Preview:</strong> Reset OTP is{' '}
                <span className="font-mono font-bold text-sm">{devOtp}</span>
              </div>
            )}
            <input
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="6-digit Reset OTP"
              className="input-dark font-mono text-center tracking-widest"
            />
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (min 6 chars)"
                className="input-dark pl-10"
              />
            </div>
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? 'Resetting...' : 'Reset Password'}
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-slate-200 text-center text-sm text-slate-500">
          Remembered it?{' '}
          <Link to="/login" className="text-blue-600 hover:text-blue-500 font-semibold">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
