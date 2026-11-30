"""8 Modular Enterprise MCP / PyTools Connectors (real-system naming, deterministic execution)."""
from __future__ import annotations

import smtplib
import uuid
from email.message import EmailMessage
from typing import Any

from app.config import SMTP_FROM, SMTP_HOST, SMTP_PASS, SMTP_PORT, SMTP_USER
from app.db.store import create_ticket, get_user_by_id, list_tickets_for_user
from app.media.micro_gif import get_or_generate_action_gif


# Structured Starter Asset Geometry for FleetFlow-Style 3D Machine Studio (pluggable in Phase 1B)
ASSET_3D_SCHEMATICS: dict[str, dict[str, Any]] = {
    "CRUSHER-PANEL-04": {
        "asset_id": "CRUSHER-PANEL-04",
        "name": "Primary Jaw Crusher Control Panel #04",
        "zone": "Odisha Operations — Zone A",
        "sop_reference": "VED-SOP-OPS-042",
        "parts": [
            {
                "id": "start_button",
                "label": "Green START Push-Button",
                "action": "press_start_button",
                "color": "#188038",
                "pos": [0.0, 0.25, 0.56],
                "size": [0.28, 0.28, 0.14],
                "instruction": "Hold Green START for 2 seconds only after interlock lamp is solid green.",
            },
            {
                "id": "stop_button",
                "label": "Red E-STOP Mushroom Switch",
                "action": "press_start_button",
                "color": "#d93025",
                "pos": [-0.75, 0.25, 0.58],
                "size": [0.32, 0.32, 0.18],
                "instruction": "Slam immediately in any emergency; twist clockwise to release after clearance.",
            },
            {
                "id": "interlock_lever",
                "label": "Yellow Safety Interlock Lever",
                "action": "twist_interlock_lever",
                "color": "#fbbc04",
                "pos": [0.8, 0.25, 0.56],
                "size": [0.18, 0.52, 0.18],
                "instruction": "Twist 90° clockwise to unlock guard door; apply personal LOTO padlock before entry.",
            },
            {
                "id": "hydraulic_valve",
                "label": "Hydraulic Isolation Valve #B2",
                "action": "deploy_spill_boom",
                "color": "#1a73e8",
                "pos": [0.0, -0.58, 0.54],
                "size": [0.46, 0.24, 0.22],
                "instruction": "Turn quarter-turn perpendicular to pipe to isolate hydraulic line during seepage/spill.",
            },
        ],
    }
}

SOP_CATALOG: list[dict[str, Any]] = [
    {
        "sop_id": "VED-SOP-OPS-042",
        "title": "Primary Crusher Panel Startup & LOTO Interlock Unlock",
        "category": "Everyday Operations & Machinery Manual",
        "asset_id": "CRUSHER-PANEL-04",
        "default_action": "twist_interlock_lever",
        "steps": [
            "Verify zero-energy indicator and wear PPE Level 1 (Helmet, Gloves, Safety Boots).",
            "Twist Yellow Safety Interlock Lever 90° clockwise to UNLOCK guard door.",
            "Confirm hydraulic pressure gauge reads within green band (110–135 bar).",
            "Hold Green START push-button for 2 seconds to initiate belt & crusher sequence.",
        ],
    },
    {
        "sop_id": "VED-SOP-HSE-014",
        "title": "Class-B Hydraulic Oil Spill Containment & Escalation",
        "category": "Safety Contingency & Hazard Mitigation",
        "asset_id": "CRUSHER-PANEL-04",
        "default_action": "deploy_spill_boom",
        "steps": [
            "Cordon off a 5-meter safety perimeter and keep ignition sources away.",
            "Shut Hydraulic Isolation Valve #B2 (quarter-turn perpendicular to pipe).",
            "Deploy yellow Class-B oil absorbent booms around the spill boundary.",
            "Log SAP EHS Incident Ticket and notify Shift Safety Officer automatically.",
        ],
    },
    {
        "sop_id": "VED-SOP-PPE-003",
        "title": "Pre-Shift PPE & Portable Gas Monitor Verification",
        "category": "Routine Compliance & Shift Handover",
        "asset_id": "LHD-LOADER-11",
        "default_action": "press_start_button",
        "steps": [
            "Verify chin-strapped hard hat, high-visibility vest, and steel-toe boots.",
            "Bump-test portable CH4 / CO gas monitor and confirm green status LED.",
            "Confirm digital shift handover sign-off with Shift Supervisor.",
        ],
    },
]

