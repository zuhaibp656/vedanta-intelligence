# System Design Document (SDD): Vedanta Saathi — Connected Field Worker AI Platform

| Document Field | Value |
| :--- | :--- |
| **System Name** | **Vedanta Saathi** *(Working Name — configurable via `brand.json`)* |
| **Document Type** | System Design Document (SDD) — Proof of Concept (PoC) & Enterprise Production Blueprint |
| **Target Audience** | Enterprise Architects, Operations & Safety Leadership, Platform Customer Engineering |
| **Cloud Platform** | Google Cloud Platform (GCP) — Local-First CloudTop Build → Argolis Cloud Run (`zuhaibp-ai`) → Enterprise Production |
| **Status** | Draft for Review (Phase 1A Framework Ready) |

---

## 1. Executive Summary & Problem Statement

### 1.1 Business Context
Vedanta operates mission-critical, safety-first industrial and mining operations across multiple verticals (Zinc, Aluminium/Bauxite, Coal, Oil & Gas). Across these sites, a substantial share of frontline ground operations is executed by an **extended third-party contractor workforce**.

### 1.2 Core Operational Challenges
1. **Workforce Skill Gap & High Attrition**: Third-party contractors experience significantly higher turnover and less stringent technical screening than permanent employees, creating a persistent operational skill gap highlighted at the executive level.
2. **Zero Room for Error in High-Risk Environments**: Mining, smelting, and heavy-machinery operations demand strict adherence to Standard Operating Procedures (SOPs), Lockout-Tagout (LOTO) sequences, and Personal Protective Equipment (PPE) compliance. Non-compliance risks severe manpower injury, regulatory penalties, and costly unplanned downtime.
3. **Regional Language & Literacy Barriers**: Frontline workers in operational regions such as Odisha and Assam are frequently not fluent in English—and often not fully comfortable in Hindi or text-heavy interfaces. Traditional typed search portals and dense English PDF manuals fail on the mine floor.
4. **Everyday Operational Friction Beyond Emergencies**: Workers do not only need help during rare disasters; every shift they encounter unfamiliar machinery control panels, gauges, interlocks, routine checklists, and shift handovers where immediate, plain-language visual guidance is absent.
5. **Hardware & Connectivity Constraints**: Ground workers typically carry low-to-mid-range Android smartphones on intermittent 3G/4G site networks, making heavy native apps or bandwidth-intensive interfaces impractical.

---

## 2. Proposed Solution: Vedanta Saathi

**Vedanta Saathi** (*"Saathi"* = Trusted Companion across Indian regional languages) is a **voice-first, multimodal, all-language AI field companion** built on Google Cloud. It bridges the contractor skill gap across three integrated pillars:

1. **All-Language Voice-First Interaction (`Gemini Live`)**: Workers speak naturally in their native language (English, Hindi, Odia, Assamese, Bengali, Marathi, etc.) with **automatic turn-by-turn language detection and mid-conversation switching**—no manual language menus or typing required.
2. **Everyday Operations, Machine Manuals & Gym-App-Style 3D Visual Guides**:
   - Workers point their phone camera or upload a photo of any machine control panel, valve, or gauge to ask *"What does this button do?"* or *"How do I safely reset this interlock?"*
   - Complex multi-step procedures render in a **Guided Visual / 3D Action Player** modeled after modern fitness apps: lightweight (`<1 MB`) looping instructional video clips (pre-generated via **Veo on Vertex AI**) + interactive control-panel hotspot pins + synchronized spoken audio in the worker's language.
3. **Safety Contingencies, Hazard Mitigation & Automated Reporting**:
   - Workers photograph hazards (e.g., hydraulic oil spills, frayed cables, gas alarms, PPE violations) and receive immediate traffic-light severity triage, SOP-cited step-by-step mitigation checklists, and **automated incident ticket creation & supervisor email reporting**.

---

## 3. Target Personas & End-to-End Workflows

| Persona | Role & Profile | Primary Interface | Core Daily Workflows |
| :--- | :--- | :--- | :--- |
| **1. Ground Worker / Contractor Operator** | 3rd-party frontline worker; regional language speaker; budget Android phone | Mobile App (Voice Orb, Camera/Gallery, 3D Visual Guides) | 1. Hazard photo triage & mitigation + auto-report<br>2. Machine control panel & LOTO how-to guides<br>3. Pre-shift PPE & checklist verification |
| **2. Shift Safety Officer (HSE Supervisor)** | Vedanta payroll; oversees site compliance and incident closure | Supervisor View + Auto-Email Reports + Android Alerts | 1. Receives auto-generated incident PDFs & emails<br>2. Reviews open hazards & mitigation checklists<br>3. Tracks contractor certification/skill gaps |
| **3. Back-Office Operations / Geologist** | Site office specialist; analyzes plant & geological data | Desktop 5-Tab Studio (Telemetry, Assays, Knowledge) | 1. Queries ore-grade assays & core sample logs<br>2. Correlates SCADA equipment faults & logistics<br>3. Monitors recurring SOP queries across shifts |

