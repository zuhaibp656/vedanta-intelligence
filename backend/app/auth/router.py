"""Authentication API routes with RBAC user context."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from app.auth.provider import _sanitize_user, active_auth_provider
from app.db.store import list_demo_users

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    email: str
    password: str


def get_current_user(authorization: str | None = Header(default=None)) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Bearer token")
    token = authorization.split(" ", 1)[1].strip()
    user = active_auth_provider.verify_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Token expired or invalid")
    return user


@router.post("/login")
def login(body: LoginRequest) -> dict[str, Any]:
    user = active_auth_provider.authenticate(body.email, body.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = active_auth_provider.issue_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "auth_provider": active_auth_provider.provider_name,
        "user": user,
    }


@router.get("/me")
def me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"user": user, "auth_provider": active_auth_provider.provider_name}


@router.get("/demo-personas")
def demo_personas() -> dict[str, Any]:
    """Returns demo persona profiles for 1-click Presenter Studio switching."""
    users = [_sanitize_user(u) for u in list_demo_users()]
    return {"personas": users, "demo_password_hint": "vedanta123"}