MCP_TOOL_CATALOG: list[dict[str, Any]] = [
    {
        "mcp_id": "sap_ehs_mcp",
        "system": "SAP EHS",
        "sub_agent": "safety_ehs_agent",
        "tools": ["log_ehs_safety_incident", "get_ppe_compliance_rules", "trigger_site_escalation"],
        "description": "Hazard triage, PPE compliance verification, incident logging, and site escalations.",
    },
    {
        "mcp_id": "enterprise_comms_mcp",
        "system": "Enterprise Comms",
        "sub_agent": "safety_ehs_agent",
        "tools": ["generate_incident_report_html", "dispatch_email_report", "push_android_alert"],
        "description": "Automated compliance report generation, Port 587 TLS email dispatch, and Android push alerts.",
    },
    {
        "mcp_id": "sharepoint_sop_rag_mcp",
        "system": "SharePoint / Vertex AI Search",
        "sub_agent": "equipment_sop_agent",
        "tools": ["search_sop_documents", "lookup_machine_manual_section", "get_visual_guide_clip"],
        "description": "Grounded SOP PDFs, OEM machine manuals, 3D schematics, and cached 2-4s action micro-GIFs.",
    },
    {
        "mcp_id": "sap_pm_cmms_mcp",
        "system": "SAP PM / Maximo CMMS",
        "sub_agent": "equipment_sop_agent",
        "tools": ["create_maintenance_work_order", "get_loto_isolation_steps", "check_spare_parts_stock"],
        "description": "Maintenance work orders, Lockout-Tagout procedures, and spare parts inventory.",
    },
    {
        "mcp_id": "scada_iot_telemetry_mcp",
        "system": "Mine SCADA / Historian",
        "sub_agent": "scada_telemetry_agent",
        "tools": ["get_live_equipment_telemetry", "query_sensor_fault_events", "check_zone_gas_levels"],
        "description": "Live hydraulic pressure, bearing temperature, vibration, and underground gas telemetry.",
    },
    {
        "mcp_id": "workday_hr_roster_mcp",
        "system": "Workday / Contractor Portal",
        "sub_agent": "workforce_shift_agent",
        "tools": ["get_worker_profile_and_certs", "verify_contractor_training_gap", "log_shift_handover"],
        "description": "Employee & third-party contractor certifications, skill-gap checks, and shift handovers.",
    },
    {
        "mcp_id": "geology_lims_mcp",
        "system": "Geology & LIMS",
        "sub_agent": "geology_lims_agent",
        "tools": ["query_ore_grade_assay", "get_geological_block_report", "log_field_core_observation"],
        "description": "Ore-grade assay lab metrics, geological block maps, and field core-sample logs.",
    },
    {
        "mcp_id": "mine_logistics_mcp",
        "system": "Mine Fleet & Dispatch",
        "sub_agent": "geology_logistics_agent",
        "tools": ["get_haul_truck_status", "get_conveyor_throughput", "check_ore_stockpile_levels"],
        "description": "Haul truck dispatch telemetry, conveyor belt throughput, and ore stockpile status.",
    },
]


# --- 1. SAP EHS Connector ---
def log_ehs_safety_incident(
    *,
    user: dict[str, Any],
    title: str,
    summary: str,
    asset_id: str = "CRUSHER-PANEL-04",
    severity: str = "HIGH",
    sop_reference: str = "VED-SOP-HSE-014",
    photo_url: str = "",
    ticket_type: str = "SAP_EHS",
) -> dict[str, Any]:
    prefix = "WO-2026" if "PM" in ticket_type.upper() else "INC-2026"
    ticket_id = f"{prefix}-{str(uuid.uuid4().int)[:4]}"
    ticket = create_ticket(
        {
            "ticket_id": ticket_id,
            "ticket_type": ticket_type,
            "user_id": user["user_id"],
            "reporter_name": user["full_name"],
            "site_id": user["site_id"] if user["site_id"] != "ALL-SITES" else "SITE-OD-01",
            "asset_id": asset_id,
            "severity": severity,
            "status": "OPEN",
            "title": title,
            "summary": summary,
            "sop_reference": sop_reference,
            "photo_url": photo_url,
            "email_dispatched_to": "vikram.supervisor@vedanta-demo.com",
        }
    )
    return ticket


def get_ppe_compliance_rules(zone_id: str = "SITE-OD-01") -> dict[str, Any]:
    return {
        "zone_id": zone_id,
        "sop_reference": "VED-SOP-PPE-003",
        "mandatory_items": ["Chin-Strapped Hard Hat", "High-Vis Reflective Vest", "Steel-Toe Boots", "Safety Goggles", "Portable Gas Monitor"],
    }


