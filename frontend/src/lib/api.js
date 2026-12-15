const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function getToken() {
  return localStorage.getItem('tp_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('tp_token', token);
  else localStorage.removeItem('tp_token');
}

export function getWsUrl(eventId) {
  const token = getToken();
  const explicitWs = import.meta.env.VITE_WS_URL;
  if (explicitWs) {
    return `${explicitWs}/ws/events/${eventId}?token=${encodeURIComponent(token || '')}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/events/${eventId}?token=${encodeURIComponent(token || '')}`;
}

export async function apiFetch(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 204) {
    return null;
  }

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }

  if (!res.ok) {
    if (res.status === 404 && typeof text === 'string' && text.includes('NOT_FOUND')) {
      const err = new Error('The API route was not found. Check that the FastAPI service is deployed and that VITE_API_URL points to its base URL.');
      err.status = 404;
      throw err;
    }
    const message = data?.detail || data?.message || `Request failed (${res.status})`;
    const err = new Error(typeof message === 'string' ? message : JSON.stringify(message));
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }

  return data;
}

export const api = {
  // Auth
  register: (payload) =>
    apiFetch('/auth/register', { method: 'POST', body: JSON.stringify({ ...payload, require_verification: true }) }),
  verifyOtp: (email, otp) =>
    apiFetch('/auth/verify-otp', { method: 'POST', body: JSON.stringify({ email, otp }) }),
  resendOtp: (email) =>
    apiFetch('/auth/resend-otp', { method: 'POST', body: JSON.stringify({ email }) }),
  forgotPassword: (email) =>
    apiFetch('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (email, otp, new_password) =>
    apiFetch('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, otp, new_password }) }),
  login: (email, password) =>
    apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  me: () => apiFetch('/auth/me'),

  // Events
  listEvents: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    });
    return apiFetch(`/events?${qs.toString()}`);
  },
  getEvent: (id) => apiFetch(`/events/${id}`),
  eventStaffContacts: (id) => apiFetch(`/events/${id}/staff-contacts`),
  createEvent: (payload) =>
    apiFetch('/events', { method: 'POST', body: JSON.stringify(payload) }),
  updateEvent: (id, payload) =>
    apiFetch(`/events/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  addSeats: (id, count) =>
    apiFetch(`/events/${id}/seats?count=${encodeURIComponent(count)}`, { method: 'POST' }),
  deleteEvent: (id) => apiFetch(`/events/${id}`, { method: 'DELETE' }),

  // Bookings & Waitlist
  createHold: (event_id, tickets) =>
    apiFetch('/bookings/hold', { method: 'POST', body: JSON.stringify({ event_id, tickets }) }),
  confirmBooking: (hold_id) =>
    apiFetch('/bookings/confirm', { method: 'POST', body: JSON.stringify({ hold_id }) }),
  myHolds: () => apiFetch('/bookings/holds'),
  myBookings: (includeCancelled = false) =>
    apiFetch(`/bookings?include_cancelled=${includeCancelled}`),
  cancelBooking: (bookingId) =>
    apiFetch(`/bookings/${bookingId}`, { method: 'DELETE' }),
  joinWaitlist: (eventId) =>
    apiFetch(`/bookings/waitlist/${eventId}`, { method: 'POST' }),
  waitlistPosition: (eventId) =>
    apiFetch(`/bookings/waitlist/${eventId}/position`),

  // Admin Analytics & Ops
  adminOverview: () => apiFetch('/admin/overview'),
  adminTopEvents: (limit = 10) => apiFetch(`/admin/top-events?limit=${limit}`),
  adminTopUsers: (limit = 10) => apiFetch(`/admin/top-users?limit=${limit}`),
  adminCategories: () => apiFetch('/admin/categories'),
  adminTimeline: (days = 14) => apiFetch(`/admin/timeline?days=${days}`),
  adminEventBookings: (eventId) => apiFetch(`/admin/events/${eventId}/bookings`),
  adminHolds: () => apiFetch('/admin/holds'),
  adminWaitlist: () => apiFetch('/admin/waitlist'),
  adminUsers: () => apiFetch('/admin/users'),
  adminUserProfile: (id) => apiFetch(`/admin/users/${id}`),
  adminAuditLogs: (role = 'ALL') => apiFetch(`/admin/audit-logs?role=${encodeURIComponent(role)}`),
  adminVerifyUser: (id) => apiFetch(`/admin/users/${id}/verify`, { method: 'POST' }),
  adminRejectUser: (id) => apiFetch(`/admin/users/${id}/reject`, { method: 'POST' }),

  // Attendance (Geofenced)
  checkInAttendance: (event_id, latitude, longitude) =>
    apiFetch('/attendance/check-in', { method: 'POST', body: JSON.stringify({ event_id, latitude, longitude }) }),
  myAttendance: () => apiFetch('/attendance/me'),
  eventAttendance: (eventId) => apiFetch(`/attendance/event/${eventId}`),
  eventAttendanceRoster: (eventId) => apiFetch(`/attendance/event/${eventId}/roster`),
  remindAbsentStudents: (eventId, response_window_minutes) =>
    apiFetch(`/attendance/event/${eventId}/remind-absent`, {
      method: 'POST',
      body: JSON.stringify({ response_window_minutes }),
    }),
  downloadAttendanceReport: async (eventId) => {
    const token = getToken();
    const res = await fetch(`${API_BASE}/attendance/event/${eventId}/report.csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const text = await res.text();
      let message = text;
      try {
        message = JSON.parse(text)?.detail || text;
      } catch {
        // Keep the response body as the error when it is not JSON.
      }
      throw new Error(message || `Request failed (${res.status})`);
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-event-${eventId}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  // AI Copilot
  aiAsk: (question) =>
    apiFetch('/ai/ask', { method: 'POST', body: JSON.stringify({ question }) }),
  aiCustomer: (message, context = {}) =>
    apiFetch('/ai/customer', { method: 'POST', body: JSON.stringify({ message, context }) }),
  aiEventForm: () => apiFetch('/ai/forms/event'),
  aiAddSeatsForm: (eventId) => apiFetch(`/ai/forms/add-seats/${eventId}`),
};
