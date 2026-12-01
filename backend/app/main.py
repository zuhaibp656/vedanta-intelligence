"""FastAPI entrypoint for Vedanta Saathi (Local-First -> Argolis Cloud Run)."""
from __future__ import annotations

import uuid
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.agents.orchestrator import confirm_and_log_ticket_turn, run_media_orchestrator_turn, run_orchestrator_turn, run_voice_audio_turn
from app.agents.trace_bus import trace_bus
from app.auth.router import get_current_user, router as auth_router
from app.config import DATA_DIR, FRONTEND_DIST_DIR, GENERATED_CACHE_DIR, RUN_MODE, SAMPLE_MEDIA_DIR, load_brand_config
from app.db.store import (
    create_shift_handover,
    delete_chat_session,
    get_directory_profile,
    get_ticket_by_id,
    init_db,
    list_active_alerts_for_user,
    list_cached_assets,
    list_chat_history_for_user,
    list_domain_skills,
    list_recent_traces,
    list_shift_handovers,
    list_tickets_for_user,
    reset_demo_state,
    update_ticket_status,
)
from app.live.session import handle_live_websocket
from app.mcp_tools import connectors, enterprise_corpus_rag, geo_weather_connector, polished_tools_3d
from app.media.micro_gif import generate_dynamic_action_gif
from app.reports.incident_html import render_incident_report_html

init_db()

app = FastAPI(title="Vedanta Saathi — Connected Field AI", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.mount("/media/generated_cache", StaticFiles(directory=str(GENERATED_CACHE_DIR)), name="generated_cache")
app.mount("/media/sample_media", StaticFiles(directory=str(SAMPLE_MEDIA_DIR)), name="sample_media")
PDFS_DIR = DATA_DIR / "enterprise_lake" / "pdfs"
PDFS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/media/pdfs", StaticFiles(directory=str(PDFS_DIR)), name="enterprise_pdfs")
DECK_DIR = DATA_DIR.parent.parent / "deck"
DOCS_DIR = DATA_DIR.parent.parent / "docs"
if DECK_DIR.exists():
    app.mount("/deck", StaticFiles(directory=str(DECK_DIR), html=True), name="story_deck")
if DOCS_DIR.exists():
    app.mount("/docs", StaticFiles(directory=str(DOCS_DIR)), name="deck_docs")


class InteractRequest(BaseModel):
    session_id: str = "SESS-INIT-101"
    message: str
    photo_label: str = ""
    photo_url: str = ""
    asset_id: str = "CRUSHER-PANEL-04"


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"status": "ok", "run_mode": RUN_MODE, "brand": load_brand_config()}


@app.get("/api/config")
def get_config() -> dict[str, Any]:
    return {
        "brand": load_brand_config(),
        "sops": connectors.SOP_CATALOG,
        "schematics_3d": connectors.ASSET_3D_SCHEMATICS,
        "mcp_catalog": connectors.MCP_TOOL_CATALOG,
        "sub_agents": [
            {"id": "safety_ehs_agent", "label": "Safety & EHS Agent", "mcps": ["sap_ehs_mcp", "enterprise_comms_mcp"]},
            {"id": "equipment_sop_agent", "label": "Equipment & SOP Guide Agent", "mcps": ["sharepoint_sop_rag_mcp", "sap_pm_cmms_mcp"]},
            {"id": "scada_telemetry_agent", "label": "SCADA Telemetry Agent", "mcps": ["scada_iot_telemetry_mcp"]},
            {"id": "workforce_shift_agent", "label": "Workforce & Shift Agent", "mcps": ["workday_hr_roster_mcp"]},
            {"id": "geology_logistics_agent", "label": "Geology & Logistics Agent", "mcps": ["geology_lims_mcp", "mine_logistics_mcp"]},
        ],
    }


