"""Transient 3D Shell Conjugate Heat Transfer (CHT) Solver using Sparse Conjugate Gradient."""

from __future__ import annotations

import time
from typing import Callable, Optional

import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import cg

from app.geometry.stl_loader import BiwMeshData
from app.solver.oven_zones import compile_oven_zones, sample_zone_fields_for_nodes
from app.models import OvenSpec, VirtualProbe

SIGMA_SB = 5.670374419e-8  # Stefan-Boltzmann constant [W/(m²·K⁴)]


def build_conduction_matrix(
    mesh: BiwMeshData,
    k_mtl: np.ndarray,
    thickness_m: np.ndarray,
) -> sp.csr_matrix:
    """
    Assemble the symmetric positive semi-definite sparse shell conduction matrix K (N_v x N_v).
    For edge (i, j): G_ij = k_eff * delta_eff * edge_geom_factor.
    """
    n_v = len(mesh.vertices_m)
    i_idx = mesh.edge_i
    j_idx = mesh.edge_j

    k_eff = 0.5 * (k_mtl[i_idx] + k_mtl[j_idx])
    d_eff = 0.5 * (thickness_m[i_idx] + thickness_m[j_idx])
    g_ij = k_eff * d_eff * mesh.edge_geom_factor

    # Off-diagonals (-G_ij) and diagonal (+sum_j G_ij)
    rows = np.concatenate([i_idx, j_idx])
    cols = np.concatenate([j_idx, i_idx])
    vals = np.concatenate([-g_ij, -g_ij])

    diag = np.zeros(n_v, dtype=np.float64)
    np.add.at(diag, i_idx, g_ij)
    np.add.at(diag, j_idx, g_ij)

    all_rows = np.concatenate([rows, np.arange(n_v, dtype=np.int32)])
    all_cols = np.concatenate([cols, np.arange(n_v, dtype=np.int32)])
    all_vals = np.concatenate([vals, diag])

    return sp.csr_matrix((all_vals, (all_rows, all_cols)), shape=(n_v, n_v))


def solve_transient_cht(
    mesh: BiwMeshData,
    vertex_props: dict[str, np.ndarray],
    shielding: np.ndarray,
    oven: OvenSpec,
    probes: list[VirtualProbe],
    conveyor_speed_m_min: float,
    initial_temp_c: float = 28.0,
    dt_s: float = 1.0,
    cg_rtol: float = 1e-5,
    cg_maxiter: int = 40,
    frame_stride: int = 5,
    on_step: Optional[Callable[[int, float, float, float, np.ndarray | None], None]] = None,
    stop_flag: Optional[Callable[[], bool]] = None,
) -> dict:
    """
    Solve coupled transient conduction + forced convection + radiation as the BIW moves
    through the 104 m oven + cooling exit at `conveyor_speed_m_min`.

    Semi-implicit Backward Euler with linearized radiation:
      (C/dt + K + diag(h_eff * A)) * T^{n+1} = (C/dt)*T^n + (psi*h*A)*T_air + (h_rad*A)*T_wall

    Returns dictionary with `times_s`, `probe_curves_c`, `final_temps_c`, `solve_wall_time_s`,
    and `residuals`.
    """
    t_wall_start = time.perf_counter()

    v_conv = conveyor_speed_m_min / 60.0  # m/min -> m/s
    zones, total_oven_len_m = compile_oven_zones(oven)

    # Simulate until the rear of the BIW exits the cooling tunnel
    biw_length_m = float(mesh.bounds_max[0] - mesh.bounds_min[0])
    total_sim_time_s = (total_oven_len_m + biw_length_m * 0.25) / v_conv
    n_steps = max(int(np.ceil(total_sim_time_s / dt_s)), 1)

    n_v = len(mesh.vertices_m)
    areas = mesh.vertex_areas_m2
    thickness_m = vertex_props["thickness_m"]
    rho = vertex_props["rho"]
    cp = vertex_props["cp"]
    k_mtl = vertex_props["k_mtl"]
    eps = vertex_props["emissivity"]

    # Lumped thermal capacitance per node [J/K]
    cap = rho * cp * thickness_m * areas
    cap_over_dt = cap / dt_s

    k_mat = build_conduction_matrix(mesh, k_mtl, thickness_m)

    # Initial temperature field
    temp_c = np.full(n_v, initial_temp_c, dtype=np.float64)
    x0 = mesh.vertices_m[:, 0]

    times_s: list[float] = [0.0]
    probe_indices = [p.vertex_index for p in probes]
    probe_curves: dict[str, list[float]] = {
        p.id: [round(float(temp_c[p.vertex_index]), 2)] for p in probes
    }
    residuals: list[float] = []

    k_diag = k_mat.diagonal()

    for step in range(1, n_steps + 1):
        if stop_flag is not None and stop_flag():
            break

        t_curr = step * dt_s
        x_curr = x0 + v_conv * t_curr

        t_air, t_wall, h_conv = sample_zone_fields_for_nodes(x_curr, zones, ambient_c=28.0)

        # Effective convective coefficient with line-of-sight shielding
        h_conv_eff = shielding * h_conv

        # Linearized radiative heat transfer coefficient:
        # h_rad = eps * sigma * (T_wall_K^2 + T_K^2) * (T_wall_K + T_K)
        t_k = temp_c + 273.15
        t_wall_k = t_wall + 273.15
        h_rad = eps * SIGMA_SB * (t_wall_k ** 2 + t_k ** 2) * (t_wall_k + t_k)

        diag_add = cap_over_dt + (h_conv_eff + h_rad) * areas
        # Assemble A = K + diag(diag_add)
        a_mat = k_mat.copy()
        a_mat.setdiag(k_diag + diag_add)

        rhs = (
            cap_over_dt * temp_c
            + (h_conv_eff * areas) * t_air
            + (h_rad * areas) * t_wall
        )

        # Jacobi preconditioner for fast CG convergence on SPD diagonally dominant system
        inv_diag = 1.0 / np.maximum(a_mat.diagonal(), 1e-12)
        precond = sp.diags(inv_diag, format="csr")

        temp_next, _ = cg(a_mat, rhs, x0=temp_c, rtol=cg_rtol, maxiter=cg_maxiter, M=precond)

        max_delta = float(np.max(np.abs(temp_next - temp_c)))
        rel_res = max_delta / max(float(np.max(np.abs(temp_next))), 1.0)
        residuals.append(rel_res)
        temp_c = temp_next

        times_s.append(round(t_curr, 2))
        for p, v_idx in zip(probes, probe_indices):
            probe_curves[p.id].append(round(float(temp_c[v_idx]), 2))

        if on_step is not None:
            biw_x_center = float(np.mean(x_curr))
            frame_data = (
                temp_c.astype(np.float32)
                if (step % frame_stride == 0 or step == n_steps)
                else None
            )
            on_step(step, t_curr, biw_x_center, rel_res, frame_data)

    wall_elapsed = time.perf_counter() - t_wall_start
    return {
        "times_s": times_s,
        "probe_curves_c": probe_curves,
        "final_temps_c": temp_c.astype(np.float32),
        "solve_wall_time_s": round(wall_elapsed, 3),
        "residuals": residuals,
        "total_time_s": times_s[-1],
    }
