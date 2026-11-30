"""Geometry API: BIW STL upload, sample BIW generation, optional Oven STL, and probe picking."""

from __future__ import annotations

import numpy as np
from fastapi import APIRouter, File, HTTPException, Response, UploadFile
from pydantic import BaseModel
from scipy.spatial import cKDTree

from app.geometry.stl_loader import (
    generate_sample_biw_stl_bytes,
    load_biw_stl,
    rotate_biw_mesh,
)
from app.models import MaterialType, VirtualProbe
from app.state import workspace

router = APIRouter(prefix="/api/geometry", tags=["geometry"])


class RotateRequest(BaseModel):
    """Rotate the loaded BIW mesh around x, y, or z axis."""

    axis: str
    angle_deg: float = 90.0


class ProbeMoveRequest(BaseModel):
    """Snap a probe to the nearest BIW vertex from a 3D ray-cast hit point."""

    probe_id: str
    position_m: list[float]


def _geometry_metadata() -> dict:
    mesh = workspace.biw_mesh
    if mesh is None:
        return {"loaded": False}
    return {
        "loaded": True,
        "name": mesh.name,
        "num_vertices": int(len(mesh.vertices_m)),
        "num_faces": int(len(mesh.faces)),
        "bounds_min": mesh.bounds_min,
        "bounds_max": mesh.bounds_max,
        "unit_converted_from_mm": mesh.unit_converted_from_mm,
        "probes": [p.model_dump() for p in workspace.probes],
        "oven": workspace.oven_spec.model_dump(),
    }


@router.post("/upload-biw")
async def upload_biw_stl(
    file: UploadFile = File(...),
    material: MaterialType = "steel",
    outer_gauge_mm: float = 0.8,
    structural_gauge_mm: float = 2.0,
) -> dict:
    """Upload a BIW .stl file, normalize to meters, assign shell props, and auto-map 12 probes."""
    raw = await file.read()
    try:
        mesh = load_biw_stl(raw, filename=file.filename or "BIW_Body.stl")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse STL: {exc}") from exc

    workspace.set_biw_mesh(
        mesh,
        material=material,
        outer_gauge_mm=outer_gauge_mm,
        structural_gauge_mm=structural_gauge_mm,
    )
    return _geometry_metadata()


@router.post("/load-sample-biw")
def load_sample_biw(
    subdivisions: int = 3,
    material: MaterialType = "steel",
    outer_gauge_mm: float = 0.8,
    structural_gauge_mm: float = 2.0,
) -> dict:
    """Generate and load a sample multi-panel car BIW STL for immediate testing."""
    raw = generate_sample_biw_stl_bytes(subdivisions=subdivisions)
    mesh = load_biw_stl(raw, filename="Sample_BIW_Body.stl")
    workspace.set_biw_mesh(
        mesh,
        material=material,
        outer_gauge_mm=outer_gauge_mm,
        structural_gauge_mm=structural_gauge_mm,
    )
    return _geometry_metadata()


@router.get("/biw-buffers")
def get_biw_buffers() -> Response:
    """
    Return binary vertex positions (float32) and triangle indices (uint32) for Three.js:
    Header: [n_vertices: uint32, n_faces: uint32] followed by positions (3*N_v*f32) and faces (3*N_f*u32).
    """
    mesh = workspace.biw_mesh
    if mesh is None:
        raise HTTPException(status_code=404, detail="No BIW STL loaded.")

    verts_f32 = mesh.vertices_m.astype(np.float32).tobytes()
    faces_u32 = mesh.faces.astype(np.uint32).tobytes()
    header = np.array([len(mesh.vertices_m), len(mesh.faces)], dtype=np.uint32).tobytes()
    return Response(content=header + verts_f32 + faces_u32, media_type="application/octet-stream")


@router.get("/info")
def get_geometry_info() -> dict:
    """Return active BIW geometry metadata, 12 probes, and oven config."""
    return _geometry_metadata()


@router.post("/probes/move")
def move_probe(req: ProbeMoveRequest) -> VirtualProbe:
    """Reposition a virtual probe by snapping to the nearest vertex on the BIW mesh."""
    mesh = workspace.biw_mesh
    if mesh is None or workspace.shielding is None or workspace.vertex_props is None:
        raise HTTPException(status_code=404, detail="No BIW STL loaded.")

    tree = cKDTree(mesh.vertices_m)
    _, v_idx = tree.query(np.array(req.position_m, dtype=np.float64))
    v_idx = int(v_idx)

    for p in workspace.probes:
        if p.id == req.probe_id:
            p.vertex_index = v_idx
            p.position_m = [round(float(v), 4) for v in mesh.vertices_m[v_idx]]
            p.thickness_mm = round(float(workspace.vertex_props["thickness_m"][v_idx] * 1000.0), 2)
            p.shielding_factor = round(float(workspace.shielding[v_idx]), 3)
            return p

    raise HTTPException(status_code=404, detail=f"Probe '{req.probe_id}' not found.")


@router.post("/rotate")
def rotate_biw(req: RotateRequest) -> dict:
    """Rotate the BIW mesh by 90° around X, Y, or Z, recompute shielding and 12 probes."""
    if workspace.biw_mesh is None:
        raise HTTPException(status_code=404, detail="No BIW STL loaded.")
    rotated = rotate_biw_mesh(workspace.biw_mesh, axis=req.axis, angle_deg=req.angle_deg)
    workspace.set_biw_mesh(
        rotated,
        material=workspace.material,
        outer_gauge_mm=workspace.outer_gauge_mm,
        structural_gauge_mm=workspace.structural_gauge_mm,
    )
    return _geometry_metadata()


@router.post("/upload-oven")
async def upload_oven_stl(file: UploadFile = File(...)) -> dict:
    """Optional: store a custom Oven .stl file for wireframe visualization."""
    workspace.oven_stl_bytes = await file.read()
    return {"loaded": True, "filename": file.filename, "size_bytes": len(workspace.oven_stl_bytes)}
