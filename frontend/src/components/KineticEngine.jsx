import { useState } from 'react';
import { motion } from 'framer-motion';
import { Calendar, CheckCircle2, Clock, MapPin, QrCode, ShieldCheck, Ticket } from 'lucide-react';

const MINI_SEATS = Array.from({ length: 24 }).map((_, i) => {
  if ([2, 5, 11, 16].includes(i)) return 'booked';
  if ([7, 13, 19].includes(i)) return 'held';
  return 'available';
});

export default function KineticEngine() {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width - 0.5) * 12;
    const y = ((e.clientY - rect.top) / rect.height - 0.5) * -12;
    setTilt({ x, y });
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setTilt({ x: 0, y: 0 })}
      className="relative w-full h-[360px] sm:h-[420px] flex items-center justify-center select-none"
    >
      {/* Soft sky/indigo ambient glow */}
      <div className="absolute inset-4 rounded-full bg-gradient-to-tr from-blue-400/20 via-indigo-400/15 to-emerald-400/15 blur-3xl pointer-events-none" />

      <motion.div
        animate={{ rotateX: tilt.y, rotateY: tilt.x }}
        transition={{ type: 'spring', stiffness: 120, damping: 18 }}
        style={{ transformPerspective: 1000 }}
        className="relative w-full max-w-[480px] h-[340px] flex items-center justify-center"
      >
        {/* Animated SVG Connection Arcs between Cards */}
        <svg viewBox="0 0 480 340" className="absolute inset-0 w-full h-full pointer-events-none">
          <defs>
            <linearGradient id="flowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2563eb" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.65" />
            </linearGradient>
          </defs>
          <path
            d="M 110 265 Q 240 290 365 210"
            fill="none"
            stroke="url(#flowGrad)"
            strokeWidth="2"
            strokeDasharray="6 6"
          />
          <motion.circle
            r="4.5"
            fill="#2563eb"
            animate={{ cx: [110, 240, 365], cy: [265, 275, 210] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          />
        </svg>

        {/* Main Center Ticket Pass Card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: [0, -6, 0] }}
          transition={{
            opacity: { duration: 0.5 },
            y: { duration: 4.5, repeat: Infinity, ease: 'easeInOut' },
          }}
          className="relative z-10 w-[300px] sm:w-[330px] rounded-2xl bg-white border border-slate-200 shadow-[0_24px_54px_rgba(15,23,42,0.14)] overflow-hidden"
        >
          {/* Ticket Top Strip */}
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <Ticket className="w-4 h-4" />
              <span className="text-[11px] font-bold uppercase tracking-wider">VIP E-Ticket Pass</span>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-ping" /> LIVE
            </span>
          </div>

          {/* Ticket Body */}
          <div className="p-4 space-y-3">
            <div>
              <p className="text-[10px] font-mono font-semibold text-blue-600">ARIJIT-MUM · CONCERT</p>
              <h3 className="text-base font-bold text-slate-900 leading-tight mt-0.5">
                Arijit Singh: Soulful Symphony
              </h3>
            </div>

            <div className="space-y-1 text-xs text-slate-600">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>DY Patil Stadium, Navi Mumbai</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Sat, 7:30 PM IST · Seats A4, A5</span>
              </div>
            </div>

            {/* Perforated Divider */}
            <div className="border-t border-dashed border-slate-300 pt-3 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed
                </div>
                <p className="text-xs font-bold text-slate-900 mt-0.5">$300.00 · 2 Tickets</p>
              </div>
              <div className="p-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-800">
                <QrCode className="w-8 h-8" />
              </div>
            </div>
          </div>
        </motion.div>

        {/* Top-Right Floating Live Arena Seat Grid */}
        <motion.div
          animate={{ y: [0, 7, 0] }}
          transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
          className="hidden sm:block absolute -top-2 right-0 z-20 w-[185px] rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200 p-3 shadow-xl"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-bold text-slate-800 uppercase tracking-wider">Live Seat Map</span>
            <span className="text-[10px] font-semibold text-emerald-600">Syncing</span>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {MINI_SEATS.map((st, idx) => (
              <motion.span
                key={idx}
                animate={
                  st === 'held'
                    ? { opacity: [0.6, 1, 0.6], scale: [0.95, 1.05, 0.95] }
                    : {}
                }
                transition={{ duration: 1.4, repeat: Infinity, delay: idx * 0.08 }}
                className={`h-3 rounded-sm ${
                  st === 'available'
                    ? 'bg-emerald-500'
                    : st === 'held'
                    ? 'bg-amber-400'
                    : 'bg-slate-200'
                }`}
              />
            ))}
          </div>
        </motion.div>

        {/* Bottom-Left Floating Hold Timer & Atomic Lock Pill */}
        <motion.div
          animate={{ y: [0, -7, 0] }}
          transition={{ duration: 4.1, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
          className="absolute -bottom-1 left-0 sm:left-2 z-20 rounded-2xl bg-slate-900 text-white px-4 py-3 shadow-xl border border-slate-700 flex items-center gap-3"
        >
          <div className="w-8 h-8 rounded-xl bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 animate-spin" style={{ animationDuration: '8s' }} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold">5-Min Atomic Hold</span>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <p className="text-[10px] text-slate-300">Zero Overselling · Instant Release</p>
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
}
