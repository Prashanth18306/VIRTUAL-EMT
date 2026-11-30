"""In-memory active workspace state for loaded BIW mesh, probes, oven config, and results."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional

import numpy as np

from app.geometry.shell_props import assign_vertex_properties
from app.geometry.shielding import compute_convective_shielding
from app.geometry.stl_loader import BiwMeshData, auto_map_12_probes
from app.models import MaterialType, OvenSpec, SimulationSummary, VirtualProbe
from app.solver.oven_zones import default_plant_oven_spec
from app.storage.database import RunArchiveStore


@dataclass
class WorkspaceState:
    """Holds the currently loaded BIW geometry, probes, oven spec, and latest run."""

    biw_mesh: Optional[BiwMeshData] = None
    shielding: Optional[np.ndarray] = None
    vertex_props: Optional[dict[str, np.ndarray]] = None
    probes: list[VirtualProbe] = field(default_factory=list)
    oven_spec: OvenSpec = field(default_factory=default_plant_oven_spec)
    oven_stl_bytes: Optional[bytes] = None
    material: MaterialType = "steel"
    outer_gauge_mm: float = 0.8
    structural_gauge_mm: float = 2.0
    last_summary: Optional[SimulationSummary] = None
    stop_requested: bool = False
    archive: RunArchiveStore = field(default_factory=RunArchiveStore)

    def set_biw_mesh(
        self,
        mesh: BiwMeshData,
        material: MaterialType = "steel",
        outer_gauge_mm: float = 0.8,
        structural_gauge_mm: float = 2.0,
    ) -> None:
        """Register a loaded BIW STL mesh, compute shielding & shell properties, and map 12 probes."""
        self.biw_mesh = mesh
        self.material = material
        self.outer_gauge_mm = outer_gauge_mm
        self.structural_gauge_mm = structural_gauge_mm
        self.shielding = compute_convective_shielding(
            mesh.vertices_m, mesh.faces, mesh.vertex_normals
        )
        self.vertex_props = assign_vertex_properties(
            mesh.vertices_m,
            self.shielding,
            material=material,
            outer_gauge_mm=outer_gauge_mm,
            structural_gauge_mm=structural_gauge_mm,
        )
        self.probes = auto_map_12_probes(
            mesh, self.shielding, self.vertex_props["thickness_m"]
        )

    def refresh_properties(
        self,
        material: MaterialType,
        outer_gauge_mm: float,
        structural_gauge_mm: float,
    ) -> None:
        """Recompute per-vertex material & gauge properties without reloading STL."""
        if self.biw_mesh is None or self.shielding is None:
            return
        self.material = material
        self.outer_gauge_mm = outer_gauge_mm
        self.structural_gauge_mm = structural_gauge_mm
        self.vertex_props = assign_vertex_properties(
            self.biw_mesh.vertices_m,
            self.shielding,
            material=material,
            outer_gauge_mm=outer_gauge_mm,
            structural_gauge_mm=structural_gauge_mm,
        )
        for p in self.probes:
            p.thickness_mm = round(
                float(self.vertex_props["thickness_m"][p.vertex_index] * 1000.0), 2
            )


workspace = WorkspaceState()