# --- 2. Enterprise Comms Connector ---
def dispatch_email_report(ticket: dict[str, Any], recipient: str = "vikram.supervisor@vedanta-demo.com") -> dict[str, Any]:
    delivered_mode = "in_app_preview_and_audit"
    if SMTP_HOST and SMTP_USER and SMTP_PASS:
        try:
            msg = EmailMessage()
            msg["Subject"] = f"[Vedanta Saathi] {ticket['severity']} Incident {ticket['ticket_id']}: {ticket['title']}"
            msg["From"] = SMTP_FROM
            msg["To"] = recipient
            msg.set_content(f"Ticket: {ticket['ticket_id']}\nReporter: {ticket['reporter_name']}\nSOP: {ticket['sop_reference']}\nSummary: {ticket['summary']}")
            with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=8) as server:
                server.starttls()
                server.login(SMTP_USER, SMTP_PASS)
                server.send_message(msg)
            delivered_mode = "smtp_tls_587_sent"
        except Exception as exc:
            delivered_mode = f"preview_fallback ({exc})"

    return {
        "ticket_id": ticket["ticket_id"],
        "recipient": recipient,
        "delivery_mode": delivered_mode,
        "report_html_url": ticket["report_html_url"],
        "android_notification": {
            "app": "SAP EHS • NOW",
            "title": f"{ticket['ticket_id']} Logged & Emailed",
            "body": f"Sent to {recipient} • {ticket['sop_reference']}",
        },
    }


# --- 3. SharePoint / Vertex AI Search SOP & Visual Guide Connector ---
def search_sop_documents(query: str) -> list[dict[str, Any]]:
    q = query.lower()
    scored = []
    for sop in SOP_CATALOG:
        blob = f"{sop['sop_id']} {sop['title']} {sop['category']} {' '.join(sop['steps'])}".lower()
        score = sum(1 for tok in q.split() if len(tok) > 2 and tok in blob)
        scored.append((score, sop))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [s for _, s in scored[:2]]


def get_visual_guide_clip(asset_id: str, action_intent: str, language: str = "English") -> dict[str, Any]:
    gif_asset = get_or_generate_action_gif(asset_id=asset_id, action_intent=action_intent, language=language)
    schematic = ASSET_3D_SCHEMATICS.get(asset_id, ASSET_3D_SCHEMATICS["CRUSHER-PANEL-04"])
    return {
        "micro_gif": gif_asset,
        "schematic_3d": schematic,
    }


# --- 4. SAP PM / Maximo CMMS Connector ---
def create_maintenance_work_order(user: dict[str, Any], asset_id: str, issue: str) -> dict[str, Any]:
    wo_id = f"WO-2026-{str(uuid.uuid4().int)[:4]}"
    return create_ticket(
        {
            "ticket_id": wo_id,
            "ticket_type": "SAP_PM",
            "user_id": user["user_id"],
            "reporter_name": user["full_name"],
            "site_id": user["site_id"] if user["site_id"] != "ALL-SITES" else "SITE-OD-01",
            "asset_id": asset_id,
            "severity": "MEDIUM",
            "status": "OPEN",
            "title": f"Maintenance Work Order — {asset_id}",
            "summary": issue,
            "sop_reference": "VED-SOP-OPS-042",
            "email_dispatched_to": "maintenance-od01@vedanta-demo.com",
        }
    )


# --- 5. Mine SCADA / IoT Telemetry Connector ---
def get_live_equipment_telemetry(asset_id: str = "CRUSHER-PANEL-04") -> dict[str, Any]:
    return {
        "asset_id": asset_id,
        "status": "WARNING_HYDRAULIC_DROP",
        "hydraulic_pressure_bar": 94.2,
        "normal_range_bar": "110 - 135",
        "bearing_temp_c": 78.4,
        "vibration_mm_s": 4.9,
        "zone_co_ppm": 6.0,
        "zone_ch4_pct": 0.12,
        "last_fault_event": "HYD-PRESS-LOW-04 (2 mins ago)",
    }


# --- 6. Workday / Contractor Roster Connector ---
def verify_contractor_training_gap(user_id: str) -> dict[str, Any]:
    user = get_user_by_id(user_id)
    if not user:
        return {"user_id": user_id, "gaps": []}
    return {
        "user_id": user["user_id"],
        "full_name": user["full_name"],
        "contractor_agency": user["contractor_agency"],
        "certifications": user["certifications"],
        "skill_gaps": user["skill_gaps"],
        "guidance_mode": "visual_audio_step_by_step" if user["skill_gaps"] else "standard",
    }


# --- 7. Geology & LIMS Connector ---
def query_ore_grade_assay(site_id: str = "SITE-OD-01") -> dict[str, Any]:
    return {
        "site_id": site_id,
        "block_id": "BLK-OD-07B",
        "sample_batch": "LIMS-2026-1127-A",
        "al2o3_pct": 46.8,
        "silica_pct": 2.9,
        "moisture_pct": 8.4,
        "lab_status": "VERIFIED_IN_SPEC",
    }


# --- 8. Mine Fleet & Dispatch Logistics Connector ---
def get_haul_truck_status(site_id: str = "SITE-OD-01") -> dict[str, Any]:
    return {
        "site_id": site_id,
        "active_haul_trucks": 14,
        "conveyor_4_tph": 840,
        "stockpile_tonnes": 18450,
        "bottleneck_alert": "Belt #4 slowed 15% pending hydraulic seepage check",
    }


def list_rbac_tickets(user: dict[str, Any]) -> list[dict[str, Any]]:
    return list_tickets_for_user(user)
