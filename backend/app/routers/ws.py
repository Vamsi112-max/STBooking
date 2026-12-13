import json
from typing import Dict, Set

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import User

router = APIRouter(prefix="/ws", tags=["websocket"])

# event_id -> set of connected websockets
connections: Dict[int, Set[WebSocket]] = {}


async def broadcast_event(event_id: int, message: dict):
    """Called from services when seat state changes."""
    for ws in connections.get(event_id, set()).copy():
        try:
            await ws.send_json(message)
        except Exception:
            connections[event_id].discard(ws)


@router.websocket("/events/{event_id}")
async def event_ws(
    websocket: WebSocket,
    event_id: int,
    token: str = Query(...),
    db: Session = Depends(get_db),
):
    # Authenticate via query param token
    from app.security import decode_token
    try:
        payload = decode_token(token)
    except Exception:
        await websocket.close(code=4001)
        return

    user = db.get(User, int(payload["sub"]))
    if not user:
        await websocket.close(code=4001)
        return

    await websocket.accept()
    connections.setdefault(event_id, set()).add(websocket)

    # Send initial state
    from app.models import Event, SeatHold, HoldStatus
    event = db.get(Event, event_id)
    if event:
        holds = db.query(SeatHold).filter(
            SeatHold.event_id == event_id, SeatHold.status == HoldStatus.ACTIVE
        ).all()
        await websocket.send_json({
            "type": "state",
            "seats_available": event.seats_available,
            "holds": [{"tickets": h.tickets, "expires_at": h.expires_at.isoformat()} for h in holds],
        })

    try:
        while True:
            await websocket.receive_text()  # keep alive, ignore client messages
    except WebSocketDisconnect:
        pass
    finally:
        connections[event_id].discard(websocket)
        if not connections[event_id]:
            connections.pop(event_id, None)
