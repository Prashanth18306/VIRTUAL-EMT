import { create } from "zustand";
import type {
  BiwGeometryMeta,
  CureWindowConfig,
  MaterialType,
  OvenSpec,
  OvenZoneConfig,
  SimulationSummary,
  TreeSelection,
  VirtualProbe,
} from "../types/simulation";

const DEFAULT_OVEN: OvenSpec = {
  total_length_m: 104.0,
  width_m: 2.5,
  height_m: 1.9,
  zones: [
    {
      id: "zone_1",
      name: "Zone 1 (Heat-Up)",
      zone_type: "heating",
      length_m: 26.0,
      nozzle_temp_c: 180.0,
      nozzle_velocity_m_s: 20.0,
      nozzle_area_m2: 0.0013,
      nozzle_spacing_m: 0.4,
      wall_temp_c: 175.0,
    },
    {
      id: "zone_2",
      name: "Zone 2 (Hold 1)",
      zone_type: "heating",
      length_m: 26.0,
      nozzle_temp_c: 205.0,
      nozzle_velocity_m_s: 18.0,
      nozzle_area_m2: 0.0013,
      nozzle_spacing_m: 0.4,
      wall_temp_c: 200.0,
    },
    {
      id: "zone_3",
      name: "Zone 3 (Hold 2)",
      zone_type: "heating",
      length_m: 26.0,
      nozzle_temp_c: 215.0,
      nozzle_velocity_m_s: 17.0,
      nozzle_area_m2: 0.0013,
      nozzle_spacing_m: 0.4,
      wall_temp_c: 210.0,
    },
    {
      id: "zone_4",
      name: "Zone 4 (Equalize)",
      zone_type: "heating",
      length_m: 26.0,
      nozzle_temp_c: 210.0,
      nozzle_velocity_m_s: 10.0,
      nozzle_area_m2: 0.0013,
      nozzle_spacing_m: 0.4,
      wall_temp_c: 205.0,
    },
    {
      id: "cooling_exit",
      name: "Cooling Exit",
      zone_type: "cooling",
      length_m: 15.0,
      nozzle_temp_c: 28.0,
      nozzle_velocity_m_s: 10.0,
      nozzle_area_m2: 0.0013,
      nozzle_spacing_m: 0.4,
      wall_temp_c: 28.0,
    },
  ],
};

interface SimulationStore {
  // Geometry buffers
  biwMeta: BiwGeometryMeta | null;
  positions: Float32Array | null;
  indices: Uint32Array | null;
  temperatures: Float32Array | null;
  biwAxialOffsetM: number;

  // View toggles
  showMeshEdges: boolean;
  showOvenWireframe: boolean;
  probePickMode: boolean;
  fitViewTrigger: number;

  // Selection & User Inputs
  selection: TreeSelection;
  conveyorSpeedMMin: string; // Mandatory user input (kept as string so user sees & edits explicitly)
  initialBiwTempC: number;
  material: MaterialType;
  outerGaugeMm: number;
  structuralGaugeMm: number;
  dtS: number;
  cgRtol: number;
  cgMaxIter: number;
  oven: OvenSpec;
  cureWindow: CureWindowConfig;

  // Run state
  isRunning: boolean;
  currentTimeS: number;
  validationStatus: "IDLE" | "RUNNING" | "OK" | "NG";
  consoleLines: string[];
  summary: SimulationSummary | null;

  // Actions
  setGeometry: (meta: BiwGeometryMeta, positions: Float32Array, indices: Uint32Array) => void;
  setTemperatures: (temps: Float32Array, biwXOffsetM: number, timeS: number) => void;
  setSelection: (sel: TreeSelection) => void;
  updateZone: (zoneId: string, patch: Partial<OvenZoneConfig>) => void;
  setConveyorSpeedMMin: (val: string) => void;
  setInitialBiwTempC: (val: number) => void;
  setMaterial: (val: MaterialType) => void;
  setOuterGaugeMm: (val: number) => void;
  setStructuralGaugeMm: (val: number) => void;
  setDtS: (val: number) => void;
  setCgRtol: (val: number) => void;
  setCgMaxIter: (val: number) => void;
  setCureWindow: (patch: Partial<CureWindowConfig>) => void;
  updateProbe: (probe: VirtualProbe) => void;
  toggleMeshEdges: () => void;
  toggleOvenWireframe: () => void;
  toggleProbePickMode: () => void;
  triggerFitView: () => void;
  setRunning: (running: boolean) => void;
  setValidationStatus: (status: "IDLE" | "RUNNING" | "OK" | "NG") => void;
  appendConsole: (line: string) => void;
  clearConsole: () => void;
  setSummary: (summary: SimulationSummary | null) => void;
}

