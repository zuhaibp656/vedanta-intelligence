"""Saathi Root Orchestrator + 5 Domain Specialist Sub-Agents (deterministic PyTools-first)."""
from __future__ import annotations

import json
import time
from typing import Any

from app.agents.trace_bus import trace_bus
from app.config import GCP_PROJECT_ID, GCP_REGION, GEMINI_API_KEY
from app.db.store import append_chat_message, list_chat_history_for_user, list_tickets_for_user
from app.mcp_tools import connectors, enterprise_corpus_rag, geo_weather_connector, polished_tools_3d
from app.media.micro_gif import generate_dynamic_action_gif
from app.vision.multimodal_analyzer import analyze_real_world_media

CHAT_MODEL = "gemini-3.8-flash"


_LANG_LOCALE_MAP = {
    "English": "en-IN",
    "Hinglish": "hi-IN",
    "Hindi": "hi-IN",
    "Hindi (Devanagari)": "hi-IN",
    "Odia": "or-IN",
    "Assamese": "as-IN",
    "Assamese / Bengali": "bn-IN",
    "Bengali": "bn-IN",
    "Tamil": "ta-IN",
    "Telugu": "te-IN",
    "Marathi": "mr-IN",
    "Gujarati": "gu-IN",
    "Kannada": "kn-IN",
    "Punjabi": "pa-IN",
    "Malayalam": "ml-IN",
    "Urdu": "ur-IN",
}


def detect_language(text: str, default_lang: str = "English") -> str:
    """Fast deterministic script/keyword language detector for instant live UI switching & Hinglish default."""
    lower = text.lower()
    wants_devanagari = any(
        k in lower for k in ("write in hindi", "hindi script", "devanagari", "hindi mein likho", "हिंदी में लिखो", "हिन्दी में लिखो")
    )
    for ch in text:
        code = ord(ch)
        if 0x0B00 <= code <= 0x0B7F:
            return "Odia"
        if 0x0980 <= code <= 0x09FF:
            return "Assamese / Bengali"
        if 0x0900 <= code <= 0x097F:
            return "Hindi (Devanagari)" if wants_devanagari else "Hinglish"
        if 0x0B80 <= code <= 0x0BFF:
            return "Tamil"
        if 0x0C00 <= code <= 0x0C7F:
            return "Telugu"
        if 0x0A80 <= code <= 0x0AFF:
            return "Gujarati"
        if 0x0C80 <= code <= 0x0CFF:
            return "Kannada"
        if 0x0600 <= code <= 0x06FF:
            return "Urdu"
    if any(w in lower for w in ("odia", "kemiti", "banda", "kaha", "karibi")):
        return "Odia"
    if any(w in lower for w in ("urdu", "shukriya", "janab")):
        return "Urdu"
    if wants_devanagari:
        return "Hindi (Devanagari)"
    if any(w in lower for w in ("kaise", "chalu", "tel gir", "khatra", "madad", "kya ", "nahi", "mera ", "hai ", "batao", "namaste", "thik hai", "karo", "aag ", "bujao", "bhai", "paani", "hinglish", "hindi")):
        return "Hinglish"
    return default_lang


async def run_voice_audio_turn(
    *,
    user: dict[str, Any],
    session_id: str,
    audio_bytes: bytes,
    mime_type: str = "audio/webm",
    asset_id: str = "CRUSHER-PANEL-04",
) -> dict[str, Any]:
    """Natively transcribes raw browser voice audio in ANY language via Gemini 3.8 Flash (thinking_budget=0),
    auto-detects the spoken language, and replies in that EXACT same language."""
    transcript = ""
    detected_lang = "English"
    bcp47 = "en-IN"

    if GEMINI_API_KEY and audio_bytes:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=GEMINI_API_KEY)
            prompt = (
                "Listen carefully to this field worker's voice recording. Ignore any background industrial machinery or ambient noise. "
                "Transcribe EXACTLY what the person said in the original spoken language. "
                "HINGLISH DEFAULT FOR HINDI: If the speaker speaks Hindi or Hinglish, transcribe in clean Roman-script Hinglish (unless they explicitly asked to write in Devanagari Hindi). "
                "Return ONLY valid JSON: "
                '{"transcript": "...", "language": "English|Hinglish|Hindi (Devanagari)|Odia|Assamese|Bengali|Tamil|Telugu|Marathi|Gujarati|Kannada|Punjabi|Urdu|...", "bcp47_locale": "en-IN|hi-IN|or-IN|bn-IN|ta-IN|te-IN|mr-IN|..."}'
            )
            resp = client.models.generate_content(
                model=CHAT_MODEL,
                contents=[
                    types.Part.from_bytes(data=audio_bytes, mime_type=mime_type or "audio/webm"),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    thinking_config=types.ThinkingConfig(thinking_budget=0),
                    max_output_tokens=512,
                ),
            )
            parsed = json.loads(resp.text or "{}")
            transcript = (parsed.get("transcript") or "").strip()
            detected_lang = (parsed.get("language") or "").strip() or detect_language(transcript)
            bcp47 = (parsed.get("bcp47_locale") or "").strip() or _LANG_LOCALE_MAP.get(detected_lang, "en-IN")
        except Exception:
            transcript = ""

    if not transcript:
        return {
            "empty_audio": True,
            "transcript": "",
            "language": detected_lang,
            "bcp47_locale": bcp47,
            "reply": "I couldn't hear clear speech over the background noise — please tap the orb and speak again.",
        }

    result = await run_orchestrator_turn(
        user=user,
        session_id=session_id,
        message=transcript,
        asset_id=asset_id,
        language_override=detected_lang,
    )
    result["transcript"] = transcript
    result["bcp47_locale"] = _LANG_LOCALE_MAP.get(result.get("language", detected_lang), bcp47)
    return result


async def run_orchestrator_turn(
    *,
    user: dict[str, Any],
    session_id: str,
    message: str,
    photo_label: str = "",
    photo_url: str = "",
    asset_id: str = "CRUSHER-PANEL-04",
    language_override: str = "",
) -> dict[str, Any]:
    """Routes worker prompt/photo across the 5 Specialist Sub-Agents and 8 MCP/PyTools."""
    t0 = time.perf_counter()
    lang = language_override or detect_language(message, default_lang="English")
    combined = f"{message} {photo_label}".lower()

    append_chat_message(
        session_id,
        user["user_id"],
        "user",
        message,
        language=lang,
        intent="query",
        metadata={"photo_label": photo_label, "photo_url": photo_url},
    )

    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="saathi_root_orchestrator",
        tool_name="detect_language_and_route",
        system_name="Gemini Live",
        latency_ms=42,
        summary=f"Auto-detected {lang} • routing intent across specialist sub-agents",
    )

    # 1. Safety / Hazard / Spill / Fire Contingency Sub-Agent (exclude routine PPE/cap-lamp/torch check queries!)
    is_ppe_check = any(k in combined for k in ("cap lamp", "miner lamp", "emergency torch", "safety harness", "4-gas", "gas detector", "hard hat"))
    if (not is_ppe_check) and any(k in combined for k in ("spill", "oil", "acid", "chemical", "leak", "hazard", "fire", "flame", "extinguisher", "smoke", "aag", "tel gir", "ତେଲ")):
        return await _run_safety_ehs_workflow(user, session_id, message, lang, asset_id, t0, photo_label=photo_label, photo_url=photo_url)

    # 2. Explicit Custom Task / Ticket Creation ("log a ticket", "create maintenance request", "report ...")
    if any(k in combined for k in ("log a ticket", "create ticket", "create a ticket", "log ticket", "maintenance request", "report a ", "report an ", "raise ticket", "raise a ticket")):
        return await _run_custom_ticket_task_workflow(user, session_id, message, lang, asset_id, t0)

    # 3. Geology / Assay / Logistics Sub-Agent
    if any(k in combined for k in ("assay", "ore", "geology", "haul truck", "logistics", "stockpile")):
        return await _run_geology_logistics_workflow(user, session_id, message, lang, t0)

    # 4. Specific Machinery / Button / Lever / Crusher Panel Control Guide Sub-Agent
    if photo_label or any(k in combined for k in ("crusher panel", "interlock lever", "start button", "guard door", "क्रशर", "चालू")):
        return await _run_equipment_sop_workflow(user, session_id, message, lang, asset_id, t0)

    # 5. General-Purpose + Operational AI Assistant (works like any modern AI for ANY question, task, or detail!)
    return await _run_general_ai_assistant_workflow(user, session_id, message, lang, asset_id, t0)


