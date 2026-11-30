"""Automated verification tests for Virtual EMT STL loader, Transient CHT, Cure solver, and API."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from app.geometry.shell_props import assign_vertex_properties
from app.geometry.shielding import compute_convective_shielding
from app.geometry.stl_loader import (
    auto_map_12_probes,
    generate_sample_biw_stl_bytes,
    load_biw_stl,
)
from app.main import app
from app.models import CureWindowConfig
from app.solver.cht_shell_solver import solve_transient_cht
from app.solver.cure_solver import evaluate_cure_and_verdict
from app.solver.oven_zones import compute_martin_jet_h, default_plant_oven_spec


def test_martin_jet_velocity_scaling() -> None:
    """Verify Martin's jet correlation scales h ~ V^0.8."""
    h_20, re_20, _ = compute_martin_jet_h(20.0, 180.0, 0.0013, 0.40)
    h_10, re_10, _ = compute_martin_jet_h(10.0, 180.0, 0.0013, 0.40)
    assert re_20 > 10000
    assert re_10 > 10000
    ratio = h_20 / h_10
    assert 1.70 < ratio < 1.78  # 2^0.8 = 1.741


def test_stl_import_and_12_probes() -> None:
    """Verify sample BIW STL loads, aligns along +X, and maps all 12 standard probes."""
    raw = generate_sample_biw_stl_bytes(subdivisions=2)
    mesh = load_biw_stl(raw, filename="test_biw.stl")
    assert len(mesh.faces) >= 768
    assert mesh.bounds_max[0] > 3.5

    shielding = compute_convective_shielding(mesh.vertices_m, mesh.faces, mesh.vertex_normals)
    assert float(shielding.min()) >= 0.35
    assert float(shielding.max()) <= 1.0

    props = assign_vertex_properties(mesh.vertices_m, shielding, material="steel")
    probes = auto_map_12_probes(mesh, shielding, props["thickness_m"])
    assert len(probes) == 12
    names = {p.name for p in probes}
    assert {"LH HOOD", "LH FENDER", "LH FRONT DOOR", "LH T/G", "RH T/G", "RH HOOD"}.issubset(names)


def test_transient_cht_and_cure_verdicts() -> None:
    """Verify OK at nominal speed, NG (Under-Cure) at high speed, and NG (Over-Bake) at high temp."""
    raw = generate_sample_biw_stl_bytes(subdivisions=2)
    mesh = load_biw_stl(raw, filename="test_biw.stl")
    shielding = compute_convective_shielding(mesh.vertices_m, mesh.faces, mesh.vertex_normals)
    props = assign_vertex_properties(mesh.vertices_m, shielding, material="steel")
    probes = auto_map_12_probes(mesh, shielding, props["thickness_m"])
    oven = default_plant_oven_spec()
    cure_win = CureWindowConfig()

    # 1. Nominal run -> OK
    res_ok = solve_transient_cht(
        mesh, props, shielding, oven, probes, conveyor_speed_m_min=4.8, initial_temp_c=28.0, dt_s=2.0
    )
    status_ok, _, summaries_ok = evaluate_cure_and_verdict(
        probes, res_ok["times_s"], res_ok["probe_curves_c"], cure_win
    )
    assert status_ok == "OK"
    assert all(s.verdict == "OK" for s in summaries_ok)

    # 2. High conveyor speed (16 m/min -> short dwell) -> NG (Under-Cure)
    res_fast = solve_transient_cht(
        mesh, props, shielding, oven, probes, conveyor_speed_m_min=16.0, initial_temp_c=28.0, dt_s=2.0
    )
    status_fast, _, summaries_fast = evaluate_cure_and_verdict(
        probes, res_fast["times_s"], res_fast["probe_curves_c"], cure_win
    )
    assert status_fast == "NG"
    assert any(s.verdict == "NG (Under-Cure)" for s in summaries_fast)

    # 3. Excessive Zone 3 temp (250°C) -> NG (Over-Bake)
    oven_hot = default_plant_oven_spec()
    oven_hot.zones[2].nozzle_temp_c = 250.0
    oven_hot.zones[2].wall_temp_c = 245.0
    res_hot = solve_transient_cht(
        mesh, props, shielding, oven_hot, probes, conveyor_speed_m_min=4.8, initial_temp_c=28.0, dt_s=2.0
    )
    status_hot, _, summaries_hot = evaluate_cure_and_verdict(
        probes, res_hot["times_s"], res_hot["probe_curves_c"], cure_win
    )
    assert status_hot == "NG"
    assert any(s.verdict == "NG (Over-Bake)" for s in summaries_hot)


def test_fastapi_endpoints_end_to_end() -> None:
    """Verify REST endpoints load sample BIW, stream binary buffers, run CHT, and archive to DuckDB."""
    client = TestClient(app)

    r_health = client.get("/health")
    assert r_health.status_code == 200
    assert r_health.json()["status"] == "ok"

    r_sample = client.post("/api/geometry/load-sample-biw?subdivisions=2")
    assert r_sample.status_code == 200
    meta = r_sample.json()
    assert meta["loaded"] is True
    assert len(meta["probes"]) == 12

    r_buf = client.get("/api/geometry/biw-buffers")
    assert r_buf.status_code == 200
    header = np.frombuffer(r_buf.content[:8], dtype=np.uint32)
    assert header[0] == meta["num_vertices"]
    assert header[1] == meta["num_faces"]

    oven_dict = client.get("/api/simulation/default-oven").json()
    r_run = client.post(
        "/api/simulation/run",
        json={
            "conveyor_speed_m_min": 4.8,
            "initial_biw_temp_c": 28.0,
            "material": "steel",
            "outer_gauge_mm": 0.8,
            "structural_gauge_mm": 2.0,
            "dt_s": 2.0,
            "oven": oven_dict,
        },
    )
    assert r_run.status_code == 200
    summary = r_run.json()
    assert summary["validation_status"] == "OK"
    assert len(summary["probe_summaries"]) == 12

    r_runs = client.get("/api/simulation/runs")
    assert r_runs.status_code == 200
    assert any(r["run_id"] == summary["run_id"] for r in r_runs.json())
