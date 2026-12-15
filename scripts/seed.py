"""Seed script: creates demo admin/user accounts and 20 diverse Indian-location events."""
import os
import sys
import argparse
from datetime import datetime, timedelta, timezone

# Ensure backend package is importable when run from repo root or scripts/
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from app.database import Base, SessionLocal, engine
from app.models import Event, Role, User
from app.security import hash_password


SAMPLE_EVENTS = [
    ("ARIJIT-MUM", "Arijit Singh: Soulful Symphony Live", "Live stadium concert experience.", "DY Patil Stadium, Navi Mumbai", "Concert", 7, 150.0, 500),
    ("COLD-AHM", "Coldplay: Music of the Spheres India", "LED wristband immersive stadium show.", "Narendra Modi Stadium, Ahmedabad", "Concert", 12, 125.0, 600),
    ("IPL-BLR", "IPL Playoff Qualifier 1", "High-stakes T20 cricket showdown.", "M. Chinnaswamy Stadium, Bengaluru", "Sports", 5, 220.0, 350),
    ("IND-MUM", "India vs Australia ODI", "Day-night international cricket clash.", "Wankhede Stadium, Mumbai", "Sports", 20, 180.0, 450),
    ("MUGHAL-DEL", "Mughal-e-Azam: The Musical", "Grand Broadway-style Indian musical.", "Jawaharlal Nehru Stadium, New Delhi", "Theater", 4, 140.0, 180),
    ("NCPA-MUM", "NCPA Symphony Orchestra Gala", "Special orchestral evening.", "NCPA Tata Theatre, Mumbai", "Theater", 15, 110.0, 200),
    ("PYCON-IN", "PyCon India Summit 2026", "3-day Python & AI engineering conference.", "NIMHANS Convention Centre, Bengaluru", "Conference", 18, 199.0, 500),
    ("KUBE-HYD", "CloudNative & KubeDay India", "Kubernetes, Rust & distributed systems.", "HICC Novotel, Hyderabad", "Conference", 25, 240.0, 400),
    ("TDD-BLR", "Incubyte TDD Craft Workshop", "Hands-on red-green-refactor mastery.", "Indiranagar TechHub, Bengaluru", "Workshop", 3, 49.0, 40),
    ("AI-PUN", "LLM Agents & Eval Bootcamp", "Build production multi-agent systems.", "Baner Innovation Park, Pune", "Workshop", 9, 79.0, 60),
    ("SUN-GOA", "Sunburn Goa Weekend Pass", "3-day electronic music & beach festival.", "Vagator Hilltop, Goa", "Festival", 30, 320.0, 800),
    ("NH7-PUN", "NH7 Weekender Live", "India's happiest indie & rock music festival.", "Mahalaxmi Lawns, Pune", "Festival", 35, 160.0, 700),
    ("ARR-CHN", "A.R. Rahman: Jai Ho Live", "Iconic live orchestra & vocals.", "Jawaharlal Nehru Indoor Stadium, Chennai", "Concert", 6, 135.0, 300),
    ("ISL-KOL", "ISL Semifinal: Mohun Bagan vs BFC", "Electric Indian football derby.", "Salt Lake Stadium, Kolkata", "Sports", 11, 85.0, 550),
    ("TED-DEL", "TEDx New Delhi Future Tech", "Keynotes on quantum, space & AI.", "Vigyan Bhawan, New Delhi", "Conference", 14, 95.0, 320),
    ("ZAKIR-MUM", "Zakir Khan: Tathastu Live", "Stand-up comedy special.", "Shanmukhananda Hall, Mumbai", "Theater", 2, 45.0, 120),
    ("RUST-HYD", "Async Systems & Rust Deep Dive", "Zero-cost concurrency workshop.", "T-Hub 2.0, Hyderabad", "Workshop", 8, 59.0, 50),
    ("JLF-JAI", "Jaipur Literature & Arts Fest", "Author talks, poetry, and cultural nights.", "Hotel Clarks Amer, Jaipur", "Festival", 16, 55.0, 400),
    ("BGMI-DEL", "India Esports Masters Final", "Championship arena tournament.", "IG Indoor Stadium, New Delhi", "Sports", 22, 75.0, 400),
    ("KOC-BIEN", "Kochi-Muziris Classical & Arts Night", "Contemporary arts & classical fusion.", "Aspinwall House, Kochi", "Concert", 28, 90.0, 150),
]


def seed():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # Admin user
        admin = db.query(User).filter(User.email == "admin@ticketpulse.dev").first()
        if not admin:
            admin = User(
                email="admin@ticketpulse.dev",
                password_hash=hash_password("admin123"),
                role=Role.ADMIN,
            )
            db.add(admin)
            db.commit()
            db.refresh(admin)
            print("Created admin: admin@ticketpulse.dev / admin123")

        # Regular user
        user = db.query(User).filter(User.email == "user@ticketpulse.dev").first()
        if not user:
            user = User(
                email="user@ticketpulse.dev",
                password_hash=hash_password("user123"),
                role=Role.USER,
            )
            db.add(user)
            db.commit()
            print("Created user: user@ticketpulse.dev / user123")

        # Events
        now = datetime.now(timezone.utc)
        created = 0
        for code, name, desc, venue, cat, days_ahead, price, seats in SAMPLE_EVENTS:
            if db.query(Event).filter(Event.code == code).first():
                continue
            ev = Event(
                code=code,
                name=name,
                description=desc,
                venue=venue,
                category=cat,
                starts_at=now + timedelta(days=days_ahead, hours=19),
                price=price,
                seats_total=seats,
                seats_available=seats,
                created_by=admin.id,
            )
            db.add(ev)
            created += 1

        db.commit()
        print(f"Seeded {created} new Indian-location events (total: {db.query(Event).count()}).")
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Explicitly create demo accounts and sample events for local development.",
    )
    args = parser.parse_args()
    if not args.demo:
        parser.error("Demo data is disabled by default. Pass --demo only for local development.")
    seed()