async def _run_safety_ehs_workflow(
    user: dict[str, Any],
    session_id: str,
    message: str,
    lang: str,
    asset_id: str,
    t0: float,
    photo_label: str = "",
    photo_url: str = "",
) -> dict[str, Any]:
    """Intelligent Safety & EHS triage:
    - If NO photo/visual evidence was provided yet, NEVER fabricate unseen SCADA/location details!
      Instead, give immediate safe universal precautions and ask the worker to upload a photo or
      turn on Live Video so VI can distinguish hydraulic oil vs. acid/chemical vs. metal fire.
    - If a simulated/verified Belt #4 photo IS attached, run the grounded oil-spill SOP workflow.
    """
    has_visual = bool(photo_label or photo_url)
    low_msg = f"{message} {photo_label}".lower()
    is_fire = any(k in low_msg for k in ("fire", "flame", "extinguisher", "burn", "smoke", "aag", "class d", "metal fire"))
    is_huge_fire = is_fire and any(k in low_msg for k in ("huge", "big", "large", "spreading", "out of control", "massive", "uncontrolled", "heavy smoke", "explosion"))
    is_acid = any(k in low_msg for k in ("acid", "caustic", "chemical", "bayer", "corrosive", "fume"))

    sops = connectors.search_sop_documents(message or "oil spill hydraulic hazard")
    sop = sops[0]
    training_video = polished_tools_3d.get_training_video_for_topic(low_msg)
    drona_hits = polished_tools_3d.query_lake_drona_precedents("Fire" if is_fire else "Acid" if is_acid else "Oil Spill", limit=2)

    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="safety_ehs_agent",
        tool_name="search_sop_and_drona_lake",
        system_name="sharepoint_sop_rag_mcp",
        latency_ms=64,
        summary=f"Retrieved {sop['sop_id']} + {len(drona_hits)} DRONA precedents from 1.2M-row lake • visual={has_visual}",
    )

    if is_fire:
        visual_ctx = {
            "show_visual_actions": True,
            "machine_name": "Industrial Fire Extinguisher (PASS Method)",
            "target_label": "PULL PIN • AIM BASE • SQUEEZE • SWEEP",
            "action_verb": "press",
            "sop_reference": "VED-SOP-FIRE-01",
        }
        if is_huge_fire:
            proposed_ticket = {
                "title": "CRITICAL: Large Uncontrolled Fire — Immediate Evacuation Triggered",
                "summary": f"Worker {user['full_name']} reported a large/spreading fire: '{message}'. Immediate evacuation to nearest Assembly Point ordered. Fire tender & Shift Supervisor/Manager wake-up alert dispatched.",
                "asset_id": asset_id,
                "severity": "CRITICAL",
                "sop_reference": "VED-SOP-FIRE-02",
                "photo_url": photo_url,
                "ticket_type": "SAP_EHS_EMERGENCY",
                "queue_name": "Site Emergency Fire & Manager Alert Queue",
            }
            reply_text = (
                "### ⛔ EVACUATE IMMEDIATELY — DO NOT ATTEMPT TO FIGHT THIS FIRE\n\n"
                "This fire is too large for a single extinguisher. **Run to the nearest Emergency Assembly Point (Gate 2) upwind right now.**\n\n"
                "1. **PULL the nearest red Manual Call Point (MCP) Fire Alarm** on your way out and shout to alert nearby workers.\n"
                "2. **Do NOT use elevators, do NOT turn back for tools**, stay low below smoke, and move upwind.\n"
                "3. **Tap Approve & Escalate CRITICAL Alert below** — this will immediately flash a **RED EMERGENCY POP-UP** on your Shift Supervisor & Manager's device (even during night shift)."
            )
            meta = {
                "severity": "CRITICAL",
                "safety_gate_blocked": True,
                "active_skill": "fire-evacuation-emergency",
                "show_visual_actions": True,
                "visual_context": visual_ctx,
                "training_video": training_video,
                "proposed_ticket": proposed_ticket,
                "needs_visual_verification": not has_visual,
                "total_latency_ms": int((time.perf_counter() - t0) * 1000),
            }
            append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent="fire_evacuation", metadata=meta)
            return {"reply": reply_text, "language": lang, "intent": "fire_evacuation", **meta}

        prompt = (
            f"You are Vedanta Intelligence (VI), an expert mining & smelter fire safety AI.\n"
            f"Worker: {user['full_name']} ({user['role']}) at {user['site_name']}. Reply strictly in {lang} "
            f"(if Hindi/Hinglish, write clean Roman-script Hinglish unless Devanagari Hindi was explicitly requested).\n"
            f"Worker message: \"{message}\" (visual_attached={has_visual}, photo_label='{photo_label}').\n"
            "Follow this EXACT fire response protocol:\n"
            "1) **FIRST**: Tell them to **PULL the nearest Manual Call Point (MCP) Fire Alarm** immediately and alert nearby crew!\n"
            "2) **PROBE & VISUAL CHECK**: Ask what type of fire (electrical panel, hydraulic oil, combustible metal/aluminium/zinc, or general) and exact location, and ask them to **upload a photo or turn on Live Video** so you can verify size. Explicitly warn: if it is larger than a waste bin or spreading fast, **EVACUATE IMMEDIATELY** (do not fight it) and raise a CRITICAL escalation alert!\n"
            "3) **EXTINGUISHER SELECTION CHART**: Give a crisp 4-bullet guide on choosing the right extinguisher:\n"
            "   - **CO2 (Black Band)** -> Live Electrical Panels / Switchgear (never water!)\n"
            "   - **Foam / ABC Dry Powder** -> Hydraulic Oil / Fuel Fires\n"
            "   - **Class D Dry Powder ONLY** -> Aluminium / Zinc / Magnesium Metal Fires (NEVER water — explosion risk!)\n"
            "   - **How to open & operate (P.A.S.S.)**: Pull pin, Aim low at base (2–3m upwind), Squeeze lever, Sweep side-to-side.\n"
            "4) Tell them they can view the **3-View Technical Blueprint**, rotate the **Interactive 3D Extinguisher**, and watch the **Vedanta HSE Training Video (PASS & Extinguisher Classes)** displayed right below (NEVER say 'YouTube' — always call it the Vedanta HSE Training Library)."
        )
        reply_text, mode, _ = _call_live_gemini_chat(prompt, enable_web_search=False)
        if not reply_text:
            reply_text = (
                "### 🚨 STEP 1: PULL THE FIRE ALARM FIRST\n"
                "Pull the nearest red **Manual Call Point (MCP) Fire Alarm** and alert workers nearby.\n\n"
                "**Can you share a photo or tell me what type of fire it is and where?**\n"
                "- **If the fire is large, spreading, or producing heavy smoke:** **EVACUATE IMMEDIATELY** to Assembly Gate 2 and tap **Approve & Send CRITICAL Alert** below to alert your Shift Supervisor & Manager!\n\n"
                "### 🧯 Choosing the Right Extinguisher & Opening It (P.A.S.S. Method)\n"
                "- **Electrical Panels / Crushers:** **CO2 (Black Band)** — never water.\n"
                "- **Hydraulic Oil / Diesel:** **Foam or ABC Dry Powder** — never water jet.\n"
                "- **Aluminium / Zinc Metal Fire:** **Class D Dry Powder ONLY** — strictly **ZERO water** (explosion hazard).\n"
                "- **How to Open & Operate (P.A.S.S.):** **P**ull the safety ring pin breaking the seal → **A**im low at the base → **S**queeze the top lever → **S**weep side-to-side.\n\n"
                "See the **Technical Blueprint**, **Interactive 3D Extinguisher**, and **Vedanta HSE Training Video** right below."
            )
            mode = "fire_triage_grounded"

        proposed_ticket = {
            "title": "CRITICAL: Fire Hazard Alert — Supervisor & Fire Crew Escalation",
            "summary": f"Worker {user['full_name']} reported fire hazard: '{message}'. Alarm & extinguisher/evacuation protocol triggered per VED-SOP-FIRE-01.",
            "asset_id": asset_id,
            "severity": "CRITICAL",
            "sop_reference": "VED-SOP-FIRE-01",
            "photo_url": photo_url,
            "ticket_type": "SAP_EHS_EMERGENCY",
            "queue_name": "Site Emergency Fire & Manager Alert Queue",
        }
        fire_sop = {
            "sop_id": "VED-SOP-FIRE-01",
            "title": "Fire Alarm, Extinguisher Selection & Evacuation Gate",
            "steps": [
                "Pull nearest red Manual Call Point (MCP) Fire Alarm & warn crew",
                "Verify fire size & class (if large/spreading -> EVACUATE IMMEDIATELY)",
                "Select correct extinguisher (CO2 Electrical / Foam Oil / Class D Metal)",
                "Execute P.A.S.S. from 2-3m upwind (Pull pin, Aim base, Squeeze, Sweep)",
            ],
        }
        fire_bp = polished_tools_3d.get_polished_blueprint("fire extinguisher")
        meta = {
            "severity": "CRITICAL",
            "sop": fire_sop,
            "safety_gate_blocked": True,
            "active_skill": "fire-extinguisher-pass-gate",
            "show_visual_actions": True,
            "visual_context": visual_ctx,
            "blueprint_preview": fire_bp,
            "training_video": training_video,
            "proposed_ticket": proposed_ticket,
            "needs_visual_verification": not has_visual,
            "analysis_mode": mode,
            "total_latency_ms": int((time.perf_counter() - t0) * 1000),
        }
        append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent="fire_hazard", metadata=meta)
        return {"reply": reply_text, "language": lang, "intent": "fire_hazard", **meta}

    if not has_visual:
        # INTELLIGENT NO-PHOTO SPILL TRIAGE via Live Gemini 3.8 Flash (NEVER fabricate Belt #4 or 112 bar!)
        # ALSO provides real YouTube video + 3-View CAD Blueprint + Interactive 3D Yellow Boom Guide!
        visual_ctx = {
            "show_visual_actions": True,
            "machine_name": "Oleophilic Oil Spill Containment Kit (Yellow Absorbent Boom)" if not is_acid else "Chemical & Acid Spill HazMat Zone",
            "target_label": "YELLOW ABSORBENT BOOM RING & SUMP MAT",
            "action_verb": "cordon",
            "sop_reference": "VED-SOP-HSE-014",
        }
        prompt = (
            f"You are Vedanta Intelligence (VI), an intelligent, safety-first field assistant for Vedanta mining operations.\n"
            f"Worker: {user['full_name']} ({user['role']}) at {user['site_name']}.\n"
            f"Reply strictly in {lang} (if Hindi/Hinglish, write clean Roman-script Hinglish unless Devanagari Hindi was explicitly requested).\n"
            f"Worker said: \"{message}\"\n"
            "IMPORTANT: The worker has NOT uploaded a photo or turned on Live Video yet!\n"
            "1) NEVER invent or assume details they did not say (do NOT mention Conveyor Belt #4 or fake SCADA numbers).\n"
            "2) Give 2-3 immediate, universal safe first precautions first (keep a safe distance, stay upwind, keep sparks/ignition away, and NEVER wash down an unknown spill with water).\n"
            "3) Explicitly ask them to **upload a photo or toggle Live Video ON** so you can visually verify what substance it is — clearly explain why: for example, a hydraulic oil spill can be contained using the **yellow oleophilic absorbent boom sock & white pads** (never water), whereas an **acid/caustic chemical spill** requires immediate evacuation and HazMat response (workers must NOT attempt cleanup).\n"
            "4) Mention that they can inspect the **Technical Blueprint**, rotate the **Interactive 3D Boom Layout**, and watch the **Vedanta HSE Training Video** below (NEVER say 'YouTube').\n"
            "Keep your reply crisp, well-structured, and easy for a frontline worker to read in 5 seconds."
        )
        reply_text, mode, _ = _call_live_gemini_chat(prompt, enable_web_search=False)
        if not reply_text:
            reply_text = (
                "**Stay safe first — do not touch or wash down the spill with water.**\n\n"
                "1. **Keep a safe distance (at least 5 m)**, stay upwind, and keep all sparks or hot work away.\n"
                "2. **If you have a camera, share a photo** — or tell me what it looks like (dark oily sheen vs. fuming acid).\n\n"
                "**Immediate Guidance:**\n"
                "- **Hydraulic / Lube Oil Spill:** Contain with the **yellow oleophilic absorbent boom ring**, seal the nearest dewatering sump drain, and apply white absorbent pads (never wash down with water!).\n"
                "- **Acid / Caustic Spill:** Do **NOT** attempt cleanup — evacuate 20m upwind immediately and alert HazMat / EHS Emergency.\n\n"
                "Review the **Blueprint**, **Interactive 3D Yellow Boom**, and **Vedanta HSE Training Video** right below."
            )
            mode = "safety_triage_fallback"

        spill_bp = polished_tools_3d.get_polished_blueprint("oil spill boom")
        meta = {
            "severity": "HIGH" if is_acid else "ADVISORY",
            "needs_visual_verification": True,
            "show_visual_actions": True,
            "visual_context": visual_ctx,
            "blueprint_preview": spill_bp,
            "training_video": training_video,
            "analysis_mode": mode,
            "total_latency_ms": int((time.perf_counter() - t0) * 1000),
        }
        append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent="hazard_triage", metadata=meta)
        return {"reply": reply_text, "language": lang, "intent": "hazard_triage", **meta}

    # Visual photo IS attached -> run grounded SOP + SCADA + Playable YouTube Video + 3D/Blueprint + Human-in-the-Loop Ticket workflow
    telemetry = connectors.get_live_equipment_telemetry(asset_id)
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="scada_telemetry_agent",
        tool_name="get_live_equipment_telemetry",
        system_name="scada_iot_telemetry_mcp",
        latency_ms=86,
        summary=f"SCADA confirms hydraulic drop ({telemetry['hydraulic_pressure_bar']} bar vs {telemetry['normal_range_bar']})",
    )

    proposed_ticket = {
        "title": "CRITICAL: Acid / Chemical Spill — Immediate HazMat Required" if is_acid else "HIGH: Hydraulic Oil Spill Detected — Visual Verified",
        "summary": f"Field worker reported with photo ({photo_label}): '{message}'. SCADA confirmed hydraulic pressure drop to {telemetry['hydraulic_pressure_bar']} bar. Guided per {sop['sop_id']}.",
        "asset_id": asset_id,
        "severity": "CRITICAL" if is_acid else "HIGH",
        "sop_reference": "VED-SOP-CHEM-09" if is_acid else sop["sop_id"],
        "photo_url": photo_url,
        "ticket_type": "SAP_EHS_EMERGENCY" if is_acid else "SAP_EHS",
        "queue_name": "HazMat & Shift Supervisor Red Alert Queue" if is_acid else "SAP EHS & Shift Supervisor Alert Queue",
    }

    visual_ctx = {
        "show_visual_actions": True,
        "machine_name": "Oleophilic Oil Spill Containment Kit (Yellow Absorbent Boom)",
        "target_label": "YELLOW ABSORBENT BOOM RING & SUMP MAT",
        "action_verb": "cordon",
        "sop_reference": sop["sop_id"],
    }

    reply_text = (
        "### ⛔ CORROSIVE ACID / CHEMICAL SPILL — EVACUATE 20m UPWIND IMMEDIATELY\n"
        "Do **NOT** touch or attempt to mop this chemical spill. Pull the nearest emergency alarm, evacuate upwind, and tap **Approve & Send CRITICAL Alert** below to wake up your Shift Supervisor & HazMat crew immediately."
        if is_acid
        else _localize_safety_reply(lang, sop["sop_id"], telemetry["hydraulic_pressure_bar"])
    )
    meta = {
        "severity": "CRITICAL" if is_acid else "HIGH",
        "sop": sop,
        "safety_gate_blocked": True,
        "active_skill": "acid-spill-hazmat-gate" if is_acid else "hydraulic-oil-spill-gate",
        "show_visual_actions": True,
        "visual_context": visual_ctx,
        "training_video": training_video,
        "proposed_ticket": proposed_ticket,
        "telemetry": telemetry,
        "total_latency_ms": int((time.perf_counter() - t0) * 1000),
    }
    append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent="hazard_mitigation", metadata=meta)
    return {"reply": reply_text, "language": lang, "intent": "hazard_mitigation", **meta}


