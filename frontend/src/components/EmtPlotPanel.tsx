import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { Download } from "lucide-react";
import { useSimulationStore } from "../store/simulationStore";
import {
  downloadBykGardnerReportPng,
  PROBE_COLORS,
} from "../utils/bykReportGenerator";

export const EmtPlotPanel: React.FC = () => {
  const chartRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);
  const {
    summary,
    cureWindow,
    biwMeta,
    oven,
    material,
    outerGaugeMm,
    structuralGaugeMm,
  } = useSimulationStore();

  useEffect(() => {
    if (!chartRef.current) return;
    const chart = echarts.init(chartRef.current);
    instanceRef.current = chart;

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(chartRef.current);

    return () => {
      ro.disconnect();
      chart.dispose();
    };
  }, []);

  useEffect(() => {
    const chart = instanceRef.current;
    if (!chart) return;

    const times = summary?.times_s ?? [0, 300, 600, 900, 1200];
    const probes = biwMeta?.probes ?? [];

    const series: echarts.SeriesOption[] = summary
      ? probes.map((p, idx) => ({
          name: p.name,
          type: "line",
          showSymbol: false,
          smooth: true,
          lineStyle: { width: 1.8, color: PROBE_COLORS[idx % PROBE_COLORS.length] },
          itemStyle: { color: PROBE_COLORS[idx % PROBE_COLORS.length] },
          data: (summary.probe_curves_c[p.id] ?? []).map((val, i) => [
            times[i] ?? i,
            val,
          ]),
          ...(idx === 0
            ? {
                markArea: {
                  silent: true,
                  itemStyle: { color: "rgba(34, 197, 94, 0.18)" },
                  data: [
                    [
                      { yAxis: cureWindow.T_act_c, name: "Cure Window" },
                      { yAxis: cureWindow.T_max_c },
                    ],
                  ],
                },
              }
            : {}),
        }))
      : [
          {
            name: "Cure Window",
            type: "line",
            data: [
              [0, null],
              [1500, null],
            ],
            markArea: {
              silent: true,
              itemStyle: { color: "rgba(34, 197, 94, 0.18)" },
              data: [
                [
                  { yAxis: cureWindow.T_act_c },
                  { yAxis: cureWindow.T_max_c },
                ],
              ],
            },
          },
        ];

    chart.setOption(
      {
        title: {
          text: "EMT Temperature vs. Time",
          left: "center",
          top: 4,
          textStyle: { fontSize: 12, fontWeight: 600, color: "#1e293b" },
        },
        tooltip: { trigger: "axis" },
        grid: { left: 48, right: 16, top: 34, bottom: 38 },
        xAxis: {
          type: "value",
          name: "Time (s)",
          nameLocation: "middle",
          nameGap: 22,
          axisLabel: { fontSize: 10 },
        },
        yAxis: {
          type: "value",
          name: "Temperature (°C)",
          min: 0,
          max: Math.max(260, cureWindow.T_max_c + 25),
          axisLabel: { fontSize: 10 },
        },
        series,
      },
      true
    );
  }, [summary, cureWindow, biwMeta]);

  const handleDownloadPng = () => {
    if (summary && biwMeta) {
      downloadBykGardnerReportPng({
        summary,
        biwMeta,
        cureWindow,
        oven,
        material,
        outerGaugeMm,
        structuralGaugeMm,
      });
      return;
    }
    const chart = instanceRef.current;
    if (!chart) return;
    const url = chart.getDataURL({
      type: "png",
      pixelRatio: 2,
      backgroundColor: "#ffffff",
    });
    const a = document.createElement("a");
    a.href = url;
    a.download = "EMT_Curve_preview.png";
    a.click();
  };

  const handleDownloadCsv = () => {
    if (!summary || !biwMeta) return;
    const probes = biwMeta.probes;
    const header = ["Time (s)", ...probes.map((p) => p.name)].join(",");
    const rows = summary.times_s.map((t, idx) =>
      [t, ...probes.map((p) => summary.probe_curves_c[p.id]?.[idx] ?? "")].join(",")
    );
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `EMT_Data_${summary.run_id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="relative h-full w-full bg-white flex flex-col">
      {/* Top-right Graph Taskbar Download Controls */}
      <div className="absolute top-1.5 right-2 z-10 flex items-center gap-1">
        {summary && (
          <button
            onClick={handleDownloadCsv}
            title="Download EMT Probe Data (CSV)"
            className="px-1.5 py-0.5 text-[10px] font-medium bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#334155] border border-[#cbd5e1] rounded-sm transition-colors"
          >
            CSV
          </button>
        )}
        <button
          onClick={handleDownloadPng}
          title="Download EMT Graph (PNG)"
          className="p-1 bg-[#f1f5f9] hover:bg-[#dbeafe] text-[#1e293b] border border-[#cbd5e1] rounded-sm transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      </div>

      <div ref={chartRef} className="flex-1 min-h-[180px] w-full" />

      {summary && (
        <div className="h-28 border-t border-[#cbd5e1] overflow-y-auto bg-[#f8fafc] px-2 py-1">
          <table className="w-full text-[10px] font-mono border-collapse">
            <thead>
              <tr className="text-left text-[#475569] border-b border-[#cbd5e1]">
                <th className="py-0.5">Sensor</th>
                <th className="py-0.5">Peak (°C)</th>
                <th className="py-0.5">Cure (%)</th>
                <th className="py-0.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {summary.probe_summaries.map((ps) => (
                <tr key={ps.probe_id} className="border-b border-[#e2e8f0]">
                  <td className="py-0.5 font-sans font-medium">{ps.probe_name}</td>
                  <td className="py-0.5">{ps.peak_temp_c.toFixed(1)}</td>
                  <td className="py-0.5">{ps.cure_pct.toFixed(1)}%</td>
                  <td
                    className={`py-0.5 font-bold ${
                      ps.verdict === "OK" ? "text-[#15803d]" : "text-[#dc2626]"
                    }`}
                  >
                    {ps.verdict}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
