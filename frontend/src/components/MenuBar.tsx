import React from "react";
import { useSimulationStore } from "../store/simulationStore";

interface MenuBarProps {
  onImportStl: () => void;
  onLoadSample: () => void;
  onRunSim: () => void;
}

export const MenuBar: React.FC<MenuBarProps> = ({
  onImportStl,
  onLoadSample,
  onRunSim,
}) => {
  const validationStatus = useSimulationStore((s) => s.validationStatus);

  const badgeStyle =
    validationStatus === "OK"
      ? "bg-[#4ade80] text-[#052e16] border-[#16a34a]"
      : validationStatus === "NG"
      ? "bg-[#f87171] text-[#450a0a] border-[#dc2626]"
      : validationStatus === "RUNNING"
      ? "bg-[#fde047] text-[#422006] border-[#ca8a04]"
      : "bg-[#e5e7eb] text-[#374151] border-[#9ca3af]";

  const menuItems = [
    { label: "File", action: onImportStl },
    { label: "Edit", action: undefined },
    { label: "View", action: undefined },
    { label: "Object", action: undefined },
    { label: "CAD", action: onLoadSample },
    { label: "Tools", action: undefined },
    { label: "CFD", action: onRunSim },
    { label: "Window", action: undefined },
    { label: "Help", action: undefined },
  ];

  return (
    <div className="h-7 bg-[#f0f2f5] border-b border-[#c5cbd6] flex items-center justify-between px-2 text-[11px]">
      <div className="flex items-center gap-1">
        <span className="font-semibold text-[#1d4ed8] mr-2 tracking-tight">
          VIRTUAL EMT
        </span>
        {menuItems.map((m) => (
          <button
            key={m.label}
            onClick={m.action}
            className="px-2 py-0.5 rounded hover:bg-[#dce3ee] text-[#1f2937] transition-colors"
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[#4b5563]">Validation status:</span>
        <span
          className={`px-3 py-0.5 font-bold text-[11px] border rounded-sm min-w-[44px] text-center ${badgeStyle}`}
        >
          {validationStatus}
        </span>
      </div>
    </div>
  );
};
