"""Pydantic data models for Virtual EMT geometry, oven zones, probes, CHT solver, and curing."""

from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


MaterialType = Literal["steel", "aluminum", "mixed"]


class MaterialCard(BaseModel):
    """Thermophysical properties for BIW sheet metal."""

    name: str
    density_kg_m3: float = Field(..., gt=0)
    specific_heat_j_kg_k: float = Field(..., gt=0)
    thermal_conductivity_w_m_k: float = Field(..., gt=0)
    emissivity: float = Field(..., ge=0.05, le=1.0)


class OvenZoneConfig(BaseModel):
    """Configuration for a single oven zone or cooling exit tunnel."""

    id: str
    name: str
    zone_type: Literal["heating", "cooling"] = "heating"
    length_m: float = Field(..., gt=0)
    nozzle_temp_c: float
    nozzle_velocity_m_s: float = Field(..., ge=0)
    nozzle_area_m2: float = Field(0.0013, gt=0)
    nozzle_spacing_m: float = Field(0.40, gt=0.05)
    wall_temp_c: Optional[float] = None  # Defaults to nozzle_temp_c - 5°C for heating


class OvenSpec(BaseModel):
    """Parametric oven tunnel geometry and zone list."""

    total_length_m: float = Field(104.0, gt=0)
    width_m: float = Field(2.5, gt=0)
    height_m: float = Field(1.9, gt=0)
    zones: list[OvenZoneConfig]


class CureWindowConfig(BaseModel):
    """BYK-Gardner / paint supplier cure window specification."""

    t1_min: float = Field(20.0, gt=0, description="Reference cure time 1 (minutes)")
    T1_c: float = Field(180.0, description="Reference cure temp 1 (°C)")
    t2_min: float = Field(10.0, gt=0, description="Reference cure time 2 (minutes)")
    T2_c: float = Field(195.0, description="Reference cure temp 2 (°C)")
    T_act_c: float = Field(140.0, description="Paint activation temperature (°C)")
    T_max_c: float = Field(225.0, description="Over-bake ceiling temperature (°C)")
    activation_energy_kj_mol: Optional[float] = Field(
        None, ge=50.0, le=150.0, description="Optional explicit Ea (80-120 kJ/mol typical)"
    )


class VirtualProbe(BaseModel):
    """Virtual EMT thermocouple probe pinned to a BIW mesh vertex."""

    id: str
    name: str
    side: Literal["LH", "RH", "CENTER"] = "LH"
    position_m: list[float] = Field(..., min_length=3, max_length=3)
    vertex_index: int = Field(..., ge=0)
    thickness_mm: float = Field(0.8, gt=0.1, le=10.0)
    shielding_factor: float = Field(1.0, ge=0.2, le=1.0)


class SimulationRequest(BaseModel):
    """Full simulation run configuration with mandatory user-entered conveyor speed & T0."""

    conveyor_speed_m_min: float = Field(..., gt=0.1, le=30.0, description="Mandatory user input (m/min)")
    initial_biw_temp_c: float = Field(28.0, ge=-20.0, le=80.0, description="Initial BIW temp T0 (°C)")
    material: MaterialType = "steel"
    outer_gauge_mm: float = Field(0.8, ge=0.4, le=3.0)
    structural_gauge_mm: float = Field(2.0, ge=0.8, le=5.0)
    dt_s: float = Field(1.0, ge=0.2, le=5.0)
    cg_rtol: float = Field(1e-5, gt=0.0, le=1e-1)
    cg_maxiter: int = Field(40, ge=5, le=500)
    oven: OvenSpec
    cure_window: CureWindowConfig = CureWindowConfig()


class ProbeResultSummary(BaseModel):
    """Per-probe curing and peak temperature outcome."""

    probe_id: str
    probe_name: str
    peak_temp_c: float
    cure_index: float
    cure_pct: float
    time_above_act_s: float
    verdict: Literal["OK", "NG (Under-Cure)", "NG (Over-Bake)"]


class SimulationSummary(BaseModel):
    """Final validation result and metadata for a completed Virtual EMT run."""

    run_id: str
    validation_status: Literal["OK", "NG"]
    verdict_reason: str
    total_time_s: float
    solve_wall_time_s: float
    conveyor_speed_m_min: float
    initial_biw_temp_c: float
    material: str
    probe_summaries: list[ProbeResultSummary]
    times_s: list[float]
    probe_curves_c: dict[str, list[float]]
