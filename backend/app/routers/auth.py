import random
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import current_user
from app.models import Role, User
from app.security import create_access_token, hash_password, verify_password
from app.services.email_service import send_email

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    first_name: str = ""
    middle_name: str = ""
    last_name: str = ""
    phone: str = ""
    gender: str = ""
    require_verification: bool = False


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class TokenOut(BaseModel):
    access_token: str = ""
    token_type: str = "bearer"
    role: str
    verification_status: str = "VERIFIED"
    dev_otp_preview: str | None = None
    message: str | None = None


class VerifyOtpIn(BaseModel):
    email: EmailStr
    otp: str


class EmailOnlyIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    email: EmailStr
    otp: str
    new_password: str


def _generate_otp() -> str:
    return f"{random.randint(100000, 999999)}"


@router.post("/register", response_model=TokenOut, status_code=201)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    exists = db.scalar(select(User.id).where(User.email == payload.email))
    if exists:
        raise HTTPException(409, "Email already registered")

    if payload.require_verification:
        otp = _generate_otp()
        user = User(
            email=payload.email,
            password_hash=hash_password(payload.password),
            first_name=payload.first_name.strip(),
            middle_name=payload.middle_name.strip(),
            last_name=payload.last_name.strip(),
            phone=payload.phone.strip(),
            gender=payload.gender.strip(),
            role=Role.USER,
            email_verified=False,
            admin_verified=False,
            verification_status="PENDING_OTP",
            otp_code=otp,
            otp_expires_at=datetime.now(timezone.utc) + timedelta(minutes=10),
        )
        db.add(user)
        db.flush()
        sent_smtp = send_email(
            db,
            user.email,
            "TicketPulse — Verify Your Email (OTP)",
            f"Hello {user.first_name or user.email},\n\nYour TicketPulse verification OTP is: {otp}\nThis code expires in 10 minutes.\n",
        )
        db.commit()
        db.refresh(user)
        return TokenOut(
            access_token="",
            role=user.role.value,
            verification_status=user.verification_status,
            dev_otp_preview=None if sent_smtp else otp,
            message="Registration successful! Check your email for the 6-digit OTP.",
        )

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        first_name=payload.first_name.strip(),
        middle_name=payload.middle_name.strip(),
        last_name=payload.last_name.strip(),
        phone=payload.phone.strip(),
        gender=payload.gender.strip(),
        role=Role.USER,
        email_verified=True,
        admin_verified=True,
        verification_status="VERIFIED",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return TokenOut(
        access_token=create_access_token(user.id, user.role.value),
        role=user.role.value,
        verification_status="VERIFIED",
    )


@router.post("/verify-otp")
def verify_otp(payload: VerifyOtpIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if not user:
        raise HTTPException(404, "User not found")
    if not user.otp_code or user.otp_code != payload.otp.strip():
        raise HTTPException(400, "Invalid OTP code")

    exp = user.otp_expires_at
    if exp:
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            raise HTTPException(400, "OTP expired. Please request a new one.")

    user.email_verified = True
    user.otp_code = None
    user.otp_expires_at = None
    if not user.admin_verified:
        user.verification_status = "PENDING_ADMIN"
    else:
        user.verification_status = "VERIFIED"

    send_email(
        db,
        user.email,
        "TicketPulse — Email Verified",
        f"Hello {user.first_name or user.email},\n\nYour email is verified! An administrator will review and approve your account shortly.\n",
    )
    db.commit()
    return {
        "message": "Email verified! Your account is now awaiting Admin verification.",
        "verification_status": user.verification_status,
    }


@router.post("/resend-otp")
def resend_otp(payload: EmailOnlyIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if not user:
        raise HTTPException(404, "User not found")
    otp = _generate_otp()
    user.otp_code = otp
    user.otp_expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    sent_smtp = send_email(
        db,
        user.email,
        "TicketPulse — New Verification OTP",
        f"Your new TicketPulse OTP is: {otp}\nValid for 10 minutes.\n",
    )
    db.commit()
    return {
        "message": "A new OTP has been sent to your email.",
        "dev_otp_preview": None if sent_smtp else otp,
    }


@router.post("/forgot-password")
def forgot_password(payload: EmailOnlyIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if not user:
        raise HTTPException(404, "No account found with that email")
    otp = _generate_otp()
    user.otp_code = otp
    user.otp_expires_at = datetime.now(timezone.utc) + timedelta(minutes=10)
    sent_smtp = send_email(
        db,
        user.email,
        "TicketPulse — Password Reset OTP",
        f"Hello {user.first_name or user.email},\n\nUse this OTP to reset your TicketPulse password: {otp}\nValid for 10 minutes.\n",
    )
    db.commit()
    return {
        "message": "Password reset OTP sent to your email.",
        "dev_otp_preview": None if sent_smtp else otp,
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if not user:
        raise HTTPException(404, "User not found")
    if not user.otp_code or user.otp_code != payload.otp.strip():
        raise HTTPException(400, "Invalid reset OTP")

    exp = user.otp_expires_at
    if exp:
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            raise HTTPException(400, "Reset OTP expired. Request a new one.")

    user.password_hash = hash_password(payload.new_password)
    user.otp_code = None
    user.otp_expires_at = None
    send_email(
        db,
        user.email,
        "TicketPulse — Password Updated",
        f"Hello {user.first_name or user.email},\n\nYour password has been successfully reset.\n",
    )
    db.commit()
    return {"message": "Password reset successful. You can now sign in."}


@router.post("/login", response_model=TokenOut)
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == payload.email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "Invalid credentials")
    if not user.email_verified:
        raise HTTPException(403, "Email not verified. Please verify your OTP first.")
    if not user.admin_verified or user.verification_status == "REJECTED":
        raise HTTPException(403, "Account pending Admin verification. Please wait for approval.")
    user.last_seen_at = datetime.now(timezone.utc)
    send_email(
        db,
        user.email,
        "TicketPulse — Account Active & Login Alert",
        f"Hello {user.first_name or user.email},\n\nYour TicketPulse account is active and you just signed in.\nIf this wasn't you, please reset your password immediately.\n",
    )
    db.commit()
    return TokenOut(
        access_token=create_access_token(user.id, user.role.value),
        role=user.role.value,
        verification_status=user.verification_status or "VERIFIED",
    )


@router.get("/me")
def me(user: User = Depends(current_user)):
    return {
        "id": user.id,
        "email": user.email,
        "first_name": user.first_name,
        "middle_name": user.middle_name,
        "last_name": user.last_name,
        "phone": user.phone,
        "gender": user.gender,
        "role": user.role.value,
        "verification_status": user.verification_status,
    }