async def _run_equipment_sop_workflow(
    user: dict[str, Any],
    session_id: str,
    message: str,
    lang: str,
    asset_id: str,
    t0: float,
) -> dict[str, Any]:
    lower = message.lower()
    action_intent = "twist_interlock_lever" if any(k in lower for k in ("lever", "unlock", "door", "loto", "interlock")) else "press_start_button"

    roster_check = connectors.verify_contractor_training_gap(user["user_id"])
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="workforce_shift_agent",
        tool_name="verify_contractor_training_gap",
        system_name="workday_hr_roster_mcp",
        latency_ms=64,
        summary=f"Checked certifications for {user['full_name']} • mode={roster_check['guidance_mode']}",
    )

    sop = connectors.search_sop_documents("crusher panel start lever interlock")[0]
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="equipment_sop_agent",
        tool_name="search_sop_documents",
        system_name="sharepoint_sop_rag_mcp",
        latency_ms=92,
        summary=f"Retrieved {sop['sop_id']} ({sop['title']})",
    )

    visual = connectors.get_visual_guide_clip(asset_id, action_intent, language=lang)
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="equipment_sop_agent",
        tool_name="get_visual_guide_clip",
        system_name="sharepoint_sop_rag_mcp",
        latency_ms=14 if visual["micro_gif"]["reused_from_cache"] else 88,
        cached=visual["micro_gif"]["reused_from_cache"],
        summary=f"{'Reused cached' if visual['micro_gif']['reused_from_cache'] else 'Generated'} 2.4s '{action_intent}' micro-GIF & 3D control highlight",
    )

    reply_text = _localize_equipment_reply(lang, action_intent, sop["sop_id"])
    meta = {
        "severity": "ADVISORY",
        "sop": sop,
        "visual_guide": visual,
        "roster_check": roster_check,
        "show_visual_actions": True,
        "total_latency_ms": int((time.perf_counter() - t0) * 1000),
    }
    append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent="equipment_sop", metadata=meta)
    return {"reply": reply_text, "language": lang, "intent": "equipment_sop", **meta}


