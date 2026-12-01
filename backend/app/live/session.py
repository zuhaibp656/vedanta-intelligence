"""True Real-Time Bidirectional Gemini Live WebSocket Bridge (/ws/live) for Vedanta Intelligence (VI).

Uses `gemini-3.1-flash-live-preview` (v1alpha) with native 16 kHz PCM mic streaming in and
24 kHz natural human neural voice PCM streaming out:
  - Sub-second conversational latency & instant barge-in (ZERO robotic browser speechSynthesis)
  - Automatic all-language detection & instant mid-conversation switching across all Gemini Live
    supported languages (English, Hinglish, Hindi, Odia, Assamese, Bengali, Urdu, Marathi, Tamil, Telugu, Gujarati, Kannada, etc.)
  - Optional 1 FPS Live Camera Video streaming (toggled by user to control video token costs)
  - Intelligent, grounded mining safety & operations reasoning (never fabricates blind SCADA
    readings; asks for photo/camera to distinguish oil spill vs. acid spill vs. metal fire)
  - Live tool calling for scattered Vedanta SOP/corpus lookup & human-in-the-loop ticket drafts
"""
from __future__ import annotations

import asyncio
import base64
import contextlib
import json
import logging
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect

from app.agents.orchestrator import detect_language
from app.agents.trace_bus import trace_bus
from app.auth.provider import active_auth_provider
from app.config import GEMINI_API_KEY
from app.db.store import append_chat_message, get_user_by_id, list_shift_handovers
from app.mcp_tools import connectors, enterprise_corpus_rag, geo_weather_connector, polished_tools_3d

logger = logging.getLogger("vedanta.live.session")

LIVE_MODEL = "gemini-3.1-flash-live-preview"
LIVE_VOICE = "Aoede"
_CLOSED = object()
MAX_FAILURES = 4


def _build_system_prompt(user: dict[str, Any], site_ctx: dict[str, Any] | None = None) -> str:
    site_name = user.get("site_name", "Vedanta Mining Operations")
    role = user.get("role", "ground_worker")
    full_name = user.get("full_name", "Worker")
    geo_note = ""
    if site_ctx:
        w = site_ctx.get("weather") or {}
        geo_note = f"Current site telemetry: {site_ctx.get('site_name', site_name)} ({site_ctx.get('state', '')}), {w.get('temp_c', '')}°C, {w.get('advisory', '')}."

    return (
        "You are Vedanta Intelligence (VI), a warm, crisp, real-time voice and vision field assistant for Vedanta's "
        "mining operations (supporting 92,000 contractual workers and 12,000 permanent staff across sites).\n\n"
        f"ACTIVE WORKER: {full_name} (Role: {role}, Site: {site_name}). {geo_note}\n\n"
        "CONVERSATIONAL PACE & STYLE (CRITICAL):\n"
        "- Speak naturally like a helpful, experienced senior safety & operations colleague — NEVER robotic, NEVER slow word-by-word.\n"
        "- Keep spoken replies concise: 2 to 4 crisp, practical sentences per turn so the worker can act immediately.\n"
        "- Use simple, jargon-free language suitable for frontline contractual workers.\n"
        "- AUTO LANGUAGE SWITCHING & HINGLISH RULE (CRITICAL): Instantly detect and switch to whatever language the worker speaks on every single turn across all Gemini Live supported languages (English, Hindi/Hinglish, Odia, Assamese, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Urdu, etc.) — switch immediately the moment they switch! "
        "HINGLISH DEFAULT FOR HINDI: When the worker speaks in Hindi or Hinglish, reply naturally in conversational Hindi/Hinglish and keep written captions/text in clean Roman-script **Hinglish** (e.g., 'Pehle fire alarm pull karo aur 5 meter door raho') UNLESS the worker explicitly asks to write in Devanagari Hindi.\n\n"
        "INTELLIGENT HAZARD, SPILL & FIRE TRIAGE (CRITICAL — NEVER BE DUMB, NEVER NAG FOR CAMERA!):\n"
        "- NEVER assume or fabricate unseen sensor readings (no fake Conveyor Belt #4 or 112 bar).\n"
        "- CAMERA RULE (CRITICAL): Offer to inspect via photo/Live Video AT MOST ONCE if helpful. If the worker says they cannot show camera, is on a computer, OR already told you what the fire/hazard/tool is, NEVER ask for camera again! Immediately answer their question AND call `show_visual_guide_on_screen` so the Technical Blueprint image, Interactive 3D model, and Internal Vedanta HSE Training Video appear on their screen!\n"
        "- IF A WORKER REPORTS A FIRE OR ASKS ABOUT A FIRE EXTINGUISHER / HOW TO PULL THE PIN:\n"
        "  1) FIRST remind them to PULL the nearest Manual Call Point (MCP) Fire Alarm.\n"
        "  2) IMMEDIATELY call `show_visual_guide_on_screen(topic='fire extinguisher')` so they see the 3-view Fire Extinguisher blueprint (pull-pin, lever, nozzle), 3D model, and Vedanta HSE P.A.S.S. training video right on screen!\n"
        "  3) Explain P.A.S.S. clearly (Pull the safety ring pin breaking the seal, Aim low at the base, Squeeze the lever, Sweep side-to-side) and exact extinguisher choice (CO2 for electrical, Foam/ABC for oil, Class D Dry Powder ONLY for aluminium/zinc metal fires — NEVER water!).\n"
        "  4) If the fire is huge/spreading -> IMMEDIATELY order EVACUATION (run to Assembly Point) and call `prepare_ticket_draft` with severity='CRITICAL' to flash a RED PRIORITY WAKE-UP ALERT on their Supervisor & Manager's screen.\n"
        "- IF A WORKER ASKS ABOUT AN OIL SPILL, YELLOW BOOM, ACID SPILL, JACKHAMMER, CAP LAMP, TORCH, PPE HARNESS, OR LOTO:\n"
        "  IMMEDIATELY call `show_visual_guide_on_screen(topic=...)` so the blueprint image, 3D model, and Vedanta HSE Training Library video appear on screen while you guide them! Always refer to the training video as the 'Vedanta HSE Training Library' (never say 'YouTube').\n"
        "- When the worker DOES turn on Live Video or uploads a photo, inspect what you ACTUALLY see honestly.\n\n"
        "EQUIPMENT REPAIR & HUMAN-IN-THE-LOOP BOUNDARY:\n"
        "- Frontline workers can only perform safe Level-1 field checks (visual inspection, hoses, PPE, LOTO isolation). NEVER instruct them to open internal cylinders or perform workshop repairs.\n"
        "- Whenever an issue needs maintenance, spare parts, or EHS escalation, call `prepare_ticket_draft` to stage a pre-filled ticket card on their screen — always ask the worker to tap Approve before it is dispatched.\n"
        "- Always call `search_vedanta_sop_and_corpus` when the worker asks about a specific machine, SOP, or procedure so your answer cites real Vedanta SOPs and OEM manuals."
    )


