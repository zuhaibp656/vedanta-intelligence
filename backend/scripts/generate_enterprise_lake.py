#!/usr/bin/env python3
"""Generate the Vedanta-scale Indian Mining, Aluminium & Zinc Enterprise Synthetic Data Lake:
  - 104,000 Workforce & Contractual Roster rows (12,000 permanent + 92,000 contractual = 85% contractual!)
  - 1,000,000 SCADA / IoT Equipment Telemetry rows across Crushers, Potlines, Mills, Conveyors, LHDs
  - 50,000 Historical Hazard, Near-Miss & DRONA / ICAM Incident Memory rows
  - 50,000 Tools, Fire Extinguishers, Spill Kits, Cap Lamps & PPE Inventory rows
  Total: 1,204,000 structured rows in fast indexed SQLite + Real Printable Multi-Page PDF Manuals!
"""
from __future__ import annotations

import json
import random
import sqlite3
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LAKE_DIR = ROOT / "data" / "enterprise_lake"
PDF_DIR = LAKE_DIR / "pdfs"
DB_PATH = LAKE_DIR / "vedanta_mining_lake.sqlite"
CORPUS_DIR = ROOT / "data" / "enterprise_corpus"

SITES = [
    ("SITE-OD-01", "Odisha Bauxite & Alumina Refinery", "Odisha", "Aluminium", "Odia"),
    ("SITE-OD-02", "Jharsuguda Aluminium Smelter & Potline", "Odisha", "Aluminium", "Odia"),
    ("SITE-RJ-01", "Sindesar Khurd Underground Zinc-Lead Mine", "Rajasthan", "Zinc-Lead", "Mewari"),
    ("SITE-RJ-02", "Rampura Agucha Open-Cast Zinc Mine", "Rajasthan", "Zinc-Lead", "Hindi"),
    ("SITE-CG-01", "Korba Integrated Smelter & Power Plant", "Chhattisgarh", "Aluminium", "Hindi"),
    ("SITE-GA-01", "Goa Iron Ore Mining Operations", "Goa", "Iron Ore", "Marathi"),
    ("SITE-KA-01", "Chitradurga Iron Ore Block", "Karnataka", "Iron Ore", "Kannada"),
    ("SITE-AS-01", "Northeast Hydrocarbon & Mining Support Hub", "Assam", "Oil & Mining", "Assamese"),
]

ROLES = [
    "Ground Operator", "Jackhammer & Rock-Breaker Crew", "Conveyor Belt Attendant",
    "Potline Operator (960°C)", "HEMM Haul Truck Driver", "LHD Underground Loader Operator",
    "Electrical & LOTO Technician", "Hydraulic Maintenance Fitter", "Blasting & Shotcrete Helper",
    "Smelter Casthouse Crew", "Shift Safety Steward", "Shift Supervisor", "Plant Reliability Engineer",
]

LANGUAGES = ["English", "Hinglish", "Hindi", "Odia", "Assamese", "Bengali", "Urdu", "Marathi", "Kannada", "Telugu", "Tamil", "Gujarati"]

CERT_GAPS = [
    "None (Fully Certified)",
    "LOTO Isolation Refresher Due",
    "Oil vs Acid Spill Response Pending",
    "Class D Metal Fire Drill Pending",
    "Working at Height Harness Check Due",
    "Underground Cap Lamp & Gas Detector Refresher",
    "Potroom Moisture Zero-Contact Pending",
]

FIRST_NAMES = ["Ramesh", "Suresh", "Mahesh", "Dinesh", "Bikash", "Prakash", "Santosh", "Rajesh", "Arjun", "Deepak", "Imran", "Tariq", "Farooq", "Anil", "Kiran", "Manoj", "Vikram", "Lakshmi", "Sunita", "Priya"]
LAST_NAMES = ["Majhi", "Behera", "Meena", "Rathore", "Sahu", "Nayak", "Yadav", "Patel", "Gowda", "Naik", "Das", "Khan", "Bhat", "Sharma", "Verma", "Munda", "Oraon", "Reddy", "Singh", "Nair"]

