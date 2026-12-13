"""Simulation API: synchronous run, WebSocket live streaming, stop control, and run archive."""

from __future__ import annotations

import asyncio
import struct
import uuid

import numpy as np
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from app.models import SimulationRequest, SimulationSummary
from app.solver.cht_shell_solver import solve_transient_cht
from app.solver.cure_solver import evaluate_cure_and_verdict
from app.solver.oven_zones import default_plant_oven_spec
from app.state import workspace

router = APIRouter(prefix="/api/simulation", tags=["simulation"])


@router.get("/default-oven")
def get_default_oven() -> dict:
    """Return the default 104 m x 2.5 m x 1.9 m plant oven configuration."""
    return default_plant_oven_spec().model_dump()


@router.post("/run", response_model=SimulationSummary)
def run_simulation_sync(req: SimulationRequest) -> SimulationSummary:
    """Run Transient Shell CHT + BYK-Gardner Cure Solver synchronously and archive results."""
    if workspace.biw_mesh is None:
        raise HTTPException(status_code=400, detail="Load a BIW .stl geometry before running.")

    workspace.stop_requested = False
    workspace.oven_spec = req.oven
    workspace.refresh_properties(req.material, req.outer_gauge_mm, req.structural_gauge_mm)
    assert workspace.shielding is not None and workspace.vertex_props is not None

    cht_res = solve_transient_cht(
        mesh=workspace.biw_mesh,
        vertex_props=workspace.vertex_props,
        shielding=workspace.shielding,
        oven=req.oven,
        probes=workspace.probes,
        conveyor_speed_m_min=req.conveyor_speed_m_min,
        initial_temp_c=req.initial_biw_temp_c,
        dt_s=req.dt_s,
        cg_rtol=req.cg_rtol,
        cg_maxiter=req.cg_maxiter,
        stop_flag=lambda: workspace.stop_requested,
    )

    status, reason, probe_summaries = evaluate_cure_and_verdict(
        probes=workspace.probes,
        times_s=cht_res["times_s"],
        probe_curves_c=cht_res["probe_curves_c"],
        cure_window=req.cure_window,
    )

    run_id = f"run_{uuid.uuid4().hex[:10]}"
    summary = SimulationSummary(
        run_id=run_id,
        validation_status=status,  # type: ignore[arg-type]
        verdict_reason=reason,
        total_time_s=cht_res["total_time_s"],
        solve_wall_time_s=cht_res["solve_wall_time_s"],
        conveyor_speed_m_min=req.conveyor_speed_m_min,
        initial_biw_temp_c=req.initial_biw_temp_c,
        material=req.material,
        probe_summaries=probe_summaries,
        times_s=cht_res["times_s"],
        probe_curves_c=cht_res["probe_curves_c"],
    )
    workspace.last_summary = summary
    workspace.archive.save_run(summary, req, workspace.biw_mesh.name)
    return summary


@router.post("/stop")
def stop_simulation() -> dict:
    """Signal an active Transient CHT run to stop cleanly."""
    workspace.stop_requested = True
    return {"stop_requested": True}


@router.get("/runs")
def list_archived_runs(limit: int = 50) -> list[dict]:
    """List archived simulation runs from DuckDB."""
    return workspace.archive.list_runs(limit=limit)


@router.websocket("/ws/run")
async def websocket_run_simulation(ws: WebSocket) -> None:
    """
    Stream live Transient CHT progress:
    - Binary frames: [step: uint32, time_s: float32, biw_x_offset: float32, ...temps_c: float32[]]
    - JSON messages: {"type": "residual", ...} and {"type": "complete", "summary": {...}}
    """
    await ws.accept()
    try:
        payload = await ws.receive_json()
        req = SimulationRequest(**payload)

        if workspace.biw_mesh is None:
            await ws.send_json({"type": "error", "detail": "No BIW .stl loaded."})
            await ws.close()
            return

        workspace.stop_requested = False
        workspace.oven_spec = req.oven
        workspace.refresh_properties(req.material, req.outer_gauge_mm, req.structural_gauge_mm)
        assert workspace.shielding is not None and workspace.vertex_props is not None

        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[tuple[str, object]] = asyncio.Queue()

        def on_step(
            step: int,
            t_curr: float,
            biw_x_center: float,
            rel_res: float,
            frame_temps: np.ndarray | None,
        ) -> None:
            if step % 10 == 0 or step == 1:
                loop.call_soon_threadsafe(
                    queue.put_nowait,
                    (
                        "json",
                        {
                            "type": "residual",
                            "step": step,
                            "time_s": round(t_curr, 1),
                            "biw_x_m": round(biw_x_center, 2),
                            "residual": rel_res,
                        },
                    ),
                )
            if frame_temps is not None:
                header = struct.pack("<Iff", step, float(t_curr), float(biw_x_center))
                loop.call_soon_threadsafe(
                    queue.put_nowait,
                    ("bytes", header + frame_temps.tobytes()),
                )

        def run_solver_thread() -> SimulationSummary:
            cht_res = solve_transient_cht(
                mesh=workspace.biw_mesh,  # type: ignore[arg-type]
                vertex_props=workspace.vertex_props,  # type: ignore[arg-type]
                shielding=workspace.shielding,  # type: ignore[arg-type]
                oven=req.oven,
                probes=workspace.probes,
                conveyor_speed_m_min=req.conveyor_speed_m_min,
                initial_temp_c=req.initial_biw_temp_c,
                dt_s=req.dt_s,
                cg_rtol=req.cg_rtol,
                cg_maxiter=req.cg_maxiter,
                frame_stride=10,
                on_step=on_step,
                stop_flag=lambda: workspace.stop_requested,
            )
            status, reason, probe_summaries = evaluate_cure_and_verdict(
                probes=workspace.probes,
                times_s=cht_res["times_s"],
                probe_curves_c=cht_res["probe_curves_c"],
                cure_window=req.cure_window,
            )
            run_id = f"run_{uuid.uuid4().hex[:10]}"
            summary = SimulationSummary(
                run_id=run_id,
                validation_status=status,  # type: ignore[arg-type]
                verdict_reason=reason,
                total_time_s=cht_res["total_time_s"],
                solve_wall_time_s=cht_res["solve_wall_time_s"],
                conveyor_speed_m_min=req.conveyor_speed_m_min,
                initial_biw_temp_c=req.initial_biw_temp_c,
                material=req.material,
                probe_summaries=probe_summaries,
                times_s=cht_res["times_s"],
                probe_curves_c=cht_res["probe_curves_c"],
            )
            workspace.last_summary = summary
            workspace.archive.save_run(summary, req, workspace.biw_mesh.name)  # type: ignore[union-attr]
            return summary

        solver_task = asyncio.create_task(asyncio.to_thread(run_solver_thread))

        while not solver_task.done() or not queue.empty():
            try:
                kind, data = await asyncio.wait_for(queue.get(), timeout=0.05)
                if kind == "json":
                    await ws.send_json(data)
                else:
                    await ws.send_bytes(data)  # type: ignore[arg-type]
            except asyncio.TimeoutError:
                continue

        summary = await solver_task
        await ws.send_json({"type": "complete", "summary": summary.model_dump()})
    except WebSocketDisconnect:
        workspace.stop_requested = True
    except Exception as exc:
        await ws.send_json({"type": "error", "detail": str(exc)})