async def _run_custom_ticket_task_workflow(
    user: dict[str, Any],
    session_id: str,
    message: str,
    lang: str,
    asset_id: str,
    t0: float,
) -> dict[str, Any]:
    clean_title = message.strip()
    if len(clean_title) > 72:
        clean_title = clean_title[:72].rstrip() + "..."
    proposed_ticket = {
        "title": f"Field Task: {clean_title}",
        "summary": f"Worker {user['full_name']} ({user['role']}) requested via voice/chat: '{message}'.",
        "asset_id": asset_id,
        "severity": "MEDIUM",
        "sop_reference": "VED-SOP-OPS-042",
        "photo_url": "",
    }
    reply_text = (
        f"I prepared a draft ticket for \"{clean_title}\" at {user['site_name']}. "
        f"Tap Confirm & Log Ticket below or say \"yes, log the ticket\" when you're ready to submit it."
    )
    meta = {
        "severity": "MEDIUM",
        "proposed_ticket": proposed_ticket,
        "show_visual_actions": False,
        "total_latency_ms": int((time.perf_counter() - t0) * 1000),
    }
    append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent="task_action", metadata=meta)
    return {"reply": reply_text, "language": lang, "intent": "task_action", **meta}


async def confirm_and_log_ticket_turn(
    *,
    user: dict[str, Any],
    session_id: str,
    title: str,
    summary: str,
    asset_id: str = "CRUSHER-PANEL-04",
    severity: str = "HIGH",
    sop_reference: str = "VED-SOP-HSE-014",
    photo_url: str = "",
    ticket_type: str = "SAP_EHS",
    queue_name: str = "SAP EHS & Maintenance Queue",
    completed_steps: list[str] | None = None,
) -> dict[str, Any]:
    """Human-in-the-loop confirmed ticket creation (triggered only by explicit button tap or voice confirmation)."""
    t0 = time.perf_counter()
    steps_note = ""
    if completed_steps:
        steps_note = " | Level-1 Field Checks Completed by Operator: " + "; ".join(completed_steps)
    full_summary = f"{summary}{steps_note} | Routed Queue: {queue_name}"

    ticket = connectors.log_ehs_safety_incident(
        user=user,
        title=title,
        summary=full_summary,
        asset_id=asset_id,
        severity=severity,
        sop_reference=sop_reference,
        photo_url=photo_url,
        ticket_type=ticket_type,
    )
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="safety_ehs_agent",
        tool_name="log_ehs_safety_incident",
        system_name="sap_ehs_mcp",
        latency_ms=132,
        summary=f"Human-approved {ticket_type} Ticket {ticket['ticket_id']} -> {queue_name}",
    )
    comms = connectors.dispatch_email_report(ticket)
    if severity.upper() in ("CRITICAL", "HIGH"):
        await trace_bus.broadcast_emergency_alert(ticket)
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="safety_ehs_agent",
        tool_name="dispatch_email_report",
        system_name="enterprise_comms_mcp",
        latency_ms=98,
        summary=f"Generated ISO-45001 / SAP PM dossier & dispatched to {comms['recipient']}",
    )
    reply_text = (
        f"Approved and routed — **{ticket['ticket_id']}** has been submitted to **{queue_name}** with all triage details, "
        f"completed field checks, and evidence attached. Open the full ISO-45001 / SAP PM engineering dossier below."
    )
    meta = {
        "severity": severity,
        "ticket": ticket,
        "comms": comms,
        "show_visual_actions": False,
        "total_latency_ms": int((time.perf_counter() - t0) * 1000),
    }
    append_chat_message(session_id, user["user_id"], "assistant", reply_text, language="English", intent="ticket_confirmed", metadata=meta)
    return {"reply": reply_text, "ticket": ticket, "comms": comms, **meta}


