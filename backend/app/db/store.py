"""SQLite persistence layer for users, RBAC tickets, chat history, reusable asset cache, and audit trace."""
from __future__ import annotations

import hashlib
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import DB_PATH


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _hash_password(password: str) -> str:
    return hashlib.sha256(f"vedanta_saathi_salt::{password}".encode("utf-8")).hexdigest()


def get_conn(db_path: Path | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path or DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: Path | None = None) -> None:
    conn = get_conn(db_path)
    cur = conn.cursor()
    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            user_id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL,
            site_id TEXT NOT NULL,
            site_name TEXT NOT NULL,
            contractor_agency TEXT NOT NULL,
            primary_language TEXT NOT NULL,
            sso_groups_json TEXT NOT NULL,
            certifications_json TEXT NOT NULL,
            skill_gaps_json TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chat_sessions (
            session_id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            title TEXT NOT NULL,
            detected_language TEXT DEFAULT 'English',
            active_asset_id TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS chat_messages (
            msg_id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            sender TEXT NOT NULL,
            text TEXT NOT NULL,
            language TEXT DEFAULT 'English',
            intent TEXT DEFAULT 'general',
            metadata_json TEXT DEFAULT '{}',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tickets (
            ticket_id TEXT PRIMARY KEY,
            ticket_type TEXT NOT NULL,
            user_id TEXT NOT NULL,
            reporter_name TEXT NOT NULL,
            site_id TEXT NOT NULL,
            asset_id TEXT NOT NULL,
            severity TEXT NOT NULL,
            status TEXT NOT NULL,
            title TEXT NOT NULL,
            summary TEXT NOT NULL,
            sop_reference TEXT DEFAULT '',
            photo_url TEXT DEFAULT '',
            report_html_url TEXT DEFAULT '',
            email_dispatched_to TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS generated_assets_cache (
            cache_key TEXT PRIMARY KEY,
            asset_id TEXT NOT NULL,
            action_intent TEXT NOT NULL,
            language TEXT NOT NULL,
            asset_type TEXT NOT NULL,
            file_url TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            hit_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_trace (
            trace_id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            agent_name TEXT NOT NULL,
            tool_name TEXT NOT NULL,
            system_name TEXT NOT NULL,
            latency_ms INTEGER NOT NULL,
            cached INTEGER DEFAULT 0,
            summary TEXT NOT NULL,
            payload_json TEXT DEFAULT '{}',
            created_at TEXT NOT NULL
        );
        """
    )
    conn.commit()
    _seed_initial_data(conn)
    conn.close()


def _seed_initial_data(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()
    if cur.execute("SELECT COUNT(*) FROM users").fetchone()[0] > 0:
        return

    demo_pw = _hash_password("vedanta123")
    seed_users = [
        (
            "USR-101",
            "ramesh.worker@vedanta-demo.com",
            demo_pw,
            "Ramesh Majhi",
            "ground_worker",
            "SITE-OD-01",
            "Odisha Operations — Zone A",
            "Kalinga Field Contractors Pvt Ltd (3rd Party)",
            "Odia",
            json.dumps(["vedanta-contractors-odisha", "zone-a-operators"]),
            json.dumps(["Basic Site Induction", "PPE Level 1"]),
            json.dumps(["LOTO Interlock Reset (Due)", "Class-B Spill Containment"]),
        ),
        (
            "USR-201",
            "vikram.supervisor@vedanta-demo.com",
            demo_pw,
            "Vikram Singh",
            "shift_supervisor",
            "SITE-OD-01",
            "Odisha Operations — Zone A",
            "Vedanta Payroll (HSE & Shift Ops)",
            "Hindi",
            json.dumps(["vedanta-hse-supervisors", "site-od-01-all-tickets"]),
            json.dumps(["HSE Lead Auditor", "LOTO Master", "Emergency Response"]),
            json.dumps([]),
        ),
        (
            "USR-301",
            "priya.manager@vedanta-demo.com",
            demo_pw,
            "Priya Nair",
            "senior_manager",
            "ALL-SITES",
            "Corporate Operations & Geology HQ",
            "Vedanta Payroll (Senior Operations)",
            "English",
            json.dumps(["vedanta-exec-all-sites", "geology-lims-access", "sap-ehs-admin"]),
            json.dumps(["Plant Operations Director", "Mine Safety Governance"]),
            json.dumps([]),
        ),
    ]
    cur.executemany(
        """
        INSERT INTO users (
            user_id, email, password_hash, full_name, role, site_id, site_name,
            contractor_agency, primary_language, sso_groups_json, certifications_json, skill_gaps_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        seed_users,
    )

    now = _utc_now()
    seed_tickets = [
        (
            "INC-2026-0401",
            "SAP_EHS",
            "USR-101",
            "Ramesh Majhi",
            "SITE-OD-01",
            "CRUSHER-PANEL-04",
            "HIGH",
            "OPEN",
            "Hydraulic Oil Seepage near Primary Conveyor Drive",
            "Detected Class-B hydraulic fluid pooling near Belt #4 drive guard. Absorbent boom deployment initiated per VED-SOP-HSE-014.",
            "VED-SOP-HSE-014",
            "",
            "/api/reports/INC-2026-0401.html",
            "vikram.supervisor@vedanta-demo.com",
            now,
        ),
        (
            "WO-2026-0812",
            "SAP_PM",
            "USR-201",
            "Vikram Singh",
            "SITE-OD-01",
            "CRUSHER-PANEL-04",
            "MEDIUM",
            "IN_PROGRESS",
            "Interlock Limit Switch Calibration — Panel 04",
            "Scheduled preventive maintenance check on crusher safety interlock lever and pressure relief valve.",
            "VED-SOP-OPS-042",
            "",
            "/api/reports/WO-2026-0812.html",
            "maintenance-od01@vedanta-demo.com",
            now,
        ),
        (
            "INC-2026-0398",
            "SAP_EHS",
            "USR-301",
            "Arjun Meena",
            "SITE-RJ-02",
            "LHD-LOADER-11",
            "ADVISORY",
            "RESOLVED",
            "Pre-Shift Portable Gas Detector Calibration Reminder",
            "Underground LHD Loader operator flagged gas sensor drift during pre-shift check; swapped unit before ramp descent.",
            "VED-SOP-PPE-003",
            "",
            "/api/reports/INC-2026-0398.html",
            "hse-rj02@vedanta-demo.com",
            now,
        ),
    ]
    cur.executemany(
        """
        INSERT INTO tickets (
            ticket_id, ticket_type, user_id, reporter_name, site_id, asset_id, severity,
            status, title, summary, sop_reference, photo_url, report_html_url, email_dispatched_to, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        seed_tickets,
    )

    cur.execute(
        """
        INSERT INTO chat_sessions (session_id, user_id, title, detected_language, active_asset_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        ("SESS-INIT-101", "USR-101", "Shift A — Crusher Panel & Safety Check", "English", "CRUSHER-PANEL-04", now, now),
    )
    cur.execute(
        """
        INSERT INTO chat_messages (session_id, user_id, sender, text, language, intent, metadata_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "SESS-INIT-101",
            "USR-101",
            "assistant",
            "Namaskar Ramesh! I am Vedanta Saathi. Speak in English, Hindi, Odia, or any language—or snap a photo of any machine or hazard and I will guide you step by step.",
            "English",
            "welcome",
            json.dumps({"sop_reference": "VED-SOP-GEN-001"}),
            now,
        ),
    )
    conn.commit()


def reset_demo_state(db_path: Path | None = None) -> None:
    target = db_path or DB_PATH
    if target.exists():
        target.unlink()
    init_db(target)


def get_user_by_email(email: str, db_path: Path | None = None) -> dict[str, Any] | None:
    conn = get_conn(db_path)
    row = conn.execute("SELECT * FROM users WHERE lower(email) = lower(?)", (email,)).fetchone()
    conn.close()
    return _row_to_user(row) if row else None


def get_user_by_id(user_id: str, db_path: Path | None = None) -> dict[str, Any] | None:
    conn = get_conn(db_path)
    row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
    conn.close()
    return _row_to_user(row) if row else None


def list_demo_users(db_path: Path | None = None) -> list[dict[str, Any]]:
    conn = get_conn(db_path)
    rows = conn.execute("SELECT * FROM users ORDER BY user_id ASC").fetchall()
    conn.close()
    return [_row_to_user(r) for r in rows]


def _row_to_user(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "user_id": row["user_id"],
        "email": row["email"],
        "password_hash": row["password_hash"],
        "full_name": row["full_name"],
        "role": row["role"],
        "site_id": row["site_id"],
        "site_name": row["site_name"],
        "contractor_agency": row["contractor_agency"],
        "primary_language": row["primary_language"],
        "sso_groups": json.loads(row["sso_groups_json"]),
        "certifications": json.loads(row["certifications_json"]),
        "skill_gaps": json.loads(row["skill_gaps_json"]),
    }


def list_tickets_for_user(user: dict[str, Any], db_path: Path | None = None) -> list[dict[str, Any]]:
    """RBAC-scoped ticket visibility:
    - ground_worker: own tickets only
    - shift_supervisor: all tickets in their site_id
    - senior_manager: ALL tickets across all sites (simulated SSO exec group)
    """
    conn = get_conn(db_path)
    role = user.get("role", "ground_worker")
    if role == "senior_manager":
        rows = conn.execute("SELECT * FROM tickets ORDER BY created_at DESC").fetchall()
    elif role == "shift_supervisor":
        rows = conn.execute(
            "SELECT * FROM tickets WHERE site_id = ? ORDER BY created_at DESC",
            (user["site_id"],),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT * FROM tickets WHERE user_id = ? ORDER BY created_at DESC",
            (user["user_id"],),
        ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def create_ticket(ticket: dict[str, Any], db_path: Path | None = None) -> dict[str, Any]:
    conn = get_conn(db_path)
    now = ticket.get("created_at") or _utc_now()
    conn.execute(
        """
        INSERT INTO tickets (
            ticket_id, ticket_type, user_id, reporter_name, site_id, asset_id, severity,
            status, title, summary, sop_reference, photo_url, report_html_url, email_dispatched_to, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            ticket["ticket_id"],
            ticket.get("ticket_type", "SAP_EHS"),
            ticket["user_id"],
            ticket["reporter_name"],
            ticket["site_id"],
            ticket.get("asset_id", "CRUSHER-PANEL-04"),
            ticket.get("severity", "HIGH"),
            ticket.get("status", "OPEN"),
            ticket["title"],
            ticket["summary"],
            ticket.get("sop_reference", ""),
            ticket.get("photo_url", ""),
            ticket.get("report_html_url", f"/api/reports/{ticket['ticket_id']}.html"),
            ticket.get("email_dispatched_to", "vikram.supervisor@vedanta-demo.com"),
            now,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM tickets WHERE ticket_id = ?", (ticket["ticket_id"],)).fetchone()
    conn.close()
    return dict(row)


def get_ticket_by_id(ticket_id: str, db_path: Path | None = None) -> dict[str, Any] | None:
    conn = get_conn(db_path)
    row = conn.execute("SELECT * FROM tickets WHERE ticket_id = ?", (ticket_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def append_chat_message(
    session_id: str,
    user_id: str,
    sender: str,
    text: str,
    language: str = "English",
    intent: str = "general",
    metadata: dict[str, Any] | None = None,
    db_path: Path | None = None,
) -> dict[str, Any]:
    conn = get_conn(db_path)
    now = _utc_now()
    existing = conn.execute("SELECT session_id FROM chat_sessions WHERE session_id = ?", (session_id,)).fetchone()
    if not existing:
        conn.execute(
            """
            INSERT INTO chat_sessions (session_id, user_id, title, detected_language, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (session_id, user_id, text[:48] or "Field Session", language, now, now),
        )
    else:
        conn.execute(
            "UPDATE chat_sessions SET detected_language = ?, updated_at = ? WHERE session_id = ?",
            (language, now, session_id),
        )
    cur = conn.execute(
        """
        INSERT INTO chat_messages (session_id, user_id, sender, text, language, intent, metadata_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (session_id, user_id, sender, text, language, intent, json.dumps(metadata or {}), now),
    )
    conn.commit()
    msg_id = cur.lastrowid
    conn.close()
    return {
        "msg_id": msg_id,
        "session_id": session_id,
        "user_id": user_id,
        "sender": sender,
        "text": text,
        "language": language,
        "intent": intent,
        "metadata": metadata or {},
        "created_at": now,
    }


def delete_chat_session(session_id: str, user_id: str, db_path: Path | None = None) -> bool:
    conn = get_conn(db_path)
    cur = conn.execute(
        "DELETE FROM chat_sessions WHERE session_id = ? AND user_id = ?",
        (session_id, user_id),
    )
    if cur.rowcount > 0:
        conn.execute("DELETE FROM chat_messages WHERE session_id = ?", (session_id,))
    conn.commit()
    conn.close()
    return cur.rowcount > 0


def get_directory_profile(user: dict[str, Any]) -> dict[str, Any]:
    """Returns rich simulated Active Directory / Workday Employee Directory metadata for the logged-in user."""
    directory_map: dict[str, dict[str, Any]] = {
        "USR-101": {
            "employee_id": "VED-OD-48219",
            "job_title": "Senior Mill & Crusher Operator",
            "department": "Vedanta Mining Operations — Sector A",
            "manager_name": "Vikram Singh",
            "manager_title": "Shift Supervisor — Vedanta Mining Operations",
            "manager_email": "vikram.supervisor@vedanta-demo.com",
            "shift_schedule": "Shift A (06:00 – 14:00 IST)",
            "phone": "+91 94370 11204",
            "ad_upn": "ramesh.majhi@vedanta.corp",
            "directory_source": "Azure AD / Workday HR (Demo)",
            "emergency_contact": "Lanjigarh HSE Control Room — Ext. 4111",
        },
        "USR-201": {
            "employee_id": "VED-OD-19044",
            "job_title": "Shift Supervisor — Primary Crushing & Conveyors",
            "department": "Plant Operations & EHS Compliance",
            "manager_name": "Ananya Rao",
            "manager_title": "VP — Digital Mining & Operations",
            "manager_email": "ananya.manager@vedanta-demo.com",
            "shift_schedule": "Shift A Lead (05:45 – 14:15 IST)",
            "phone": "+91 94370 88412",
            "ad_upn": "vikram.singh@vedanta.corp",
            "directory_source": "Azure AD / Workday HR (Demo)",
            "emergency_contact": "Site Incident Commander — Ext. 4000",
        },
        "USR-301": {
            "employee_id": "VED-HQ-00912",
            "job_title": "VP — Digital Mining & Multi-Site Operations",
            "department": "Group Mining & Metals Executive Office",
            "manager_name": "Rajeshwar Sharma",
            "manager_title": "Chief Operating Officer — Metals",
            "manager_email": "coo.metals@vedanta-demo.com",
            "shift_schedule": "Executive Multi-Site Oversight (All Shifts)",
            "phone": "+91 98100 55420",
            "ad_upn": "ananya.rao@vedanta.corp",
            "directory_source": "Azure AD / Workday HR (Demo)",
            "emergency_contact": "Group Command Center — Ext. 9000",
        },
    }
    extra = directory_map.get(
        user["user_id"],
        {
            "employee_id": f"VED-{user['user_id']}",
            "job_title": user.get("role", "Field Operator").replace("_", " ").title(),
            "department": "Site Operations",
            "manager_name": "Vikram Singh",
            "manager_title": "Shift Supervisor",
            "manager_email": "vikram.supervisor@vedanta-demo.com",
            "shift_schedule": "Shift A (06:00 – 14:00 IST)",
            "phone": "+91 94370 00000",
            "ad_upn": user.get("email", ""),
            "directory_source": "Azure AD / Workday HR (Demo)",
            "emergency_contact": "Site HSE Control Room — Ext. 4111",
        },
    )
    return {
        "user_id": user["user_id"],
        "full_name": user["full_name"],
        "email": user["email"],
        "role": user["role"],
        "site_id": user["site_id"],
        "site_name": user["site_name"],
        "contractor_agency": user.get("contractor_agency", "Vedanta Direct"),
        "primary_language": user.get("primary_language", "English"),
        "ad_groups": user.get("sso_groups", []),
        "certifications": user.get("certifications", []),
        "skill_gaps": user.get("skill_gaps", []),
        **extra,
    }


def list_chat_history_for_user(user_id: str, db_path: Path | None = None) -> list[dict[str, Any]]:
    conn = get_conn(db_path)
    sessions = conn.execute(
        "SELECT * FROM chat_sessions WHERE user_id = ? ORDER BY updated_at DESC",
        (user_id,),
    ).fetchall()
    result = []
    for s in sessions:
        msgs = conn.execute(
            "SELECT * FROM chat_messages WHERE session_id = ? ORDER BY msg_id ASC",
            (s["session_id"],),
        ).fetchall()
        result.append(
            {
                "session_id": s["session_id"],
                "title": s["title"],
                "detected_language": s["detected_language"],
                "updated_at": s["updated_at"],
                "messages": [
                    {
                        "msg_id": m["msg_id"],
                        "sender": m["sender"],
                        "text": m["text"],
                        "language": m["language"],
                        "intent": m["intent"],
                        "metadata": json.loads(m["metadata_json"]),
                        "created_at": m["created_at"],
                    }
                    for m in msgs
                ],
            }
        )
    conn.close()
    return result


def get_cached_asset(cache_key: str, db_path: Path | None = None) -> dict[str, Any] | None:
    conn = get_conn(db_path)
    row = conn.execute("SELECT * FROM generated_assets_cache WHERE cache_key = ?", (cache_key,)).fetchone()
    if not row:
        conn.close()
        return None
    conn.execute("UPDATE generated_assets_cache SET hit_count = hit_count + 1 WHERE cache_key = ?", (cache_key,))
    conn.commit()
    item = dict(row)
    item["payload"] = json.loads(item.pop("payload_json"))
    item["hit_count"] += 1
    conn.close()
    return item


def put_cached_asset(
    cache_key: str,
    asset_id: str,
    action_intent: str,
    language: str,
    asset_type: str,
    file_url: str,
    payload: dict[str, Any],
    db_path: Path | None = None,
) -> dict[str, Any]:
    conn = get_conn(db_path)
    now = _utc_now()
    conn.execute(
        """
        INSERT OR REPLACE INTO generated_assets_cache (
            cache_key, asset_id, action_intent, language, asset_type, file_url, payload_json, hit_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT hit_count FROM generated_assets_cache WHERE cache_key = ?), 0), ?)
        """,
        (cache_key, asset_id, action_intent, language, asset_type, file_url, json.dumps(payload), cache_key, now),
    )
    conn.commit()
    conn.close()
    return {
        "cache_key": cache_key,
        "asset_id": asset_id,
        "action_intent": action_intent,
        "language": language,
        "asset_type": asset_type,
        "file_url": file_url,
        "payload": payload,
        "hit_count": 0,
        "created_at": now,
    }


def list_cached_assets(db_path: Path | None = None) -> list[dict[str, Any]]:
    conn = get_conn(db_path)
    rows = conn.execute("SELECT * FROM generated_assets_cache ORDER BY created_at DESC").fetchall()
    conn.close()
    out = []
    for r in rows:
        d = dict(r)
        d["payload"] = json.loads(d.pop("payload_json"))
        out.append(d)
    return out


def log_audit_trace(
    session_id: str,
    user_id: str,
    agent_name: str,
    tool_name: str,
    system_name: str,
    latency_ms: int,
    summary: str,
    cached: bool = False,
    payload: dict[str, Any] | None = None,
    db_path: Path | None = None,
) -> dict[str, Any]:
    conn = get_conn(db_path)
    now = _utc_now()
    cur = conn.execute(
        """
        INSERT INTO audit_trace (
            session_id, user_id, agent_name, tool_name, system_name, latency_ms, cached, summary, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (session_id, user_id, agent_name, tool_name, system_name, latency_ms, int(cached), summary, json.dumps(payload or {}), now),
    )
    conn.commit()
    trace_id = cur.lastrowid
    conn.close()
    return {
        "trace_id": trace_id,
        "session_id": session_id,
        "user_id": user_id,
        "agent_name": agent_name,
        "tool_name": tool_name,
        "system_name": system_name,
        "latency_ms": latency_ms,
        "cached": cached,
        "summary": summary,
        "payload": payload or {},
        "created_at": now,
    }


def list_recent_traces(limit: int = 40, db_path: Path | None = None) -> list[dict[str, Any]]:
    conn = get_conn(db_path)
    rows = conn.execute("SELECT * FROM audit_trace ORDER BY trace_id DESC LIMIT ?", (limit,)).fetchall()
    conn.close()
    out = []
    for r in rows:
        d = dict(r)
        d["cached"] = bool(d["cached"])
        d["payload"] = json.loads(d.pop("payload_json"))
        out.append(d)
    return out


def list_shift_handovers(site_id: str | None = None, db_path: Path | None = None) -> list[dict[str, Any]]:
    conn = get_conn(db_path)
    # Ensure table exists even on existing SQLite DBs created before this update
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS shift_handovers (
            handover_id INTEGER PRIMARY KEY AUTOINCREMENT,
            site_id TEXT NOT NULL,
            from_shift TEXT NOT NULL,
            to_shift TEXT NOT NULL,
            author_name TEXT NOT NULL,
            author_role TEXT NOT NULL,
            summary TEXT NOT NULL,
            loto_tags TEXT NOT NULL DEFAULT '',
            open_hazards_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        )
        """
    )
    count = conn.execute("SELECT COUNT(*) FROM shift_handovers").fetchone()[0]
    if count == 0:
        conn.execute(
            """
            INSERT INTO shift_handovers (site_id, from_shift, to_shift, author_name, author_role, summary, loto_tags, open_hazards_count, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "SITE-OD-01",
                "Shift C (Night)",
                "Shift A (Morning)",
                "Suresh Patnaik",
                "shift_supervisor",
                "Conveyor Belt #4 hydraulic drive showed slight pressure dip (118 bar); Atlas Copco TEX 280PE #07 moisture trap drained. All LOTO padlocks verified clear before Shift A start.",
                "LOTO-OD01-04 (Cleared)",
                1,
                _utc_now(),
            ),
        )
        conn.commit()
    if site_id and site_id != "ALL-SITES":
        rows = conn.execute(
            "SELECT * FROM shift_handovers WHERE site_id = ? ORDER BY handover_id DESC LIMIT 10",
            (site_id,),
        ).fetchall()
    else:
        rows = conn.execute("SELECT * FROM shift_handovers ORDER BY handover_id DESC LIMIT 15").fetchall()
    conn.close()
    return [dict(r) for r in rows]


def create_shift_handover(
    *,
    site_id: str,
    from_shift: str,
    to_shift: str,
    author_name: str,
    author_role: str,
    summary: str,
    loto_tags: str = "",
    open_hazards_count: int = 0,
    db_path: Path | None = None,
) -> dict[str, Any]:
    conn = get_conn(db_path)
    now = _utc_now()
    cur = conn.execute(
        """
        INSERT INTO shift_handovers (site_id, from_shift, to_shift, author_name, author_role, summary, loto_tags, open_hazards_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (site_id, from_shift, to_shift, author_name, author_role, summary, loto_tags, open_hazards_count, now),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM shift_handovers WHERE handover_id = ?", (cur.lastrowid,)).fetchone()
    conn.close()
    return dict(row)


def list_domain_skills() -> list[dict[str, Any]]:
    """Lists modular SKILL.md domain packs loaded from backend/data/domain_skills/."""
    from app.config import DATA_DIR

    skills_dir = DATA_DIR / "domain_skills"
    if not skills_dir.exists():
        return []
    out = []
    for p in sorted(skills_dir.glob("*.skill.md")):
        raw = p.read_text(encoding="utf-8", errors="ignore")
        meta: dict[str, str] = {"filename": p.name, "skill_id": p.stem.replace(".skill", "")}
        for line in raw.splitlines():
            if ":" in line and not line.startswith("#") and not line.startswith("-"):
                k, v = line.split(":", 1)
                if k.strip() in ("skill_id", "title", "vertical", "safety_gate"):
                    meta[k.strip()] = v.strip()
        out.append(meta)
    return out


def list_active_alerts_for_user(user: dict[str, Any], db_path: Path | None = None) -> list[dict[str, Any]]:
    """Returns unacknowledged OPEN CRITICAL/HIGH tickets for Shift Supervisors & Senior Managers
    so switching to their view (or waking a night-shift manager) immediately shows a RED EMERGENCY ALERT pop-up."""
    if user.get("role") not in ("shift_supervisor", "senior_manager"):
        return []
    conn = get_conn(db_path)
    if user["role"] == "senior_manager":
        rows = conn.execute(
            """
            SELECT * FROM tickets
            WHERE status = 'OPEN' AND severity IN ('CRITICAL', 'HIGH')
            ORDER BY CASE severity WHEN 'CRITICAL' THEN 0 ELSE 1 END, created_at DESC
            LIMIT 10
            """
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT * FROM tickets
            WHERE site_id = ? AND status = 'OPEN' AND severity IN ('CRITICAL', 'HIGH')
            ORDER BY CASE severity WHEN 'CRITICAL' THEN 0 ELSE 1 END, created_at DESC
            LIMIT 10
            """,
            (user["site_id"],),
        ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def update_ticket_status(
    ticket_id: str,
    status: str,
    actor_name: str,
    action_note: str = "",
    db_path: Path | None = None,
) -> dict[str, Any] | None:
    """Updates ticket status when a Supervisor or Manager acknowledges, dispatches crew, or approves isolation."""
    conn = get_conn(db_path)
    row = conn.execute("SELECT * FROM tickets WHERE ticket_id = ?", (ticket_id,)).fetchone()
    if not row:
        conn.close()
        return None
    existing_summary = row["summary"] or ""
    stamp = _utc_now()
    note_suffix = f" | [{stamp}] {actor_name}: {status}" + (f" — {action_note}" if action_note else "")
    conn.execute(
        "UPDATE tickets SET status = ?, summary = ? WHERE ticket_id = ?",
        (status, existing_summary + note_suffix, ticket_id),
    )
    conn.commit()
    updated = conn.execute("SELECT * FROM tickets WHERE ticket_id = ?", (ticket_id,)).fetchone()
    conn.close()
    return dict(updated) if updated else None
