import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import Base, engine
from app.deps import current_user
from app.errors import DomainError
from app.models import User
from app.routers import auth, events, bookings, admin, ws, ai_copilot, attendance
from app.services.booking_service import cleanup_expired_holds
from app.database import SessionLocal

settings = get_settings()

# Background sweeper
sweeper_task: asyncio.Task | None = None


async def sweeper_loop():
    while True:
        await asyncio.sleep(settings.sweeper_interval_seconds)
        db = SessionLocal()
        try:
            count = cleanup_expired_holds(db)
            if count:
                from app.routers.ws import broadcast_event
                # Notify affected events
                # (in production you'd track which events had holds expire)
        finally:
            db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    global sweeper_task
    Base.metadata.create_all(bind=engine)
    sweeper_task = asyncio.create_task(sweeper_loop())
    yield
    if sweeper_task:
        sweeper_task.cancel()
        try:
            await sweeper_task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="Event Ticket Booking API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(DomainError)
async def domain_error_handler(_, exc: DomainError):
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message, "code": exc.code},
    )


# Install real current_user dependency
app.dependency_overrides[current_user] = current_user


# Routers
app.include_router(auth.router)
app.include_router(events.router)
app.include_router(bookings.router)
app.include_router(admin.router)
app.include_router(ws.router)
app.include_router(ai_copilot.router)
app.include_router(attendance.router)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/")
def root():
    return {"name": "Event Ticket Booking API", "docs": "/docs"}