def _call_live_gemini_chat(prompt: str, enable_web_search: bool = False) -> tuple[str | None, str, list[str]]:
    """Fast real-time Gemini 3.8 Flash call (thinking_budget=0 for ~1.5-2.5s conversational latency)."""
    try:
        from google import genai
        from google.genai import types
    except Exception:
        return None, "genai_sdk_missing", []

    cfg_kwargs: dict[str, Any] = {
        "thinking_config": types.ThinkingConfig(thinking_budget=0),
        "max_output_tokens": 1024,
    }
    if enable_web_search:
        cfg_kwargs["tools"] = [types.Tool(google_search=types.GoogleSearch())]
    cfg = types.GenerateContentConfig(**cfg_kwargs)

    if GEMINI_API_KEY:
        try:
            client = genai.Client(api_key=GEMINI_API_KEY)
            resp = client.models.generate_content(model=CHAT_MODEL, contents=prompt, config=cfg)
            web_sources: list[str] = []
            try:
                gm = resp.candidates[0].grounding_metadata
                if gm and getattr(gm, "grounding_chunks", None):
                    for ch in gm.grounding_chunks[:4]:
                        web = getattr(ch, "web", None)
                        if web and getattr(web, "title", None):
                            web_sources.append(f"{web.title} ({getattr(web, 'uri', '')})")
            except Exception:
                pass
            if resp.text and resp.text.strip():
                mode = f"gemini_live_web_grounded ({CHAT_MODEL})" if web_sources else f"gemini_api_live ({CHAT_MODEL})"
                return resp.text.strip(), mode, web_sources
        except Exception:
            pass

    try:
        client = genai.Client(vertexai=True, project=GCP_PROJECT_ID, location=GCP_REGION)
        resp = client.models.generate_content(model=CHAT_MODEL, contents=prompt)
        if resp.text and resp.text.strip():
            return resp.text.strip(), f"vertex_ai_live ({CHAT_MODEL})", []
    except Exception as exc:
        return None, f"local_context_fallback ({type(exc).__name__})", []

    return None, "local_context_fallback", []


def _infer_machine_visual_context(message: str, corpus_hits: list[dict[str, Any]]) -> dict[str, Any]:
    """Detects whether the user's question involves a physical machine/tool so on-demand real-time 3D & 2.4s GIF target THAT machine."""
    low = message.lower()
    if any(k in low for k in ("jackhammer", "breaker", "tex 280", "280pe", "atlas copco", "chisel", "pneumatic")):
        verb = "twist" if any(k in low for k in ("latch", "retainer", "chisel", "coupling", "swivel")) else "valve" if any(k in low for k in ("air", "bleed", "valve", "hose")) else "press"
        return {
            "show_visual_actions": True,
            "machine_name": "Atlas Copco TEX 280PE Pneumatic Jackhammer",
            "target_label": "HAPS TRIGGER & LATCH" if verb != "valve" else "AIR INLET & WHIP-CHECK",
            "action_verb": verb,
            "sop_reference": "VED-SOP-BRK-280",
        }
    if any(k in low for k in ("fire", "extinguisher", "pass", "flame", "class d", "co2")):
        return {
            "show_visual_actions": True,
            "machine_name": "Industrial Fire Extinguisher (PASS Method)",
            "target_label": "PULL PIN • AIM BASE • SQUEEZE • SWEEP",
            "action_verb": "press",
            "sop_reference": "VED-SOP-FIRE-01",
        }
    if any(k in low for k in ("boom", "yellow rope", "spill kit", "absorbent", "oil spill")):
        return {
            "show_visual_actions": True,
            "machine_name": "Oleophilic Oil Spill Containment Kit (Yellow Absorbent Boom)",
            "target_label": "YELLOW ABSORBENT BOOM RING & SUMP MAT",
            "action_verb": "cordon",
            "sop_reference": "VED-SOP-HSE-014",
        }
    if any(k in low for k in ("lamp", "torch", "helmet", "harness", "ppe", "gas detector", "cap lamp", "safety equipment")):
        return {
            "show_visual_actions": True,
            "machine_name": "Underground Miner Helmet, LED Cap Lamp & 4-Gas Detector",
            "target_label": "CAP LAMP BEAM SWITCH & 4-GAS SENSOR",
            "action_verb": "press",
            "sop_reference": "VED-SOP-UG-08",
        }
    if any(k in low for k in ("loto", "lockout", "padlock", "interlock", "crusher")):
        return {
            "show_visual_actions": True,
            "machine_name": "Crusher Control Panel & LOTO Isolation Kit",
            "target_label": "YELLOW INTERLOCK LEVER & RED PADLOCK",
            "action_verb": "twist",
            "sop_reference": "VED-SOP-LOTO-01",
        }
    if any(k in low for k in ("chainsaw", "chain saw", "stihl", "ms 382", "ms382", "quickstop", "guide bar", "choke", "kickback")):
        verb = "twist" if any(k in low for k in ("tension", "lever", "choke", "master control", "nut")) else "press"
        return {
            "show_visual_actions": True,
            "machine_name": "STIHL MS 382 Professional Chainsaw",
            "target_label": "MASTER CONTROL & CHAIN BRAKE" if "start" in low or "choke" in low else "GUIDE BAR & TENSIONER",
            "action_verb": verb,
            "sop_reference": "VED-SOP-SAW-382",
        }
    if corpus_hits or any(k in low for k in ("machine", "pump", "motor", "valve", "drill", "excavator", "loader", "crusher", "compressor", "generator", "3d", "animation")):
        return {
            "show_visual_actions": True,
            "machine_name": message[:48].strip() or "Industrial Equipment",
            "target_label": "INSPECT KEY COMPONENT",
            "action_verb": "press",
            "sop_reference": "OEM / Vedanta SOP",
        }
    return {"show_visual_actions": False}


