import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  MapPin,
  Minus,
  Plus,
  QrCode,
  Radio,
  ShieldCheck,
  Smartphone,
  Ticket,
  Users,
  AlertCircle,
  XCircle,
} from 'lucide-react';
import { api, getToken, getWsUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

function parseUtcMs(iso) {
  if (!iso) return 0;
  const hasTz = /Z$|[+-]\d{2}:\d{2}$/.test(iso);
  return new Date(hasTz ? iso : `${iso}Z`).getTime();
}

function formatCountdown(expiresIso) {
  const diff = Math.max(0, Math.floor((parseUtcMs(expiresIso) - Date.now()) / 1000));
  const m = String(Math.floor(diff / 60)).padStart(2, '0');
  const s = String(diff % 60).padStart(2, '0');
  return { diff, label: `${m}:${s}` };
}

function seatLabel(index) {
  const row = String.fromCharCode(65 + Math.floor(index / 12));
  const col = (index % 12) + 1;
  return `${row}${col}`;
}

export default function EventDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToast } = useToast();

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tickets, setTickets] = useState(1);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [activeHold, setActiveHold] = useState(null);
  const [confirmedBooking, setConfirmedBooking] = useState(null);
  const [eventBookings, setEventBookings] = useState([]);
  const [countdown, setCountdown] = useState({ diff: 0, label: '05:00' });
  const [wsConnected, setWsConnected] = useState(false);
  const [liveHolds, setLiveHolds] = useState([]);
  const [waitlist, setWaitlist] = useState(null);
  const [attendanceRec, setAttendanceRec] = useState(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  // Payment form state
  const [payMethod, setPayMethod] = useState('card');
  const [cardName, setCardName] = useState(user?.email?.split('@')[0] || 'TicketPulse Guest');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvc, setCardCvc] = useState('842');
  const [upiId, setUpiId] = useState('');

  const wsRef = useRef(null);

  const loadEvent = async () => {
    try {
      const ev = await api.getEvent(id);
      setEvent(ev);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadUserEventState = async () => {
    if (!user) return;
    api.myHolds()
      .then((holds) => {
        const match = holds.find((h) => h.event_id === Number(id));
        if (match) setActiveHold(match);
      })
      .catch(() => {});
    api.myBookings(false)
      .then((list) => setEventBookings(list.filter((b) => b.event_id === Number(id))))
      .catch(() => {});
    api.waitlistPosition(id)
      .then(setWaitlist)
      .catch(() => setWaitlist(null));
    api.myAttendance()
      .then((list) => {
        const match = list.find((a) => a.event_id === Number(id) && a.status === 'PRESENT');
        setAttendanceRec(match || null);
      })
      .catch(() => setAttendanceRec(null));
  };

  useEffect(() => {
    loadEvent();
    loadUserEventState();
  }, [id, user]);

  // WebSocket live seat map connection
  useEffect(() => {
    if (!user || !getToken()) return;
    const ws = new WebSocket(getWsUrl(id));
    wsRef.current = ws;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = (msg) => {
      try {
        const data = JSON.parse(msg.data);
        if (data.type === 'state') {
          setEvent((prev) => (prev ? { ...prev, seats_available: data.seats_available } : prev));
          setLiveHolds(data.holds || []);
          if (data.event === 'hold.created') {
            addToast(`Live update: seats held (${data.seats_available} remaining)`, 'info', 2500);
          } else if (data.event === 'booking.confirmed') {
            addToast(`Live update: booking confirmed (${data.seats_available} remaining)`, 'info', 2500);
          } else if (data.event === 'booking.cancelled') {
            addToast(`Live update: seats released! (${data.seats_available} available)`, 'success', 3000);
          }
        }
      } catch {
        // ignore malformed frames
      }
    };

    return () => ws.close();
  }, [id, user]);

  // Sync live context + VoiceBookingAgent automation hooks
  const latestRef = useRef({});

  useEffect(() => {
    window.__tpHasActiveHold = Boolean(activeHold);
    window.__tpTickets = tickets;
  }, [activeHold, tickets]);

  useEffect(() => {
    const onAgent = (e) => {
      const cmd = e.detail;
      if (!cmd) return;
      const cur = latestRef.current;
      if (cmd.action === 'set_tickets' && cmd.tickets) {
        cur.setTickets(Math.max(1, Math.min(10, Number(cmd.tickets))));
      } else if (cmd.action === 'hold_seats') {
        const count = cmd.tickets ? Math.max(1, Math.min(10, Number(cmd.tickets))) : cur.tickets;
        if (cmd.tickets) cur.setTickets(count);
        if (!cur.activeHold) {
          // Trigger hold with requested count
          if (!user) {
            addToast('Please sign in first to hold and book seats.', 'info');
            navigate('/login');
            return;
          }
          setBusy(true);
          api.createHold(Number(id), count)
            .then((hold) => {
              setConfirmedBooking(null);
              setActiveHold(hold);
              addToast(`Agent held ${hold.tickets} ticket(s) — ready for payment!`, 'success');
              loadEvent();
            })
            .catch((err) => addToast(err.message, 'error'))
            .finally(() => setBusy(false));
        }
      } else if (cmd.action === 'confirm_booking') {
        if (cur.activeHold) {
          cur.handlePayAndConfirm({ preventDefault: () => {} });
        } else {
          addToast('No active seat hold to confirm yet.', 'warning');
        }
      } else if (cmd.action === 'join_waitlist') {
        cur.handleJoinWaitlist();
      }
    };
    window.addEventListener('tp:agent-command', onAgent);
    return () => window.removeEventListener('tp:agent-command', onAgent);
  }, [id, user]);

  // Hold countdown ticker
  useEffect(() => {
    if (!activeHold) return;
    const tick = () => {
      const c = formatCountdown(activeHold.expires_at);
      setCountdown(c);
      if (c.diff <= 0) {
        setActiveHold(null);
        addToast('Your seat hold expired.', 'warning');
        loadEvent();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeHold]);

  const handleMarkPresence = () => {
    if (!user) {
      addToast('Please sign in first to mark location attendance.', 'info');
      navigate('/login');
      return;
    }
    if (eventBookings.length === 0) {
      addToast('A confirmed registration is required to mark attendance for this event.', 'info');
      return;
    }
    if (!navigator.geolocation) {
      addToast('Geolocation is not supported by your browser.', 'error');
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await api.checkInAttendance(Number(id), pos.coords.latitude, pos.coords.longitude);
          setAttendanceRec(res);
          addToast(`Presence marked! (${res.distance_meters}m from venue pin)`, 'success');
        } catch (err) {
          addToast(err.message, 'error', 6000);
        } finally {
          setGeoBusy(false);
        }
      },
      (err) => {
        setGeoBusy(false);
        addToast(`Location access denied: ${err.message}`, 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Visual seat map (up to 60 representative seats)
  const seatDots = useMemo(() => {
    if (!event) return [];
    const displayTotal = Math.min(event.seats_total, 60);
    const ratio = event.seats_total > 0 ? displayTotal / event.seats_total : 1;
    const availCount = Math.round(event.seats_available * ratio);
    const heldSeats = liveHolds.reduce((acc, h) => acc + h.tickets, 0);
    const heldCount = Math.min(availCount, Math.round(heldSeats * ratio));
    const bookedCount = Math.max(0, displayTotal - availCount);

    return Array.from({ length: displayTotal }).map((_, idx) => {
      const label = seatLabel(idx);
      let status = 'available';
      if (idx < bookedCount) status = 'booked';
      else if (idx < bookedCount + heldCount) status = 'held';
      return { idx, label, status };
    });
  }, [event, liveHolds]);

  const toggleSeat = (seat) => {
    if (seat.status !== 'available' || activeHold || confirmedBooking) return;
    setSelectedSeats((prev) => {
      const exists = prev.includes(seat.label);
      const next = exists ? prev.filter((s) => s !== seat.label) : prev.length < 10 ? [...prev, seat.label] : prev;
      if (next.length > 0) setTickets(next.length);
      return next;
    });
  };

  const changeTickets = (delta) => {
    if (!event) return;
    const maxAllowed = Math.min(10, event.seats_available);
    const next = Math.max(1, Math.min(maxAllowed, tickets + delta));
    setTickets(next);
    // Sync selected seats if user clicks stepper
    if (selectedSeats.length > next) {
      setSelectedSeats(selectedSeats.slice(0, next));
    }
  };

  const handleHold = async () => {
    if (!user) {
      addToast('Please sign in first to hold seats and pay.', 'info');
      navigate('/login');
      return;
    }
    setBusy(true);
    try {
      const hold = await api.createHold(Number(id), Number(tickets));
      setConfirmedBooking(null);
      setActiveHold(hold);
      addToast(`Held ${hold.tickets} ticket(s) for 5 minutes — complete payment below!`, 'success');
      loadEvent();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePayAndConfirm = async (e) => {
    e.preventDefault();
    if (!activeHold) return;
    if (payMethod === 'upi' && !upiId.includes('@')) {
      addToast('Enter a valid UPI ID (e.g. name@upi)', 'warning');
      return;
    }
    setBusy(true);
    try {
      const booking = await api.confirmBooking(activeHold.id);
      setActiveHold(null);
      setConfirmedBooking({
        ...booking,
        seats: selectedSeats.length ? selectedSeats : Array.from({ length: booking.tickets }, (_, i) => seatLabel(i)),
        payMethod,
      });
      setSelectedSeats([]);
      addToast(`Payment successful! Booking #${booking.id} confirmed.`, 'success');
      loadEvent();
      loadUserEventState();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelBooking = async (bookingId) => {
    setBusy(true);
    try {
      await api.cancelBooking(bookingId);
      if (confirmedBooking?.id === bookingId) setConfirmedBooking(null);
      addToast('Booking cancelled and seats returned to inventory.', 'info');
      loadEvent();
      loadUserEventState();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!user) {
      navigate('/login');
      return;
    }
    setBusy(true);
    try {
      const res = await api.joinWaitlist(Number(id));
      setWaitlist(res);
      addToast(`Added to waitlist at position #${res.position}`, 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  latestRef.current = {
    tickets,
    activeHold,
    handleHold,
    handlePayAndConfirm,
    handleJoinWaitlist,
    setTickets,
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="glass-card h-96 animate-pulse" />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12 text-center">
        <p className="text-slate-400">Event not found.</p>
        <Link to="/events" className="btn-secondary mt-4">Back to Events</Link>
      </div>
    );
  }

  const soldOut = event.seats_available === 0;
  const isPast = new Date(event.starts_at) <= new Date();
  const currentStep = confirmedBooking ? 3 : activeHold ? 2 : 1;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <Link to="/events" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-blue-600 transition font-medium">
        <ArrowLeft className="w-4 h-4" /> Back to Events
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN: Event Header + Interactive Seat Map + Your Event Tickets */}
        <div className="lg:col-span-7 space-y-6">
          <div className="glass-card p-6 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                  {event.category}
                </span>
                <span className="font-mono text-xs text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                  {event.code}
                </span>
              </div>
              {user && (
                <div className="flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200">
                  <Radio className={`w-3.5 h-3.5 ${wsConnected ? 'text-emerald-600 animate-pulse' : 'text-slate-400'}`} />
                  <span className={wsConnected ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                    {wsConnected ? 'Live Sync Active' : 'Connecting...'}
                  </span>
                </div>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{event.name}</h1>
            <p className="text-slate-600 text-sm mt-2 leading-relaxed">
              {event.description || 'Experience this live event with instant atomic seat reservation.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5 pt-5 border-t border-slate-200 text-sm">
              <div className="flex items-center gap-3">
                <MapPin className="w-5 h-5 text-blue-600 shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">Venue</p>
                  <p className="font-semibold text-slate-900">{event.venue}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Calendar className="w-5 h-5 text-amber-600 shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">Date & Time</p>
                  <p className="font-semibold text-slate-900">{new Date(event.starts_at).toLocaleString()}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Users className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-500">Availability</p>
                  <p className="font-semibold text-slate-900">
                    {event.seats_available} / {event.seats_total} seats
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Clickable Live Seat Map */}
          <div className="glass-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Interactive Live Seat Map</h2>
                <p className="text-xs text-slate-500">
                  Click any green seat to pick your spots {event.seats_total > 60 ? '(60-seat arena preview)' : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-500" /> Available</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-blue-600 ring-1 ring-slate-900" /> Selected</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-400" /> Held</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-slate-300" /> Booked</span>
              </div>
            </div>

            <div className="w-full py-2 mb-4 text-center text-[11px] uppercase tracking-[0.25em] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl">
              Stage / Main Arena
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-12 gap-2">
              {seatDots.map((seat) => {
                const isSelected = selectedSeats.includes(seat.label);
                return (
                  <motion.button
                    key={seat.idx}
                    type="button"
                    disabled={seat.status !== 'available' || !!activeHold}
                    onClick={() => toggleSeat(seat)}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.18, delay: seat.idx * 0.005 }}
                    whileHover={seat.status === 'available' ? { scale: 1.12 } : {}}
                    whileTap={seat.status === 'available' ? { scale: 0.94 } : {}}
                    title={`Seat ${seat.label}: ${isSelected ? 'selected' : seat.status}`}
                    className={`h-8 rounded-md text-[10px] font-mono font-semibold transition-all ${
                      isSelected
                        ? 'bg-blue-600 text-white ring-2 ring-slate-900 shadow-md shadow-blue-500/30'
                        : seat.status === 'available'
                        ? 'bg-emerald-500/85 hover:bg-emerald-500 text-white cursor-pointer'
                        : seat.status === 'held'
                        ? 'bg-amber-400 text-slate-950 animate-pulse cursor-not-allowed'
                        : 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed'
                    }`}
                  >
                    {seat.label}
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Geographical Location Attendance Check-In */}
          {event.latitude != null && event.longitude != null ? (
            <div className="glass-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-blue-200 bg-blue-50/40">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-700">
                  <MapPin className="w-4 h-4" /> Precise Location Attendance
                </div>
                <p className="text-xs text-slate-600">
                  Target GPS: <span className="font-mono font-semibold text-slate-900">{event.latitude.toFixed(5)}, {event.longitude.toFixed(5)}</span> · Allowed radius: <strong>{event.radius_meters || 200}m</strong>
                </p>
              </div>
              {attendanceRec ? (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                  Present ({attendanceRec.distance_meters}m away)
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleMarkPresence}
                  disabled={geoBusy || eventBookings.length === 0}
                  className="btn-primary text-xs shrink-0"
                >
                  <MapPin className="w-4 h-4" />
                  {geoBusy ? 'Verifying GPS...' : eventBookings.length === 0 ? 'Register to Mark Presence' : 'Mark Presence at Location'}
                </button>
              )}
            </div>
          ) : (
            <div className="glass-card p-4 flex items-center gap-2 border-slate-200 text-xs text-slate-600">
              <MapPin className="w-4 h-4 shrink-0" />
              The organizer has not configured a precise attendance location for this event.
            </div>
          )}

          {/* Your Existing Confirmed Bookings for this Event */}
          {eventBookings.length > 0 && (
            <div className="glass-card p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Your Tickets for This Event</h3>
              <div className="space-y-2">
                {eventBookings.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        Booking #{b.id} · {b.tickets} ticket(s) · ${b.total_price.toFixed(2)}
                      </p>
                      <p className="text-slate-500">Confirmed {new Date(b.booked_at).toLocaleString()}</p>
                    </div>
                    <button
                      onClick={() => handleCancelBooking(b.id)}
                      disabled={busy}
                      className="btn-secondary !py-1.5 !px-3 !text-rose-700 !border-rose-300 hover:!bg-rose-50 text-xs"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: All-in-One Booking + Payment + Instant E-Ticket Checkout */}
        <div className="lg:col-span-5">
          <div className="glass-card p-6 sticky top-24 space-y-5">
            {/* Interactive Step Progress Tabs */}
            <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  if (confirmedBooking) setConfirmedBooking(null);
                }}
                className={`py-1.5 rounded-lg text-center transition ${
                  currentStep === 1
                    ? 'bg-blue-600 text-white shadow-sm'
                    : currentStep > 1
                    ? 'text-emerald-700 hover:bg-white'
                    : 'text-slate-500'
                }`}
              >
                1. Select
              </button>
              <button
                type="button"
                disabled={busy || isPast || soldOut}
                onClick={() => {
                  if (!activeHold && !confirmedBooking) {
                    handleHold();
                  }
                }}
                className={`py-1.5 rounded-lg text-center transition ${
                  currentStep === 2
                    ? 'bg-blue-600 text-white shadow-sm'
                    : currentStep > 2
                    ? 'text-emerald-700'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                2. Pay & Hold
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!confirmedBooking) {
                    addToast(
                      activeHold
                        ? 'Click "Pay & Confirm" below to generate your E-Ticket.'
                        : 'Hold seats in Step 1 and complete payment in Step 2 first.',
                      'info'
                    );
                  }
                }}
                className={`py-1.5 rounded-lg text-center transition ${
                  currentStep === 3
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-500 hover:bg-white'
                }`}
              >
                3. E-Ticket
              </button>
            </div>

            <div className="flex items-baseline justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs text-slate-500">Price per ticket</p>
                <p className="text-3xl font-bold text-slate-900">${event.price.toFixed(2)}</p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                Zero Booking Fee
              </span>
            </div>

            <AnimatePresence mode="wait">
              {isPast ? (
                <motion.div
                  key="past"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="rounded-xl bg-rose-500/10 border border-rose-400/30 p-4 text-sm text-rose-200 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-5 h-5 shrink-0 text-rose-400" />
                  <span>This event has already started. Booking is closed.</span>
                </motion.div>
              ) : confirmedBooking ? (
                /* STEP 3: INSTANT DIGITAL E-TICKET */
                <motion.div
                  key="confirmed"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="space-y-4"
                >
                  <div className="rounded-2xl bg-gradient-to-br from-blue-50 via-white to-emerald-50 border border-emerald-300 p-5 space-y-4 shadow-sm">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold uppercase tracking-wider">
                        <CheckCircle2 className="w-4 h-4" /> Booking Confirmed
                      </div>
                      <span className="font-mono text-xs text-slate-800 bg-white border border-slate-200 px-2 py-0.5 rounded">
                        #{confirmedBooking.id}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-lg font-bold text-slate-900">{confirmedBooking.event_name}</h3>
                      <p className="text-xs text-slate-600">{event.venue}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200 text-xs">
                      <div>
                        <p className="text-slate-500">Seats</p>
                        <p className="font-mono font-bold text-blue-700">
                          {confirmedBooking.seats.join(', ')}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-500">Paid Total</p>
                        <p className="font-bold text-slate-900">${confirmedBooking.total_price.toFixed(2)}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-dashed border-slate-300">
                      <div className="text-[11px] text-slate-500">
                        <p className="text-slate-800 font-semibold">Digital Pass Ready</p>
                        <p>Show at arena entry</p>
                      </div>
                      <div className="p-2 rounded-xl bg-white border border-slate-200 text-slate-900">
                        <QrCode className="w-10 h-10" />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      onClick={() => setConfirmedBooking(null)}
                      className="btn-primary text-xs"
                    >
                      Book More
                    </button>
                    <button
                      onClick={() => handleCancelBooking(confirmedBooking.id)}
                      disabled={busy}
                      className="btn-secondary !text-rose-300 !border-rose-400/30 text-xs"
                    >
                      Cancel Ticket
                    </button>
                  </div>
                </motion.div>
              ) : activeHold ? (
                /* STEP 2: INLINE PAYMENT CHECKOUT + LIVE HOLD TIMER */
                <motion.form
                  key="payment"
                  initial={{ opacity: 0, x: 12 }}
                  animate={{ opacity: 1, x: 0 }}
                  onSubmit={handlePayAndConfirm}
                  className="space-y-4"
                >
                  <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-2">
                    <div className="flex items-center justify-between text-amber-800 text-xs font-semibold uppercase tracking-wider">
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4 animate-spin" style={{ animationDuration: '6s' }} /> Seats Held
                      </span>
                      <span className="font-mono text-base font-bold">{countdown.label}</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-amber-200 overflow-hidden">
                      <div
                        className="h-full bg-amber-500 transition-all duration-1000"
                        style={{ width: `${Math.min(100, (countdown.diff / 300) * 100)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-xs text-amber-900 pt-1">
                      <span>{activeHold.tickets} ticket(s)</span>
                      <span className="font-bold">Total: ${(activeHold.tickets * event.price).toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Payment Method Tabs */}
                  <div>
                    <p className="text-xs font-medium text-slate-700 mb-2">Payment Method</p>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'card', label: 'Card', icon: CreditCard },
                        { id: 'upi', label: 'UPI', icon: Smartphone },
                        { id: 'express', label: 'Express', icon: ShieldCheck },
                      ].map((m) => {
                        const Icon = m.icon;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPayMethod(m.id)}
                            className={`flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-semibold transition ${
                              payMethod === m.id
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" /> {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {payMethod === 'card' && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Cardholder Name</label>
                        <input
                          required
                          value={cardName}
                          onChange={(e) => setCardName(e.target.value)}
                          placeholder="Cardholder Name"
                          className="input-dark"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">Card Number</label>
                        <input
                          required
                          value={cardNumber}
                          onChange={(e) => setCardNumber(e.target.value)}
                          placeholder="4242 4242 4242 4242"
                          className="input-dark font-mono"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">Expiry (MM/YY)</label>
                          <input
                            required
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(e.target.value)}
                            placeholder="MM/YY"
                            className="input-dark font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">CVC</label>
                          <input
                            required
                            value={cardCvc}
                            onChange={(e) => setCardCvc(e.target.value)}
                            placeholder="CVC"
                            className="input-dark font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {payMethod === 'upi' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">UPI ID</label>
                      <input
                        required
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="Enter UPI ID (e.g. aarav@okaxis)"
                        className="input-dark"
                      />
                    </div>
                  )}

                  {payMethod === 'express' && (
                    <div className="rounded-xl bg-[#070b14] border border-white/10 p-3.5 text-xs text-slate-300 text-center">
                      One-tap encrypted checkout authorized via your TicketPulse session.
                    </div>
                  )}

                  <button type="submit" disabled={busy} className="btn-primary w-full">
                    <Lock className="w-4 h-4" />
                    {busy ? 'Processing Payment...' : `Pay $${(activeHold.tickets * event.price).toFixed(2)} & Confirm`}
                  </button>
                </motion.form>
              ) : soldOut ? (
                <motion.div key="soldout" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                  <div className="rounded-xl bg-rose-500/10 border border-rose-400/30 p-4 text-sm text-rose-200">
                    All seats are currently taken. Join the waitlist to get automatically promoted if seats open up.
                  </div>
                  {waitlist ? (
                    <div className="rounded-xl bg-blue-500/10 border border-blue-400/30 p-4 text-center space-y-1">
                      <p className="text-xs uppercase tracking-wider text-blue-300 font-semibold">Waitlist Status</p>
                      <p className="text-2xl font-bold text-white">Position #{waitlist.position}</p>
                      <p className="text-xs text-slate-400">Status: {waitlist.status}</p>
                    </div>
                  ) : (
                    <button onClick={handleJoinWaitlist} disabled={busy} className="btn-primary w-full">
                      {busy ? 'Joining...' : 'Join Waitlist'}
                    </button>
                  )}
                </motion.div>
              ) : (
                /* STEP 1: SELECT TICKETS / SEATS */
                <motion.div key="select" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-2">Number of Tickets</label>
                    <div className="flex items-center justify-between rounded-xl bg-slate-50 border border-slate-300 p-1.5">
                      <button
                        type="button"
                        onClick={() => changeTickets(-1)}
                        className="p-2 rounded-lg hover:bg-slate-200 text-slate-700"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="text-lg font-bold text-slate-900 font-mono">{tickets}</span>
                      <button
                        type="button"
                        onClick={() => changeTickets(1)}
                        className="p-2 rounded-lg hover:bg-slate-200 text-slate-700"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {selectedSeats.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedSeats.map((s) => (
                        <span key={s} className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[11px] font-mono font-semibold text-blue-700">
                          Seat {s}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5 pt-2 border-t border-slate-200 text-sm">
                    <div className="flex justify-between text-slate-500 text-xs">
                      <span>{tickets} × ${event.price.toFixed(2)}</span>
                      <span>${(tickets * event.price).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500 text-xs">
                      <span>Platform Fee</span>
                      <span className="text-emerald-600 font-medium">$0.00</span>
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                      <span className="text-slate-700 font-semibold">Total Due</span>
                      <span className="text-xl font-bold text-blue-600">${(tickets * event.price).toFixed(2)}</span>
                    </div>
                  </div>

                  <button onClick={handleHold} disabled={busy} className="btn-primary w-full">
                    <Ticket className="w-4 h-4" />
                    {busy ? 'Locking Seats...' : user ? 'Hold Seats & Proceed to Pay' : 'Sign in to Book'}
                  </button>
                  <p className="text-[11px] text-slate-400 text-center">
                    Two-phase atomic hold locks your seats for 5 minutes while you pay.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