def _build_live_tools(types: Any) -> list[Any]:
    return [
        types.Tool(
            function_declarations=[
                types.FunctionDeclaration(
                    name="search_vedanta_sop_and_corpus",
                    description="Search Vedanta SOPs, OEM engineering manuals (e.g. Atlas Copco TEX 280PE, STIHL MS 382), safety rules (oil spill, acid spill, metal fire, LOTO), and field troubleshooting wikis.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "query": types.Schema(
                                type=types.Type.STRING,
                                description="Keywords describing the hazard, machine, SOP, or symptom.",
                            )
                        },
                        required=["query"],
                    ),
                ),
                types.FunctionDeclaration(
                    name="prepare_ticket_draft",
                    description="Stage a pre-filled SAP EHS safety incident or SAP PM workshop repair ticket on the worker's screen for human-in-the-loop approval. Never auto-submits.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "title": types.Schema(type=types.Type.STRING, description="Short clear ticket title."),
                            "summary": types.Schema(type=types.Type.STRING, description="Detailed summary of reported issue, checks done, and location."),
                            "severity": types.Schema(type=types.Type.STRING, description="CRITICAL, HIGH, MEDIUM, or LOW."),
                            "ticket_type": types.Schema(type=types.Type.STRING, description="SAP_EHS or SAP_PM_REPAIR."),
                            "queue_name": types.Schema(type=types.Type.STRING, description="Target queue, e.g. 'SAP EHS Emergency Queue' or 'Heavy Equipment Workshop Queue'."),
                            "asset_id": types.Schema(type=types.Type.STRING, description="Equipment or area ID if known, otherwise 'SITE-FIELD'."),
                            "sop_reference": types.Schema(type=types.Type.STRING, description="Cited SOP ID if applicable."),
                        },
                        required=["title", "summary", "severity"],
                    ),
                ),
                types.FunctionDeclaration(
                    name="show_visual_guide_on_screen",
                    description="IMMEDIATELY display the 3-View Technical CAD Blueprint image, Interactive 3D model, and Internal Vedanta HSE Training Video directly on the worker's phone screen. Call this whenever the worker asks to see an image, sketch, blueprint, 3D model, or training video, OR mentions fire extinguisher, pull pin, oil spill boom, acid spill, jackhammer, cap lamp, torch, PPE harness, or LOTO.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "topic": types.Schema(
                                type=types.Type.STRING,
                                description="Topic or tool name: 'fire extinguisher', 'oil spill boom', 'acid spill', 'jackhammer', 'miner cap lamp ppe', or 'loto crusher panel'.",
                            ),
                        },
                        required=["topic"],
                    ),
                ),
                types.FunctionDeclaration(
                    name="get_shift_handover_and_weather",
                    description="Fetch latest shift handover notes, active LOTO tags, and site weather/heat advisory for the worker's current mining site.",
                    parameters=types.Schema(type=types.Type.OBJECT, properties={}),
                ),
            ]
        )
    ]


