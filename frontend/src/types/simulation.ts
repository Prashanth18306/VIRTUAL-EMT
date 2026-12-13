export type MaterialType = "steel" | "aluminum" | "mixed";

export type TreeSelection =
  | { kind: "geometry_biw" }
  | { kind: "continua_physics" }
  | { kind: "material" }
  | { kind: "solver_unsteady" }
  | { kind: "solver_pcg" }
  | { kind: "oven_zone"; zoneId: string }
  | { kind: "probes_group" }
  | { kind: "probe"; probeId: string }
  | { kind: "ai_maintenance" };

export interface OvenZoneConfig {
  id: string;
  name: string;
  zone_type: "heating" | "cooling";
  length_m: number;
  nozzle_temp_c: number;
  nozzle_velocity_m_s: number;
  nozzle_area_m2: number;
  nozzle_spacing_m: number;
  wall_temp_c: number | null;
}

export interface OvenSpec {
  total_length_m: number;
  width_m: number;
  height_m: number;
  zones: OvenZoneConfig[];
}

export interface CureWindowConfig {
  t1_min: number;
  T1_c: number;
  t2_min: number;
  T2_c: number;
  T_act_c: number;
  T_max_c: number;
  activation_energy_kj_mol: number | null;
}

export interface VirtualProbe {
  id: string;
  name: string;
  side: "LH" | "RH" | "CENTER";
  position_m: [number, number, number];
  vertex_index: number;
  thickness_mm: number;
  shielding_factor: number;
}

export interface ProbeResultSummary {
  probe_id: string;
  probe_name: string;
  peak_temp_c: number;
  cure_index: number;
  cure_pct: number;
  time_above_act_s: number;
  verdict: "OK" | "NG (Under-Cure)" | "NG (Over-Bake)";
}

export interface SimulationSummary {
  run_id: string;
  validation_status: "OK" | "NG";
  verdict_reason: string;
  total_time_s: number;
  solve_wall_time_s: number;
  conveyor_speed_m_min: number;
  initial_biw_temp_c: number;
  material: string;
  probe_summaries: ProbeResultSummary[];
  times_s: number[];
  probe_curves_c: Record<string, number[]>;
}

export interface BiwGeometryMeta {
  loaded: boolean;
  name: string;
  num_vertices: number;
  num_faces: number;
  bounds_min: [number, number, number];
  bounds_max: [number, number, number];
  unit_converted_from_mm: boolean;
  probes: VirtualProbe[];
  oven: OvenSpec;
}
