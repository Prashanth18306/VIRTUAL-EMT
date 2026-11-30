"""BYK-Gardner Equivalent Bake & Arrhenius Paint Curing Method Solver."""

from __future__ import annotations

import math
from app.models import CureWindowConfig, ProbeResultSummary, VirtualProbe

R_GAS = 8.314462618  # J/(mol·K)


def evaluate_cure_and_verdict(
    probes: list[VirtualProbe],
    times_s: list[float],
    probe_curves_c: dict[str, list[float]],
    cure_window: CureWindowConfig,
) -> tuple[str, str, list[ProbeResultSummary]]:
    """
    Evaluate BYK-Gardner Equivalent Bake Cure Index (CI) across the full heating + cooling
    curve and enforce the strict All-Probes-Must-Pass rule.

    - CI >= 1.0 (100%) and peak_temp <= T_max -> OK
    - peak_temp > T_max -> NG (Over-Bake)
    - CI < 1.0 -> NG (Under-Cure)
    """
    t1_k = cure_window.T1_c + 273.15
    t2_k = cure_window.T2_c + 273.15
    t_ref_s = cure_window.t1_min * 60.0
    t_ref_k = t1_k

    if cure_window.activation_energy_kj_mol is not None:
        b_slope = (cure_window.activation_energy_kj_mol * 1000.0) / R_GAS
    else:
        b_slope = math.log(cure_window.t1_min / cure_window.t2_min) / (1.0 / t1_k - 1.0 / t2_k)

    summaries: list[ProbeResultSummary] = []
    under_cure_probes: list[str] = []
    over_bake_probes: list[str] = []

    for probe in probes:
        temps = probe_curves_c.get(probe.id, [])
        if len(temps) < 2:
            summaries.append(
                ProbeResultSummary(
                    probe_id=probe.id,
                    probe_name=probe.name,
                    peak_temp_c=0.0,
                    cure_index=0.0,
                    cure_pct=0.0,
                    time_above_act_s=0.0,
                    verdict="NG (Under-Cure)",
                )
            )
            under_cure_probes.append(probe.name)
            continue

        ci = 0.0
        time_above_act = 0.0
        peak_temp = max(temps)

        for i in range(1, len(temps)):
            dt = times_s[i] - times_s[i - 1]
            t_mid_c = 0.5 * (temps[i] + temps[i - 1])
            if t_mid_c >= cure_window.T_act_c:
                time_above_act += dt
                t_mid_k = t_mid_c + 273.15
                ci += (dt / t_ref_s) * math.exp(b_slope * (1.0 / t_ref_k - 1.0 / t_mid_k))

        if peak_temp > cure_window.T_max_c:
            verdict = "NG (Over-Bake)"
            over_bake_probes.append(f"{probe.name} ({peak_temp:.1f}°C)")
        elif ci < 1.0:
            verdict = "NG (Under-Cure)"
            under_cure_probes.append(f"{probe.name} (CI={ci*100:.1f}%)")
        else:
            verdict = "OK"

        summaries.append(
            ProbeResultSummary(
                probe_id=probe.id,
                probe_name=probe.name,
                peak_temp_c=round(peak_temp, 2),
                cure_index=round(ci, 4),
                cure_pct=round(ci * 100.0, 1),
                time_above_act_s=round(time_above_act, 1),
                verdict=verdict,  # type: ignore[arg-type]
            )
        )

    if over_bake_probes:
        overall = "NG"
        reason = f"Over-Bake detected on: {', '.join(over_bake_probes)} (limit {cure_window.T_max_c}°C)"
    elif under_cure_probes:
        overall = "NG"
        reason = f"Under-Cure detected on: {', '.join(under_cure_probes)} (CI < 100%)"
    else:
        overall = "OK"
        min_ci = min(s.cure_pct for s in summaries) if summaries else 0.0
        max_peak = max(s.peak_temp_c for s in summaries) if summaries else 0.0
        reason = f"All {len(summaries)} probes passed (min CI={min_ci:.1f}%, max peak={max_peak:.1f}°C)"

    return overall, reason, summaries
