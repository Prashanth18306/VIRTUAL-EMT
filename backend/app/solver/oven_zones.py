"""Parametric 104 m x 2.5 m x 1.9 m oven zones and Martin's jet impingement correlation."""

from __future__ import annotations

import math
from dataclasses import dataclass
import numpy as np

from app.models import OvenSpec, OvenZoneConfig


@dataclass
class ComputedZone:
    """Precomputed zone axial bounds and Martin's jet heat transfer coefficient."""

    id: str
    name: str
    zone_type: str
    x_start_m: float
    x_end_m: float
    nozzle_temp_c: float
    wall_temp_c: float
    nozzle_velocity_m_s: float
    h_conv_w_m2_k: float
    reynolds: float
    nusselt: float


def default_plant_oven_spec() -> OvenSpec:
    """Return the default 104 m x 2.5 m x 1.9 m 4-zone + Cooling Exit oven preset."""
    return OvenSpec(
        total_length_m=104.0,
        width_m=2.5,
        height_m=1.9,
        zones=[
            OvenZoneConfig(
                id="zone_1",
                name="Zone 1 (Heat-Up)",
                zone_type="heating",
                length_m=26.0,
                nozzle_temp_c=180.0,
                nozzle_velocity_m_s=20.0,
                nozzle_area_m2=0.0013,
                nozzle_spacing_m=0.40,
                wall_temp_c=175.0,
            ),
            OvenZoneConfig(
                id="zone_2",
                name="Zone 2 (Hold 1)",
                zone_type="heating",
                length_m=26.0,
                nozzle_temp_c=205.0,
                nozzle_velocity_m_s=18.0,
                nozzle_area_m2=0.0013,
                nozzle_spacing_m=0.40,
                wall_temp_c=200.0,
            ),
            OvenZoneConfig(
                id="zone_3",
                name="Zone 3 (Hold 2)",
                zone_type="heating",
                length_m=26.0,
                nozzle_temp_c=215.0,
                nozzle_velocity_m_s=17.0,
                nozzle_area_m2=0.0013,
                nozzle_spacing_m=0.40,
                wall_temp_c=210.0,
            ),
            OvenZoneConfig(
                id="zone_4",
                name="Zone 4 (Equalize)",
                zone_type="heating",
                length_m=26.0,
                nozzle_temp_c=210.0,
                nozzle_velocity_m_s=10.0,
                nozzle_area_m2=0.0013,
                nozzle_spacing_m=0.40,
                wall_temp_c=205.0,
            ),
            OvenZoneConfig(
                id="cooling_exit",
                name="Cooling Exit",
                zone_type="cooling",
                length_m=15.0,
                nozzle_temp_c=28.0,
                nozzle_velocity_m_s=10.0,
                nozzle_area_m2=0.0013,
                nozzle_spacing_m=0.40,
                wall_temp_c=28.0,
            ),
        ],
    )


def air_properties(T_air_c: float) -> tuple[float, float, float]:
    """Return (k_air [W/m·K], nu_air [m²/s], Pr) evaluated at T_air_c."""
    T_k = max(T_air_c + 273.15, 200.0)
    k_air = 0.0241 * (T_k / 273.15) ** 0.81
    nu_air = 1.46e-5 * ((T_k / 273.15) ** 1.5) * (273.15 + 110.0) / (T_k + 110.0)
    pr = 0.70
    return k_air, nu_air, pr


def compute_martin_jet_h(
    nozzle_velocity_m_s: float,
    nozzle_temp_c: float,
    nozzle_area_m2: float,
    nozzle_spacing_m: float = 0.40,
) -> tuple[float, float, float]:
    """
    Martin's turbulent jet impingement Nusselt correlation:
      Nu = 0.037 * Re^0.8 * Pr^0.33 * (H/D)^(-0.15)
    Returns (h [W/m²·K], Re, Nu). Falls back to natural convection (6 W/m²·K) if velocity ~ 0.
    """
    if nozzle_velocity_m_s <= 0.05:
        return 6.0, 0.0, 0.0

    d_nozzle = math.sqrt(4.0 * max(nozzle_area_m2, 1e-6) / math.pi)
    h_over_d = max(nozzle_spacing_m / d_nozzle, 1.0)
    k_air, nu_air, pr = air_properties(nozzle_temp_c)

    re = nozzle_velocity_m_s * d_nozzle / nu_air
    nu = 0.037 * (re ** 0.8) * (pr ** 0.33) * (h_over_d ** -0.15)
    h = max(nu * k_air / d_nozzle, 6.0)
    return h, re, nu


def compile_oven_zones(oven: OvenSpec) -> tuple[list[ComputedZone], float]:
    """Precompute axial [x_start, x_end] and Martin's h for every zone in the oven."""
    compiled: list[ComputedZone] = []
    x_cursor = 0.0

    for z in oven.zones:
        h, re, nu = compute_martin_jet_h(
            z.nozzle_velocity_m_s,
            z.nozzle_temp_c,
            z.nozzle_area_m2,
            z.nozzle_spacing_m,
        )
        wall_t = (
            z.wall_temp_c
            if z.wall_temp_c is not None
            else (z.nozzle_temp_c - 5.0 if z.zone_type == "heating" else z.nozzle_temp_c)
        )
        compiled.append(
            ComputedZone(
                id=z.id,
                name=z.name,
                zone_type=z.zone_type,
                x_start_m=x_cursor,
                x_end_m=x_cursor + z.length_m,
                nozzle_temp_c=z.nozzle_temp_c,
                wall_temp_c=wall_t,
                nozzle_velocity_m_s=z.nozzle_velocity_m_s,
                h_conv_w_m2_k=h,
                reynolds=re,
                nusselt=nu,
            )
        )
        x_cursor += z.length_m

    return compiled, x_cursor


def sample_zone_fields_for_nodes(
    x_nodes_m: np.ndarray,
    zones: list[ComputedZone],
    ambient_c: float = 28.0,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Vectorized lookup of (T_air_c, T_wall_c, h_conv) for every BIW node at axial position x_nodes_m.
    Nodes outside [0, total_length] receive ambient conditions.
    """
    n = len(x_nodes_m)
    t_air = np.full(n, ambient_c, dtype=np.float64)
    t_wall = np.full(n, ambient_c, dtype=np.float64)
    h_conv = np.full(n, 8.0, dtype=np.float64)

    for z in zones:
        mask = (x_nodes_m >= z.x_start_m) & (x_nodes_m < z.x_end_m)
        if np.any(mask):
            t_air[mask] = z.nozzle_temp_c
            t_wall[mask] = z.wall_temp_c
            h_conv[mask] = z.h_conv_w_m2_k

    return t_air, t_wall, h_conv
