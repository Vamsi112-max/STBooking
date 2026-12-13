# TicketPulse — Event Ticket Booking System

Full-stack **Incubyte TDD Kata Assessment** built with **FastAPI**, **SQLAlchemy**, **WebSockets**, **React (Vite + Tailwind CSS)**, **Framer Motion**, and **Recharts**.

## Key Features

- **Full-Profile Auth, Email OTP & Admin Verification**:
  - Registration collects First/Middle/Last Name, Gender, Contact Number, Email ID, and Password.
  - Sends a 6-digit Email OTP (`POST /auth/verify-otp`, `POST /auth/resend-otp`), followed by Admin approval (`GET /admin/users`, `POST /admin/users/{id}/verify`).
  - Forgot & Reset Password via Email OTP (`POST /auth/forgot-password`, `POST /auth/reset-password`).
- **Two-Phase Seat Hold Engine**: Atomic SQL seat decrement (`HOLD` for 5 minutes → `CONFIRM`) preventing overselling under concurrency.
- **Interactive Arena Seat Map & Inline Checkout**: Clickable seat grid (`A1`–`E12`), live 5-minute countdown, Card/UPI/Express payment tabs, and instant Digital E-Ticket pass.
- **Top Mode Switcher & AI Spotlight HUD**: Switch between **Manual**, **AI-Based**, and **Automated Booking** (`anthropic/claude-3.5-sonnet` via OpenRouter) with voice input/output and **Pause & Edit / Continue** controls.
- **Real-Time WebSocket Sync**: Live updates on `/ws/events/{event_id}` across browser tabs.
- **Automated Emails**: Sends emails on registration (OTP), login (account active alert), admin approval/rejection, password reset, and ticket booking confirmation (full E-Ticket).
- **Admin Command Center**: Top 10 / Top 50 events, timeline & category analytics (Recharts), **Online Users & On-Tap Profile Modal**, **Role-Separated Audit Logs** (`USER` / `ADMIN` / `SYSTEM`), User Verifications queue, Event CRUD, Live Holds & Waitlist Ops, and AI Copilot.

## Quick Start (Local)

### 1. Backend
```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
python -m pytest tests/ -v   # 29 passing tests
uvicorn app.main:app --reload --port 8000
```

### 2. Seed Indian-Location Demo Data
```bash
python scripts/seed.py
```
Demo accounts created:
- **User**: `user@ticketpulse.dev` / `user123`
- **Admin**: `admin@ticketpulse.dev` / `admin123`

### 3. Frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

## Docker Compose
```bash
docker compose up --build
```
- Frontend: `http://localhost:5173`
- API & Swagger Docs: `http://localhost:8000/docs`

## Environment Variables (`backend/.env`)
| Variable | Default | Description |
|---|---|---|
| `BOOKING_DATABASE_URL` | `sqlite:///./booking.db` | PostgreSQL or SQLite URL |
| `BOOKING_JWT_SECRET` | `dev-secret-change-me` | 32+ char JWT signing key |
| `BOOKING_HOLD_TTL_MINUTES` | `5` | Seat hold expiration window |
| `BOOKING_OPENROUTER_API_KEY` | `""` | OpenRouter API key for AI Concierge & Copilot |
| `BOOKING_OPENROUTER_MODEL` | `anthropic/claude-3.5-sonnet` | OpenRouter model ID |
| `BOOKING_SMTP_HOST` | `""` | Optional SMTP host for live email delivery |
| `BOOKING_SMTP_PORT` | `587` | SMTP TLS port |
| `BOOKING_SMTP_USER` | `""` | SMTP username |
| `BOOKING_SMTP_PASSWORD` | `""` | SMTP password |
| `BOOKING_SMTP_FROM` | `noreply@ticketpulse.dev` | Sender email address |
