import React from "react";
import { useSimulationStore } from "../store/simulationStore";
import type { MaterialType } from "../types/simulation";

interface PropRowProps {
  label: string;
  children: React.ReactNode;
}

const PropRow: React.FC<PropRowProps> = ({ label, children }) => (
  <tr className="border-b border-[#e2e8f0]">
    <td className="py-1 px-2 text-[#334155] bg-[#f8fafc] border-r border-[#e2e8f0] w-[52%] font-normal">
      {label}
    </td>
    <td className="py-0.5 px-1.5 bg-white">{children}</td>
  </tr>
);

const inputClass =
  "w-full px-1.5 py-0.5 text-[11px] font-mono bg-white border border-transparent focus:border-[#3b82f6] focus:outline-none rounded-sm";

export const PropertiesPanel: React.FC = () => {
  const {
    selection,
    oven,
    conveyorSpeedMMin,
    initialBiwTempC,
    material,
    outerGaugeMm,
    structuralGaugeMm,
    dtS,
    cgRtol,
    cgMaxIter,
    cureWindow,
    biwMeta,
    updateZone,
    setConveyorSpeedMMin,
    setInitialBiwTempC,
    setMaterial,
    setOuterGaugeMm,
    setStructuralGaugeMm,
    setDtS,
    setCgRtol,
    setCgMaxIter,
    setCureWindow,
  } = useSimulationStore();

  const selectedZone =
    selection.kind === "oven_zone"
      ? oven.zones.find((z) => z.id === selection.zoneId) ?? oven.zones[0]
      : null;

  const selectedProbe =
    selection.kind === "probe" && biwMeta
      ? biwMeta.probes.find((p) => p.id === selection.probeId) ?? null
      : null;

  return (
    <div className="h-full w-full bg-white overflow-y-auto text-[11px]">
      {/* Global Mandatory Conveyor & Initial Temp Section */}
      <div className="bg-[#e8edf5] px-2 py-1 font-semibold text-[#1e293b] border-b border-[#cbd5e1]">
        Line &amp; Initial Conditions (User Input)
      </div>
      <table className="w-full border-collapse">
        <tbody>
          <PropRow label="Conveyor Speed (m/min)">
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="30"
              value={conveyorSpeedMMin}
              onChange={(e) => setConveyorSpeedMMin(e.target.value)}
              className={`${inputClass} ${
                !conveyorSpeedMMin || Number(conveyorSpeedMMin) <= 0
                  ? "border-[#dc2626] bg-[#fef2f2]"
                  : ""
              }`}
            />
          </PropRow>
          <PropRow label="Initial BIW Temp T₀ (°C)">
            <input
              type="number"
              step="1"
              value={initialBiwTempC}
              onChange={(e) => setInitialBiwTempC(Number(e.target.value))}
              className={inputClass}
            />
          </PropRow>
        </tbody>
      </table>

      {/* Zone Properties */}
      {selectedZone && (
        <>
          <div className="bg-[#e8edf5] px-2 py-1 font-semibold text-[#1e293b] border-y border-[#cbd5e1]">
            Input — {selectedZone.name}
          </div>
          <table className="w-full border-collapse">
            <tbody>
              <PropRow label="Nozzle Temp (°C)">
                <input
                  type="number"
                  step="1"
                  value={selectedZone.nozzle_temp_c}
                  onChange={(e) =>
                    updateZone(selectedZone.id, {
                      nozzle_temp_c: Number(e.target.value),
                      wall_temp_c:
                        selectedZone.zone_type === "heating"
                          ? Number(e.target.value) - 5
                          : Number(e.target.value),
                    })
                  }
                  className={inputClass}
                />
              </PropRow>
              <PropRow label="Nozzle Velocity (m/s)">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={selectedZone.nozzle_velocity_m_s}
                  onChange={(e) =>
                    updateZone(selectedZone.id, {
                      nozzle_velocity_m_s: Number(e.target.value),
                    })
                  }
                  className={inputClass}
                />
              </PropRow>
              <PropRow label="Nozzle Area (m²)">
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={selectedZone.nozzle_area_m2}
                  onChange={(e) =>
                    updateZone(selectedZone.id, {
                      nozzle_area_m2: Number(e.target.value),
                    })
                  }
                  className={inputClass}
                />
              </PropRow>
              <PropRow label="Nozzle Spacing H (m)">
                <input
                  type="number"
                  step="0.05"
                  min="0.1"
                  value={selectedZone.nozzle_spacing_m}
                  onChange={(e) =>
                    updateZone(selectedZone.id, {
                      nozzle_spacing_m: Number(e.target.value),
                    })
                  }
                  className={inputClass}
                />
              </PropRow>
              <PropRow label="Zone Length (m)">
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={selectedZone.length_m}
                  onChange={(e) =>
                    updateZone(selectedZone.id, {
                      length_m: Number(e.target.value),
                    })
                  }
                  className={inputClass}
                />
              </PropRow>
            </tbody>
          </table>
        </>
      )}

      {/* Material & Shell Gauge Section */}
      <div className="bg-[#e8edf5] px-2 py-1 font-semibold text-[#1e293b] border-y border-[#cbd5e1]">
        Material &amp; Sheet Gauge
      </div>
      <table className="w-full border-collapse">
        <tbody>
          <PropRow label="BIW Material">
            <select
              value={material}
              onChange={(e) => setMaterial(e.target.value as MaterialType)}
              className={inputClass}
            >
              <option value="steel">Steel (ε=0.80, cp=490)</option>
              <option value="aluminum">Aluminum (ε=0.35, cp=900)</option>
              <option value="mixed">Mixed (Al Outer / Steel Struct)</option>
            </select>
          </PropRow>
          <PropRow label="Outer Panel Gauge (mm)">
            <input
              type="number"
              step="0.1"
              min="0.4"
              max="3.0"
              value={outerGaugeMm}
              onChange={(e) => setOuterGaugeMm(Number(e.target.value))}
              className={inputClass}
            />
          </PropRow>
          <PropRow label="Sill/Rocker Gauge (mm)">
            <input
              type="number"
              step="0.1"
              min="0.8"
              max="5.0"
              value={structuralGaugeMm}
              onChange={(e) => setStructuralGaugeMm(Number(e.target.value))}
              className={inputClass}
            />
          </PropRow>
        </tbody>
      </table>

      {/* Cure Window Section */}
      <div className="bg-[#e8edf5] px-2 py-1 font-semibold text-[#1e293b] border-y border-[#cbd5e1]">
        BYK-Gardner Cure Window
      </div>
      <table className="w-full border-collapse">
        <tbody>
          <PropRow label="Point 1 (min @ °C)">
            <div className="flex gap-1">
              <input
                type="number"
                value={cureWindow.t1_min}
                onChange={(e) => setCureWindow({ t1_min: Number(e.target.value) })}
                className={inputClass}
              />
              <input
                type="number"
                value={cureWindow.T1_c}
                onChange={(e) => setCureWindow({ T1_c: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
          </PropRow>
          <PropRow label="Point 2 (min @ °C)">
            <div className="flex gap-1">
              <input
                type="number"
                value={cureWindow.t2_min}
                onChange={(e) => setCureWindow({ t2_min: Number(e.target.value) })}
                className={inputClass}
              />
              <input
                type="number"
                value={cureWindow.T2_c}
                onChange={(e) => setCureWindow({ T2_c: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
          </PropRow>
          <PropRow label="Activation Temp (°C)">
            <input
              type="number"
              value={cureWindow.T_act_c}
              onChange={(e) => setCureWindow({ T_act_c: Number(e.target.value) })}
              className={inputClass}
            />
          </PropRow>
          <PropRow label="Over-Bake Ceiling (°C)">
            <input
              type="number"
              value={cureWindow.T_max_c}
              onChange={(e) => setCureWindow({ T_max_c: Number(e.target.value) })}
              className={inputClass}
            />
          </PropRow>
        </tbody>
      </table>

      {/* Selected Probe Details */}
      {selectedProbe && (
        <>
          <div className="bg-[#fee2e2] px-2 py-1 font-semibold text-[#7f1d1d] border-y border-[#fca5a5]">
            Probe — {selectedProbe.name}
          </div>
          <table className="w-full border-collapse">
            <tbody>
              <PropRow label="Vertex Index">
                <span className="font-mono px-1.5">{selectedProbe.vertex_index}</span>
              </PropRow>
              <PropRow label="Local Gauge (mm)">
                <span className="font-mono px-1.5">{selectedProbe.thickness_mm}</span>
              </PropRow>
              <PropRow label="Shielding Factor (ψ)">
                <span className="font-mono px-1.5">{selectedProbe.shielding_factor}</span>
              </PropRow>
            </tbody>
          </table>
        </>
      )}

      {/* Implicit Unsteady Solver Controls */}
      {selection.kind === "solver_unsteady" && (
        <>
          <div className="bg-[#e0f2fe] px-2 py-1 font-semibold text-[#0c4a6e] border-y border-[#7dd3fc]">
            Implicit Unsteady — Time Step
          </div>
          <table className="w-full border-collapse">
            <tbody>
              <PropRow label="Time Step Δt (s)">
                <input
                  type="number"
                  step="0.2"
                  min="0.2"
                  max="5.0"
                  value={dtS}
                  onChange={(e) => setDtS(Number(e.target.value))}
                  className={inputClass}
                />
              </PropRow>
            </tbody>
          </table>
        </>
      )}

      {/* Sparse PCG Linear Solver Controls */}
      {selection.kind === "solver_pcg" && (
        <>
          <div className="bg-[#ccfbf1] px-2 py-1 font-semibold text-[#134e4a] border-y border-[#5eead4]">
            Sparse PCG — Linear Solver
          </div>
          <table className="w-full border-collapse">
            <tbody>
              <PropRow label="CG Tolerance (rtol)">
                <input
                  type="number"
                  step="0.00001"
                  min="0.0000001"
                  max="0.01"
                  value={cgRtol}
                  onChange={(e) => setCgRtol(Number(e.target.value))}
                  className={inputClass}
                />
              </PropRow>
              <PropRow label="CG Max Iterations">
                <input
                  type="number"
                  step="5"
                  min="5"
                  max="500"
                  value={cgMaxIter}
                  onChange={(e) => setCgMaxIter(Number(e.target.value))}
                  className={inputClass}
                />
              </PropRow>
            </tbody>
          </table>
        </>
      )}
    </div>
  );
};