EQUIPMENT_TYPES = [
    ("CRUSHER-PANEL-04", "Primary Jaw Crusher Panel", "hydraulic_pressure_bar", 152.0, 140.0, 165.0),
    ("CONV-BELT-04", "Main Ore Conveyor Belt #4", "belt_temp_c", 54.0, 35.0, 72.0),
    ("POTLINE-02-CELL-18", "Aluminium Reduction Pot Cell #18", "bath_temp_c", 960.0, 952.0, 968.0),
    ("LHD-UG-11", "Underground LHD Ore Loader #11", "engine_oil_psi", 48.0, 38.0, 62.0),
    ("BALL-MILL-03", "Zinc Concentrator Ball Mill #3", "bearing_vib_mm_s", 2.8, 0.5, 4.5),
    ("SUMP-PUMP-07", "Underground Dewatering Sump #7", "oil_sheen_ppm", 3.2, 0.0, 10.0),
    ("AIR-COMP-02", "Compressed Air Manifold #2", "line_pressure_bar", 6.2, 5.5, 6.8),
    ("HAUL-TRUCK-24", "100T Mine Haul Truck #24", "tyre_temp_c", 74.0, 40.0, 92.0),
]

HAZARD_TEMPLATES = [
    ("Hydraulic Oil Spill", "HIGH", "VED-SOP-HSE-014", "Hydraulic hose pinhole leak near sump drain", "Deployed yellow oleophilic absorbent boom ring & pads; isolated upstream valve; zero water washdown."),
    ("Acid / Caustic Liquor Leak", "CRITICAL", "VED-SOP-CHEM-09", "Flange gasket weep on Bayer caustic / sulphuric acid line", "Evacuated crew 20m upwind immediately; activated HazMat team; workers prohibited from direct cleanup."),
    ("Electrical Panel Fire", "CRITICAL", "VED-SOP-FIRE-01", "Short-circuit arc smoke in MCC switchgear bay", "Pulled Manual Call Point fire alarm; isolated breaker; applied CO2 extinguisher using PASS method."),
    ("Molten Metal / Potroom Fire", "CRITICAL", "VED-SOP-POT-13", "Reactive aluminium/zinc dross flare near moisture trace", "Sounded fire alarm; evacuated floor; deployed Class D dry powder ONLY — strictly ZERO water."),
    ("Uncontrolled Conveyor Fire", "CRITICAL", "VED-SOP-FIRE-02", "Friction-ignited rubber belt fire exceeding single extinguisher", "Pulled alarm; ordered immediate evacuation to Assembly Gate 2; escalated CRITICAL alert to Manager & Fire Tender."),
    ("LOTO Isolation Non-Compliance", "HIGH", "VED-SOP-LOTO-01", "Contractor approached unlocked crusher guard door", "Triggered Safety Gate HOLD; enforced One Man One Lock personal red padlock & zero-energy try-start."),
    ("Jackhammer Weak Impact & Icing", "MEDIUM", "VED-SOP-BRK-280", "Atlas Copco TEX 280PE air-line moisture freezing exhaust", "Completed Level-1 water trap bleed & lubricator oil check; routed internal seal wear to Workshop Queue."),
    ("Underground Cap Lamp Low Battery / Gas Alarm", "HIGH", "VED-SOP-UG-08", "Low cap lamp charge & CO 35ppm alert on Dräger detector", "Switched to emergency reserve torch; evacuated heading cleanly; logged ventilation check."),
]

POLISHED_TOOLS = [
    ("Atlas Copco TEX 280PE", "Pneumatic Jackhammer", "6.0 bar air / 1,350 bpm / HAPS handle", "bp_jackhammer_tex280pe.jpg"),
    ("Fire Extinguisher Suite (ABC / CO2 / Class D)", "Fire Fighting Equipment", "PASS Method • Class D for Metal Fires • CO2 for Electrical", "bp_fire_extinguisher_pass.jpg"),
    ("Oleophilic Oil Spill Containment Kit (240L)", "Spill Response Kit", "Yellow Absorbent Booms, Pads, Sump Drain Mat, Disposal Bags", "bp_oil_spill_boom_kit.jpg"),
    ("Cordless LED Miner Cap Lamp + 4-Gas Detector", "Underground Lighting & PPE", "IP68 Cap Lamp, Reserve Torch, O2/CO/H2S/LEL Sensor", "bp_miner_cap_lamp_ppe.jpg"),
    ("One-Man-One-Lock LOTO Isolation Kit", "Zero-Energy Compliance Kit", "Scissor Hasp, Red Personal Padlock, Interlock Tag", "bp_loto_crusher_panel.jpg"),
]


