import json
import re
from datetime import datetime

import httpx
from sqlalchemy import func

from app.config import get_settings
from app.database import SessionLocal
from app.models import (
    AuditLog,
    Booking,
    Event,
    OutboxMessage,
    SeatHold,
    User,
    WaitlistEntry,
    utcnow,
)
from app.services.event_service import create_event, add_seats

settings = get_settings()


SYSTEM_PROMPT = """You are the admin copilot for an Event Ticket Booking System.
You have access to live database queries. Answer concisely, use numbers/tables.
When the admin asks to create an event, respond with a JSON tool call:
{"tool": "create_event", "args": {"name": "...", "venue": "...", "latitude": 18.5, "longitude": 73.8, "radius_meters": 200, "staff_contacts": [{"role": "Guide", "full_name": "...", "email": "...", "phone": "..."}], ...}}
When the admin asks to add seats, respond with:
{"tool": "add_seats", "args": {"event_id": 123, "count": 50}}
Only include the JSON object, nothing else. For other questions, answer naturally."""


async def fetch_context() -> str:
    """Gather live snapshot for the LLM."""
    db = SessionLocal()
    try:
        total_users = db.query(User).count()
        total_events = db.query(Event).count()
        total_bookings = db.query(Booking).count()
        total_revenue = db.query(Booking.total_price).filter(Booking.status == "CONFIRMED").all()
        revenue = sum(b[0] for b in total_revenue)
        active_holds = db.query(SeatHold).filter(SeatHold.status == "ACTIVE").count()
        sold_out = db.query(Event).filter(Event.seats_available == 0).count()

        # Top 10 events by bookings
        top_events = (
            db.query(Event.id, Event.name, Event.code, Event.seats_available, Event.seats_total,
                     func.count(Booking.id).label("bookings"))
            .outerjoin(Booking, Booking.event_id == Event.id)
            .group_by(Event.id)
            .order_by(func.count(Booking.id).desc())
            .limit(10)
            .all()
        )

        # Top 10 users by spend
        top_users = (
            db.query(User.id, User.email, func.sum(Booking.total_price).label("spend"),
                     func.count(Booking.id).label("bookings"))
            .join(Booking, Booking.user_id == User.id)
            .filter(Booking.status == "CONFIRMED")
            .group_by(User.id)
            .order_by(func.sum(Booking.total_price).desc())
            .limit(10)
            .all()
        )

        # Category breakdown
        categories = (
            db.query(Event.category, func.count(Event.id).label("count"),
                     func.sum(Event.seats_total).label("seats"))
            .group_by(Event.category)
            .all()
        )

        # Timeline: bookings per day (last 14 days)
        from sqlalchemy import func as sa_func
        timeline = (
            db.query(sa_func.date(Booking.booked_at).label("day"), func.count(Booking.id).label("count"))
            .filter(Booking.status == "CONFIRMED")
            .group_by(sa_func.date(Booking.booked_at))
            .order_by(sa_func.date(Booking.booked_at).desc())
            .limit(14)
            .all()
        )

        ctx = f"""
=== SYSTEM SNAPSHOT ===
Users: {total_users} | Events: {total_events} | Bookings: {total_bookings} | Revenue: ${revenue:.2f}
Active Holds: {active_holds} | Sold Out Events: {sold_out}

TOP 10 EVENTS:
{_fmt_rows(top_events, ["ID", "Name", "Code", "Avail", "Total", "Bookings"])}

TOP 10 USERS BY SPEND:
{_fmt_rows(top_users, ["ID", "Email", "Spend", "Bookings"])}

CATEGORIES:
{_fmt_rows(categories, ["Category", "Events", "Seats"])}

BOOKINGS TIMELINE (last 14 days):
{_fmt_rows(timeline, ["Day", "Bookings"])}
"""
        return ctx
    finally:
        db.close()


def _fmt_rows(rows, headers):
    if not rows:
        return "(empty)"
    col_widths = [len(h) for h in headers]
    for r in rows:
        for i, v in enumerate(r):
            col_widths[i] = max(col_widths[i], len(str(v)))
    lines = [" | ".join(h.ljust(w) for h, w in zip(headers, col_widths))]
    lines.append("-+-".join("-" * w for w in col_widths))
    for r in rows:
        lines.append(" | ".join(str(v).ljust(w) for v, w in zip(r, col_widths)))
    return "\n".join(lines)


def _parse_tool_call(text: str):
    """Extract the first JSON object from the LLM response."""
    # Try to find JSON block
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        return None
    try:
        return json.loads(match.group())
    except json.JSONDecodeError:
        return None


