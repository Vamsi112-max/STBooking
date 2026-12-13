import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, KeyRound, Lock, Mail, Phone, ShieldAlert, User, UserPlus } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const { addToast } = useToast();

  const [step, setStep] = useState('form'); // form | otp | pending_admin
  const [form, setForm] = useState({
    first_name: '',
    middle_name: '',
    last_name: '',
    gender: 'Male',
    phone: '',
    email: '',
    password: '',
  });
  const [otp, setOtp] = useState('');
  const [devOtp, setDevOtp] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await register(form);
      setDevOtp(res.dev_otp_preview || null);
      addToast(res.message || 'OTP sent to your email!', 'success');
      setStep('otp');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.verifyOtp(form.email, otp);
      addToast(res.message, 'success');
      setStep('pending_admin');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    try {
      const res = await api.resendOtp(form.email);
      setDevOtp(res.dev_otp_preview || null);
      addToast('New OTP sent to your email!', 'info');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-10">
      <div className="glass-card w-full max-w-lg p-6 sm:p-8">
        {step === 'form' && (
          <>
            <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-widest mb-2">
              <UserPlus className="w-4 h-4" /> Complete Registration
            </div>
            <h1 className="text-2xl font-bold text-slate-900 mb-1">Create your account</h1>
            <p className="text-sm text-slate-500 mb-6">
              Enter your details. You will verify your email via OTP, followed by Admin approval.
            </p>

            <form onSubmit={handleRegister} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">First Name *</label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                    <input
                      required
                      value={form.first_name}
                      onChange={(e) => setForm({ ...form, first_name: e.target.value })}
                      placeholder="Aarav"
                      className="input-dark pl-8"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Middle Name</label>
                  <input
                    value={form.middle_name}
                    onChange={(e) => setForm({ ...form, middle_name: e.target.value })}
                    placeholder="Kumar"
                    className="input-dark"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Last Name *</label>
                  <input
                    required
                    value={form.last_name}
                    onChange={(e) => setForm({ ...form, last_name: e.target.value })}
                    placeholder="Sharma"
                    className="input-dark"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Gender *</label>
                  <select
                    required
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="input-dark"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Non-Binary">Non-Binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Contact Number *</label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                    <input
                      required
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+91 98765 43210"
                      className="input-dark pl-8"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email ID *</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="aarav@example.in"
                    className="input-dark pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password *</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="Min. 6 characters"
                    className="input-dark pl-10"
                  />
                </div>
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full">
                {submitting ? 'Sending Verification OTP...' : 'Register & Send Email OTP'}
              </button>
            </form>
          </>
        )}

        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-widest">
              <KeyRound className="w-4 h-4" /> Step 2 · Email OTP Verification
            </div>
            <h2 className="text-xl font-bold text-slate-900">Verify your Email ID</h2>
            <p className="text-sm text-slate-500">
              We sent a 6-digit OTP to <strong className="text-slate-800">{form.email}</strong>.
            </p>

            {devOtp && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-blue-800">
                <strong>Email Outbox Preview (Local Mode):</strong> Your OTP is{' '}
                <span className="font-mono font-bold text-sm">{devOtp}</span>
              </div>
            )}

            <input
              required
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="Enter 6-digit OTP"
              className="input-dark font-mono text-center text-lg tracking-[0.35em]"
            />

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? 'Verifying...' : 'Verify Email OTP'}
            </button>

            <button type="button" onClick={handleResend} className="btn-secondary w-full text-xs">
              Resend OTP
            </button>
          </form>
        )}

        {step === 'pending_admin' && (
          <div className="text-center space-y-4 py-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Email Verified!</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your email <strong className="text-slate-900">{form.email}</strong> is verified. Your profile is now{' '}
              <strong>pending Admin verification</strong>. Once approved, you will receive a confirmation email and can sign in.
            </p>
            <div className="flex items-center justify-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl py-2.5 px-4">
              <CheckCircle2 className="w-4 h-4" /> Step 1 & 2 Complete · Awaiting Admin Approval
            </div>
            <Link to="/login" className="btn-primary w-full">
              Go to Sign In
            </Link>
          </div>
        )}

        <div className="mt-6 pt-5 border-t border-slate-200 text-center text-sm text-slate-500">
          Already verified?{' '}
          <Link to="/login" className="text-blue-600 hover:text-blue-500 font-semibold">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
