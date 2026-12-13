# Complete Project Prompt for Antigravity

## Project Overview

**Incubyte TDD Kata Assessment** — Event Ticket Booking System (Full-Stack)
- Pre-Placement Talk: Dec 10, 2026 | Assessment Due: Dec 13, 2026
- Stack: FastAPI (Python 3.12+) + PostgreSQL (prod) / SQLite (tests) + React/Vite + Tailwind CSS
- 90% Differentiator features beyond the base spec

---

## What's Already Built (Backend Complete ✅)

### Architecture
```
D:\Claude\ticket-booking\
├── backend/                    # FastAPI + SQLAlchemy (ALL TESTS PASS)
│   ├── app/
│   │   ├── main.py            # FastAPI app, lifespan sweeper, CORS, all routers
│   │   ├── config.py          # Settings via pydantic-settings
│   │   ├── database.py        # SQLite (tests) / Postgres (prod) engines
│   │   ├── models.py          # SQLAlchemy models (User, Event, Booking, SeatHold, WaitlistEntry, AuditLog, OutboxMessage)
│   │   ├── deps.py            # JWT auth (current_user, require_admin)
│   │   ├── errors.py          # DomainError hierarchy with status codes
│   │   ├── security.py        # Password hashing, JWT encode/decode
│   │   ├── routers/
│   │   │   ├── auth.py        # POST /register, POST /login
│   │   │   ├── events.py      # CRUD + search (admin + public)
│   │   │   ├── bookings.py    # Hold/Confirm/Cancel/Waitlist/Position
│   │   │   ├── admin.py       # Analytics (Top 10/Top 50), Audit log, Sweeper trigger
│   │   │   ├── ws.py          # WebSocket /ws/seats/{event_id} real-time seat map
│   │   │   └── ai_copilot.py  # POST /admin/ai/event-create (OpenRouter integration)
│   │   └── services/
│   │       ├── event_service.py
│   │       └── booking_service.py  # Two-phase hold engine, atomic seat decrement, waitlist promotion
│   └── tests/                 # 28 passing tests (pytest)
│       ├── test_auth.py
│       ├── test_bookings.py
│       └── test_events.py
├── architecture.html          # Flow diagram (10% spec green, 90% differentiator purple)
└── ANTIGRAVITY_PROMPT.md      # This file
```

### Core Features Implemented

| Feature | Status | Details |
|---------|--------|---------|
| JWT Auth (register/login) | ✅ | Access tokens, role-based (USER/ADMIN) |
| Events CRUD + Search | ✅ | Admin create/update/delete, public search/filter, pagination |
| Two-Phase Hold Engine | ✅ | `POST /bookings/hold` → `POST /bookings/confirm` (5-min TTL) |
| Atomic Seat Decrement | ✅ | Single `UPDATE ... WHERE seats_available >= tickets` |
| TTL Hold Sweeper | ✅ | Background task every 30s, expires holds, returns seats, promotes waitlist |
| Waitlist + Auto-Promotion | ✅ | Join waitlist, get position, promoted to hold on cancel/expiry |
| WebSocket Seat Map | ✅ | `/ws/seats/{event_id}` broadcasts real-time availability |
| Transactional Outbox | ✅ | AuditLog + OutboxMessage on every state change |
| Admin Analytics | ✅ | Top 10 events by bookings, Top 50 by revenue, date-range filters |
| Admin AI Copilot | ✅ | OpenRouter integration, natural language → event JSON → confirmation form |
| Past Event Validation | ✅ | 422 on create/hold/confirm/cancel for past events |

### Test Coverage (28 passing)
- Auth: register, login, duplicates, wrong password (5)
- Bookings: hold, confirm, cancel, waitlist join/position/promotion, expiry (15)
- Events: create, search, update, delete, seats, past-event denial (8)

---

## What Remains (Frontend + DevOps)

### 1. React Frontend (Vite + Tailwind)
**Pages/Components Needed:**
- `/login` `/register` — JWT auth forms, token storage
- `/events` — Public dashboard: searchable/filterable card grid, real-time seat badges
- `/events/:id` — Detail modal with **Book** button → opens hold/confirm flow
- `/bookings` — My bookings list with Cancel action
- `/admin` — Protected admin panel:
  - Event CRUD forms
  - Analytics cards (Top 10/Top 50 charts — Recharts)
  - **AI Copilot Panel**: chat input → streaming response → rendered confirmation form → one-click create
