import React, { useEffect, useRef } from "react";
import { useSimulationStore } from "../store/simulationStore";

export const ConsolePanel: React.FC = () => {
  const { consoleLines, summary } = useSimulationStore();
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [consoleLines]);

  return (
    <div className="h-full w-full bg-white font-mono text-[11px] p-2 overflow-y-auto text-[#1e293b]">
      {consoleLines.map((line, idx) => (
        <div key={idx} className="leading-snug whitespace-pre-wrap">
          {line}
        </div>
      ))}
      {summary && (
        <div
          className={`mt-2 p-1.5 rounded border text-[11px] ${
            summary.validation_status === "OK"
              ? "bg-[#f0fdf4] border-[#86efac] text-[#14532d]"
              : "bg-[#fef2f2] border-[#fca5a5] text-[#7f1d1d]"
          }`}
        >
          <div>
            <b>Validation Verdict:</b> {summary.validation_status} — {summary.verdict_reason}
          </div>
          <div>
            <b>Solve Time:</b> {summary.solve_wall_time_s} s | <b>Transit:</b>{" "}
            {summary.total_time_s} s
          </div>
        </div>
      )}
      <div ref={bottomRef} />
    </div>
  );
};
