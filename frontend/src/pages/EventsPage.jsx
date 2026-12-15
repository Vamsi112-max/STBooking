import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Calendar, MapPin, Search, Tag, Ticket, ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import KineticEngine from '../components/KineticEngine';

const CATEGORIES = ['All', 'Placement Drive', 'Concert', 'Sports', 'Theater', 'Conference', 'Workshop', 'Festival', 'Other'];
const FEATURED_TILES = [
  { label: 'Concert', title: 'Concerts', sub: 'Mumbai & Ahmedabad' },
  { label: 'Sports', title: 'Sports', sub: 'Bengaluru & Kolkata' },
  { label: 'Theater', title: 'Theater', sub: 'Delhi & Mumbai' },
  { label: 'Conference', title: 'Conferences', sub: 'Bengaluru & Hyderabad' },
];

export default function EventsPage() {
  const { addToast } = useToast();
  const [events, setEvents] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [venue, setVenue] = useState('');
  const [category, setCategory] = useState(() => searchParams.get('cat') || 'All');
  const [priceMax, setPriceMax] = useState('');
  const [includePast, setIncludePast] = useState(false);
  const [page, setPage] = useState(1);
  const size = 9;
  const gridRef = useRef(null);

  const fetchEvents = async () => {
    setLoading(true);
    try {
      const data = await api.listEvents({
        name: search || undefined,
        venue: venue || undefined,
        category: category === 'All' ? undefined : category,
        price_max: priceMax || undefined,
        include_past: includePast,
        page,
        size,
      });
      setEvents(data.items);
      setTotal(data.total);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const onAgent = (e) => {
      const cmd = e.detail;
      if (cmd?.action === 'search') {
        if (cmd.query !== undefined) setSearch(cmd.query);
        if (cmd.category) setCategory(cmd.category);
        setPage(1);
        gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    window.addEventListener('tp:agent-command', onAgent);
    return () => window.removeEventListener('tp:agent-command', onAgent);
  }, []);

  useEffect(() => {
    const t = setTimeout(fetchEvents, 200);
    return () => clearTimeout(t);
  }, [search, venue, category, priceMax, includePast, page]);

  const totalPages = Math.max(1, Math.ceil(total / size));

  const jumpToCategory = (cat) => {
    setCategory(cat);
    setPage(1);
    gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-10">
      {/* Light-Theme Kinetic Hero */}
      <section className="relative rounded-3xl overflow-hidden border border-slate-200 bg-gradient-to-br from-white via-blue-50/40 to-indigo-50/60 shadow-xl shadow-slate-200/70">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-6 px-6 sm:px-10 pt-8 sm:pt-12 pb-6">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
            className="lg:col-span-6 space-y-5 z-10"
          >
            <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-bold tracking-tight text-slate-900 leading-[1.06]">
              20+ Indian Events.
              <br />
              Zero Overselling.
              <br />
              Guaranteed.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 max-w-lg leading-relaxed">
              Atomic SQL seat reservations with 5-minute TTL holds, automatic waitlist promotion, and real-time WebSocket seat maps across India.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 max-w-lg pt-2"
            >
              <div className="flex items-center flex-1 rounded-xl bg-white border border-slate-300 px-3 py-2 shadow-sm focus-within:border-blue-500 transition">
                <span className="px-2 py-0.5 rounded bg-blue-50 text-[10px] font-bold tracking-wider text-blue-700 border border-blue-200 mr-2.5 shrink-0">
                  LIVE
                </span>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search events, concerts, or cities..."
                  className="w-full bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
                />
              </div>

              <button type="submit" className="btn-primary !rounded-xl !px-5 !py-2.5 shrink-0">
                Explore Events
                <span className="w-4 h-4 rounded-full bg-white text-blue-600 flex items-center justify-center">
                  <ArrowRight className="w-2.5 h-2.5" />
                </span>
              </button>
            </form>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.1 }}
            className="lg:col-span-6"
          >
            <KineticEngine />
          </motion.div>
        </div>

        {/* Bottom Light Strip */}
        <div className="bg-slate-100/90 border-t border-slate-200 px-6 sm:px-10 py-6 grid grid-cols-1 lg:grid-cols-12 items-center gap-6">
          <div className="lg:col-span-4 space-y-1">
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">“0 Oversells”</p>
            <p className="text-xs text-slate-600">
              <strong className="text-slate-900">{total} active Indian events</strong> · Atomic two-phase hold engine
            </p>
          </div>

          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {FEATURED_TILES.map((tile) => (
              <motion.button
                key={tile.label}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => jumpToCategory(tile.label)}
                className={`rounded-xl border px-4 py-4 text-center transition ${
                  category === tile.label
                    ? 'bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-600/20'
                    : 'bg-white border-slate-200 text-slate-800 hover:border-blue-400'
                }`}
              >
                <p className="text-sm font-bold tracking-tight">{tile.title}</p>
                <p className={`text-[11px] mt-0.5 ${category === tile.label ? 'text-blue-100' : 'text-slate-500'}`}>
                  {tile.sub}
                </p>
              </motion.button>
            ))}
          </div>
        </div>
      </section>

      {/* Filters */}
      <div ref={gridRef} className="glass p-4 rounded-2xl space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search event name..."
              className="input-dark pl-10"
            />
          </div>
          <div className="relative">
            <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={venue}
              onChange={(e) => { setVenue(e.target.value); setPage(1); }}
              placeholder="Filter by Indian city/venue..."
              className="input-dark pl-10"
            />
          </div>
          <div className="relative">
            <Tag className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="number"
              min="0"
              value={priceMax}
              onChange={(e) => { setPriceMax(e.target.value); setPage(1); }}
              placeholder="Max price ($)"
              className="input-dark pl-10"
            />
          </div>
          <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includePast}
              onChange={(e) => { setIncludePast(e.target.checked); setPage(1); }}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Include past events
          </label>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => { setCategory(cat); setPage(1); }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                category === cat
                  ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                  : 'bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200/70'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Event Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card p-6 h-64 animate-pulse bg-slate-200/60" />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="glass-card p-12 text-center">
          <Ticket className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <h3 className="text-lg font-semibold text-slate-900">No events match your filters</h3>
          <p className="text-sm text-slate-500 mt-1">Try clearing your search or selecting another category.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {events.map((ev, idx) => {
            const pct = ev.seats_total > 0 ? Math.round((ev.seats_available / ev.seats_total) * 100) : 0;
            const soldOut = ev.seats_available === 0;
            const isPast = new Date(ev.starts_at) <= new Date();

            return (
              <motion.div
                key={ev.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: Math.min(idx * 0.04, 0.3) }}
                whileHover={{ y: -4 }}
              >
                <Link to={`/events/${ev.id}`} className="glass-card p-5 flex flex-col justify-between h-full group">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                        {ev.category}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">{ev.code}</span>
                    </div>

                    <h3 className="text-lg font-bold text-slate-900 group-hover:text-blue-600 transition line-clamp-1">
                      {ev.name}
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2 min-h-[2rem]">
                      {ev.description || 'Live ticketed event with instant seat reservation.'}
                    </p>

                    <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span className="truncate">{ev.venue}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>{new Date(ev.starts_at).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-200">
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span
                        className={`font-semibold ${
                          soldOut ? 'text-rose-600' : pct < 20 ? 'text-amber-600' : 'text-emerald-600'
                        }`}
                      >
                        {soldOut ? 'Sold Out (Waitlist Open)' : `${ev.seats_available} / ${ev.seats_total} seats`}
                      </span>
                      <span className="text-base font-bold text-slate-900">${ev.price.toFixed(2)}</span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden mb-3">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.7, ease: 'easeOut' }}
                        className={`h-full rounded-full ${
                          soldOut ? 'bg-rose-500' : pct < 20 ? 'bg-amber-500' : 'bg-gradient-to-r from-blue-600 to-cyan-500'
                        }`}
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-slate-500">
                        {isPast ? 'Event ended' : '5-min seat hold'}
                      </span>
                      <span className="text-xs font-semibold text-blue-600 group-hover:translate-x-0.5 transition">
                        {soldOut ? 'Join Waitlist →' : 'Book Seats →'}
                      </span>
                    </div>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="btn-secondary !py-2 !px-3 text-xs"
          >
            <ChevronLeft className="w-4 h-4" /> Prev
          </button>
          <span className="text-xs text-slate-600">
            Page <strong className="text-slate-900">{page}</strong> of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
            className="btn-secondary !py-2 !px-3 text-xs"
          >
            Next <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