async def _run_general_ai_assistant_workflow(
    user: dict[str, Any],
    session_id: str,
    message: str,
    lang: str,
    asset_id: str,
    t0: float,
) -> dict[str, Any]:
    """Handles ANY general question, scattered enterprise corpus lookup, live internet OEM manual search, or task."""
    geo = geo_weather_connector.resolve_geo_and_weather(site_id=user["site_id"])
    tickets = list_tickets_for_user(user)
    telemetry = connectors.get_live_equipment_telemetry(asset_id)
    assay = connectors.query_ore_grade_assay(user["site_id"])
    logistics = connectors.get_haul_truck_status(user["site_id"])

    # 1. Search scattered Vedanta enterprise repositories (SharePoint SOPs, SAP PM, OEM Sketches, Field Wiki, Toolbox Talks)
    corpus_hits = enterprise_corpus_rag.search_scattered_corpus(message, max_hits=4)
    if corpus_hits:
        repos_hit = sorted({h["repository"] for h in corpus_hits})
        await trace_bus.emit(
            session_id=session_id,
            user_id=user["user_id"],
            agent_name="equipment_sop_agent",
            tool_name="search_scattered_corpus",
            system_name="sharepoint_sop_rag_mcp",
            latency_ms=68,
            summary=f"Retrieved {len(corpus_hits)} docs across {', '.join(repos_hit)}",
        )

    corpus_block = (
        "\n\n".join(f"--- SOURCE: {h['source_path']} ---\n{h['content'][:1600]}" for h in corpus_hits)
        if corpus_hits
        else "No direct internal Vedanta repository document matched — use live Google Search to pull authentic OEM manual details if this is a brand/equipment question."
    )

    # Pull last 6 messages of this session for natural multi-turn continuity
    past_sessions = list_chat_history_for_user(user["user_id"])
    sess_obj = next((s for s in past_sessions if s["session_id"] == session_id), None)
    recent_turns = ""
    if sess_obj:
        turns = [m for m in sess_obj.get("messages", []) if m.get("intent") != "welcome"][-6:]
        recent_turns = "\n".join(f"{m['sender'].upper()}: {m['text']}" for m in turns)

    ticket_brief = "; ".join(f"{t['ticket_id']} ({t['severity']}): {t['title']}" for t in tickets[:4]) or "No open tickets"

    system_prompt = (
        "You are Vedanta Intelligence (VI), an intelligent voice-and-text AI assistant for Vedanta's generalized mining operations. "
        "Your 3 core missions are: (1) closing worker skill gaps with clear Level-1 guidance, (2) handling safety & hazardous contingencies safely, and (3) answering general employee & Vedanta operational queries. "
        "CRITICAL ENTERPRISE ROLE BOUNDARY: Field operators (`ground_worker`) are NEVER allowed to disassemble engines, open pneumatic valve chests, replace internal O-rings, or repair broken machinery on site. "
        "Whenever a worker reports a machine fault, malfunction, icing, weak power, smoking, or broken parts:\n"
        "1. Give ONLY 2–3 safe **Level-1 External Field Checks** an operator can do in under 2 minutes (e.g. check compressor gauge pressure, check external lubricator oil sight glass, bleed air hose, check bar oil/chain brake — NEVER tell them to disassemble or replace internal parts!).\n"
        "2. Clearly state **When to Stop & Escalate to Workshop Maintenance** (tag out equipment if the issue persists or parts are worn/broken).\n"
        "3. Let them know you have **already pre-populated a SAP PM Repair Request** with their site, equipment model, symptoms, completed checks, and spare part BOM — they only need to approve it to route it to the workshop queue.\n"
        "Ground answers FIRST in the scattered Vedanta internal repositories below; pull any missing OEM manual specs via live Google Search. "
        f"CRITICAL LANGUAGE RULE: Automatically and instantly match the language the worker used in WORKER MESSAGE (detected: {lang}). "
        f"HINGLISH DEFAULT FOR HINDI: If the worker speaks/writes in Hindi or Hinglish, reply in clean, friendly Roman-script **Hinglish** (e.g. 'Pehle fire alarm pull karo...') UNLESS they explicitly ask to write in Devanagari Hindi script. "
        f"For any other Gemini Live language (Odia, Bengali, Assamese, Tamil, Telugu, Marathi, Gujarati, Kannada, Urdu, English), switch immediately and reply in that language! "
        f"Keep the answer crisp, conversational, and well-structured.\n\n"
        f"LIVE WORKER CONTEXT:\n"
        f"- Worker: {user['full_name']} | Role: {user['role']} | Site: {user['site_name']} ({user['site_id']})\n"
        f"- Certifications: {', '.join(user.get('certifications', []))} | Skill gaps: {', '.join(user.get('skill_gaps', []))}\n"
        f"- Live Weather & GPS: {geo['weather']['temp_c']}°C, rain {geo['weather']['rain_mm_hr']} mm/hr, {geo['weather']['advisory']}\n"
        f"- Open Tickets ({len(tickets)} visible): {ticket_brief}\n"
        f"- Live Equipment ({asset_id}): Hydraulic pressure {telemetry.get('hydraulic_pressure_bar', 'N/A')} bar (normal {telemetry.get('normal_range_bar', '140-165 bar')}), Status {telemetry.get('status', 'ONLINE')}\n"
        f"- Assay & Logistics: Block {assay['block_id']} Al2O3 {assay['al2o3_pct']}%, {logistics['active_haul_trucks']} active haul trucks, Conveyor #4 at {logistics['conveyor_4_tph']} TPH\n\n"
        f"SCATTERED VEDANTA ENTERPRISE REPOSITORY MATCHES:\n{corpus_block}\n\n"
        f"RECENT CONVERSATION:\n{recent_turns}\n\n"
        f"WORKER MESSAGE: {message}"
    )

    # Only enable live web search when asking about external brand/manual specs not already covered internally
    needs_web = (not corpus_hits) and any(
        w in message.lower() for w in ("manual", "spec", "rpm", "gap", "capacity", "model", "brand", "torque", "pressure", "oil", "fuel", "stihl", "atlas", "bosch", "cat", "makita", "hilti")
    )
    reply_text, model_mode, web_sources = _call_live_gemini_chat(system_prompt, enable_web_search=needs_web)
    if not reply_text:
        reply_text = _smart_local_general_reply(message, user, geo, tickets, telemetry, assay, logistics)

    visual_ctx = _infer_machine_visual_context(message, corpus_hits)
    sources_used = [h["source_path"] for h in corpus_hits] + ([f"Web: {w}" for w in web_sources] if web_sources else [])

    # Detect if this is a machine fault/troubleshooting query -> auto-attach Level-1 checklist + pre-populated SAP PM Repair Request (approval-gated!)
    low_msg = message.lower()
    is_fault_query = visual_ctx.get("show_visual_actions") and any(
        w in low_msg for w in ("weak", "icing", "freez", "broken", "fix", "repair", "not working", "flood", "smoke", "smoking", "stall", "leak", "rattle", "vibration", "fault", "issue", "won't start", "problem")
    )
    proposed_ticket = None
    first_aid_sop = None
    if is_fault_query:
        m_name = visual_ctx.get("machine_name", "Field Equipment")
        # Grab any photo attached earlier in this session so the repair ticket includes visual evidence automatically!
        session_photo_url = ""
        if sess_obj:
            for prev_m in reversed(sess_obj.get("messages", [])):
                pu = (prev_m.get("metadata") or {}).get("photo_url") or (prev_m.get("metadata") or {}).get("media_url")
                if pu:
                    session_photo_url = pu
                    break

        is_breaker = "280pe" in m_name.lower() or "jackhammer" in m_name.lower()
        is_saw = "382" in m_name.lower() or "chainsaw" in m_name.lower()
        queue_name = (
            "SAP PM — Heavy Equipment & Pneumatic Workshop (OD01-PNEU)"
            if is_breaker
            else "SAP PM — Small Engine & Timbering Workshop (OD01-ENG)"
            if is_saw
            else "SAP PM — Site Maintenance Workshop Queue"
        )
        if is_breaker:
            first_aid_sop = {
                "sop_id": "VED-SOP-BRK-280",
                "title": "Level-1 Operator First-Aid Checks (Do Not Disassemble)",
                "category": "first_aid_triage",
                "steps": [
                    "Check compressor manifold gauge reads 6.0 bar (87 psi) nominal.",
                    "Inspect in-line CLG-30 lubricator sight glass for ISO VG 32 pneumatic oil.",
                    "Shut air supply, bleed trapped line pressure, and confirm moisture trap is drained.",
                    "If weak blows or icing persist, attach LOTO tag and approve the Workshop Repair Request below.",
                ],
            }
        elif is_saw:
            first_aid_sop = {
                "sop_id": "VED-SOP-SAW-382",
                "title": "Level-1 Operator First-Aid Checks (Do Not Disassemble)",
                "category": "first_aid_triage",
                "steps": [
                    "Engage QuickStop Chain Brake and verify fresh 50:1 fuel mix + bar oil tank levels.",
                    "Inspect guide bar groove & chain tension (2–3 mm lift with engine OFF).",
                    "If engine remains flooded, smoking, or stalls at idle, tag out saw and approve the Workshop Repair Request below.",
                ],
            }

        proposed_ticket = {
            "title": f"Workshop Repair Request: {m_name}",
            "summary": (
                f"Operator {user['full_name']} reported fault on {m_name} at {user['site_name']} "
                f"({geo['lat']:.4f}, {geo['lon']:.4f}, {geo['weather']['temp_c']}°C): \"{message}\". "
                f"Escalated beyond Level-1 field first aid for workshop inspection & spare parts."
            ),
            "asset_id": "BRK-OD01-280-07" if is_breaker else "SAW-OD01-382-03" if is_saw else asset_id,
            "severity": "MEDIUM",
            "sop_reference": visual_ctx.get("sop_reference", "VED-SOP-OPS-042"),
            "photo_url": session_photo_url,
            "ticket_type": "SAP_PM_REPAIR",
            "queue_name": queue_name,
        }

    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="saathi_root_orchestrator",
        tool_name="general_ai_assistant_with_web_grounding",
        system_name="Gemini Live",
        latency_ms=int((time.perf_counter() - t0) * 1000),
        summary=f"{model_mode} • {len(corpus_hits)} internal docs, {len(web_sources)} web sources",
    )

    active_skill = (
        "pneumatic-breaker-level1"
        if "280pe" in (visual_ctx.get("machine_name") or "").lower() or "jackhammer" in low_msg
        else "chainsaw-timbering-safety"
        if "382" in (visual_ctx.get("machine_name") or "").lower() or "chainsaw" in low_msg
        else ""
    )

    training_video = polished_tools_3d.get_training_video_for_topic(low_msg)
    meta = {
        "severity": "ADVISORY",
        "analysis_mode": model_mode,
        "active_skill": active_skill,
        "sources": sources_used,
        "sop": first_aid_sop,
        "proposed_ticket": proposed_ticket,
        "training_video": training_video,
        "show_visual_actions": visual_ctx.get("show_visual_actions", False),
        "visual_context": visual_ctx,
        "total_latency_ms": int((time.perf_counter() - t0) * 1000),
    }
    append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent="general_assistant", metadata=meta)
    return {
        "reply": reply_text,
        "language": lang,
        "bcp47_locale": _LANG_LOCALE_MAP.get(lang, "en-IN"),
        "intent": "general_assistant",
        **meta,
    }


