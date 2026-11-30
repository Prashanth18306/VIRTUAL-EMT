"""STL geometry loader, unit normalization, mesh adjacency, and 12-probe auto-mapping."""

from __future__ import annotations

import io
from dataclasses import dataclass
from typing import Optional

import numpy as np
import trimesh
from scipy.spatial import cKDTree

from app.models import VirtualProbe


@dataclass
class BiwMeshData:
    """Processed BIW shell mesh ready for Transient CHT and 3D WebGL streaming."""

    name: str
    vertices_m: np.ndarray          # (N_v, 3) float32/float64 in meters
    faces: np.ndarray               # (N_f, 3) int32
    vertex_normals: np.ndarray      # (N_v, 3) float64
    vertex_areas_m2: np.ndarray     # (N_v,) float64 dual surface area per vertex
    edge_i: np.ndarray              # (N_e,) int32
    edge_j: np.ndarray              # (N_e,) int32
    edge_geom_factor: np.ndarray    # (N_e,) float64 (effective width / distance)
    bounds_min: list[float]
    bounds_max: list[float]
    unit_converted_from_mm: bool


# Normalized (x_frac, y_frac, z_frac) targets on a standard BIW bounding box.
# Car faces +X (nose-first into oven): X=0.0 (rear tailgate) -> X=1.0 (front bumper)
# Y: -0.5 (RH passenger side) -> +0.5 (LH driver side)
# Z: 0.0 (bottom sill) -> 1.0 (roof top)
STANDARD_12_PROBE_TARGETS: list[tuple[str, str, str, tuple[float, float, float]]] = [
    ("lh_hood", "LH HOOD", "LH", (0.82, 0.25, 0.56)),
    ("lh_fender", "LH FENDER", "LH", (0.80, 0.48, 0.48)),
    ("lh_front_door", "LH FRONT DOOR", "LH", (0.58, 0.49, 0.44)),
    ("lh_rear_door", "LH REAR DOOR", "LH", (0.36, 0.49, 0.44)),
    ("lh_qp", "LH Q/P", "LH", (0.17, 0.48, 0.52)),
    ("lh_tg", "LH T/G", "LH", (0.05, 0.22, 0.58)),
    ("rh_tg", "RH T/G", "RH", (0.05, -0.22, 0.58)),
    ("rh_qp", "RH Q/P", "RH", (0.17, -0.48, 0.52)),
    ("rh_rear_door", "RH REAR DOOR", "RH", (0.36, -0.49, 0.44)),
    ("rh_fr_door", "RH FR DOOR", "RH", (0.58, -0.49, 0.44)),
    ("rh_fender", "RH FENDER", "RH", (0.80, -0.48, 0.48)),
    ("rh_hood", "RH HOOD", "RH", (0.82, -0.25, 0.56)),
]


def load_biw_stl(
    file_bytes: bytes,
    filename: str = "BIW_Body.stl",
    skid_clearance_m: float = 0.15,
) -> BiwMeshData:
    """
    Parse binary or ASCII STL bytes, normalize units to meters, align along +X,
    and precompute dual vertex areas and edge conduction geometry factors.
    """
    loaded = trimesh.load(io.BytesIO(file_bytes), file_type="stl", force="mesh")
    if isinstance(loaded, trimesh.Scene):
        mesh = trimesh.util.concatenate(list(loaded.geometry.values()))
    else:
        mesh = loaded

    if not isinstance(mesh, trimesh.Trimesh) or len(mesh.faces) == 0:
        raise ValueError(f"Uploaded file '{filename}' contains no valid triangle faces.")

    mesh.merge_vertices()
    mesh.update_faces(mesh.nondegenerate_faces())

    verts = np.asarray(mesh.vertices, dtype=np.float64).copy()
    faces = np.asarray(mesh.faces, dtype=np.int32).copy()

    # Unit normalization: automotive BIWs are ~3.5–5.5 m long.
    # If max extent > 50, assume millimeters and convert to meters.
    extents = verts.max(axis=0) - verts.min(axis=0)
    unit_converted = False
    if float(extents.max()) > 50.0:
        verts *= 0.001
        extents *= 0.001
        unit_converted = True

    # Auto-orient BIW horizontally along +X:
    # Longest extent -> X (length), middle extent -> Y (width), shortest -> Z (height)
    order = np.argsort(extents)[::-1]  # [longest, middle, shortest]
    if not np.array_equal(order, np.array([0, 1, 2])):
        verts = verts[:, order]

    # Rotate 180 deg around Z so car nose faces +X (entering the oven)
    verts[:, 0] = -verts[:, 0]
    verts[:, 1] = -verts[:, 1]

    return _finalize_biw_mesh(
        verts=verts,
        faces=faces,
        filename=filename,
        skid_clearance_m=skid_clearance_m,
        unit_converted_from_mm=unit_converted,
    )


def rotate_biw_mesh(
    mesh: BiwMeshData,
    axis: str,
    angle_deg: float = 90.0,
    skid_clearance_m: float = 0.15,
) -> BiwMeshData:
    """Rotate BIW mesh around X, Y, or Z axis by angle_deg, re-center, and recompute normals."""
    verts = mesh.vertices_m.copy()
    center = 0.5 * (verts.min(axis=0) + verts.max(axis=0))
    verts -= center

    rad = np.deg2rad(angle_deg)
    c, s = float(np.cos(rad)), float(np.sin(rad))
    if axis.lower() == "x":
        rot = np.array([[1.0, 0.0, 0.0], [0.0, c, -s], [0.0, s, c]], dtype=np.float64)
    elif axis.lower() == "y":
        rot = np.array([[c, 0.0, s], [0.0, 1.0, 0.0], [-s, 0.0, c]], dtype=np.float64)
    elif axis.lower() == "z":
        rot = np.array([[c, -s, 0.0], [s, c, 0.0], [0.0, 0.0, 1.0]], dtype=np.float64)
    else:
        raise ValueError(f"Invalid rotation axis '{axis}'. Must be x, y, or z.")

    verts = verts @ rot.T
    return _finalize_biw_mesh(
        verts=verts,
        faces=mesh.faces,
        filename=mesh.name,
        skid_clearance_m=skid_clearance_m,
        unit_converted_from_mm=mesh.unit_converted_from_mm,
    )