async def handle_admin_query(message: str) -> dict:
    """Main entry: returns {"answer": "...", "form": {...}}"""
    context = await fetch_context()
    prompt = f"{SYSTEM_PROMPT}\n\n{context}\n\nAdmin: {message}"

    if not settings.openrouter_api_key:
        return {"answer": "OpenRouter API key not configured. Set BOOKING_OPENROUTER_API_KEY in .env"}

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            f"{settings.openrouter_base_url}/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.openrouter_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.openrouter_model,
                "messages": [{"role": "system", "content": prompt}],
                "temperature": 0.2,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        llm_text = data["choices"][0]["message"]["content"]

    tool_call = _parse_tool_call(llm_text)
    if tool_call and tool_call.get("tool") in ("create_event", "add_seats"):
        return await _execute_tool(tool_call)

    return {"answer": llm_text}


async def _execute_tool(tool_call: dict) -> dict:
    db = SessionLocal()
    try:
        tool = tool_call["tool"]
        args = tool_call["args"]

        if tool == "create_event":
            # Required: name, venue, category, starts_at, price, seats_total
            # Optional: code, description
            starts_at = datetime.fromisoformat(args["starts_at"])
            event = create_event(
                db,
                code=args.get("code"),
                name=args["name"],
                description=args.get("description", ""),
                venue=args["venue"],
                category=args["category"],
                starts_at=starts_at,
                price=float(args["price"]),
                seats_total=int(args["seats_total"]),
                created_by=1,  # system/admin
                latitude=args.get("latitude"),
                longitude=args.get("longitude"),
                radius_meters=int(args.get("radius_meters", 200)),
                staff_contacts=args.get("staff_contacts", []),
            )
            return {
                "answer": f"✅ Created event **{event.name}** (`{event.code}`) — {event.seats_total} seats at ${event.price:.2f} each.",
                "form": None,
            }

        if tool == "add_seats":
            event = add_seats(db, args["event_id"], 1, args["count"])
            return {
                "answer": f"✅ Added {args['count']} seats to **{event.name}** (`{event.code}`). Total now: {event.seats_total}, Available: {event.seats_available}.",
                "form": None,
            }

        return {"answer": f"Unknown tool: {tool}"}
    finally:
        db.close()


def build_event_form() -> dict:
    """Schema for the frontend to render the event creation form."""
    return {
        "fields": [
            {"name": "name", "label": "Event Name", "type": "text", "required": True},
            {"name": "code", "label": "Event Code (optional)", "type": "text", "placeholder": "Auto-generated if empty"},
            {"name": "description", "label": "Description", "type": "textarea"},
            {"name": "venue", "label": "Venue", "type": "text", "required": True},
            {"name": "category", "label": "Category", "type": "select", "options": ["Placement Drive", "Concert", "Sports", "Theater", "Conference", "Workshop", "Festival", "Other"], "required": True},
            {"name": "starts_at", "label": "Start Date & Time", "type": "datetime-local", "required": True},
            {"name": "price", "label": "Price per Ticket", "type": "number", "step": "0.01", "min": "0", "required": True},
            {"name": "seats_total", "label": "Total Seats", "type": "number", "min": "1", "required": True},
            {"name": "latitude", "label": "Attendance Latitude (optional)", "type": "number", "step": "any", "min": "-90", "max": "90"},
            {"name": "longitude", "label": "Attendance Longitude (optional)", "type": "number", "step": "any", "min": "-180", "max": "180"},
            {"name": "radius_meters", "label": "Attendance Radius (meters)", "type": "number", "min": "10", "max": "50000", "placeholder": "200"},
        ],
        "submit": {"tool": "create_event", "label": "Create Event"},
    }


def build_add_seats_form(event_id: int) -> dict:
    return {
        "fields": [
            {"name": "event_id", "label": "Event ID", "type": "hidden", "value": str(event_id)},
            {"name": "count", "label": "Seats to Add", "type": "number", "min": "1", "required": True},
        ],
        "submit": {"tool": "add_seats", "label": "Add Seats"},
    }