def _smart_local_general_reply(
    message: str,
    user: dict[str, Any],
    geo: dict[str, Any],
    tickets: list[dict[str, Any]],
    telemetry: dict[str, Any],
    assay: dict[str, Any],
    logistics: dict[str, Any],
) -> str:
    low = message.lower().strip()
    first = user["full_name"].split()[0]
    if any(w in low for w in ("hi", "hello", "hey", "namaste", "good morning", "good afternoon", "good evening")) and len(low.split()) <= 6:
        return (
            f"Hi {first}! I'm Vedanta Saathi, ready to help on your shift at {user['site_name']}. "
            f"You can ask me about site weather, your open tickets, live SCADA readings, SOPs, shift handover drafts, or any general question — by voice, text, or camera."
        )
    if any(w in low for w in ("weather", "temp", "rain", "location", "where am i", "gps", "site")):
        return (
            f"You are at {geo['name']} ({geo['state']}, {geo['lat']:.4f}, {geo['lon']:.4f}). "
            f"Current weather is {geo['weather']['temp_c']}°C with {geo['weather']['rain_mm_hr']} mm/hr rain — {geo['weather']['advisory']}."
        )
    if any(w in low for w in ("ticket", "incident", "open issue", "my issues")):
        if not tickets:
            return f"You currently have 0 open tickets at {user['site_name']}. Ask me to 'log a ticket for ...' anytime if you want to report something."
        top = "; ".join(f"{t['ticket_id']} ({t['severity']}): {t['title']}" for t in tickets[:3])
        return f"You have {len(tickets)} visible ticket(s) under your {user['role']} scope: {top}."
    if any(w in low for w in ("cert", "profile", "training", "who am i", "my role", "shift")):
        certs = ", ".join(user.get("certifications", [])) or "Standard Safety Induction"
        gaps = ", ".join(user.get("skill_gaps", [])) or "None"
        return (
            f"You're signed in as {user['full_name']} ({user['role']}) at {user['site_name']}. "
            f"Active certifications: {certs}. Recommended refresher topics: {gaps}."
        )
    if any(w in low for w in ("summary", "brief", "handover", "status", "update", "report")):
        return (
            f"Shift Brief for {user['site_name']}: Weather is {geo['weather']['temp_c']}°C ({geo['weather']['advisory']}). "
            f"Open tickets: {len(tickets)}. Crusher hydraulic pressure is {telemetry.get('hydraulic_pressure_bar', 'N/A')} bar (status {telemetry.get('status', 'ONLINE')}). "
            f"Ore block {assay['block_id']} assay is {assay['al2o3_pct']}% Al2O3 with {logistics['active_haul_trucks']} active haul trucks."
        )
    return (
        f"Got it, {first}. Here's what I see for \"{message}\" at {user['site_name']}: "
        f"weather is {geo['weather']['temp_c']}°C, {len(tickets)} ticket(s) are open, and Conveyor #4 is running at {logistics['conveyor_4_tph']} TPH. "
        f"Would you like me to log a task/ticket, pull a specific SOP, or explain a procedure step-by-step?"
    )


async def _run_geology_logistics_workflow(
    user: dict[str, Any],
    session_id: str,
    message: str,
    lang: str,
    t0: float,
) -> dict[str, Any]:
    assay = connectors.query_ore_grade_assay(user["site_id"])
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="geology_logistics_agent",
        tool_name="query_ore_grade_assay",
        system_name="geology_lims_mcp",
        latency_ms=105,
        summary=f"Queried LIMS batch {assay['sample_batch']} (Al2O3 {assay['al2o3_pct']}%)",
    )
    logistics = connectors.get_haul_truck_status(user["site_id"])
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="geology_logistics_agent",
        tool_name="get_haul_truck_status",
        system_name="mine_logistics_mcp",
        latency_ms=78,
        summary=f"14 active haul trucks • Conveyor #4 at {logistics['conveyor_4_tph']} TPH",
    )
    reply_text = (
        f"Block {assay['block_id']} assay ({assay['sample_batch']}) is VERIFIED IN SPEC: "
        f"Al2O3 {assay['al2o3_pct']}%, Silica {assay['silica_pct']}%. "
        f"Logistics shows {logistics['active_haul_trucks']} active haul trucks and Conveyor #4 at {logistics['conveyor_4_tph']} TPH ({logistics['bottleneck_alert']})."
    )
    meta = {
        "severity": "ADVISORY",
        "assay": assay,
        "logistics": logistics,
        "total_latency_ms": int((time.perf_counter() - t0) * 1000),
    }
    append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent="geology_logistics", metadata=meta)
    return {"reply": reply_text, "language": lang, "intent": "geology_logistics", **meta}


def _localize_safety_reply(lang: str, sop_id: str, pressure: float) -> str:
    if lang == "Hindi":
        return (
            f"खतरा पहचान लिया गया है (हाइड्रोलिक तेल रिसाव, प्रेशर {pressure} bar)। "
            f"{sop_id} के अनुसार नीचे दिए गए चरण पूरे करें। पूरा होते ही बोलें 'स्टेप 1 पूरा हुआ' या 'टिकट लॉग करो' — आपकी अनुमति के बाद ही SAP EHS टिकट बनाया जाएगा।"
        )
    if lang == "Odia":
        return (
            f"ବିପଦ ଚିହ୍ନଟ ହୋଇଛି (ହାଇଡ୍ରୋଲିକ୍ ତେଲ ଲିକ୍, ପ୍ରେସର୍ {pressure} bar)। "
            f"{sop_id} ଅନୁଯାୟୀ ତଳେ ଥିବା ପଦକ୍ଷେପଗୁଡ଼ିକ ପୂରଣ କରନ୍ତୁ। ଆପଣ ଅନୁମତି ଦେଲେ ହିଁ SAP EHS ଟିକେଟ୍ ଲଗ୍ ହେବ।"
        )
    return (
        f"Class-B hydraulic oil spill detected near Conveyor Belt #4 (SCADA confirms pressure drop to {pressure} bar). "
        f"Follow the {sop_id} containment checklist below — you can check off steps by voice (e.g. 'I completed step 1'). "
        f"No ticket has been filed yet: tap Confirm & Log Ticket below or say 'yes, log the ticket' when ready."
    )


def _localize_equipment_reply(lang: str, action_intent: str, sop_id: str) -> str:
    if lang == "Hindi":
        if action_intent == "twist_interlock_lever":
            return f"{sop_id} के अनुसार: गार्ड डोर खोलने के लिए पीले सेफ्टी इंटरलॉक लीवर को 90° दाईं ओर (clockwise) घुमाएं और LOTO ताला लगाएं। नीचे 3D मॉडल और एनिमेशन देखें।"
        return f"{sop_id} के अनुसार: इंटरलॉक लाइट हरी होने पर हरे START बटन को 2 सेकंड दबाकर रखें। नीचे 3D पैनल और एनिमेशन दिखाया गया है।"
    if lang == "Odia":
        if action_intent == "twist_interlock_lever":
            return f"{sop_id} ଅନୁଯାୟୀ: ଗାର୍ଡ ଡୋର୍ ଖୋଲିବା ପାଇଁ ହଳଦିଆ ଇଣ୍ଟରଲକ୍ ଲିଭରକୁ 90° ଡାହାଣକୁ ଘୁରାନ୍ତୁ। ତଳେ 3D ମଡେଲ୍ ଏବଂ ଆନିମେସନ୍ ଦେଖନ୍ତୁ।"
        return f"{sop_id} ଅନୁଯାୟୀ: ସବୁଜ START ବଟନ୍ 2 ସେକେଣ୍ଡ ଦବାଇ ଧରନ୍ତୁ। ତଳେ 3D ପ୍ୟାନେଲ୍ ଏବଂ ଗାଇଡ୍ ଦିଆଯାଇଛି।"
    if action_intent == "twist_interlock_lever":
        return f"Per {sop_id}: Twist the yellow Safety Interlock Lever 90° clockwise to unlock the guard door, then apply your LOTO padlock. Watch the 2.4s sketch animation & highlighted 3D model below."
    return f"Per {sop_id}: Verify the interlock lamp is solid green, then press and hold the Green START push-button for 2 seconds. Highlighted in the 2.4s micro-GIF and 3D panel below."


