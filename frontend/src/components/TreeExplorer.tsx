import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  Box,
  Flame,
  Cpu,
  Thermometer,
  Activity,
  Layers,
} from "lucide-react";
import { useSimulationStore } from "../store/simulationStore";
import type { TreeSelection } from "../types/simulation";

const DEFAULT_12_PROBE_NAMES = [
  "LH HOOD",
  "LH FENDER",
  "LH FRONT DOOR",
  "LH REAR DOOR",
  "LH Q/P",
  "LH T/G",
  "RH T/G",
  "RH Q/P",
  "RH REAR DOOR",
  "RH FR DOOR",
  "RH FENDER",
  "RH HOOD",
];

export const TreeExplorer: React.FC = () => {
  const { biwMeta, material, oven, selection, setSelection } = useSimulationStore();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    geometry: true,
    continua: true,
    solvers: true,
    zones: true,
    probes: true,
  });

  const toggle = (key: string) =>
    setExpanded((s) => ({ ...s, [key]: !s[key] }));

  const isSelected = (candidate: TreeSelection) =>
    JSON.stringify(selection) === JSON.stringify(candidate);

  const rowClass = (active: boolean) =>
    `flex items-center gap-1.5 px-2 py-1 cursor-pointer text-[11px] rounded-sm ${
      active
        ? "bg-[#cde2ff] text-[#0f172a] font-semibold"
        : "hover:bg-[#eef2f6] text-[#1f2937]"
    }`;

  return (
    <div className="h-full w-full bg-white overflow-y-auto p-1.5 select-none">
      {/* Geometry */}
      <div>
        <div
          className="flex items-center gap-1 py-0.5 cursor-pointer font-medium text-[#374151]"
          onClick={() => toggle("geometry")}
        >
          {expanded.geometry ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
          <Folder className="w-3.5 h-3.5 text-[#eab308]" />
          <span>Geometry</span>
        </div>
        {expanded.geometry && (
          <div className="pl-5 space-y-0.5">
            <div
              className={rowClass(isSelected({ kind: "geometry_biw" }))}
              onClick={() => setSelection({ kind: "geometry_biw" })}
            >
              <Box className="w-3.5 h-3.5 text-[#2563eb]" />
              <span>{biwMeta ? biwMeta.name : "BIW_Body.stl (Unloaded)"}</span>
            </div>
          </div>
        )}
      </div>

      {/* Continua */}
      <div className="mt-1">
        <div
          className="flex items-center gap-1 py-0.5 cursor-pointer font-medium text-[#374151]"
          onClick={() => toggle("continua")}
        >
          {expanded.continua ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
          <Folder className="w-3.5 h-3.5 text-[#eab308]" />
          <span>Continua</span>
        </div>
        {expanded.continua && (
          <div className="pl-5 space-y-0.5">
            <div
              className={rowClass(isSelected({ kind: "material" }))}
              onClick={() => setSelection({ kind: "material" })}
            >
              <Layers className="w-3.5 h-3.5 text-[#64748b]" />
              <span>Material: {material.toUpperCase()}</span>
            </div>
          </div>
        )}
      </div>

      {/* Solvers */}
      <div className="mt-1">
        <div
          className="flex items-center gap-1 py-0.5 cursor-pointer font-medium text-[#374151]"
          onClick={() => toggle("solvers")}
        >
          {expanded.solvers ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
          <Folder className="w-3.5 h-3.5 text-[#eab308]" />
          <span>Solvers</span>
        </div>
        {expanded.solvers && (
          <div className="pl-5 space-y-0.5">
            <div
              className={rowClass(isSelected({ kind: "continua_physics" }))}
              onClick={() => setSelection({ kind: "continua_physics" })}
            >
              <Flame className="w-3.5 h-3.5 text-[#ea580c]" />
              <span>Transient CHT Physics</span>
            </div>
          </div>
        )}
      </div>

      {/* Oven Zones */}
      <div className="mt-1">
        <div
          className="flex items-center gap-1 py-0.5 cursor-pointer font-medium text-[#374151]"
          onClick={() => toggle("zones")}
        >
          {expanded.zones ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
          <Folder className="w-3.5 h-3.5 text-[#eab308]" />
          <span>Oven Zones ({oven.total_length_m} m)</span>
        </div>
        {expanded.zones && (
          <div className="pl-5 space-y-0.5">
            {oven.zones.map((z) => (
              <div
                key={z.id}
                className={rowClass(
                  isSelected({ kind: "oven_zone", zoneId: z.id })
                )}
                onClick={() => setSelection({ kind: "oven_zone", zoneId: z.id })}
              >
                <div
                  className={`w-2.5 h-2.5 rounded-sm ${
                    z.zone_type === "heating" ? "bg-[#3b82f6]" : "bg-[#06b6d4]"
                  }`}
                />
                <span className="truncate">{z.name}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Virtual EMT Probes */}
      <div className="mt-1">
        <div
          className="flex items-center gap-1 py-0.5 cursor-pointer font-medium text-[#374151]"
          onClick={() => toggle("probes")}
        >
          {expanded.probes ? (
            <ChevronDown className="w-3.5 h-3.5" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5" />
          )}
          <Folder className="w-3.5 h-3.5 text-[#eab308]" />
          <span>Virtual EMT Probes ({biwMeta?.probes.length ?? 12})</span>
        </div>
        {expanded.probes && (
          <div className="pl-5 space-y-0.5">
            {biwMeta
              ? biwMeta.probes.map((p) => (
                  <div
                    key={p.id}
                    className={rowClass(isSelected({ kind: "probe", probeId: p.id }))}
                    onClick={() => setSelection({ kind: "probe", probeId: p.id })}
                  >
                    <Thermometer className="w-3.5 h-3.5 text-[#dc2626]" />
                    <span>{p.name}</span>
                  </div>
                ))
              : DEFAULT_12_PROBE_NAMES.map((name) => (
                  <div
                    key={name}
                    className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-[#9ca3af]"
                    title="Import STL or load Sample BIW to pin coordinates"
                  >
                    <Thermometer className="w-3.5 h-3.5 text-[#cbd5e1]" />
                    <span>{name}</span>
                  </div>
                ))}
          </div>
        )}
      </div>

      {/* AI Predictive Maintenance (Post-build Add-on) */}
      <div className="mt-1">
        <div
          className={rowClass(isSelected({ kind: "ai_maintenance" }))}
          onClick={() => setSelection({ kind: "ai_maintenance" })}
        >
          <Cpu className="w-3.5 h-3.5 text-[#7c3aed]" />
          <span>AI Predictive Maintenance</span>
          <Activity className="w-3 h-3 text-[#9ca3af] ml-auto" />
        </div>
      </div>
    </div>
  );
};