@app.post("/api/interact")
async def interact(body: InteractRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return await run_orchestrator_turn(
        user=user,
        session_id=body.session_id,
        message=body.message,
        photo_label=body.photo_label,
        photo_url=body.photo_url,
        asset_id=body.asset_id,
    )


@app.post("/api/interact/voice")
async def interact_voice(
    audio: UploadFile = File(...),
    session_id: str = Form(default="SESS-INIT-101"),
    asset_id: str = Form(default="CRUSHER-PANEL-04"),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Real-time all-language voice audio endpoint (auto-detects language & replies in exact same language)."""
    raw = await audio.read()
    return await run_voice_audio_turn(
        user=user,
        session_id=session_id,
        audio_bytes=raw,
        mime_type=audio.content_type or "audio/webm",
        asset_id=asset_id,
    )


@app.post("/api/interact/media")
async def interact_media(
    file: UploadFile = File(...),
    message: str = Form(default=""),
    session_id: str = Form(default="SESS-INIT-101"),
    asset_id: str = Form(default="CRUSHER-PANEL-04"),
    site_id: str = Form(default=""),
    lat: float | None = Form(default=None),
    lon: float | None = Form(default=None),
    gps_source: str = Form(default="simulator_maps"),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Accepts any real-world photo or ~10s video clip + live GPS/Maps telemetry."""
    raw = await file.read()
    if len(raw) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Media file exceeds 25 MB limit (keep videos <=10s).")

    uploads_dir = SAMPLE_MEDIA_DIR / "uploads"
    uploads_dir.mkdir(parents=True, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex[:8]}_{(file.filename or 'capture.bin').replace(' ', '_')}"
    (uploads_dir / safe_name).write_bytes(raw)
    media_url = f"/media/sample_media/uploads/{safe_name}"

    return await run_media_orchestrator_turn(
        user=user,
        session_id=session_id,
        message=message,
        media_bytes=raw,
        mime_type=file.content_type or "image/jpeg",
        filename=file.filename or safe_name,
        media_url=media_url,
        lat=lat,
        lon=lon,
        site_id=site_id or user["site_id"],
        gps_source=gps_source,
        asset_id=asset_id,
    )


@app.get("/api/geo/sites")
def geo_sites() -> dict[str, Any]:
    return {"sites": geo_weather_connector.list_mine_sites()}


@app.get("/api/geo/context")
def geo_context(lat: float | None = None, lon: float | None = None, site_id: str | None = None, source: str = "simulator_maps") -> dict[str, Any]:
    return geo_weather_connector.resolve_geo_and_weather(lat=lat, lon=lon, site_id=site_id, source=source)


class DynamicGifRequest(BaseModel):
    asset_id: str = "CRUSHER-PANEL-04"
    target_label: str
    action_verb: str = "press"
    subtitle: str = "Follow highlighted action step safely"
    sop_reference: str = "VED-SOP-OPS-042"
    language: str = "English"


@app.post("/api/assets/generate")
def generate_live_gif(body: DynamicGifRequest) -> dict[str, Any]:
    return generate_dynamic_action_gif(
        asset_id=body.asset_id,
        target_label=body.target_label,
        action_verb=body.action_verb,
        subtitle=body.subtitle,
        sop_reference=body.sop_reference,
        language=body.language,
    )


class Dynamic3DRequest(BaseModel):
    machine_name: str
    focus_action: str = "Inspect Key Controls"
    context_summary: str = ""


@app.post("/api/assets/generate-3d")
def generate_live_3d(body: Dynamic3DRequest) -> dict[str, Any]:
    return enterprise_corpus_rag.generate_dynamic_3d_scene_on_demand(
        machine_name=body.machine_name,
        focus_action=body.focus_action,
        context_summary=body.context_summary,
    )


@app.post("/api/assets/generate-blueprint")
def generate_live_blueprint(body: Dynamic3DRequest) -> dict[str, Any]:
    return enterprise_corpus_rag.generate_dynamic_blueprint_sketch_on_demand(
        machine_name=body.machine_name,
        focus_action=body.focus_action,
        context_summary=body.context_summary,
    )


@app.get("/api/corpus/inventory")
def get_corpus_inventory() -> dict[str, Any]:
    hits = enterprise_corpus_rag.search_scattered_corpus("atlas copco tex 280pe stihl ms 382 sop wiki", max_hits=20)
    return {"count": len(hits), "documents": [{"repository": h["repository"], "filename": h["filename"]} for h in hits]}


class ConfirmTicketRequest(BaseModel):
    session_id: str
    title: str
    summary: str
    asset_id: str = "CRUSHER-PANEL-04"
    severity: str = "HIGH"
    sop_reference: str = "VED-SOP-HSE-014"
    photo_url: str = ""
    ticket_type: str = "SAP_EHS"
    queue_name: str = "SAP EHS & Maintenance Queue"
    completed_steps: list[str] = []


@app.post("/api/tickets/confirm")
async def confirm_ticket(body: ConfirmTicketRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return await confirm_and_log_ticket_turn(
        user=user,
        session_id=body.session_id,
        title=body.title,
        summary=body.summary,
        asset_id=body.asset_id,
        severity=body.severity,
        sop_reference=body.sop_reference,
        photo_url=body.photo_url,
        ticket_type=body.ticket_type,
        queue_name=body.queue_name,
        completed_steps=body.completed_steps,
    )


@app.get("/api/tickets")
def get_tickets(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    tickets = list_tickets_for_user(user)
    scope = "ALL_SITES" if user["role"] == "senior_manager" else f"SITE:{user['site_id']}" if user["role"] == "shift_supervisor" else f"USER:{user['user_id']}"
    return {"rbac_scope": scope, "role": user["role"], "count": len(tickets), "tickets": tickets}


@app.get("/api/alerts/active")
def get_active_alerts(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    alerts = list_active_alerts_for_user(user)
    return {"role": user["role"], "count": len(alerts), "alerts": alerts}


class TicketActionRequest(BaseModel):
    status: str = "ACKNOWLEDGED_DISPATCHED"
    action_note: str = ""


@app.post("/api/tickets/{ticket_id}/action")
async def act_on_ticket(ticket_id: str, body: TicketActionRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    updated = update_ticket_status(ticket_id, body.status, user["full_name"], body.action_note)
    if not updated:
        raise HTTPException(status_code=404, detail="Ticket not found")
    await trace_bus.emit(
        session_id="MGR-ACTION",
        user_id=user["user_id"],
        agent_name="safety_ehs_agent",
        tool_name="supervisor_incident_action",
        system_name="sap_ehs_mcp",
        latency_ms=42,
        summary=f"{user['full_name']} ({user['role']}) marked {ticket_id} -> {body.status}",
    )
    return {"ticket": updated}


@app.get("/api/lake/stats")
def get_lake_stats() -> dict[str, Any]:
    return polished_tools_3d.get_enterprise_lake_stats()


@app.get("/api/chats")
def get_chats(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"sessions": list_chat_history_for_user(user["user_id"])}


@app.delete("/api/chats/{session_id}")
def delete_chat(session_id: str, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    deleted = delete_chat_session(session_id, user["user_id"])
    return {"deleted": deleted, "session_id": session_id}


@app.get("/api/directory/me")
def get_my_directory_profile(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"profile": get_directory_profile(user)}


@app.get("/api/skills")
def get_modular_domain_skills() -> dict[str, Any]:
    skills = list_domain_skills()
    return {"count": len(skills), "skills": skills}


class ShiftHandoverRequest(BaseModel):
    from_shift: str = "Shift A (Morning)"
    to_shift: str = "Shift B (Afternoon)"
    summary: str
    loto_tags: str = ""


@app.get("/api/shift-handover")
def get_shift_handovers(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {"handovers": list_shift_handovers(user["site_id"])}


@app.post("/api/shift-handover")
def post_shift_handover(body: ShiftHandoverRequest, user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    open_t = len(list_tickets_for_user(user))
    rec = create_shift_handover(
        site_id=user["site_id"] if user["site_id"] != "ALL-SITES" else "SITE-OD-01",
        from_shift=body.from_shift,
        to_shift=body.to_shift,
        author_name=user["full_name"],
        author_role=user["role"],
        summary=body.summary,
        loto_tags=body.loto_tags or "Verified Clear",
        open_hazards_count=open_t,
    )
    return {"handover": rec}


@app.get("/api/assets/cache")
def get_asset_cache() -> dict[str, Any]:
    assets = list_cached_assets()
    return {"count": len(assets), "assets": assets}


@app.get("/api/assets/guide/{asset_id}/{action_intent}")
def get_visual_guide(asset_id: str, action_intent: str, language: str = "English") -> dict[str, Any]:
    return connectors.get_visual_guide_clip(asset_id=asset_id, action_intent=action_intent, language=language)


@app.get("/api/traces")
def get_traces() -> dict[str, Any]:
    return {
        "traces": list_recent_traces(40),
        "call_counts": dict(trace_bus.call_counts),
        "last_latency_ms": dict(trace_bus.last_latency_ms),
    }


@app.get("/api/reports/{ticket_id}.html", response_class=HTMLResponse)
def get_report_html(ticket_id: str) -> str:
    ticket = get_ticket_by_id(ticket_id)
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    return render_incident_report_html(ticket)


@app.post("/api/reset")
def reset_demo() -> dict[str, Any]:
    reset_demo_state()
    trace_bus.reset()
    return {"status": "reset_complete"}


@app.websocket("/ws/live")
async def ws_live(ws: WebSocket) -> None:
    await handle_live_websocket(ws)


@app.websocket("/ws/trace")
async def ws_trace(ws: WebSocket) -> None:
    await trace_bus.connect(ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        trace_bus.disconnect(ws)


# Serve compiled React SPA in production / Cloud Run
if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="spa_assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> FileResponse:
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
