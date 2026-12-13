from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.deps import current_user, require_admin
from app.models import User
from app.services.ai_copilot import (
    handle_admin_query,
    handle_customer_agent,
    build_event_form,
    build_add_seats_form,
)

router = APIRouter(prefix="/ai", tags=["ai-copilot"])


class AskIn(BaseModel):
    question: str


class AskOut(BaseModel):
    answer: str
    form: dict | None = None


@router.post("/ask", response_model=AskOut)
async def ask(payload: AskIn, user: User = Depends(require_admin)):
    return await handle_admin_query(payload.question)


@router.get("/forms/event")
async def event_form(_: User = Depends(require_admin)):
    return build_event_form()


@router.get("/forms/add-seats/{event_id}")
async def add_seats_form(event_id: int, _: User = Depends(require_admin)):
    return build_add_seats_form(event_id)


class CustomerAskIn(BaseModel):
    message: str
    context: dict = {}


@router.post("/customer")
async def customer_agent(payload: CustomerAskIn):
    return await handle_customer_agent(payload.message, payload.context)