async def _execute_tool(
    ws: WebSocket,
    name: str,
    args: dict[str, Any],
    user: dict[str, Any],
    session_id: str,
) -> dict[str, Any]:
    await _send(ws, {"type": "tool_call", "name": name, "status": "running", "args": args})
    result: dict[str, Any] = {"ok": True}

    try:
        if name == "search_vedanta_sop_and_corpus":
            q = str(args.get("query") or "")
            sops = connectors.search_sop_documents(q)
            corpus = enterprise_corpus_rag.search_scattered_corpus(q, max_hits=3)
            result = {
                "ok": True,
                "sops": [
                    {
                        "sop_id": s["sop_id"],
                        "title": s["title"],
                        "steps": s.get("steps", [])[:5],
                    }
                    for s in sops[:2]
                ],
                "corpus_excerpts": [
                    {"source": h["source_path"], "excerpt": h["content"][:500]} for h in corpus
                ],
            }
            await trace_bus.emit(
                session_id=session_id,
                user_id=user["user_id"],
                agent_name="gemini_live_voice_agent",
                tool_name="search_vedanta_sop_and_corpus",
                system_name="sharepoint_sop_rag_mcp",
                latency_ms=48,
                summary=f"Live voice lookup for '{q[:40]}' -> {len(sops)} SOPs, {len(corpus)} corpus docs",
            )
        elif name == "prepare_ticket_draft":
            proposed = {
                "title": str(args.get("title") or "Field Safety / Maintenance Request"),
                "summary": str(args.get("summary") or "Reported via Vedanta Intelligence (VI) Live Voice."),
                "severity": str(args.get("severity") or "HIGH").upper(),
                "ticket_type": str(args.get("ticket_type") or "SAP_EHS"),
                "queue_name": str(args.get("queue_name") or "SAP EHS & Maintenance Queue"),
                "asset_id": str(args.get("asset_id") or "SITE-FIELD"),
                "sop_reference": str(args.get("sop_reference") or "VED-SOP-HSE-014"),
                "photo_url": "",
            }
            await _send(ws, {"type": "proposed_ticket", "proposed_ticket": proposed})
            result = {
                "ok": True,
                "status": "staged_for_human_approval",
                "message": "Draft ticket card displayed on worker screen. Ask worker to review and tap Approve & Send.",
            }
        elif name == "show_visual_guide_on_screen":
            topic = str(args.get("topic") or "fire extinguisher")
            bundle = polished_tools_3d.build_visual_bundle_for_topic(topic)
            if bundle:
                await _send(ws, {"type": "visual_bundle", "bundle": bundle})
                result = {
                    "ok": True,
                    "displayed_on_screen": True,
                    "blueprint_title": (bundle.get("blueprint") or {}).get("title", ""),
                    "video_title": (bundle.get("training_video") or {}).get("title", ""),
                    "has_3d": bool(bundle.get("scene_3d")),
                    "message": "Technical Blueprint image, Interactive 3D model, and Vedanta HSE Training Video are now visible on the worker's screen. Tell them they can view the blueprint, rotate the 3D model, and play the Vedanta HSE training video right now.",
                }
            else:
                result = {"ok": False, "message": "No matching visual pack found."}
        elif name == "get_shift_handover_and_weather":
            geo = geo_weather_connector.resolve_geo_and_weather(site_id=user["site_id"])
            handovers = list_shift_handovers(user["site_id"])[:3]
            result = {
                "ok": True,
                "site": geo.get("site_name"),
                "weather": geo.get("weather"),
                "recent_handovers": [
                    {"shift": f"{h['from_shift']} -> {h['to_shift']}", "loto": h["loto_tags"], "summary": h["summary"]}
                    for h in handovers
                ],
            }
        else:
            result = {"ok": False, "error": f"Unknown tool {name}"}
    except Exception as exc:
        result = {"ok": False, "error": str(exc)[:180]}

    await _send(ws, {"type": "tool_call", "name": name, "status": "done", "args": args})
    return result