def _finalize_biw_mesh(
    verts: np.ndarray,
    faces: np.ndarray,
    filename: str,
    skid_clearance_m: float,
    unit_converted_from_mm: bool,
) -> BiwMeshData:
    """Snap BIW to oven entrance (X_min=0, Y_center=0, Z_min=skid_clearance) and compute areas/edges."""
    v_min = verts.min(axis=0)
    v_max = verts.max(axis=0)
    verts[:, 0] -= v_min[0]
    verts[:, 1] -= 0.5 * (v_min[1] + v_max[1])
    verts[:, 2] -= v_min[2] - skid_clearance_m

    aligned_mesh = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
    vertex_normals = np.asarray(aligned_mesh.vertex_normals, dtype=np.float64)

    tri_areas = np.asarray(aligned_mesh.area_faces, dtype=np.float64)
    vertex_areas = np.zeros(len(verts), dtype=np.float64)
    np.add.at(vertex_areas, faces[:, 0], tri_areas / 3.0)
    np.add.at(vertex_areas, faces[:, 1], tri_areas / 3.0)
    np.add.at(vertex_areas, faces[:, 2], tri_areas / 3.0)
    vertex_areas = np.maximum(vertex_areas, 1e-8)

    edges = np.asarray(aligned_mesh.edges_unique, dtype=np.int32)
    edge_i = edges[:, 0]
    edge_j = edges[:, 1]
    edge_vecs = verts[edge_j] - verts[edge_i]
    edge_lens = np.maximum(np.linalg.norm(edge_vecs, axis=1), 1e-5)

    mean_area = float(np.mean(tri_areas)) if len(tri_areas) > 0 else 1e-4
    char_len = max(np.sqrt(mean_area), 1e-4)
    edge_geom_factor = np.clip(char_len / edge_lens, 0.25, 4.0)

    bounds_min = verts.min(axis=0).tolist()
    bounds_max = verts.max(axis=0).tolist()

    return BiwMeshData(
        name=filename,
        vertices_m=verts,
        faces=faces,
        vertex_normals=vertex_normals,
        vertex_areas_m2=vertex_areas,
        edge_i=edge_i,
        edge_j=edge_j,
        edge_geom_factor=edge_geom_factor,
        bounds_min=bounds_min,
        bounds_max=bounds_max,
        unit_converted_from_mm=unit_converted_from_mm,
    )


def auto_map_12_probes(
    mesh_data: BiwMeshData,
    shielding: np.ndarray,
    thickness_m: np.ndarray,
) -> list[VirtualProbe]:
    """Map the 12 standard plant Virtual EMT sensors onto nearest BIW surface vertices."""
    verts = mesh_data.vertices_m
    b_min = np.array(mesh_data.bounds_min, dtype=np.float64)
    b_max = np.array(mesh_data.bounds_max, dtype=np.float64)
    span = np.maximum(b_max - b_min, 1e-3)

    tree = cKDTree(verts)
    probes: list[VirtualProbe] = []

    for pid, name, side, (fx, fy_offset, fz) in STANDARD_12_PROBE_TARGETS:
        target = np.array(
            [
                b_min[0] + fx * span[0],
                0.0 + fy_offset * span[1],
                b_min[2] + fz * span[2],
            ],
            dtype=np.float64,
        )
        _, v_idx = tree.query(target)
        v_idx = int(v_idx)
        pos = verts[v_idx].tolist()
        probes.append(
            VirtualProbe(
                id=pid,
                name=name,
                side=side,  # type: ignore[arg-type]
                position_m=[round(p, 4) for p in pos],
                vertex_index=v_idx,
                thickness_mm=round(float(thickness_m[v_idx] * 1000.0), 2),
                shielding_factor=round(float(shielding[v_idx]), 3),
            )
        )

    return probes


def generate_sample_biw_stl_bytes(subdivisions: int = 3) -> bytes:
    """
    Generate a realistic multi-zone car Body-in-White (BIW) test STL (~4.4 m × 1.8 m × 1.45 m)
    with hood, cabin/roof, fenders, doors, quarter panels, tailgate, and lower sills.
    """
    parts: list[trimesh.Trimesh] = []

    # Underbody / floor pan & sills
    floor = trimesh.creation.box(extents=[4.2, 1.65, 0.14])
    floor.apply_translation([2.1, 0.0, 0.22])
    parts.append(floor)

    # Front engine bay / hood / fenders
    hood = trimesh.creation.box(extents=[1.35, 1.74, 0.48])
    hood.apply_translation([0.75, 0.0, 0.53])
    parts.append(hood)

    # Cabin / doors / roof / pillars
    cabin = trimesh.creation.box(extents=[2.15, 1.76, 0.85])
    cabin.apply_translation([2.40, 0.0, 0.88])
    parts.append(cabin)

    # Rear quarter panels & tailgate
    rear = trimesh.creation.box(extents=[0.95, 1.72, 0.62])
    rear.apply_translation([3.85, 0.0, 0.60])
    parts.append(rear)

    combined = trimesh.util.concatenate(parts)
    for _ in range(max(0, subdivisions)):
        combined = combined.subdivide()

    buf = io.BytesIO()
    combined.export(buf, file_type="stl")
    return buf.getvalue()
