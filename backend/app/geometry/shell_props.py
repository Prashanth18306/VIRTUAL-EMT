"""Material cards and sheet-metal gauge thickness assignment for BIW shell meshes."""

from __future__ import annotations

import numpy as np
from app.models import MaterialCard, MaterialType

STEEL_CARD = MaterialCard(
    name="Steel (E-Coat Primed)",
    density_kg_m3=7850.0,
    specific_heat_j_kg_k=490.0,
    thermal_conductivity_w_m_k=45.0,
    emissivity=0.80,
)

ALUMINUM_CARD = MaterialCard(
    name="Aluminum (BIW Alloy)",
    density_kg_m3=2700.0,
    specific_heat_j_kg_k=900.0,
    thermal_conductivity_w_m_k=160.0,
    emissivity=0.35,
)


def get_material_card(material: MaterialType) -> MaterialCard:
    """Return the primary MaterialCard for steel or aluminum."""
    if material == "aluminum":
        return ALUMINUM_CARD
    return STEEL_CARD


def assign_vertex_properties(
    vertices_m: np.ndarray,
    shielding: np.ndarray,
    material: MaterialType = "steel",
    outer_gauge_mm: float = 0.8,
    structural_gauge_mm: float = 2.0,
) -> dict[str, np.ndarray]:
    """
    Assign per-vertex thickness (m), density, cp, thermal conductivity, and emissivity.

    Structural lower sills / rockers / underbody (low Z or shielded interior) receive
    `structural_gauge_mm` (1.5–2.5 mm); exposed outer closure panels (roof, hood, doors)
    receive `outer_gauge_mm` (0.7–1.2 mm).
    For 'mixed' material: outer upper closure panels use Aluminum, lower structure uses Steel.
    """
    n_verts = len(vertices_m)
    z_min = float(vertices_m[:, 2].min())
    z_max = float(vertices_m[:, 2].max())
    z_span = max(z_max - z_min, 1e-3)
    z_norm = (vertices_m[:, 2] - z_min) / z_span

    # Lower 28% of body height or heavily shielded regions represent rockers/sills/rails
    is_structural = (z_norm < 0.28) | (shielding < 0.50)

    thickness_m = np.where(
        is_structural,
        structural_gauge_mm * 1e-3,
        outer_gauge_mm * 1e-3,
    ).astype(np.float64)

    if material == "mixed":
        is_alum = z_norm >= 0.40
        rho = np.where(is_alum, ALUMINUM_CARD.density_kg_m3, STEEL_CARD.density_kg_m3)
        cp = np.where(is_alum, ALUMINUM_CARD.specific_heat_j_kg_k, STEEL_CARD.specific_heat_j_kg_k)
        k_mtl = np.where(
            is_alum,
            ALUMINUM_CARD.thermal_conductivity_w_m_k,
            STEEL_CARD.thermal_conductivity_w_m_k,
        )
        eps = np.where(is_alum, ALUMINUM_CARD.emissivity, STEEL_CARD.emissivity)
    else:
        card = get_material_card(material)
        rho = np.full(n_verts, card.density_kg_m3, dtype=np.float64)
        cp = np.full(n_verts, card.specific_heat_j_kg_k, dtype=np.float64)
        k_mtl = np.full(n_verts, card.thermal_conductivity_w_m_k, dtype=np.float64)
        eps = np.full(n_verts, card.emissivity, dtype=np.float64)

    return {
        "thickness_m": thickness_m,
        "rho": rho,
        "cp": cp,
        "k_mtl": k_mtl,
        "emissivity": eps,
        "is_structural": is_structural,
    }