---

## 4. Google Cloud System Architecture (PoC Demo Scope vs. Production Target)

Live editable GenArch Canvas: go/genarch/view/fd8abfa7-788f-4a69-87bd-cd3a086f6411

![Vedanta Saathi 5-Tier Google Cloud Reference Architecture](/usr/local/google/home/zuhaibp/.gemini/jetski/brain/ab4aeb25-ca1a-4e8f-8134-da1bd560493d/vedanta_gcp_arch_v2.png)

### Clear Boundary: Active PoC Demo Services vs. Full Enterprise Production Target

To keep the PoC lightweight, fast to iterate, and cost-effective while presenting the full enterprise-grade Google Cloud blueprint, every component sits behind a clean adapter layer:

| Tier | Google Cloud Service | Active in Phase 1 PoC Demo? | Role in PoC Demo vs. Enterprise Production |
| :--- | :--- | :--- | :--- |
| **Compute & Hosting** | **Cloud Run** | **Yes (Core)** | Hosts React Material 3 UI, Android Simulator Studio, FastAPI API, WebSocket Voice/Video Gateway, and ADK Orchestrator (`--timeout=3600`, `--session-affinity`). |
| **AI & Multimodal** | **Gemini Live** & **Gemini Flash / Pro** | **Yes (Core)** | Live all-language auto-switching voice, 1 FPS live camera vision, static photo/panel/diagram inspection, and tool calling. |
| **Agent Framework** | **Google ADK** | **Yes (Core)** | Hub-and-spoke Root Orchestrator + 5 Specialist Sub-Agents + modular MCP/PyTools registry. |
| **Object Storage** | **Cloud Storage (GCS)** | **Yes (Core)** | Stores SOP PDFs, OEM manuals, Excel sheets, captured field photos, pre-generated looping instructional clips, and incident reports. |
| **Analytics Warehouse** | **BigQuery** | **Yes (Core)** | Stores SCADA/IoT telemetry, fault event history, geological assays, logistics logs, and skill-gap analytics (SQLite/DuckDB locally during CloudTop dev). |
| **Operational State** | **Firestore** *(or SQLite local)* | **Yes (Optional / Local SQLite)** | Real-time incident tickets, shift handovers, user auth sessions, and live Android simulator notifications. |
| **CI/CD & Secrets** | **Cloud Build**, **Artifact Registry**, **Secret Manager** | **Yes (Core)** | Builds Cloud Run containers (Phase 1) & Capacitor Android `.apk` (Phase 2); stores API/SMTP credentials securely. |
| **Visual Media Gen** | **Veo** & **Imagen** on Vertex AI | **Offline Asset Gen** | Used during Demo Data Factory generation to pre-render lightweight looping 3D/visual how-to clips & field photos stored in GCS. |
| **Enterprise RAG** | **Vertex AI Search** | **Production / Optional PoC** | Production enterprise RAG over SharePoint SOPs/manuals/MSDS; PoC can use local/GCS vector-indexed RAG or Vertex AI Search datastore. |
| **Edge & Identity** | **Cloud Armor**, **Cloud CDN**, **Identity Platform** | **Production Target** | PoC uses modular Email/Password JWT auth (`AuthProvider`) & direct Cloud Run TLS; Production swaps in Enterprise SSO / Phone OTP, Cloud CDN video caching, and Cloud Armor WAF. |
| **Events & Private Net** | **Cloud Pub/Sub**, **Serverless VPC Access** | **Production Target** | Production event-driven hazard escalations and private connectivity to on-prem SAP/SCADA; PoC simulates real-time events over the in-app WebSocket trace bus. |

---

## 5. Agentic Multi-Agent & Enterprise MCP / PyTools Architecture

Live editable GenArch Canvas: go/genarch/view/d0ecad5f-9f50-4e1c-ad74-31b7f242afa9

![Vedanta Saathi Agentic Sub-Agent & PyTools Flow](/usr/local/google/home/zuhaibp/.gemini/jetski/brain/ab4aeb25-ca1a-4e8f-8134-da1bd560493d/vedanta_agentic_flow_v1.png)

