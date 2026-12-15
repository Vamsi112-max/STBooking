import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import {
  Activity,
  Bot,
  CalendarPlus,
  DollarSign,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Eye,
  MapPin,
  Pencil,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import EventStaffContactsField from '../components/EventStaffContactsField';

const PIE_COLORS = ['#22d3ee', '#a78bfa', '#34d399', '#f59e0b', '#f472b6', '#60a5fa', '#fb7185'];

export default function AdminPage() {
  const { addToast } = useToast();
  const [tab, setTab] = useState('analytics');

  // Analytics state
  const [overview, setOverview] = useState(null);
  const [topLimit, setTopLimit] = useState(10);
  const [topEvents, setTopEvents] = useState([]);
  const [topUsers, setTopUsers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [days, setDays] = useState(14);
  const [timeline, setTimeline] = useState([]);

  // Events CRUD state
  const [events, setEvents] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [newEvent, setNewEvent] = useState({
    name: '',
    code: '',
    description: '',
    venue: '',
    category: 'Concert',
    starts_at: '',
    price: '49.99',
    seats_total: '100',
    latitude: '',
    longitude: '',
    radius_meters: '200',
    staff_contacts: [],
  });
  const [selectedEventBookings, setSelectedEventBookings] = useState(null);
  const [selectedEventAttendance, setSelectedEventAttendance] = useState(null);
  const [editingEvent, setEditingEvent] = useState(null);
  const [responseWindowMinutes, setResponseWindowMinutes] = useState(25);
  const [sendingAbsenceReminder, setSendingAbsenceReminder] = useState(false);

  // Ops, Users & Audit Logs state
  const [holds, setHolds] = useState([]);
  const [waitlist, setWaitlist] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditRole, setAuditRole] = useState('ALL');

  // AI Copilot state
  const [aiInput, setAiInput] = useState('');
  const [aiMessages, setAiMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello Admin! Ask me about live revenue, top events, or tell me to create an event / add seats.',
    },
  ]);
  const [aiBusy, setAiBusy] = useState(false);
  const [dynamicForm, setDynamicForm] = useState(null);
  const [dynamicValues, setDynamicValues] = useState({});

  const loadAnalytics = async () => {
    try {
      const [ov, te, tu, cat, tl] = await Promise.all([
        api.adminOverview(),
        api.adminTopEvents(topLimit),
        api.adminTopUsers(10),
        api.adminCategories(),
        api.adminTimeline(days),
      ]);
      setOverview(ov);
      setTopEvents(te);
      setTopUsers(tu);
      setCategories(cat);
      setTimeline([...tl].reverse());
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const loadEvents = async () => {
    try {
      const data = await api.listEvents({ include_past: true, size: 100 });
      setEvents(data.items);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const loadOps = async (roleFilter = auditRole) => {
    try {
      const [h, w, u, logs] = await Promise.all([
        api.adminHolds(),
        api.adminWaitlist(),
        api.adminUsers(),
        api.adminAuditLogs(roleFilter),
      ]);
      setHolds(h);
      setWaitlist(w);
      setUsersList(u);
      setAuditLogs(logs);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleOpenUserProfile = async (userId) => {
    try {
      const profile = await api.adminUserProfile(userId);
      setSelectedUser(profile);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleVerifyUser = async (userId) => {
    try {
      await api.adminVerifyUser(userId);
      addToast('User approved & notification email sent!', 'success');
      loadOps();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleRejectUser = async (userId) => {
    try {
      await api.adminRejectUser(userId);
      addToast('User verification rejected.', 'info');
      loadOps();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadAnalytics();
    loadEvents();
    loadOps(auditRole);
  }, [topLimit, days, auditRole]);

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    if ((newEvent.latitude === '') !== (newEvent.longitude === '')) {
      addToast('Enter both latitude and longitude to set the attendance location.', 'error');
      return;
    }
    try {
      await api.createEvent({
        ...newEvent,
        code: newEvent.code || undefined,
        starts_at: new Date(newEvent.starts_at).toISOString(),
        price: Number(newEvent.price),
        seats_total: Number(newEvent.seats_total),
        latitude: newEvent.latitude !== '' ? Number(newEvent.latitude) : undefined,
        longitude: newEvent.longitude !== '' ? Number(newEvent.longitude) : undefined,
        radius_meters: Number(newEvent.radius_meters || 200),
        staff_contacts: newEvent.staff_contacts,
      });
      addToast('Event / Placement Drive created!', 'success');
      setShowCreate(false);
      setNewEvent({
        name: '',
        code: '',
        description: '',
        venue: '',
        category: 'Concert',
        starts_at: '',
        price: '49.99',
        seats_total: '100',
        latitude: '',
        longitude: '',
        radius_meters: '200',
        staff_contacts: [],
      });
      loadEvents();
      loadAnalytics();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const fillCurrentGps = (setter, current) => {
    if (!navigator.geolocation) {
      addToast('Geolocation not supported in this browser.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setter({
          ...current,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        });
        addToast('Pinned your current precise GPS coordinates!', 'success');
      },
      (err) => addToast(`GPS error: ${err.message}`, 'error'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleViewAttendance = async (ev) => {
    try {
      const list = await api.eventAttendanceRoster(ev.id);
      setSelectedEventAttendance({ event: ev, list });
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleSendAbsenceReminder = async () => {
    if (!selectedEventAttendance) return;
    setSendingAbsenceReminder(true);
    try {
      const result = await api.remindAbsentStudents(
        selectedEventAttendance.event.id,
        Number(responseWindowMinutes)
      );
      if (!result.notified_count) {
        addToast('All registered students are already marked present.', 'info');
      } else if (result.smtp_sent_count === result.notified_count) {
        addToast(`Warning email sent to ${result.smtp_sent_count} absent student(s).`, 'success');
      } else {
        addToast(
          `${result.notified_count} warning(s) recorded; SMTP delivered ${result.smtp_sent_count}. Check SMTP settings and logs for undelivered emails.`,
          'warning',
          7000
        );
      }
      await handleViewAttendance(selectedEventAttendance.event);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSendingAbsenceReminder(false);
    }
  };

  const handleDownloadAttendanceReport = async () => {
    if (!selectedEventAttendance) return;
    try {
      await api.downloadAttendanceReport(selectedEventAttendance.event.id);
      addToast('Attendance report downloaded.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleAddSeats = async (eventId) => {
    const raw = window.prompt('How many seats to add?', '25');
    if (!raw) return;
    const count = parseInt(raw, 10);
    if (!count || count < 1) return;
    try {
      await api.addSeats(eventId, count);
      addToast(`Added ${count} seats!`, 'success');
      loadEvents();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleDeleteEvent = async (eventId) => {
    if (!window.confirm('Delete this event? This cannot be undone.')) return;
    try {
      await api.deleteEvent(eventId);
      addToast('Event deleted.', 'info');
      loadEvents();
      loadAnalytics();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleViewBookings = async (ev) => {
    try {
      const list = await api.adminEventBookings(ev.id);
      setSelectedEventBookings({ event: ev, list });
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleEditEvent = async (ev) => {
    try {
      const staff_contacts = await api.eventStaffContacts(ev.id);
      setEditingEvent({ ...ev, staff_contacts });
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleUpdateEvent = async (e) => {
    e.preventDefault();
    if (!editingEvent) return;
    if ((editingEvent.latitude === '' || editingEvent.latitude == null) !==
        (editingEvent.longitude === '' || editingEvent.longitude == null)) {
      addToast('Enter both latitude and longitude to set the attendance location.', 'error');
      return;
    }
    try {
      await api.updateEvent(editingEvent.id, {
        name: editingEvent.name,
        venue: editingEvent.venue,
        category: editingEvent.category,
        price: Number(editingEvent.price),
        description: editingEvent.description,
        latitude: editingEvent.latitude !== '' && editingEvent.latitude != null ? Number(editingEvent.latitude) : null,
        longitude: editingEvent.longitude !== '' && editingEvent.longitude != null ? Number(editingEvent.longitude) : null,
        radius_meters: Number(editingEvent.radius_meters || 200),
        staff_contacts: editingEvent.staff_contacts || [],
      });
      addToast('Event updated!', 'success');
      setEditingEvent(null);
      loadEvents();
      loadAnalytics();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleAiSend = async (promptText) => {
    const q = (promptText ?? aiInput).trim();
    if (!q) return;
    setAiMessages((prev) => [...prev, { role: 'user', text: q }]);
    if (!promptText) setAiInput('');
    setAiBusy(true);
    try {
      const res = await api.aiAsk(q);
      setAiMessages((prev) => [...prev, { role: 'assistant', text: res.answer }]);
      if (res.form) {
        setDynamicForm(res.form);
      }
      loadEvents();
      loadAnalytics();
    } catch (err) {
      setAiMessages((prev) => [...prev, { role: 'assistant', text: `Error: ${err.message}` }]);
    } finally {
      setAiBusy(false);
    }
  };

  const openSchemaEventForm = async () => {
    try {
      const schema = await api.aiEventForm();
      setDynamicForm(schema);
      setDynamicValues({ category: 'Concert', staff_contacts: [] });
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const submitDynamicForm = async (e) => {
    e.preventDefault();
    if (Boolean(dynamicValues.latitude) !== Boolean(dynamicValues.longitude)) {
      addToast('Enter both latitude and longitude to set the attendance location.', 'error');
      return;
    }
    try {
      await api.createEvent({
        ...dynamicValues,
        code: dynamicValues.code || undefined,
        starts_at: new Date(dynamicValues.starts_at).toISOString(),
        price: Number(dynamicValues.price),
        seats_total: Number(dynamicValues.seats_total),
        latitude: dynamicValues.latitude ? Number(dynamicValues.latitude) : undefined,
        longitude: dynamicValues.longitude ? Number(dynamicValues.longitude) : undefined,
        radius_meters: Number(dynamicValues.radius_meters || 200),
        staff_contacts: dynamicValues.staff_contacts || [],
      });
      addToast('Event created via Copilot Form!', 'success');
      setDynamicForm(null);
      setDynamicValues({});
      loadEvents();
      loadAnalytics();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-600 text-xs font-semibold uppercase tracking-widest mb-1">
            <ShieldCheck className="w-4 h-4" /> Admin Command Center
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Analytics, Inventory & User Verifications</h1>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'analytics', label: 'Analytics' },
            { id: 'users', label: `Users & Online (${usersList.filter((u) => u.is_online).length})` },
            { id: 'audit', label: 'Audit Logs' },
            { id: 'events', label: 'Events' },
            { id: 'ops', label: `Live Ops (${holds.length})` },
            { id: 'ai', label: 'AI Copilot' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      {overview && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: 'Online Now', val: overview.online_users, icon: Activity, color: 'text-emerald-600' },
            { label: 'Revenue', val: `$${overview.revenue.toFixed(2)}`, icon: DollarSign, color: 'text-emerald-600' },
            { label: 'Confirmed', val: overview.total_bookings, icon: Activity, color: 'text-blue-600' },
            { label: 'Events', val: overview.total_events, icon: CalendarPlus, color: 'text-indigo-600' },
            { label: 'Total Users', val: overview.total_users, icon: Users, color: 'text-sky-600' },
            { label: 'Active Holds', val: overview.active_holds, icon: RefreshCw, color: 'text-amber-600' },
            { label: 'Waitlisted', val: overview.waitlisted_users, icon: Sparkles, color: 'text-rose-600' },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className="glass-card p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>{k.label}</span>
                  <Icon className={`w-4 h-4 ${k.color}`} />
                </div>
                <p className="text-xl font-bold text-slate-900">{k.val}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB: USERS, ONLINE STATUS & VERIFICATIONS */}
      {tab === 'users' && (
        <div className="glass-card overflow-x-auto">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Users & Online Presence ({usersList.filter((u) => u.is_online).length} Online / {usersList.length} Total)
              </h2>
              <p className="text-xs text-slate-500">Tap any user row to inspect their full profile and booking history.</p>
            </div>
            <button onClick={() => loadOps()} className="btn-secondary text-xs">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200 bg-slate-50">
                <th className="p-4">Online</th>
                <th className="p-4">Full Name</th>
                <th className="p-4">Email</th>
                <th className="p-4">Role</th>
                <th className="p-4">Contact</th>
                <th className="p-4">Status</th>
                <th className="p-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {usersList.map((u) => {
                const fullName = [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' ') || '—';
                return (
                  <tr
                    key={u.id}
                    onClick={() => handleOpenUserProfile(u.id)}
                    className="border-b border-slate-100 hover:bg-blue-50/50 cursor-pointer transition"
                  >
                    <td className="p-4">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        u.is_online
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${u.is_online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`} />
                        {u.is_online ? 'Online' : 'Offline'}
                      </span>
                    </td>
                    <td className="p-4 font-semibold text-slate-900">{fullName}</td>
                    <td className="p-4 text-slate-700">{u.email}</td>
                    <td className="p-4 font-mono text-[11px] text-blue-700">{u.role}</td>
                    <td className="p-4 text-slate-600">{u.phone || '—'}</td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        u.verification_status === 'VERIFIED'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : u.verification_status === 'REJECTED'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        {u.verification_status}
                      </span>
                    </td>
                    <td className="p-4 text-right space-x-2 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {u.role !== 'ADMIN' && (
                        <>
                          <button
                            onClick={() => handleVerifyUser(u.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-500"
                          >
                            <UserCheck className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            onClick={() => handleRejectUser(u.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold hover:bg-rose-100"
                          >
                            <UserX className="w-3.5 h-3.5" /> Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: ROLE-SEPARATED AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="glass-card overflow-x-auto">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Audit Logs by Role</h2>
              <p className="text-xs text-slate-500">Filter activity separately across USER, ADMIN, and SYSTEM actions.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'USER', 'ADMIN', 'SYSTEM'].map((r) => (
                <button
                  key={r}
                  onClick={() => setAuditRole(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    auditRole === r
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {r === 'ALL' ? 'All Roles' : `${r} Logs`}
                </button>
              ))}
            </div>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200 bg-slate-50">
                <th className="p-4">Role</th>
                <th className="p-4">Actor</th>
                <th className="p-4">Action</th>
                <th className="p-4">Detail</th>
                <th className="p-4">Time</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="p-4">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      log.actor_role === 'ADMIN'
                        ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                        : log.actor_role === 'USER'
                        ? 'bg-blue-50 text-blue-700 border border-blue-200'
                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}>
                      {log.actor_role}
                    </span>
                  </td>
                  <td className="p-4 font-medium text-slate-900">{log.actor_email}</td>
                  <td className="p-4 font-mono text-blue-700">{log.action}</td>
                  <td className="p-4 text-slate-600">{log.detail}</td>
                  <td className="p-4 text-slate-500 whitespace-nowrap">
                    {new Date(/Z$|[+-]\d{2}:\d{2}$/.test(log.created_at) ? log.created_at : `${log.created_at}Z`).toLocaleString()}
                  </td>
                </tr>
              ))}
              {auditLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-500">No audit logs found for this role.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 1: ANALYTICS */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top 10 / Top 50 Events */}
            <div className="glass-card p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900">Top Events by Bookings & Revenue</h2>
                <div className="flex gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  {[10, 50].map((lim) => (
                    <button
                      key={lim}
                      onClick={() => setTopLimit(lim)}
                      className={`px-2.5 py-1 rounded text-xs font-semibold ${
                        topLimit === lim ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Top {lim}
                    </button>
                  ))}
                </div>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topEvents}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="code" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 12, color: '#0f172a' }}
                    />
                    <Bar dataKey="bookings" name="Bookings" fill="#2563eb" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="revenue" name="Revenue ($)" fill="#6366f1" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Timeline */}
            <div className="glass-card p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900">Bookings Timeline</h2>
                <select
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-800"
                >
                  <option value={7}>Last 7 days</option>
                  <option value={14}>Last 14 days</option>
                  <option value={30}>Last 30 days</option>
                  <option value={90}>Last 90 days</option>
                </select>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="day" stroke="#64748b" fontSize={11} />
                    <YAxis stroke="#64748b" fontSize={11} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 12, color: '#0f172a' }}
                    />
                    <Area type="monotone" dataKey="bookings" stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Category Breakdown */}
            <div className="glass-card p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">Seats by Category</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={categories} dataKey="seats" nameKey="category" cx="50%" cy="50%" outerRadius={90} label>
                      {categories.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 12, color: '#0f172a' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Top Users */}
            <div className="glass-card p-5">
              <h2 className="text-sm font-semibold text-slate-900 mb-4">Top Customers by Spend</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200">
                      <th className="py-2">Email</th>
                      <th className="py-2">Bookings</th>
                      <th className="py-2 text-right">Spend</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topUsers.map((u) => (
                      <tr key={u.id} className="border-b border-slate-100 text-slate-800">
                        <td className="py-2.5">{u.email}</td>
                        <td className="py-2.5">{u.bookings}</td>
                        <td className="py-2.5 text-right font-semibold text-emerald-600">${u.spend.toFixed(2)}</td>
                      </tr>
                    ))}
                    {topUsers.length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-slate-500">No confirmed bookings yet.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EVENTS CRUD */}
      {tab === 'events' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold text-slate-900">Manage Events ({events.length})</h2>
            <button onClick={() => setShowCreate(!showCreate)} className="btn-primary text-xs">
              <Plus className="w-4 h-4" /> New Event
            </button>
          </div>

          {showCreate && (
            <form onSubmit={handleCreateEvent} className="glass-card p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input
                required
                placeholder="Event Name"
                value={newEvent.name}
                onChange={(e) => setNewEvent({ ...newEvent, name: e.target.value })}
                className="input-dark"
              />
              <input
                placeholder="Code (optional)"
                value={newEvent.code}
                onChange={(e) => setNewEvent({ ...newEvent, code: e.target.value })}
                className="input-dark"
              />
              <input
                required
                placeholder="Venue"
                value={newEvent.venue}
                onChange={(e) => setNewEvent({ ...newEvent, venue: e.target.value })}
                className="input-dark"
              />
              <select
                value={newEvent.category}
                onChange={(e) => setNewEvent({ ...newEvent, category: e.target.value })}
                className="input-dark"
              >
                {['Placement Drive', 'Concert', 'Sports', 'Theater', 'Conference', 'Workshop', 'Festival', 'Other'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                required
                type="datetime-local"
                value={newEvent.starts_at}
                onChange={(e) => setNewEvent({ ...newEvent, starts_at: e.target.value })}
                className="input-dark"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Price ($)"
                  value={newEvent.price}
                  onChange={(e) => setNewEvent({ ...newEvent, price: e.target.value })}
                  className="input-dark"
                />
                <input
                  required
                  type="number"
                  min="1"
                  placeholder="Total Seats"
                  value={newEvent.seats_total}
                  onChange={(e) => setNewEvent({ ...newEvent, seats_total: e.target.value })}
                  className="input-dark"
                />
              </div>
              <textarea
                placeholder="Description"
                value={newEvent.description}
                onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })}
                className="input-dark sm:col-span-2"
                rows={2}
              />
              <div className="sm:col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-blue-600" /> Precise Geofence Location (For Attendance)
                  </span>
                  <button
                    type="button"
                    onClick={() => fillCurrentGps(setNewEvent, newEvent)}
                    className="btn-secondary !py-1 !px-2.5 text-[11px]"
                  >
                    📍 Use My Current GPS
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    placeholder="Latitude (e.g. 19.0432)"
                    value={newEvent.latitude}
                    onChange={(e) => setNewEvent({ ...newEvent, latitude: e.target.value })}
                    className="input-dark"
                  />
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    placeholder="Longitude (e.g. 73.0251)"
                    value={newEvent.longitude}
                    onChange={(e) => setNewEvent({ ...newEvent, longitude: e.target.value })}
                    className="input-dark"
                  />
                  <input
                    type="number"
                    min="10"
                    max="50000"
                    placeholder="Radius (meters, e.g. 200)"
                    value={newEvent.radius_meters}
                    onChange={(e) => setNewEvent({ ...newEvent, radius_meters: e.target.value })}
                    className="input-dark"
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  Set both coordinates to enable student attendance check-in at this venue. Leave both blank to disable geofenced attendance.
                </p>
              </div>
              <div className="sm:col-span-2">
                <EventStaffContactsField
                  value={newEvent.staff_contacts}
                  onChange={(staff_contacts) => setNewEvent({ ...newEvent, staff_contacts })}
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary text-xs">Cancel</button>
                <button type="submit" className="btn-primary text-xs">Create Event</button>
              </div>
            </form>
          )}

          <div className="glass-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-slate-500 border-b border-slate-200 bg-slate-50">
                  <th className="p-4">Code</th>
                  <th className="p-4">Name</th>
                  <th className="p-4">Venue</th>
                  <th className="p-4">Starts</th>
                  <th className="p-4">Seats</th>
                  <th className="p-4">Price</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.id} className="border-b border-slate-100 hover:bg-slate-50/80">
                    <td className="p-4 font-mono text-blue-700">{ev.code}</td>
                    <td className="p-4 font-semibold text-slate-900">{ev.name}</td>
                    <td className="p-4 text-slate-600">{ev.venue}</td>
                    <td className="p-4 text-slate-500">{new Date(ev.starts_at).toLocaleString()}</td>
                    <td className="p-4 text-slate-700">{ev.seats_available} / {ev.seats_total}</td>
                    <td className="p-4 text-emerald-600 font-semibold">${ev.price.toFixed(2)}</td>
                    <td className="p-4 text-right space-x-2 whitespace-nowrap">
                      <button onClick={() => handleEditEvent(ev)} className="btn-secondary !py-1 !px-2.5 text-[11px]" title="Edit Event">
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleAddSeats(ev.id)} className="btn-secondary !py-1 !px-2.5 text-[11px]">
                        + Seats
                      </button>
                      <button onClick={() => handleViewBookings(ev)} className="btn-secondary !py-1 !px-2.5 text-[11px]" title="View Bookings">
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleViewAttendance(ev)} className="btn-secondary !py-1 !px-2.5 text-[11px]" title="Location Attendance">
                        <MapPin className="w-3.5 h-3.5 text-blue-600" />
                      </button>
                      <button
                        onClick={() => handleDeleteEvent(ev.id)}
                        className="btn-secondary !py-1 !px-2.5 text-[11px] !text-rose-300 !border-rose-400/30"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: LIVE OPS */}
      {tab === 'ops' && (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button onClick={loadOps} className="btn-secondary text-xs">
              <RefreshCw className="w-3.5 h-3.5" /> Refresh Live Ops
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-amber-700 mb-3">Active Seat Holds ({holds.length})</h3>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {holds.map((h) => (
                  <div key={h.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{h.event_name} ({h.event_code})</p>
                      <p className="text-slate-500">{h.user_email} · {h.tickets} ticket(s)</p>
                    </div>
                    <span className="text-amber-700 font-mono">{new Date(h.expires_at).toLocaleTimeString()}</span>
                  </div>
                ))}
                {holds.length === 0 && <p className="text-xs text-slate-500">No active holds.</p>}
              </div>
            </div>

            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-blue-700 mb-3">Waitlist Queue ({waitlist.length})</h3>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {waitlist.map((w) => (
                  <div key={w.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{w.event_name} ({w.event_code})</p>
                      <p className="text-slate-500">{w.user_email}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-700 font-semibold h-fit">
                      #{w.position}
                    </span>
                  </div>
                ))}
                {waitlist.length === 0 && <p className="text-xs text-slate-500">Waitlist is empty.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: AI COPILOT */}
      {tab === 'ai' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 glass-card p-5 flex flex-col h-[520px]">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900">AI Admin Copilot (OpenRouter)</h2>
              </div>
              <button onClick={openSchemaEventForm} className="btn-secondary !py-1.5 !px-3 text-xs">
                <CalendarPlus className="w-3.5 h-3.5" /> Open Event Form
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {aiMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'ml-auto bg-blue-600 text-white font-medium'
                      : 'bg-slate-100 border border-slate-200 text-slate-800'
                  }`}
                >
                  {m.text}
                </div>
              ))}
              {aiBusy && <p className="text-xs text-blue-600 animate-pulse">Copilot is thinking...</p>}
            </div>

            <div className="flex flex-wrap gap-2 my-3">
              {[
                'Summarize top 5 events by revenue',
                'Create an Arijit Singh concert at DY Patil Stadium, Mumbai next Friday 8pm, 500 seats, $150',
              ].map((q) => (
                <button
                  key={q}
                  onClick={() => handleAiSend(q)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200"
                >
                  {q}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAiSend();
              }}
              className="flex gap-2"
            >
              <input
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder="Ask AI Copilot or describe an event to create..."
                className="input-dark"
              />
              <button type="submit" disabled={aiBusy} className="btn-primary shrink-0">
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Schema-Driven Form Panel */}
          <div className="glass-card p-5 h-fit">
            <h3 className="text-sm font-semibold text-slate-900 mb-1">Copilot Form Builder</h3>
            <p className="text-xs text-slate-500 mb-4">
              Schema-driven form from <code className="text-blue-700">/ai/forms/event</code>
            </p>
            {dynamicForm ? (
              <form onSubmit={submitDynamicForm} className="space-y-3">
                {dynamicForm.fields.map((f) => (
                  <div key={f.name}>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">{f.label}</label>
                    {f.type === 'textarea' ? (
                      <textarea
                        required={f.required}
                        value={dynamicValues[f.name] || ''}
                        onChange={(e) => setDynamicValues({ ...dynamicValues, [f.name]: e.target.value })}
                        className="input-dark"
                        rows={2}
                      />
                    ) : f.type === 'select' ? (
                      <select
                        required={f.required}
                        value={dynamicValues[f.name] || f.options?.[0] || ''}
                        onChange={(e) => setDynamicValues({ ...dynamicValues, [f.name]: e.target.value })}
                        className="input-dark"
                      >
                        {f.options?.map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={f.type}
                        required={f.required}
                        step={f.step}
                        min={f.min}
                        max={f.max}
                        placeholder={f.placeholder}
                        value={dynamicValues[f.name] || ''}
                        onChange={(e) => setDynamicValues({ ...dynamicValues, [f.name]: e.target.value })}
                        className="input-dark"
                      />
                    )}
                  </div>
                ))}
                <EventStaffContactsField
                  value={dynamicValues.staff_contacts}
                  onChange={(staff_contacts) => setDynamicValues({ ...dynamicValues, staff_contacts })}
                />
                <button type="submit" className="btn-primary w-full text-xs">
                  {dynamicForm.submit?.label || 'Submit'}
                </button>
              </form>
            ) : (
              <button onClick={openSchemaEventForm} className="btn-secondary w-full text-xs">
                Load Event Creation Form
              </button>
            )}
          </div>
        </div>
      )}

      {/* Edit Event Modal */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleUpdateEvent} className="glass-card w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Edit Event ({editingEvent.code})</h3>
              <button type="button" onClick={() => setEditingEvent(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              value={editingEvent.name}
              onChange={(e) => setEditingEvent({ ...editingEvent, name: e.target.value })}
              placeholder="Event Name"
              className="input-dark"
            />
            <input
              required
              value={editingEvent.venue}
              onChange={(e) => setEditingEvent({ ...editingEvent, venue: e.target.value })}
              placeholder="Venue"
              className="input-dark"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={editingEvent.category}
                onChange={(e) => setEditingEvent({ ...editingEvent, category: e.target.value })}
                className="input-dark"
              >
                {['Placement Drive', 'Concert', 'Sports', 'Theater', 'Conference', 'Workshop', 'Festival', 'Other'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                required
                type="number"
                step="0.01"
                min="0"
                value={editingEvent.price}
                onChange={(e) => setEditingEvent({ ...editingEvent, price: e.target.value })}
                className="input-dark"
              />
            </div>
            <textarea
              value={editingEvent.description || ''}
              onChange={(e) => setEditingEvent({ ...editingEvent, description: e.target.value })}
              placeholder="Description"
              className="input-dark"
              rows={2}
            />
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-700">Geofence Location</span>
                <button
                  type="button"
                  onClick={() => fillCurrentGps(setEditingEvent, editingEvent)}
                  className="btn-secondary !py-1 !px-2 text-[11px]"
                >
                  📍 Use Current GPS
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  placeholder="Lat"
                  value={editingEvent.latitude ?? ''}
                  onChange={(e) => setEditingEvent({ ...editingEvent, latitude: e.target.value })}
                  className="input-dark text-xs"
                />
                <input
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  placeholder="Lng"
                  value={editingEvent.longitude ?? ''}
                  onChange={(e) => setEditingEvent({ ...editingEvent, longitude: e.target.value })}
                  className="input-dark text-xs"
                />
                <input
                  type="number"
                  min="10"
                  max="50000"
                  placeholder="Radius (m)"
                  value={editingEvent.radius_meters ?? 200}
                  onChange={(e) => setEditingEvent({ ...editingEvent, radius_meters: e.target.value })}
                  className="input-dark text-xs"
                />
              </div>
            </div>
            <EventStaffContactsField
              value={editingEvent.staff_contacts}
              onChange={(staff_contacts) => setEditingEvent({ ...editingEvent, staff_contacts })}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingEvent(null)} className="btn-secondary text-xs">Cancel</button>
              <button type="submit" className="btn-primary text-xs">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* User Profile Modal (on tap) */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-xl p-6 max-h-[85vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-slate-900">
                    {[selectedUser.first_name, selectedUser.middle_name, selectedUser.last_name].filter(Boolean).join(' ') || selectedUser.email}
                  </h3>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${selectedUser.is_online ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'}`}>
                    {selectedUser.is_online ? 'Online Now' : 'Offline'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">{selectedUser.email}</p>
              </div>
              <button onClick={() => setSelectedUser(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div>
                <p className="text-slate-400">Role</p>
                <p className="font-semibold text-slate-900">{selectedUser.role}</p>
              </div>
              <div>
                <p className="text-slate-400">Contact</p>
                <p className="font-semibold text-slate-900">{selectedUser.phone || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">Gender</p>
                <p className="font-semibold text-slate-900">{selectedUser.gender || '—'}</p>
              </div>
              <div>
                <p className="text-slate-400">Email OTP</p>
                <p className="font-semibold text-slate-900">{selectedUser.email_verified ? 'Verified' : 'Pending'}</p>
              </div>
              <div>
                <p className="text-slate-400">Status</p>
                <p className="font-semibold text-slate-900">{selectedUser.verification_status}</p>
              </div>
              <div>
                <p className="text-slate-400">Last Seen</p>
                <p className="font-semibold text-slate-900">
                  {selectedUser.last_seen_at ? new Date(/Z$|[+-]\d{2}:\d{2}$/.test(selectedUser.last_seen_at) ? selectedUser.last_seen_at : `${selectedUser.last_seen_at}Z`).toLocaleTimeString() : 'Never'}
                </p>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Recent Bookings ({selectedUser.bookings?.length || 0})
              </h4>
              <div className="space-y-2">
                {(selectedUser.bookings || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No bookings yet.</p>
                ) : (
                  selectedUser.bookings.map((b) => (
                    <div key={b.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{b.event_name} ({b.event_code})</p>
                        <p className="text-slate-500">{b.tickets} ticket(s) · ${b.total_price.toFixed(2)}</p>
                      </div>
                      <span className={b.status === 'CONFIRMED' ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                        {b.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Location Attendance Modal */}
      {selectedEventAttendance && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-4xl p-6 max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Drive Attendance · {selectedEventAttendance.event.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedEventAttendance.event.latitude != null
                    ? `Pin: ${selectedEventAttendance.event.latitude}, ${selectedEventAttendance.event.longitude} (±${selectedEventAttendance.event.radius_meters}m)`
                    : 'No geofence configured'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleViewAttendance(selectedEventAttendance.event)}
                  className="btn-secondary text-xs"
                >
                  Refresh
                </button>
                <button onClick={handleDownloadAttendanceReport} className="btn-secondary text-xs">
                  Download CSV Report
                </button>
                <button onClick={() => setSelectedEventAttendance(null)} className="text-slate-400 hover:text-slate-700">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="mb-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-slate-50 p-2"><strong>{selectedEventAttendance.list.length}</strong><br />Registered</div>
              <div className="rounded-lg bg-emerald-50 p-2 text-emerald-800">
                <strong>{selectedEventAttendance.list.filter((a) => a.status === 'PRESENT').length}</strong><br />Present
              </div>
              <div className="rounded-lg bg-rose-50 p-2 text-rose-800">
                <strong>{selectedEventAttendance.list.filter((a) => a.status !== 'PRESENT').length}</strong><br />Absent
              </div>
            </div>
            <div className="mb-4 flex flex-wrap items-end gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <label className="space-y-1 text-xs text-slate-700">
                <span>Student response window (minutes)</span>
                <input
                  type="number"
                  min="1"
                  max="1440"
                  required
                  value={responseWindowMinutes}
                  onChange={(e) => setResponseWindowMinutes(e.target.value)}
                  className="input-dark !py-1.5"
                />
              </label>
              <button
                type="button"
                onClick={handleSendAbsenceReminder}
                disabled={
                  sendingAbsenceReminder ||
                  !Number.isInteger(Number(responseWindowMinutes)) ||
                  Number(responseWindowMinutes) < 1 ||
                  Number(responseWindowMinutes) > 1440 ||
                  selectedEventAttendance.event.latitude == null ||
                  selectedEventAttendance.event.longitude == null ||
                  !selectedEventAttendance.list.some((a) => a.status !== 'PRESENT')
                }
                className="btn-primary text-xs"
              >
                {sendingAbsenceReminder ? 'Sending warnings...' : 'Email Absent Students'}
              </button>
              <p className="text-[11px] text-slate-600">
                {selectedEventAttendance.event.latitude == null || selectedEventAttendance.event.longitude == null
                  ? 'Configure this event’s geofence before sending attendance warnings.'
                  : 'Sends a manual reminder to confirmed registrants not checked in yet, with a deadline based on this window.'}
              </p>
            </div>
            <div className="overflow-y-auto space-y-2">
              {selectedEventAttendance.list.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">No confirmed registrations for this drive yet.</p>
              ) : selectedEventAttendance.list.map((a) => (
                <div key={a.user_id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap justify-between items-center gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{a.full_name} ({a.email})</p>
                    <p className="text-slate-500">
                      {a.phone || 'No phone'} · {a.tickets} ticket(s)
                      {a.status === 'PRESENT'
                        ? ` · ${a.distance_meters}m from venue · Check-in ${new Date(/Z$|[+-]\d{2}:\d{2}$/.test(a.marked_at) ? a.marked_at : `${a.marked_at}Z`).toLocaleString()} · GPS ${a.latitude}, ${a.longitude}`
                        : ' · No attendance check-in'}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${
                    a.status === 'PRESENT'
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                      : 'bg-rose-50 border border-rose-200 text-rose-700'
                  }`}>
                    {a.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Event Bookings Modal */}
      {selectedEventBookings && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-2xl p-6 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                Bookings for {selectedEventBookings.event.name}
              </h3>
              <button onClick={() => setSelectedEventBookings(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto space-y-2">
              {selectedEventBookings.list.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">No bookings for this event yet.</p>
              ) : (
                selectedEventBookings.list.map((b) => (
                  <div key={b.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{b.user_email}</p>
                      <p className="text-slate-500">{b.tickets} ticket(s) · ${b.total_price.toFixed(2)}</p>
                    </div>
                    <span className={b.status === 'CONFIRMED' ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                      {b.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