def _write_simple_pdf(dest: Path, title: str, subtitle: str, sections: list[tuple[str, list[str]]]) -> None:
    """Writes a valid, crisp, printable multi-section PDF 1.4 document with zero external dependencies."""
    lines: list[tuple[str, int, str]] = [
        ("F2", 16, title),
        ("F1", 10, subtitle),
        ("F1", 9, "=" * 86),
    ]
    for heading, bullets in sections:
        lines.append(("F2", 12, ""))
        lines.append(("F2", 12, heading))
        for b in bullets:
            # Wrap long lines at ~84 chars
            words = b.split()
            cur = "- "
            for w in words:
                if len(cur) + len(w) + 1 > 84:
                    lines.append(("F1", 10, cur))
                    cur = "  " + w
                else:
                    cur += ("" if cur.endswith(" ") else " ") + w
            if cur.strip():
                lines.append(("F1", 10, cur))

    # Build PDF content stream
    def esc(s: str) -> str:
        safe = s.encode("ascii", "replace").decode("ascii")
        return safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    stream_cmds = ["BT", "48 760 Td"]
    y = 760
    for font, size, text in lines:
        if y < 56:
            break
        stream_cmds.append(f"/{font} {size} Tf")
        stream_cmds.append(f"({esc(text)}) Tj")
        step = size + 5
        stream_cmds.append(f"0 -{step} Td")
        y -= step
    stream_cmds.append("ET")
    content = "\n".join(stream_cmds).encode("ascii")

    objs: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
        f"6 0 obj\n<< /Length {len(content)} >>\nstream\n".encode("ascii") + content + b"\nendstream\nendobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for o in objs:
        offsets.append(len(out))
        out.extend(o)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))
    dest.write_bytes(bytes(out))