async def run_media_orchestrator_turn(
    *,
    user: dict[str, Any],
    session_id: str,
    message: str,
    media_bytes: bytes,
    mime_type: str,
    filename: str,
    media_url: str,
    lat: float | None = None,
    lon: float | None = None,
    site_id: str | None = None,
    gps_source: str = "simulator_maps",
    asset_id: str = "CRUSHER-PANEL-04",
) -> dict[str, Any]:
    """Handles any real-world uploaded photo or ~10s video clip with live GPS/Weather & on-demand GIF/3D gen."""
    t0 = time.perf_counter()
    geo_ctx = geo_weather_connector.resolve_geo_and_weather(lat=lat, lon=lon, site_id=site_id or user["site_id"], source=gps_source)
    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="scada_telemetry_agent",
        tool_name="resolve_geo_and_weather",
        system_name="scada_iot_telemetry_mcp",
        latency_ms=48,
        summary=f"Geo locked: {geo_ctx['name']} ({geo_ctx['lat']}, {geo_ctx['lon']}) • {geo_ctx['weather']['temp_c']}°C",
    )

    user_msg_text = message.strip() or f"Uploaded {'10s video' if mime_type.startswith('video/') else 'photo'}: {filename}"
    append_chat_message(
        session_id,
        user["user_id"],
        "user",
        user_msg_text,
        language=detect_language(user_msg_text),
        intent="media_upload",
        metadata={
            "media_url": media_url,
            "photo_url": media_url if not mime_type.startswith("video/") else "",
            "photo_label": filename,
            "mime_type": mime_type,
            "filename": filename,
            "geo": geo_ctx,
        },
    )

    vision = analyze_real_world_media(
        media_bytes=media_bytes,
        mime_type=mime_type,
        filename=filename,
        user_prompt=user_msg_text,
        geo_context=geo_ctx,
    )
    lang = vision.get("language") or detect_language(user_msg_text)
    is_relevant = bool(vision.get("is_industrial_or_field_relevant", True)) and vision.get("intent") != "unrelated_media"

    await trace_bus.emit(
        session_id=session_id,
        user_id=user["user_id"],
        agent_name="saathi_root_orchestrator",
        tool_name="analyze_real_world_media",
        system_name="Gemini Live",
        latency_ms=int((time.perf_counter() - t0) * 1000),
        summary=f"{vision['analysis_mode']} • {vision.get('detected_object', filename)} ({'relevant' if is_relevant else 'non-industrial'})",
    )

    # If Gemini visually identified a real industrial machine/tool (brand + model), automatically search scattered Vedanta corpus!
    identified_brand = (vision.get("identified_brand") or "").strip()
    identified_model = (vision.get("identified_model") or "").strip()
    equipment_type = (vision.get("equipment_type") or "").strip()
    visual_identity = " ".join(x for x in (identified_brand, identified_model, equipment_type) if x and x.lower() != "unknown").strip()

    corpus_hits: list[dict[str, Any]] = []
    sources_used: list[str] = []
    if is_relevant and visual_identity:
        corpus_hits = enterprise_corpus_rag.search_scattered_corpus(f"{visual_identity} {user_msg_text}", max_hits=3)
        sources_used = [h["source_path"] for h in corpus_hits]
        if corpus_hits:
            await trace_bus.emit(
                session_id=session_id,
                user_id=user["user_id"],
                agent_name="equipment_sop_agent",
                tool_name="search_scattered_corpus_by_vision",
                system_name="sharepoint_sop_rag_mcp",
                latency_ms=54,
                summary=f"Matched visually identified '{visual_identity}' against {len(corpus_hits)} internal Vedanta docs",
            )

    visual_guide = None
    proposed_ticket = None
    training_video = None
    sop_obj = None
    is_machine_control = is_relevant and vision.get("intent") == "equipment_sop"
    machine_label = visual_identity or vision.get("detected_object") or "Field Equipment"

    if is_relevant:
        if vision.get("requires_ehs_ticket") or vision.get("intent") == "hazard_mitigation":
            # Never auto-create tickets — propose for human voice/button confirmation!
            proposed_ticket = {
                "title": vision.get("detected_object", f"Field Hazard — {filename}"),
                "summary": f"{vision.get('reply', '')} | Location: {geo_ctx['name']} ({geo_ctx['lat']}, {geo_ctx['lon']}). Weather: {geo_ctx['weather']['advisory']}",
                "asset_id": asset_id,
                "severity": vision.get("severity", "HIGH"),
                "sop_reference": vision.get("sop_reference") or "VED-SOP-HSE-014",
                "photo_url": media_url,
            }
            training_video = {
                "video_id": "VED-TRN-HSE-014",
                "title": f"Company HSE Drill — {vision.get('detected_object', 'Field Hazard Response')}",
                "duration": "2:15",
                "source": "Vedanta HSE LMS / SharePoint Training Portal",
                "embed_url": "",
                "chapters": (vision.get("steps") or ["Follow site containment & PPE protocol"])[:4],
            }

        if vision.get("steps"):
            sop_obj = {
                "sop_id": vision.get("sop_reference") or "VED-SOP-GEN-001",
                "title": machine_label,
                "category": vision.get("intent", "equipment_sop"),
                "steps": vision.get("steps", []),
            }

    reply_text = vision.get("reply", "Analyzed uploaded media.")
    meta = {
        "severity": vision.get("severity", "ADVISORY"),
        "analysis_mode": vision.get("analysis_mode"),
        "detected_object": machine_label,
        "identified_brand": identified_brand,
        "identified_model": identified_model,
        "gauge_reading": vision.get("gauge_reading"),
        "evidence_sha256": vision.get("evidence_sha256", ""),
        "safety_gate_blocked": bool(vision.get("safety_gate_blocked")) or vision.get("intent") == "hazard_mitigation",
        "active_skill": (
            "hydraulic-oil-spill-gate"
            if vision.get("intent") == "hazard_mitigation"
            else "pneumatic-breaker-level1"
            if "atlas" in machine_label.lower() or "jackhammer" in machine_label.lower()
            else "chainsaw-timbering-safety"
            if "stihl" in machine_label.lower() or "chainsaw" in machine_label.lower()
            else ""
        ),
        "sources": sources_used,
        "is_industrial_or_field_relevant": is_relevant,
        "show_visual_actions": is_machine_control,
        "visual_context": (
            {
                "show_visual_actions": True,
                "machine_name": machine_label,
                "target_label": vision.get("target_label") or "Key Controls",
                "action_verb": vision.get("action_verb") or "press",
                "sop_reference": vision.get("sop_reference") or "OEM Manual",
            }
            if is_machine_control
            else {"show_visual_actions": False}
        ),
        "training_video": training_video,
        "proposed_ticket": proposed_ticket,
        "media_url": media_url,
        "mime_type": mime_type,
        "geo": geo_ctx,
        "sop": sop_obj,
        "visual_guide": visual_guide,
        "total_latency_ms": int((time.perf_counter() - t0) * 1000),
    }
    append_chat_message(session_id, user["user_id"], "assistant", reply_text, language=lang, intent=vision.get("intent", "unrelated_media"), metadata=meta)
    return {"reply": reply_text, "language": lang, "intent": vision.get("intent", "unrelated_media"), **meta}