async def _send(ws: WebSocket, payload: dict[str, Any]) -> bool:
    try:
        await ws.send_json(payload)
        return True
    except Exception:
        return False


def _build_live_config(types: Any, system_prompt: str, tools: list[Any], handle: str | None) -> Any:
    rt_cfg = None
    with contextlib.suppress(Exception):
        rt_cfg = types.RealtimeInputConfig(
            automatic_activity_detection=types.AutomaticActivityDetection(
                start_of_speech_sensitivity=types.StartSensitivity.START_SENSITIVITY_LOW,
                end_of_speech_sensitivity=types.EndSensitivity.END_SENSITIVITY_LOW,
                prefix_padding_ms=140,
                silence_duration_ms=480,
            )
        )

    kwargs: dict[str, Any] = dict(
        response_modalities=[types.Modality.AUDIO],
        output_audio_transcription=types.AudioTranscriptionConfig(),
        input_audio_transcription=types.AudioTranscriptionConfig(),
        system_instruction=types.Content(parts=[types.Part.from_text(text=system_prompt)]),
        tools=tools,
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=LIVE_VOICE)
            )
        ),
        session_resumption=types.SessionResumptionConfig(handle=handle),
        context_window_compression=types.ContextWindowCompressionConfig(
            sliding_window=types.SlidingWindow()
        ),
    )
    if rt_cfg is not None:
        kwargs["realtime_input_config"] = rt_cfg
    return types.LiveConnectConfig(**kwargs)


async def handle_live_websocket(ws: WebSocket) -> None:
    await ws.accept()
    token = ws.query_params.get("token", "")
    user = active_auth_provider.verify_token(token) or get_user_by_id("USR-101")
    session_id = ws.query_params.get("session_id") or f"SESS-{user['user_id']}-LIVE"
    site_ctx = geo_weather_connector.resolve_geo_and_weather(site_id=user["site_id"])

    if not GEMINI_API_KEY:
        await _send(
            ws,
            {
                "type": "status",
                "status": "error",
                "message": "GEMINI_API_KEY is not configured in backend/.env.",
            },
        )
        await ws.close()
        return

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=GEMINI_API_KEY, http_options={"api_version": "v1alpha"})
    tools = _build_live_tools(types)
    system_prompt = _build_system_prompt(user, site_ctx)

    inbound: asyncio.Queue = asyncio.Queue()

    async def browser_reader() -> None:
        try:
            while True:
                msg = await ws.receive()
                if msg.get("type") == "websocket.disconnect":
                    break
                await inbound.put(msg)
        except (WebSocketDisconnect, RuntimeError):
            pass
        finally:
            await inbound.put(_CLOSED)

    reader_task = asyncio.create_task(browser_reader())
    state: dict[str, Any] = {
        "handle": None,
        "resumable": False,
        "speaking": False,
        "log": [],
        "video_enabled": False,
    }

    try:
        failures = 0
        ever_connected = False
        while True:
            handle = state["handle"] if state.get("resumable") else None
            await _send(
                ws,
                {
                    "type": "status",
                    "status": "reconnecting" if ever_connected else "connecting",
                    "model": LIVE_MODEL,
                    "session_id": session_id,
                },
            )
            try:
                cfg = _build_live_config(types, system_prompt, tools, handle)
                async with client.aio.live.connect(model=LIVE_MODEL, config=cfg) as session:
                    failures = 0
                    await _send(
                        ws,
                        {
                            "type": "status",
                            "status": "resumed" if ever_connected else "connected",
                            "model": LIVE_MODEL,
                            "session_id": session_id,
                            "user_name": user["full_name"],
                        },
                    )
                    ever_connected = True
                    reason = await _run_bidi_loop(ws, session, inbound, state, user, session_id, types)
                if reason == "browser_closed":
                    return
                if reason == "server_closed":
                    state["resumable"] = False
                    state["handle"] = None
                failures = 0
            except Exception as exc:
                failures += 1
                logger.warning("Gemini Live (%s) error #%d: %s", LIVE_MODEL, failures, exc)
                state["resumable"] = False
                state["handle"] = None
                if failures >= MAX_FAILURES:
                    await _send(
                        ws,
                        {
                            "type": "error",
                            "message": f"Gemini Live unavailable: {str(exc)[:140]}",
                        },
                    )
                    return
                await asyncio.sleep(min(2.0, 0.4 * failures))
    finally:
        reader_task.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await reader_task


