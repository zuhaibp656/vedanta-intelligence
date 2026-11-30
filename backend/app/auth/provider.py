"""Modular AuthProvider abstraction: Email/Password JWT for PoC -> Enterprise SSO / Phone OTP for Prod."""
from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt

from app.config import JWT_ALGORITHM, JWT_EXPIRY_HOURS, JWT_SECRET
from app.db.store import _hash_password, get_user_by_email, get_user_by_id


class AuthProvider(ABC):
    """Swap implementations via config without touching UI or business logic."""

    provider_name: str = "abstract"

    @abstractmethod
    def authenticate(self, identifier: str, secret: str) -> dict[str, Any] | None:
        ...

    def issue_token(self, user: dict[str, Any]) -> str:
        exp = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRY_HOURS)
        payload = {
            "sub": user["user_id"],
            "email": user["email"],
            "role": user["role"],
            "site_id": user["site_id"],
            "sso_groups": user["sso_groups"],
            "provider": self.provider_name,
            "exp": exp,
        }
        return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)

    def verify_token(self, token: str) -> dict[str, Any] | None:
        try:
            decoded = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
            user = get_user_by_id(decoded["sub"])
            if not user:
                return None
            return _sanitize_user(user)
        except Exception:
            return None


class EmailPasswordAuthProvider(AuthProvider):
    provider_name = "email_password_poc"

    def authenticate(self, identifier: str, secret: str) -> dict[str, Any] | None:
        user = get_user_by_email(identifier)
        if not user:
            return None
        if user["password_hash"] != _hash_password(secret):
            return None
        return _sanitize_user(user)


class EnterpriseSSOAuthProvider(AuthProvider):
    """Production drop-in stub for Identity Platform / Okta / Azure AD OIDC."""

    provider_name = "enterprise_sso_oidc"

    def authenticate(self, identifier: str, secret: str) -> dict[str, Any] | None:
        raise NotImplementedError("Configure Identity Platform OIDC client ID for production SSO.")


class PhoneOTPAuthProvider(AuthProvider):
    """Production drop-in stub for Contractor Phone Number + SMS OTP."""

    provider_name = "phone_sms_otp"

    def authenticate(self, identifier: str, secret: str) -> dict[str, Any] | None:
        raise NotImplementedError("Configure Firebase Auth SMS OTP for production contractor login.")


def _sanitize_user(user: dict[str, Any]) -> dict[str, Any]:
    clean = dict(user)
    clean.pop("password_hash", None)
    return clean


active_auth_provider: AuthProvider = EmailPasswordAuthProvider()
