import React from "react";
import {
  Upload,
  Car,
  Play,
  Square,
  Grid3x3,
  Box,
  Crosshair,
  Maximize2,
  Trash2,
  RotateCw,
} from "lucide-react";
import { useSimulationStore } from "../store/simulationStore";

interface ToolBarProps {
  onImportStl: () => void;
  onLoadSample: () => void;
  onRotate: (axis: "x" | "y" | "z", angleDeg?: number) => void;
  onRunSim: () => void;
  onStopSim: () => void;
}

export const ToolBar: React.FC<ToolBarProps> = ({
  onImportStl,
  onLoadSample,
  onRotate,
  onRunSim,
  onStopSim,
}) => {
  const {
    biwMeta,
    isRunning,
    showMeshEdges,
    showOvenWireframe,
    probePickMode,
    currentTimeS,
    toggleMeshEdges,
    toggleOvenWireframe,
    toggleProbePickMode,
    triggerFitView,
    clearConsole,
  } = useSimulationStore();

  const btnClass =
    "flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-transparent hover:border-[#b8c0cc] hover:bg-[#e5e9f0] text-[#1f2937] disabled:opacity-40";
  const activeClass =
    "bg-[#dbeafe] border-[#60a5fa] text-[#1e40af]";

  return (
    <div className="h-8 bg-[#f7f8fa] border-b border-[#c5cbd6] flex items-center justify-between px-2">
      <div className="flex items-center gap-1">
        <div className="px-2 py-0.5 bg-white border border-[#c5cbd6] rounded-sm text-[11px] font-medium text-[#111827] mr-2">
          Virtual EMT Paint Oven Validation
        </div>

        <button onClick={onImportStl} className={btnClass} title="Import BIW .stl">
          <Upload className="w-3.5 h-3.5 text-[#2563eb]" />
          <span>Import STL</span>
        </button>

        <button onClick={onLoadSample} className={btnClass} title="Load Sample Car BIW">
          <Car className="w-3.5 h-3.5 text-[#0f766e]" />
          <span>Sample BIW</span>
        </button>

        <div className="h-4 w-[1px] bg-[#cbd5e1] mx-1" />

        <button onClick={triggerFitView} className={btnClass} title="Fit 3D View">
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Fit</span>
        </button>

        <button
          onClick={toggleMeshEdges}
          className={`${btnClass} ${showMeshEdges ? activeClass : ""}`}
          title="Toggle BIW Mesh Wireframe"
        >
          <Grid3x3 className="w-3.5 h-3.5" />
          <span>Mesh</span>
        </button>

        <button
          onClick={toggleOvenWireframe}
          className={`${btnClass} ${showOvenWireframe ? activeClass : ""}`}
          title="Toggle 104m Oven Wireframe"
        >
          <Box className="w-3.5 h-3.5" />
          <span>Oven</span>
        </button>

        <button
          onClick={toggleProbePickMode}
          className={`${btnClass} ${probePickMode ? activeClass : ""}`}
          title="Click BIW surface to move selected probe"
        >
          <Crosshair className="w-3.5 h-3.5 text-[#dc2626]" />
          <span>Move Probe</span>
        </button>

        <div className="h-4 w-[1px] bg-[#cbd5e1] mx-1" />

        <button
          onClick={() => onRotate("x")}
          disabled={!biwMeta || isRunning}
          className={btnClass}
          title="Rotate BIW 90° around X axis"
        >
          <RotateCw className="w-3 h-3 text-[#475569]" />
          <span>Rot X</span>
        </button>
        <button
          onClick={() => onRotate("y")}
          disabled={!biwMeta || isRunning}
          className={btnClass}
          title="Rotate BIW 90° around Y axis"
        >
          <RotateCw className="w-3 h-3 text-[#475569]" />
          <span>Rot Y</span>
        </button>
        <button
          onClick={() => onRotate("z", 90)}
          disabled={!biwMeta || isRunning}
          className={btnClass}
          title="Rotate BIW 90° around Z axis"
        >
          <RotateCw className="w-3 h-3 text-[#475569]" />
          <span>Rot Z</span>
        </button>
        <button
          onClick={() => onRotate("z", 180)}
          disabled={!biwMeta || isRunning}
          className={btnClass}
          title="Flip BIW 180° around Z axis"
        >
          <RotateCw className="w-3 h-3 text-[#2563eb]" />
          <span>Flip 180°</span>
        </button>

        <div className="h-4 w-[1px] bg-[#cbd5e1] mx-1" />

        {!isRunning ? (
          <button
            onClick={onRunSim}
            disabled={!biwMeta}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-[#16a34a] text-white hover:bg-[#15803d] disabled:opacity-40"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Run Transient CHT</span>
          </button>
        ) : (
          <button
            onClick={onStopSim}
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-[#dc2626] text-white hover:bg-[#b91c1c]"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop</span>
          </button>
        )}

        <button onClick={clearConsole} className={btnClass} title="Clear Console">
          <Trash2 className="w-3.5 h-3.5 text-[#6b7280]" />
        </button>
      </div>

      <div className="text-[11px] font-mono text-[#4b5563]">
        t = {currentTimeS.toFixed(1)} s | {biwMeta ? `${biwMeta.num_faces.toLocaleString()} tris` : "No STL"}
      </div>
    </div>
  );
};