async def _run_bidi_loop(
    ws: WebSocket,
    session: Any,
    inbound: asyncio.Queue,
    state: dict[str, Any],
    user: dict[str, Any],
    session_id: str,
    types: Any,
) -> str:
    async def client_to_gemini() -> str:
        while True:
            msg = await inbound.get()
            if msg is _CLOSED:
                return "browser_closed"
            if msg.get("bytes"):
                await session.send_realtime_input(
                    audio=types.Blob(data=msg["bytes"], mime_type="audio/pcm;rate=16000")
                )
                continue
            if not msg.get("text"):
                continue
            try:
                data = json.loads(msg["text"])
            except json.JSONDecodeError:
                continue
            mtype = data.get("type")
            if mtype == "ping":
                await _send(ws, {"type": "pong"})
            elif mtype == "video_toggle":
                state["video_enabled"] = bool(data.get("enabled"))
                note = (
                    "The worker just turned ON their Live Camera video feed. Describe and verify what you actually see in the incoming camera frames."
                    if state["video_enabled"]
                    else "The worker turned OFF their Live Camera video feed to save bandwidth/tokens."
                )
                with contextlib.suppress(Exception):
                    await session.send_client_content(
                        turns=[types.Content(role="user", parts=[types.Part.from_text(text=note)])],
                        turn_complete=False,
                    )
            elif mtype == "video_frame":
                b64_str = str(data.get("jpeg_b64") or "").strip()
                if b64_str:
                    with contextlib.suppress(Exception):
                        raw_jpg = base64.b64decode(b64_str)
                        if raw_jpg:
                            await session.send_realtime_input(
                                video=types.Blob(data=raw_jpg, mime_type="image/jpeg")
                            )
            elif mtype in ("prompt", "text"):
                txt = str(data.get("text") or "").strip()
                if not txt:
                    continue
                await _send(ws, {"type": "voice_state", "state": "thinking"})
                await session.send_realtime_input(text=txt)
                await session.send_realtime_input(audio_stream_end=True)
            elif mtype == "audio_end":
                with contextlib.suppress(Exception):
                    await session.send_realtime_input(audio_stream_end=True)
            elif mtype == "set_language":
                new_lang = str(data.get("language") or "English").strip()
                state["preferred_language"] = new_lang
                await _send(ws, {"type": "language_update", "language": new_lang})
                hinglish_hint = (
                    " Use natural spoken Hindi/Hinglish and write captions in Roman-script Hinglish (unless user explicitly asks for Devanagari Hindi)."
                    if new_lang.lower() in ("hinglish", "hindi")
                    else ""
                )
                with contextlib.suppress(Exception):
                    await session.send_realtime_input(
                        text=f"[System language switch: The worker switched active app language to {new_lang}. Respond in {new_lang} immediately from the next turn.{hinglish_hint}]"
                    )
            elif mtype == "interrupt":
                state["speaking"] = False
                await _send(ws, {"type": "interrupted"})
                await _send(ws, {"type": "voice_state", "state": "listening"})

    async def gemini_to_client() -> str:
        heard_chunks: list[str] = []
        caption_chunks: list[str] = []
        turn_output = False
        tool_since_output = False

        while True:
            got_any = False
            async for response in session.receive():
                got_any = True

                sru = getattr(response, "session_resumption_update", None)
                if sru is not None and getattr(sru, "resumable", False) and getattr(sru, "new_handle", None):
                    state["handle"] = sru.new_handle
                    state["resumable"] = True
                if getattr(response, "go_away", None) is not None:
                    return "go_away"

                tc = getattr(response, "tool_call", None)
                if tc is not None and getattr(tc, "function_calls", None):
                    tool_since_output = True
                    await _send(ws, {"type": "voice_state", "state": "thinking"})
                    f_resps = []
                    for fc in tc.function_calls:
                        args = dict(fc.args or {})
                        res = await _execute_tool(ws, fc.name, args, user, session_id)
                        f_resps.append(types.FunctionResponse(name=fc.name, response={"result": res}, id=fc.id))
                    await session.send_tool_response(function_responses=f_resps)

                sc = getattr(response, "server_content", None)
                if sc is not None:
                    # 1. Raw 24 kHz PCM neural voice audio -> instant binary stream to browser
                    mt = getattr(sc, "model_turn", None)
                    if mt is not None and mt.parts:
                        for part in mt.parts:
                            inl = getattr(part, "inline_data", None)
                            if inl is not None and inl.data:
                                if not state.get("speaking"):
                                    state["speaking"] = True
                                    await _send(ws, {"type": "voice_state", "state": "speaking"})
                                turn_output = True
                                await ws.send_bytes(inl.data)

                    # 2. Assistant live output captions
                    ot = getattr(sc, "output_transcription", None)
                    if ot is not None and getattr(ot, "text", None):
                        turn_output = True
                        caption_chunks.append(ot.text)
                        await _send(ws, {"type": "caption_delta", "text": ot.text})

                    # 3. User live input transcription + instant real-time language auto-switch
                    it = getattr(sc, "input_transcription", None)
                    if it is not None and getattr(it, "text", None):
                        heard_chunks.append(it.text)
                        await _send(ws, {"type": "input_transcript", "text": it.text})
                        live_heard = "".join(heard_chunks).strip()
                        if len(live_heard) >= 4:
                            instant_lang = detect_language(live_heard, default_lang=state.get("preferred_language", "English"))
                            if instant_lang != state.get("last_emitted_lang"):
                                state["last_emitted_lang"] = instant_lang
                                await _send(ws, {"type": "language_update", "language": instant_lang})

                    # 4. Barge-in interruption
                    if getattr(sc, "interrupted", False):
                        state["speaking"] = False
                        await _send(ws, {"type": "interrupted"})
                        await _send(ws, {"type": "voice_state", "state": "listening"})

                    # 5. Turn complete
                    if getattr(sc, "turn_complete", False):
                        if not turn_output and tool_since_output:
                            tool_since_output = False
                            continue
                        user_text = "".join(heard_chunks).strip()
                        agent_text = "".join(caption_chunks).strip()
                        detected_lang = detect_language(user_text or agent_text, default_lang="English")

                        if user_text:
                            append_chat_message(
                                session_id,
                                user["user_id"],
                                "user",
                                user_text,
                                language=detected_lang,
                                intent="live_voice",
                                metadata={"channel": "gemini_live_audio", "video_enabled": state.get("video_enabled", False)},
                            )
                        if agent_text:
                            # Zero-miss visual enrichment: automatically attach Blueprint + 3D + Internal HSE Training Video
                            # whenever the live voice turn involves fire, extinguisher, spill, jackhammer, cap lamp/PPE, or LOTO!
                            combo_txt = f"{user_text} {agent_text}"
                            auto_bundle = polished_tools_3d.build_visual_bundle_for_topic(combo_txt)
                            msg_meta: dict[str, Any] = {
                                "channel": "gemini_live_audio",
                                "model": LIVE_MODEL,
                                "show_visual_actions": bool(auto_bundle and auto_bundle.get("blueprint")),
                            }
                            if auto_bundle:
                                if auto_bundle.get("blueprint"):
                                    msg_meta["blueprint_preview"] = auto_bundle["blueprint"]
                                if auto_bundle.get("training_video"):
                                    msg_meta["training_video"] = auto_bundle["training_video"]
                                if auto_bundle.get("visual_context"):
                                    msg_meta["visual_context"] = auto_bundle["visual_context"]
                                await _send(ws, {"type": "visual_bundle", "bundle": auto_bundle})
                            append_chat_message(
                                session_id,
                                user["user_id"],
                                "assistant",
                                agent_text,
                                language=detected_lang,
                                intent="live_voice",
                                metadata=msg_meta,
                            )

                        state["speaking"] = False
                        await _send(
                            ws,
                            {
                                "type": "turn_complete",
                                "user_text": user_text,
                                "agent_text": agent_text,
                                "language": detected_lang,
                            },
                        )
                        await _send(ws, {"type": "voice_state", "state": "listening"})
                        heard_chunks.clear()
                        caption_chunks.clear()
                        turn_output = False
                        tool_since_output = False

            if not got_any:
                return "server_closed"

    t_in = asyncio.create_task(client_to_gemini())
    t_out = asyncio.create_task(gemini_to_client())
    done, pending = await asyncio.wait({t_in, t_out}, return_when=asyncio.FIRST_COMPLETED)
    for p in pending:
        p.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await p
    for d in done:
        exc = d.exception()
        if exc is not None:
            raise exc
        return d.result()
    return "server_closed"
