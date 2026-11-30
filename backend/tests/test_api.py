"""Automated pytest suite for Vedanta Saathi Phase 1A framework."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


client = TestClient(app)


def _login(email: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": "vedanta123"})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_health_and_config():
    assert client.get("/api/health").status_code == 200
    cfg = client.get("/api/config").json()
    assert cfg["brand"]["app_name"] == "Vedanta Saathi"
    assert len(cfg["sub_agents"]) == 5
    assert len(cfg["mcp_catalog"]) == 8


def test_rbac_ticket_scoping_across_roles():
    client.post("/api/reset")
    worker_token = _login("ramesh.worker@vedanta-demo.com")
    sup_token = _login("vikram.supervisor@vedanta-demo.com")
    mgr_token = _login("priya.manager@vedanta-demo.com")

    w_tickets = client.get("/api/tickets", headers={"Authorization": f"Bearer {worker_token}"}).json()
    s_tickets = client.get("/api/tickets", headers={"Authorization": f"Bearer {sup_token}"}).json()
    m_tickets = client.get("/api/tickets", headers={"Authorization": f"Bearer {mgr_token}"}).json()

    assert w_tickets["rbac_scope"] == "USER:USR-101"
    assert w_tickets["count"] == 1
    assert s_tickets["rbac_scope"] == "SITE:SITE-OD-01"
    assert s_tickets["count"] == 2
    assert m_tickets["rbac_scope"] == "ALL_SITES"
    assert m_tickets["count"] == 3


def test_hazard_flow_creates_ticket_report_and_reusable_gif_cache():
    client.post("/api/reset")
    token = _login("ramesh.worker@vedanta-demo.com")
    headers = {"Authorization": f"Bearer {token}"}

    r1 = client.post(
        "/api/interact",
        headers=headers,
        json={"session_id": "SESS-TEST-1", "message": "Oil spill near conveyor belt 4!", "asset_id": "CRUSHER-PANEL-04"},
    )
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["intent"] == "hazard_mitigation"
    assert d1["ticket"]["ticket_id"].startswith("INC-2026-")
    assert d1["visual_guide"]["micro_gif"]["file_url"].endswith(".gif")

    # Verify printable HTML report renders cleanly
    rep = client.get(d1["ticket"]["report_html_url"])
    assert rep.status_code == 200
    assert d1["ticket"]["ticket_id"] in rep.text

    # Second call should reuse the cached micro-GIF
    g2 = client.get("/api/assets/guide/CRUSHER-PANEL-04/deploy_spill_boom?language=English").json()
    assert g2["micro_gif"]["reused_from_cache"] is True
    assert g2["micro_gif"]["hit_count"] >= 1


def test_multilingual_auto_detection_hindi_and_odia():
    token = _login("ramesh.worker@vedanta-demo.com")
    headers = {"Authorization": f"Bearer {token}"}

    hi = client.post("/api/interact", headers=headers, json={"session_id": "SESS-LANG", "message": "क्रशर मशीन कैसे चालू करें?"}).json()
    assert hi["language"] == "Hindi"

    od = client.post("/api/interact", headers=headers, json={"session_id": "SESS-LANG", "message": "ତେଲ ଲିକ୍ ହୋଇଛି, କଣ କରିବି?"}).json()
    assert od["language"] == "Odia"


def test_real_world_video_upload_geo_weather_and_on_demand_gif():
    client.post("/api/reset")
    token = _login("ramesh.worker@vedanta-demo.com")
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Geo + Weather endpoint
    geo = client.get("/api/geo/context?site_id=SITE-OD-01").json()
    assert geo["lat"] == 19.7082
    assert "weather" in geo and "temp_c" in geo["weather"]

    # 2. 10-second video clip upload
    res = client.post(
        "/api/interact/media",
        headers=headers,
        files={"file": ("conveyor_oil_leak_10s.mp4", b"fake-mp4-bytes-for-test", "video/mp4")},
        data={"message": "Active oil leak near conveyor!", "site_id": "SITE-OD-01", "lat": "19.7082", "lon": "83.3915"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["mime_type"] == "video/mp4"
    assert body["media_url"].endswith(".mp4")
    assert body["ticket"]["ticket_id"].startswith("INC-2026-")
    assert body["visual_guide"]["micro_gif"]["file_url"].endswith(".gif")

    # 3. Real-time custom micro-GIF generation -> second call hits shared cache
    g1 = client.post("/api/assets/generate", json={"target_label": "Turn Red Emergency Valve", "action_verb": "valve"}).json()
    assert g1["reused_from_cache"] is False
    g2 = client.post("/api/assets/generate", json={"target_label": "Turn Red Emergency Valve", "action_verb": "valve"}).json()
    assert g2["reused_from_cache"] is True