### 5.1 Why Hub-and-Spoke (1 Root Orchestrator + 5 Specialist Sub-Agents + 8 MCP/PyTools)
- **Sub-Second Voice Responsiveness**: Direct conversational exchanges, clarifying questions, and auto-language switching stay inside **`saathi_root_orchestrator`** (`Gemini Live`), keeping spoken latency low.
- **High Tool-Selection Accuracy**: Partitioning 25+ enterprise Python tools across **5 focused domain sub-agents** prevents prompt bloat and allows parallel execution (e.g., logging an EHS incident while simultaneously checking SCADA telemetry and retrieving a 3D visual containment guide).
- **Art-of-the-Possible Enterprise Naming**: All 8 MCP/PyTools connectors use production-grade industrial naming (`sap_ehs_mcp`, `sap_pm_cmms_mcp`, `sharepoint_sop_rag_mcp`, `scada_iot_telemetry_mcp`, `workday_hr_roster_mcp`, `geology_lims_mcp`, `mine_logistics_mcp`, `enterprise_comms_mcp`) and emit real-time telemetry events to the live architecture inspector.

### 5.2 Sub-Agent & PyTools Breakdown
1. **`safety_ehs_agent`**: Hazard photo triage, PPE compliance rules, emergency escalation, automated incident report HTML/PDF generation & email dispatch (`sap_ehs_connector.py`, `enterprise_comms_connector.py`).
2. **`equipment_sop_agent`**: Machine control-panel & diagram inspection, OEM manuals, LOTO isolation steps, spare parts lookup, and launching the **Gym-App-Style 3D Visual Guide Player** (`sop_knowledge_connector.py`, `sap_pm_cmms_connector.py`).
3. **`scada_telemetry_agent`**: Live equipment sensor readings (hydraulic pressure, bearing temp, vibration, CH4/CO gas) and historical fault correlation (`scada_telemetry_connector.py`).
4. **`workforce_shift_agent`**: Worker & third-party contractor certifications, skill-gap identification, active shift rosters, and shift handover logging (`workday_roster_connector.py`).
5. **`geology_logistics_agent`**: Ore-grade assay queries, geological block reports, core-sample logging, and haul-truck/conveyor dispatch status (`geology_lims_connector.py`, `mine_logistics_connector.py`).

---

## 6. Client UX, Android Simulator & Low-End Device Engineering

### 6.1 Dual-Experience Delivery (Single React + TypeScript + Vite Codebase)
- **Desktop Presenter Studio (5-Tab Command Shell, inspired by *Agent of Change*)**:
  - Clean 60px top bar (`1 Mobile App`, `2 Live Voice & Worker 360`, `3 SOPs & 3D Guides`, `4 Knowledge & Telemetry`, `5 Multi-Agent Architecture`), **`Split Tab ↗`** (Android Phone side-by-side with Live Animated Architecture), **Persona Dropdown**, **`● Live`** status, and **`↻ Reset`**.
  - **Tab 1 (`Mobile App`)**: Realistic Android phone bezel (`412×874`) with live status bar, green mic/camera privacy dot, pull-down Android notification shade, working Android nav bar, and simulated Camera / Gallery / Mine-Site Camera Roll.
  - **Tab 5 (`Multi-Agent Architecture`)**: Live animated dotted-grid canvas with **`▶ Simulate Flow`**, real-time call counts, latency pills, tool chips, and bottom live hop ticker.
- **Direct Mobile Browser / PWA Mode (`/?mode=app` or `<1024px`)**:
  - Automatically hides desktop chrome and launches full-bleed `100dvh` Android Material 3 UI with "Add to Home Screen" PWA support, native rear camera (`capture="environment"`), gallery upload, and 1 FPS live camera vision—working on **any** corporate or personal phone without MDM sideloading blocks.

### 6.2 10-Second Video Understanding, Real-Time On-Demand 3D/Micro-GIF Generation & Live Geolocation
- **Real-World Photo & 10-Second Video Ingestion**: Workers can snap a photo OR record/upload a **~10-second video clip** (`accept="video/*" capture="environment"`). **Gemini Multimodal** natively analyzes real-world downloaded or captured hazard photos/videos (zero hardcoded responses) to determine the exact hazard/equipment action.
- **Real-Time On-Demand Action Micro-GIFs & 3D Studio (Not Pre-Built)**: Based on Gemini's live visual analysis, Python (`Pillow` / SVG) and Three.js (`MachineStudio3D`) dynamically generate the custom 2–4s action micro-GIF and glowing 3D highlight on the fly—then persist the artifact in the **Shared Learning Cache** (`generated_assets_cache` → GCS/Firestore) so every worker across all shifts reuses it in `<20ms`.
- **Real-Time Geolocation (GPS / Google Maps) & Weather Context**: Uses live phone GPS (`navigator.geolocation`) on mobile devices and accurate Google Maps mine-site telemetry in the Laptop Simulator (e.g., Lanjigarh, Jharsuguda, Zawar), automatically fusing exact mine zone, nearest emergency assembly point, and live local weather (rain/runoff, heat stress, wind) into safety guidance and geo-tagged EHS tickets.
- **Full vs. Lite Device Tiering**: Phase 1 runs **Full Mode** (interactive 3D + real-time micro-GIFs) in simulation; a `ui_tier: "full" | "lite"` flag enables future device-based tiering.
- **Client-Side Compression & Audio Pipeline**: HTML5 `<canvas>` resizes 10 MB phone photos to `≤1280px` (`<250 KB` JPEG); `AudioWorklet` handles `48 kHz → 16 kHz` Int16 PCM capture, `24 kHz` playback, RMS noise gating (`START_SENSITIVITY_LOW`), and tap-to-unlock `AudioContext`.