CUSTOMER_AGENT_PROMPT = """You are TicketPulse's Voice & Text Booking Automation Agent for Indian live events.
Given the user's natural language request, the current UI state, and the list of live events, return ONLY valid JSON:
{
  "reply": "Short friendly spoken response (1-2 sentences) telling the user what you are doing.",
  "steps": [
    // Allowed step objects (include only what applies, in order):
    // {"action": "search", "query": "Mumbai", "category": "Concert"}
    // {"action": "open_event", "event_id": 1, "event_name": "..."}
    // {"action": "set_tickets", "tickets": 2}
    // {"action": "hold_seats", "tickets": 2}
    // {"action": "confirm_booking"}
    // {"action": "join_waitlist"}
  ]
}
Rules:
- If the user mentions an event, artist, team, city, or venue that matches an event in the catalog, emit "open_event" with that event's exact integer id.
- If they specify a ticket count (e.g. "2 tickets", "book 3 seats"), include "set_tickets" and/or "hold_seats" with that count.
- Only include "confirm_booking" if the user explicitly says to pay/confirm/complete payment, or if they already have an active hold and say confirm/pay.
- If they only want to browse or filter (e.g. "show me concerts in Mumbai" or "show sports"), emit "search".
- Keep "reply" concise and natural for text-to-speech."""


def _fallback_customer_plan(message: str, events: list[Event], context: dict) -> dict:
    msg = message.lower()
    # Extract ticket count if mentioned
    m = re.search(r"\b(\d+)\s*(ticket|tickets|seat|seats|pass|passes)?\b", msg)
    tickets = max(1, min(10, int(m.group(1)))) if m else context.get("tickets", 1)

    if any(w in msg for w in ("confirm", "pay", "checkout", "complete")) and context.get("has_active_hold"):
        return {
            "reply": "Confirming your payment and generating your e-ticket now.",
            "steps": [{"action": "confirm_booking"}],
        }

    # Match best event by name, venue, code, or category words
    best = None
    best_score = 0
    tokens = [t for t in re.findall(r"[a-z0-9]+", msg) if len(t) > 2]
    for ev in events:
        hay = f"{ev.name} {ev.venue} {ev.category} {ev.code}".lower()
        score = sum(1 for t in tokens if t in hay)
        if score > best_score:
            best_score = score
            best = ev

    if best and best_score >= 1:
        steps = [{"action": "open_event", "event_id": best.id, "event_name": best.name}]
        if any(w in msg for w in ("book", "hold", "reserve", "buy", "get", "ticket", "seat")):
            steps.append({"action": "set_tickets", "tickets": tickets})
            steps.append({"action": "hold_seats", "tickets": tickets})
            if any(w in msg for w in ("pay", "confirm")):
                steps.append({"action": "confirm_booking"})
            return {
                "reply": f"Opening {best.name} in {best.venue} and holding {tickets} ticket(s) for you. You can pause anytime to edit.",
                "steps": steps,
            }
        return {
            "reply": f"Opening {best.name} at {best.venue}.",
            "steps": steps,
        }

    # Category or city search fallback
    for cat in ("Concert", "Sports", "Theater", "Conference", "Workshop", "Festival"):
        if cat.lower() in msg:
            return {
                "reply": f"Filtering events for {cat}.",
                "steps": [{"action": "search", "query": "", "category": cat}],
            }

    return {
        "reply": f"Searching events for {message}.",
        "steps": [{"action": "search", "query": message, "category": "All"}],
    }


async def handle_customer_agent(message: str, context: dict | None = None) -> dict:
    """Plan UI automation steps for a customer voice/text instruction."""
    context = context or {}
    db = SessionLocal()
    try:
        events = db.query(Event).order_by(Event.starts_at.asc()).limit(30).all()
        catalog = "\n".join(
            f"- id={e.id} | code={e.code} | name={e.name} | venue={e.venue} | category={e.category} | price=${e.price} | avail={e.seats_available}"
            for e in events
        )
    finally:
        db.close()

    if not settings.openrouter_api_key:
        return _fallback_customer_plan(message, events, context)

    prompt = (
        f"{CUSTOMER_AGENT_PROMPT}\n\n"
        f"CURRENT UI CONTEXT: {json.dumps(context)}\n\n"
        f"LIVE EVENTS:\n{catalog}\n\n"
        f"CUSTOMER: {message}"
    )

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{settings.openrouter_base_url}/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.openrouter_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.openrouter_model,
                    "messages": [{"role": "system", "content": prompt}],
                    "temperature": 0.1,
                },
            )
            resp.raise_for_status()
            llm_text = resp.json()["choices"][0]["message"]["content"]
            parsed = _parse_tool_call(llm_text)
            if parsed and isinstance(parsed.get("steps"), list):
                return {
                    "reply": parsed.get("reply") or "Executing your request.",
                    "steps": parsed["steps"],
                }
    except Exception:
        pass

    return _fallback_customer_plan(message, events, context)