export const useSimulationStore = create<SimulationStore>((set) => ({
  biwMeta: null,
  positions: null,
  indices: null,
  temperatures: null,
  biwAxialOffsetM: 0,

  showMeshEdges: true,
  showOvenWireframe: true,
  probePickMode: false,
  fitViewTrigger: 0,

  selection: { kind: "oven_zone", zoneId: "zone_1" },
  conveyorSpeedMMin: "4.8",
  initialBiwTempC: 28.0,
  material: "steel",
  outerGaugeMm: 0.8,
  structuralGaugeMm: 2.0,
  dtS: 1.0,
  cgRtol: 1e-5,
  cgMaxIter: 40,
  oven: DEFAULT_OVEN,
  cureWindow: {
    t1_min: 20.0,
    T1_c: 180.0,
    t2_min: 10.0,
    T2_c: 195.0,
    T_act_c: 140.0,
    T_max_c: 225.0,
    activation_energy_kj_mol: null,
  },

  isRunning: false,
  currentTimeS: 0,
  validationStatus: "IDLE",
  consoleLines: [
    "Virtual EMT Workbench initialized.",
    "Plant Oven Preset loaded: 104.0 m x 2.5 m x 1.9 m (4 Zones + Cooling Exit).",
    "Load a BIW .stl file or click 'Load Sample BIW' to begin.",
  ],
  summary: null,

  setGeometry: (meta, positions, indices) =>
    set((s) => ({
      biwMeta: meta,
      positions,
      indices,
      temperatures: new Float32Array(meta.num_vertices).fill(s.initialBiwTempC),
      biwAxialOffsetM: 0,
      currentTimeS: 0,
      summary: null,
      validationStatus: "IDLE",
    })),

  setTemperatures: (temps, biwXOffsetM, timeS) =>
    set({ temperatures: temps, biwAxialOffsetM: biwXOffsetM, currentTimeS: timeS }),

  setSelection: (selection) => set({ selection }),

  updateZone: (zoneId, patch) =>
    set((s) => {
      const zones = s.oven.zones.map((z) => (z.id === zoneId ? { ...z, ...patch } : z));
      const heatingLen = zones
        .filter((z) => z.zone_type === "heating")
        .reduce((acc, z) => acc + z.length_m, 0);
      return { oven: { ...s.oven, zones, total_length_m: Number(heatingLen.toFixed(2)) } };
    }),

  setConveyorSpeedMMin: (conveyorSpeedMMin) => set({ conveyorSpeedMMin }),
  setInitialBiwTempC: (initialBiwTempC) => set({ initialBiwTempC }),
  setMaterial: (material) => set({ material }),
  setOuterGaugeMm: (outerGaugeMm) => set({ outerGaugeMm }),
  setStructuralGaugeMm: (structuralGaugeMm) => set({ structuralGaugeMm }),
  setDtS: (dtS) => set({ dtS }),
  setCgRtol: (cgRtol) => set({ cgRtol }),
  setCgMaxIter: (cgMaxIter) => set({ cgMaxIter }),
  setCureWindow: (patch) => set((s) => ({ cureWindow: { ...s.cureWindow, ...patch } })),

  updateProbe: (probe) =>
    set((s) => {
      if (!s.biwMeta) return {};
      return {
        biwMeta: {
          ...s.biwMeta,
          probes: s.biwMeta.probes.map((p) => (p.id === probe.id ? probe : p)),
        },
      };
    }),

  toggleMeshEdges: () => set((s) => ({ showMeshEdges: !s.showMeshEdges })),
  toggleOvenWireframe: () => set((s) => ({ showOvenWireframe: !s.showOvenWireframe })),
  toggleProbePickMode: () => set((s) => ({ probePickMode: !s.probePickMode })),
  triggerFitView: () => set((s) => ({ fitViewTrigger: s.fitViewTrigger + 1 })),
  setRunning: (isRunning) => set({ isRunning }),
  setValidationStatus: (validationStatus) => set({ validationStatus }),
  appendConsole: (line) =>
    set((s) => ({ consoleLines: [...s.consoleLines.slice(-250), line] })),
  clearConsole: () => set({ consoleLines: [] }),
  setSummary: (summary) => set({ summary }),
}));