- `/ws` integration — live seat map updates via WebSocket

**UI Requirements:**
- Futuristic/advanced aesthetic (dark mode default, neon accents, glassmorphism)
- Responsive (mobile-first)
- Optimistic UI for hold/confirm
- Toast notifications for WebSocket events (hold created, promoted, expired)

### 2. Docker Compose
```yaml
services:
  postgres:
    image: postgres:16
    environment: POSTGRES_PASSWORD=...
  api:
    build: ./backend
    ports: ["8000:8000"]
    depends_on: [postgres]
  frontend:
    build: ./frontend
    ports: ["5173:5173"]
    depends_on: [api]
```

### 3. Seed Data Script
- `scripts/seed.py` — creates admin user, 20 diverse events across categories/venues/dates

### 4. Documentation
- `README.md` — setup, env vars, demo GIF placeholder, architecture diagram link
- `prompts/` folder — AI co-author prompts export (deferred per user instruction)

---

## Key Technical Decisions (Do Not Change)

1. **Hold Engine**: Two-phase (HOLD 5min → CONFIRM). No direct booking.
2. **Atomic Seats**: Single SQL `UPDATE events SET seats_available = seats_available - N WHERE id = ? AND seats_available >= N`
3. **Sweeper**: Runs every 30s in lifespan; expires holds, promotes waitlist via outbox
4. **Waitlist**: Position = max+1 on join; status WAITING → NOTIFIED on promotion; no re-numbering
5. **Past Events**: Blocked at API layer (create/hold/confirm/cancel all return 422)
6. **OpenRouter**: Model = `anthropic/claude-3.5-sonnet` (configurable via `OPENROUTER_API_KEY`)
7. **AI Co-Authorship**: Commits need `Co-Authored-By: Claude Opus 4.5 <noreply@anthropic.com>`; `prompts/` folder export — **DEFERRED** (user will say where to add)

---

## Environment Variables
```bash
# Backend (.env)
DATABASE_URL=postgresql://user:pass@localhost:5432/booking
SECRET_KEY=your-32-char-secret
ACCESS_TOKEN_EXPIRE_MINUTES=60
HOLD_TTL_MINUTES=5
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=anthropic/claude-3.5-sonnet
CORS_ORIGINS=http://localhost:5173
```

---

## Quick Start (for Antigravity)

```bash
cd D:/Claude/ticket-booking/backend
cp .env.example .env  # fill in values
pip install -r requirements.txt
python -m pytest tests/ -v  # should show 28 passed

# Run API
uvicorn app.main:app --reload --port 8000

# Frontend (separate terminal)
cd ../frontend
npm install
npm run dev
```

---

## Acceptance Criteria for Frontend

1. **User Journey**: Register → Login → Browse Events → Hold Seats (5 min countdown) → Confirm → See in My Bookings → Cancel → Seat Returns → Waitlist Promoted
2. **Admin Journey**: Login → Create Event via AI Copilot (type "Taylor Swift concert at Madison Square Garden next Friday 8pm, 500 seats, $150") → Review Generated Form → Submit → Event Appears
3. **Real-Time**: Open two browser tabs on same event → Book in one → Seat Count Updates Instantly in Other
4. **Analytics**: Admin Dashboard Shows Top 10/Top 50 Charts with Date Filters
5. **Responsive**: Works on 375px mobile viewport

---

## Handoff Notes

- Backend is **complete and tested**. Do not modify backend unless adding frontend-required endpoints.
- All business logic lives in `app/services/booking_service.py` and `event_service.py` — routers are thin.
- WebSocket protocol: server sends `{"type": "seats_update", "event_id": N, "available": M, "holds_active": K}` on any change.
- AI Copilot endpoint: `POST /admin/ai/event-create` with `{"prompt": "..."}` returns `{event_json, form_schema}` for frontend to render as editable form.

---

**Start with**: Frontend auth + events dashboard + booking flow. Then admin panel + AI copilot. Then Docker + seed + README.