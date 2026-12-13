import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookmarkCheck, CheckCircle2, Clock, Ticket, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';

export default function BookingsPage() {
  const { addToast } = useToast();
  const [bookings, setBookings] = useState([]);
  const [holds, setHolds] = useState([]);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [bList, hList] = await Promise.all([
        api.myBookings(includeCancelled),
        api.myHolds(),
      ]);
      setBookings(bList);
      setHolds(hList);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [includeCancelled]);

  const handleConfirmHold = async (holdId) => {
    setBusyId(`hold-${holdId}`);
    try {
      const b = await api.confirmBooking(holdId);
      addToast(`Booking #${b.id} confirmed!`, 'success');
      loadData();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (bookingId) => {
    setBusyId(`cancel-${bookingId}`);
    try {
      await api.cancelBooking(bookingId);
      addToast('Booking cancelled and seats returned to inventory.', 'info');
      loadData();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <BookmarkCheck className="w-6 h-6 text-blue-600" />
            My Bookings
          </h1>
          <p className="text-sm text-slate-500 mt-1">Manage your active seat holds and confirmed tickets.</p>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 bg-white border border-slate-200 px-3.5 py-2 rounded-xl cursor-pointer shadow-sm">
          <input
            type="checkbox"
            checked={includeCancelled}
            onChange={(e) => setIncludeCancelled(e.target.checked)}
            className="rounded border-slate-300 text-blue-600"
          />
          Show cancelled bookings
        </label>
      </div>

      {holds.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-amber-700 flex items-center gap-2">
            <Clock className="w-4 h-4" /> Pending Seat Holds ({holds.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {holds.map((h) => (
              <div key={h.id} className="glass-card border-amber-300 bg-amber-50/40 p-5 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-slate-900">Event #{h.event_id}</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {h.tickets} ticket(s) · Expires{' '}
                    {new Date(/Z$|[+-]\d{2}:\d{2}$/.test(h.expires_at) ? h.expires_at : `${h.expires_at}Z`).toLocaleTimeString()}
                  </p>
                </div>
                <button
                  onClick={() => handleConfirmHold(h.id)}
                  disabled={busyId === `hold-${h.id}`}
                  className="btn-primary !py-2 !px-3.5 text-xs shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Confirm
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="glass-card h-24 animate-pulse bg-slate-200/60" />
          ))}
        </div>
      ) : bookings.length === 0 ? (
        <div className="glass-card p-12 text-center space-y-3">
          <Ticket className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-lg font-semibold text-slate-900">No bookings yet</h3>
          <p className="text-sm text-slate-500">Browse live Indian events to reserve your seats.</p>
          <Link to="/events" className="btn-primary inline-flex mt-2">Explore Events</Link>
        </div>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => {
            const cancelled = b.status === 'CANCELLED';
            return (
              <div
                key={b.id}
                className="glass-card p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-500">{b.event_code}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${
                        cancelled
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>
                  <Link to={`/events/${b.event_id}`} className="text-base font-bold text-slate-900 hover:text-blue-600 transition">
                    {b.event_name}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {b.tickets} ticket(s) · Total <strong className="text-slate-900">${b.total_price.toFixed(2)}</strong> · Booked{' '}
                    {new Date(b.booked_at).toLocaleString()}
                  </p>
                </div>

                {!cancelled && (
                  <button
                    onClick={() => handleCancel(b.id)}
                    disabled={busyId === `cancel-${b.id}`}
                    className="btn-secondary !border-rose-300 !text-rose-700 hover:!bg-rose-50 text-xs shrink-0 self-start sm:self-center"
                  >
                    <XCircle className="w-4 h-4" />
                    {busyId === `cancel-${b.id}` ? 'Cancelling...' : 'Cancel Booking'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