def generate_all():
    t0 = time.perf_counter()
    LAKE_DIR.mkdir(parents=True, exist_ok=True)
    PDF_DIR.mkdir(parents=True, exist_ok=True)
    if DB_PATH.exists():
        DB_PATH.unlink()

    conn = sqlite3.connect(str(DB_PATH))
    cur = conn.cursor()
    cur.executescript("""
        PRAGMA journal_mode = OFF;
        PRAGMA synchronous = OFF;
        PRAGMA temp_store = MEMORY;

        CREATE TABLE workforce_roster (
            worker_id TEXT PRIMARY KEY,
            full_name TEXT,
            employment_type TEXT,
            site_id TEXT,
            site_name TEXT,
            sector TEXT,
            role TEXT,
            primary_language TEXT,
            shift TEXT,
            skill_gap TEXT,
            tenure_days INTEGER
        );
        CREATE TABLE scada_telemetry (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            asset_id TEXT,
            site_id TEXT,
            metric_name TEXT,
            metric_value REAL,
            normal_min REAL,
            normal_max REAL,
            is_anomaly INTEGER,
            recorded_at TEXT
        );
        CREATE TABLE hazard_incidents_drona (
            drona_id TEXT PRIMARY KEY,
            site_id TEXT,
            sector TEXT,
            hazard_type TEXT,
            severity TEXT,
            sop_id TEXT,
            root_cause TEXT,
            verified_fix TEXT,
            shift TEXT
        );
        CREATE TABLE tools_and_ppe_inventory (
            serial_no TEXT PRIMARY KEY,
            tool_name TEXT,
            category TEXT,
            site_id TEXT,
            status TEXT,
            specs TEXT,
            blueprint_file TEXT
        );
    """)

    rng = random.Random(42)

    # 1. Workforce Roster: 104,000 rows (12,000 Permanent + 92,000 Contractual = 88.5% Contractual!)
    print("Generating 104,000 workforce_roster rows...", flush=True)
    batch = []
    for i in range(1, 104001):
        emp_type = "Permanent" if i <= 12000 else "Contractual"
        site_id, site_name, state, sector, site_lang = SITES[i % len(SITES)]
        name = f"{FIRST_NAMES[i % len(FIRST_NAMES)]} {LAST_NAMES[(i // 7) % len(LAST_NAMES)]}"
        role = ROLES[i % len(ROLES)]
        lang = site_lang if i % 3 != 0 else LANGUAGES[i % len(LANGUAGES)]
        shift = ("Shift A", "Shift B", "Shift C (Night)")[i % 3]
        gap = CERT_GAPS[0] if (emp_type == "Permanent" and i % 4 != 0) else CERT_GAPS[(i % (len(CERT_GAPS) - 1)) + 1]
        tenure = rng.randint(1, 180) if emp_type == "Contractual" else rng.randint(365, 5200)
        batch.append((f"WRK-{i:06d}", name, emp_type, site_id, site_name, sector, role, lang, shift, gap, tenure))
        if len(batch) >= 10000:
            cur.executemany("INSERT INTO workforce_roster VALUES (?,?,?,?,?,?,?,?,?,?,?)", batch)
            batch.clear()
    if batch:
        cur.executemany("INSERT INTO workforce_roster VALUES (?,?,?,?,?,?,?,?,?,?,?)", batch)

    # 2. SCADA Telemetry: 1,000,000 rows
    print("Generating 1,000,000 scada_telemetry rows...", flush=True)
    batch = []
    for i in range(1, 1000001):
        eq_idx = i % len(EQUIPMENT_TYPES)
        asset_id, _, metric, base, lo, hi = EQUIPMENT_TYPES[eq_idx]
        site_id = SITES[eq_idx % len(SITES)][0]
        is_anom = 1 if (i % 97 == 0) else 0
        val = round(base + (rng.uniform(-22, -12) if is_anom else rng.uniform(-3.0, 3.0)), 2)
        day = (i % 28) + 1
        hr = (i // 28) % 24
        mn = (i // 672) % 60
        batch.append((asset_id, site_id, metric, val, lo, hi, is_anom, f"2026-11-{day:02d} {hr:02d}:{mn:02d}:00"))
        if len(batch) >= 50000:
            cur.executemany(
                "INSERT INTO scada_telemetry (asset_id,site_id,metric_name,metric_value,normal_min,normal_max,is_anomaly,recorded_at) VALUES (?,?,?,?,?,?,?,?)",
                batch,
            )
            batch.clear()
    if batch:
        cur.executemany(
            "INSERT INTO scada_telemetry (asset_id,site_id,metric_name,metric_value,normal_min,normal_max,is_anomaly,recorded_at) VALUES (?,?,?,?,?,?,?,?)",
            batch,
        )

    # 3. Historical Hazards & DRONA Memory: 50,000 rows
    print("Generating 50,000 hazard_incidents_drona rows...", flush=True)
    batch = []
    for i in range(1, 50001):
        site_id, _, _, sector, _ = SITES[i % len(SITES)]
        hz, sev, sop_id, rc, fix = HAZARD_TEMPLATES[i % len(HAZARD_TEMPLATES)]
        shift = ("Shift A", "Shift B", "Shift C (Night)")[i % 3]
        batch.append((f"DRONA-2026-{i:05d}", site_id, sector, hz, sev, sop_id, rc, fix, shift))
        if len(batch) >= 10000:
            cur.executemany("INSERT INTO hazard_incidents_drona VALUES (?,?,?,?,?,?,?,?,?)", batch)
            batch.clear()
    if batch:
        cur.executemany("INSERT INTO hazard_incidents_drona VALUES (?,?,?,?,?,?,?,?,?)", batch)

    # 4. Tools & PPE Inventory: 50,000 rows
    print("Generating 50,000 tools_and_ppe_inventory rows...", flush=True)
    batch = []
    for i in range(1, 50001):
        tname, cat, specs, bp = POLISHED_TOOLS[i % len(POLISHED_TOOLS)]
        site_id = SITES[i % len(SITES)][0]
        status = "READY" if i % 11 != 0 else "INSPECTION_DUE"
        batch.append((f"EQP-{i:06d}", tname, cat, site_id, status, specs, bp))
        if len(batch) >= 10000:
            cur.executemany("INSERT INTO tools_and_ppe_inventory VALUES (?,?,?,?,?,?,?)", batch)
            batch.clear()
    if batch:
        cur.executemany("INSERT INTO tools_and_ppe_inventory VALUES (?,?,?,?,?,?,?)", batch)

    print("Creating fast lookup indexes...", flush=True)
    cur.executescript("""
        CREATE INDEX idx_roster_site ON workforce_roster(site_id, employment_type);
        CREATE INDEX idx_scada_asset ON scada_telemetry(asset_id, is_anomaly);
        CREATE INDEX idx_drona_hazard ON hazard_incidents_drona(hazard_type, severity);
        CREATE INDEX idx_tools_cat ON tools_and_ppe_inventory(category, site_id);
    """)
    conn.commit()
    conn.close()

    # 5. Generate Printable PDF Manuals & SOPs for All 5 Polished Demo Tools + Emergency Procedures
    pdfs_spec = [
        (
            "VED-SOP-FIRE-01_Fire_Extinguisher_Selection_and_PASS.pdf",
            "VEDANTA INTELLIGENCE (VI) — FIRE HAZARD & EXTINGUISHER STANDARD",
            "Document ID: VED-SOP-FIRE-01 | Mining, Aluminium & Zinc Operations (India)",
            [
                ("1. FIRST 10 SECONDS — ALARM & SIZE-UP", [
                    "PULL the nearest red Manual Call Point (MCP) Fire Alarm immediately and shout FIRE to warn coworkers.",
                    "Assess size and fuel: if the fire is larger than a waste bin, spreading rapidly, or emitting toxic smoke, EVACUATE IMMEDIATELY to the nearest Assembly Point and trigger CRITICAL Manager Alert.",
                ]),
                ("2. CHOOSING THE RIGHT FIRE EXTINGUISHER", [
                    "Class A (Wood/Paper/Cloth): Water or ABC Dry Chemical Powder.",
                    "Class B (Hydraulic Oil / Diesel / Solvents): Foam or ABC Dry Chemical Powder or CO2. NEVER use a straight water jet!",
                    "Class C / Electrical Panels (Crushers / Switchgear): CO2 (Black Band) or Clean Agent ONLY. NEVER water or foam!",
                    "Class D (Combustible Metals — Aluminium, Zinc, Magnesium in Smelters): Class D Dry Powder (Copper/NaCl) ONLY. Water causes violent steam/hydrogen explosion!",
                ]),
                ("3. HOW TO OPERATE — P.A.S.S. METHOD", [
                    "P - PULL the safety pin breaking the plastic tamper seal.",
                    "A - AIM the nozzle or horn low at the BASE of the flames from 2 to 3 meters upwind.",
                    "S - SQUEEZE the top operating lever slowly and evenly.",
                    "S - SWEEP side-to-side across the base of the fire until completely out; back away facing the area.",
                ]),
            ],
        ),
        (
            "VED-SOP-HSE-014_Oil_Spill_Boom_vs_Acid_Spill_Response.pdf",
            "VEDANTA INTELLIGENCE (VI) — SPILL CONTINGENCY & CONTAINMENT STANDARD",
            "Document ID: VED-SOP-HSE-014 | Oil Spill vs. Acid/Caustic Spill Protocol",
            [
                ("1. VISUAL VERIFICATION FIRST (OIL VS. ACID)", [
                    "NEVER touch, sniff closely, or wash down an unidentified liquid spill with pressurized water.",
                    "Hydraulic / Lube Oil Spill (Dark/Amber oily sheen): Trained field crew may contain with the 240L Oleophilic Oil Spill Kit.",
                    "Acid / Caustic Bayer Liquor Spill (Clear/Yellowish fuming, chemical tanks): DO NOT ATTEMPT CLEANUP. Evacuate 20m upwind and summon HazMat.",
                ]),
                ("2. HOW TO DEPLOY THE YELLOW ABSORBENT BOOM (OIL SPILL)", [
                    "Wear nitrile gloves, splash goggles, and anti-slip safety boots before approaching.",
                    "Lay the yellow cylindrical oleophilic absorbent booms in a closed overlapping ring around the outer edge of the oil slick.",
                    "Place a neoprene drain cover mat over the nearest dewatering sump grate to stop oil entering mine water.",
                    "Isolate the upstream hydraulic shutoff valve, lay white absorbent pads inside the ring, and bag soaked pads in red hazardous waste bags.",
                ]),
            ],
        ),
        (
            "VED-SOP-UG-08_Miner_Cap_Lamp_Torch_and_PPE_Standard.pdf",
            "VEDANTA INTELLIGENCE (VI) — CAP LAMP, TORCH, GAS DETECTOR & PPE GUIDE",
            "Document ID: VED-SOP-UG-08 | Day-1 New Joiner Onboarding Standard",
            [
                ("1. PRE-SHIFT CAP LAMP & EMERGENCY TORCH CHECK", [
                    "Verify cap lamp charge indicator is GREEN (>90% for 12-hour shift); test High Beam, Low Beam, and Emergency Strobe.",
                    "Clip cordless LED lamp securely into front helmet bracket; route cable neatly if using belt battery pack.",
                    "Keep intrinsically safe backup pocket torch in high-visibility vest left pocket for underground blackout egress.",
                ]),
                ("2. FULL-BODY PPE & 4-GAS DETECTOR DONNING", [
                    "Inspect hard hat shell, chin strap, ear muffs (85+ dB zones), safety glasses, and steel-toe metatarsal boots.",
                    "For work above 1.8m: untangle full-body harness, fasten leg and chest buckles (2-finger snug test), verify dorsal D-ring between shoulder blades.",
                    "Zero-calibrate 4-gas detector (O2 20.9%, CO 0ppm, H2S 0ppm, LEL 0%) in fresh air and clip inside breathing zone.",
                ]),
            ],
        ),
        (
            "VED-SOP-LOTO-01_One_Man_One_Lock_Crusher_Isolation.pdf",
            "VEDANTA INTELLIGENCE (VI) — LOCKOUT / TAGOUT (LOTO) COMPLIANCE",
            "Document ID: VED-SOP-LOTO-01 | Zero-Energy Verification Standard",
            [
                ("1. SIX-STEP ZERO-ENERGY LOTO SEQUENCE", [
                    "Notify affected shift operators and verify active e-PTW permit number.",
                    "Press red E-STOP and turn the yellow mechanical interlock switch 90 degrees clockwise to OFF/ISOLATED.",
                    "Attach multi-hole scissor hasp and lock with YOUR personal red padlock (One Man, One Lock — never share keys).",
                    "Attach signed Danger Do Not Operate tag with employee ID, phone, and timestamp.",
                    "Perform TRY-START verification (press green START button) to prove zero stored electrical/hydraulic energy.",
                ]),
            ],
        ),
        (
            "VED-SOP-BRK-280_Atlas_Copco_TEX_280PE_Field_Guide.pdf",
            "VEDANTA INTELLIGENCE (VI) — ATLAS COPCO TEX 280PE JACKHAMMER MANUAL",
            "Document ID: VED-SOP-BRK-280 | Level-1 Field Checks vs. Workshop Escalation",
            [
                ("1. ALLOWED LEVEL-1 FIELD CHECKS (FRONTLINE WORKERS)", [
                    "Confirm compressed-air manifold pressure is 5.5 to 6.5 bar and whip-check safety cable is locked across claw coupling.",
                    "Drain water trap / separator to prevent exhaust port icing during humid or monsoon shifts.",
                    "Verify inline pneumatic lubricator has ISO VG 32/46 pneumatic tool oil and check chisel shank retainer latch.",
                ]),
                ("2. WORKSHOP-ONLY BOUNDARY (AUTO-TICKET TO SAP PM)", [
                    "Frontline workers must NEVER open internal cylinder barrels, pistons, valve chests, or HAPS springs on site.",
                    "If weak impact blows persist after Level-1 air/oil checks, approve the pre-filled SAP PM Workshop Repair Request in VI.",
                ]),
            ],
        ),
    ]
    for fname, title, sub, secs in pdfs_spec:
        _write_simple_pdf(PDF_DIR / fname, title, sub, secs)
        # Also mirror markdown summary into scattered enterprise_corpus so RAG finds them instantly!
        md_dir = CORPUS_DIR / "sharepoint_sops"
        md_dir.mkdir(parents=True, exist_ok=True)
        md_path = md_dir / (fname.replace(".pdf", ".md"))
        md_lines = [f"# {title}", f"*{sub}*", f"Printable PDF: `/media/pdfs/{fname}`", ""]
        for h, bs in secs:
            md_lines.append(f"## {h}")
            md_lines.extend(f"- {b}" for b in bs)
            md_lines.append("")
        md_path.write_text("\n".join(md_lines), encoding="utf-8")

    # Write manifest summary JSON
    size_mb = round(DB_PATH.stat().st_size / (1024 * 1024), 2)
    manifest = {
        "total_rows": 1204000,
        "db_size_mb": size_mb,
        "tables": {
            "workforce_roster": 104000,
            "scada_telemetry": 1000000,
            "hazard_incidents_drona": 50000,
            "tools_and_ppe_inventory": 50000,
        },
        "workforce_split": {"permanent": 12000, "contractual": 92000, "contractual_pct": 88.5},
        "pdfs": [p[0] for p in pdfs_spec],
        "polished_tools": [t[0] for t in POLISHED_TOOLS],
        "generation_seconds": round(time.perf_counter() - t0, 2),
    }
    (LAKE_DIR / "lake_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"DONE! Generated 1,204,000 rows ({size_mb} MB SQLite) + {len(pdfs_spec)} PDFs in {manifest['generation_seconds']}s!", flush=True)


if __name__ == "__main__":
    generate_all()