---

## 7. Security, RBAC Permissions, Reusable Asset Cache & Multi-Format Data

### 7.1 Authentication, Per-User History & Simulated SSO/RBAC Tiers
- **Phase 1 PoC Auth**: Email + Password login (`POST /api/auth/login`) issuing signed JWTs abstracted behind `backend/app/auth/provider.py` (`AuthProvider`), upgrading cleanly to **Identity Platform / Firebase Auth** (**Enterprise SSO** or **Phone OTP**) in production.
- **Per-User Linked History & Role-Based Visibility (Simulated SSO Group Claims)**:
  - **`ground_worker` (3rd-Party Contractor)**: Persistent resumable chat history + **own** linked EHS/PM tickets.
  - **`shift_supervisor` (Site HSE / Shift Lead)**: **All tickets & shift handovers within their Site/Zone** + contractor skill-gap alerts.
  - **`senior_manager` (Plant Head / VP Ops)**: **All tickets, incidents, telemetry, and analytics across all sites & contractors** (mapping 1:1 to real SSO group permissions in production).

### 7.2 Deterministic PyTools & Persistent Reusable Asset Cache
- **Deterministic Execution**: All data lookups, sketch/micro-GIF generation, RBAC scoping, and ticket operations execute in fast deterministic Python tools (`SQLite/DuckDB`, `Pillow`, `Jinja2`, `openpyxl`, `pypdf`), while **Gemini Live** maintains multi-turn conversational context and auto-switches languages naturally.
- **Reusable Asset & Answer Cache**: Every generated **3D geometry spec, action micro-GIF, annotated diagram/image, and verified SOP answer** is persisted (`generated_assets_cache` in SQLite/local storage → **GCS + Firestore/BigQuery** on GCP) keyed by `(asset_id, action_intent, language)` for instant (`<50ms`) reuse across workers and shifts.

### 7.2 Cross-Referenced Enterprise Data Model (`data_factory/`)
All PoC datasets share consistent `site_id`, `asset_id`, `worker_id`, and `shift_id` foreign keys across:
- **Unstructured Docs & Media**: SOP PDFs, OEM Machine Manuals, Chemical MSDS, P&ID/LOTO Diagrams, Hazard/Panel Photos, and Veo Looping Clips.
- **Spreadsheets & Structured Tables**: Contractor Roster & Certifications (`.xlsx`), Spares & Maintenance Logs (`.xlsx`), Haulage Schedules (`.xlsx`), Geological Assays (`.xlsx`), SCADA Sensor Telemetry, and Historical SAP EHS/PM Tickets.

---

## 8. Key Risks, Blockers & Phased Rollout

| Phase | Scope | Key Risk / Blocker Handled |
| :--- | :--- | :--- |
| **Phase 1A (Local CloudTop)** | Modular framework, Auth, 5-Tab Android Simulator + Mobile UI, Gym-App Visual Guide Player, Gemini Live All-Language Voice, 5 Sub-Agents / 8 MCP skeletons, Companion Interactive HTML Deck | Local mic/camera requires `http://localhost:<PORT>` SSH port-forward (secure context); zero dependency on vertical content while awaiting stakeholder alignment. |
| **Phase 1B (Data Factory)** | Generate cross-referenced multi-format demo datasets for selected 1–2 Vedanta vertical(s) & 3 personas | Consistent foreign keys across PDFs, Excel sheets, SCADA telemetry, and photos prevent AI grounding contradictions. |
| **Phase 1C (Argolis Cloud Run)** | Deploy via Cloud Build (`zuhaibp-ai`), connect GCS + BigQuery, test on laptop & real phone browser | Cloud Run `--timeout=3600 --session-affinity --min-instances=1` protects WebSockets; Port 587 TLS / API handles email; Argolis `iam.allowedPolicyMemberDomains` verified for phone access. |
| **Phase 2 (Android APK)** | Wrap `frontend/dist` with Capacitor 6 + native camera/mic plugins; compile & sign `.apk` via Cloud Build (`cloudbuild-apk.yaml`) | CloudTop lacks local Docker/Gradle/ADB → Cloud Build compiles `.apk`; unlocked demo Android phone or Firebase App Distribution avoids corp MDM sideload blocks. |
