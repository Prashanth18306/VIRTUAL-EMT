import type {
  BiwGeometryMeta,
  CureWindowConfig,
  MaterialType,
  OvenSpec,
  SimulationSummary,
} from "../types/simulation";

export const PROBE_COLORS: string[] = [
  "#dc2626", // 1 LH HOOD - red
  "#2563eb", // 2 LH FENDER - blue
  "#16a34a", // 3 LH FRONT DOOR - green
  "#ea580c", // 4 LH REAR DOOR - orange
  "#9333ea", // 5 LH Q/P - purple
  "#06b6d4", // 6 LH T/G - cyan
  "#db2777", // 7 RH T/G - magenta
  "#854d0e", // 8 RH Q/P - brown
  "#0f766e", // 9 RH REAR DOOR - teal
  "#ca8a04", // 10 RH FR DOOR - olive/gold
  "#1e3a8a", // 11 RH FENDER - navy
  "#ec4899", // 12 RH HOOD - pink
];

function formatMmSs(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function formatDateTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

interface ProbeMetricsRow {
  idx: number;
  color: string;
  name: string;
  totalTimeS: number;
  lowTimeS: number;
  midTimeS: number;
  highTimeS: number;
  maxTimeS: number;
  equivTimeS: number;
  cureIndexInt: number;
  minValC: number;
  minAtS: number;
  maxValC: number;
  maxAtS: number;
  verdict: string;
}

function computeProbeRows(
  summary: SimulationSummary,
  biwMeta: BiwGeometryMeta,
  cureWindow: CureWindowConfig
): ProbeMetricsRow[] {
  const times = summary.times_s;
  const tRefS = cureWindow.t1_min * 60;

  return biwMeta.probes.map((p, idx) => {
    const curve = summary.probe_curves_c[p.id] ?? [];
    const ps = summary.probe_summaries.find((s) => s.probe_id === p.id);

    let lowTimeS = 0;
    let midTimeS = 0;
    let highTimeS = 0;
    let maxTimeS = 0;

    let minValC = curve.length > 0 ? curve[0] : 0;
    let minAtS = times[0] ?? 0;
    let maxValC = curve.length > 0 ? curve[0] : 0;
    let maxAtS = times[0] ?? 0;

    for (let i = 0; i < curve.length; i++) {
      const tVal = curve[i];
      const tSec = times[i] ?? 0;
      if (tVal < minValC) {
        minValC = tVal;
        minAtS = tSec;
      }
      if (tVal > maxValC) {
        maxValC = tVal;
        maxAtS = tSec;
      }
      if (i > 0) {
        const dt = (times[i] ?? 0) - (times[i - 1] ?? 0);
        const tMid = 0.5 * (curve[i] + curve[i - 1]);
        if (tMid >= cureWindow.T_act_c) lowTimeS += dt;
        if (tMid >= 165.0) midTimeS += dt;
        if (tMid >= 185.0) highTimeS += dt;
        if (tMid >= cureWindow.T_max_c) maxTimeS += dt;
      }
    }

    const ci = ps?.cure_index ?? 0;
    return {
      idx: idx + 1,
      color: PROBE_COLORS[idx % PROBE_COLORS.length],
      name: p.name,
      totalTimeS: summary.total_time_s,
      lowTimeS,
      midTimeS,
      highTimeS,
      maxTimeS,
      equivTimeS: ci * tRefS,
      cureIndexInt: Math.round(ci * 100),
      minValC,
      minAtS,
      maxValC,
      maxAtS,
      verdict: ps?.verdict ?? "OK",
    };
  });
}

function buildFaultComments(
  summary: SimulationSummary,
  rows: ProbeMetricsRow[],
  cureWindow: CureWindowConfig,
  oven: OvenSpec
): string[] {
  const lines: string[] = [
    `Cure Window: ${cureWindow.T_act_c}°C – ${cureWindow.T_max_c}°C (${cureWindow.t1_min}m @ ${cureWindow.T1_c}°C)`,
  ];

  const overBakeRows = rows.filter((r) => r.verdict === "NG (Over-Bake)");
  const underCureRows = rows.filter((r) => r.verdict === "NG (Under-Cure)");

  if (overBakeRows.length > 0) {
    const worst = overBakeRows.reduce((a, b) => (a.maxValC > b.maxValC ? a : b));
    lines.push(
      `FAULT [Over-Bake @ ${formatMmSs(worst.maxAtS)} min]: ${worst.name} reached ${worst.maxValC.toFixed(
        1
      )}°C (> ${cureWindow.T_max_c}°C).`
    );
  }

  if (underCureRows.length > 0) {
    const worst = underCureRows.reduce((a, b) =>
      a.cureIndexInt < b.cureIndexInt ? a : b
    );
    const vConv = summary.conveyor_speed_m_min / 60;
    const z1EndMin = (oven.zones[0]?.length_m ?? 26) / vConv / 60;
    lines.push(
      `FAULT [Under-Cure @ 00:00–${z1EndMin.toFixed(
        1
      )} min]: ${worst.name} CI=${worst.cureIndexInt}% (<100%). Check Conveyor/Burner/Airflow.`
    );
  }

  if (overBakeRows.length === 0 && underCureRows.length === 0) {
    const minCi = Math.min(...rows.map((r) => r.cureIndexInt));
    const maxPeak = Math.max(...rows.map((r) => r.maxValC));
    lines.push(
      `Fault Check: No faults detected (Min CI=${minCi}%, Max Peak=${maxPeak.toFixed(1)}°C).`
    );
  }

  return lines;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(" ");
  let line = "";
  let currY = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, currY);
      line = w;
      currY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, currY);
    currY += lineHeight;
  }
  return currY;
}

export function downloadBykGardnerReportPng(params: {
  summary: SimulationSummary;
  biwMeta: BiwGeometryMeta;
  cureWindow: CureWindowConfig;
  oven: OvenSpec;
  material: MaterialType;
  outerGaugeMm: number;
  structuralGaugeMm: number;
}): void {
  const { summary, biwMeta, cureWindow, oven, material, outerGaugeMm, structuralGaugeMm } =
    params;

  const W = 2000;
  const H = 1360;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const now = new Date();
  const rows = computeProbeRows(summary, biwMeta, cureWindow);
  const comments = buildFaultComments(summary, rows, cureWindow, oven);

  // White background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // 1. Top Header Bar
  ctx.fillStyle = "#475569";
  ctx.font = "600 22px 'Segoe UI', sans-serif";
  ctx.fillText("Virtual EMT", 36, 42);

  ctx.fillStyle = "#0f172a";
  ctx.font = "700 26px 'Segoe UI', sans-serif";
  const titleText = "VIRTUAL EMT — PAINT OVEN VALIDATION";
  const titleW = ctx.measureText(titleText).width;
  ctx.fillText(titleText, (W - titleW) / 2, 44);

  ctx.fillStyle = "#475569";
  ctx.font = "18px 'Segoe UI', sans-serif";
  const dbText = "virtual_emt.duckdb";
  ctx.fillText(dbText, W - 36 - ctx.measureText(dbText).width, 42);

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(36, 58);
  ctx.lineTo(W - 36, 58);
  ctx.stroke();

  // 2. Upper Section: Graph (Left 70%) + Info & Comments (Right 28%)
  const graphBoxX = 36;
  const graphBoxY = 74;
  const graphBoxW = 1360;
  const graphBoxH = 680;

  const plotX = graphBoxX + 76;
  const plotY = graphBoxY + 24;
  const plotW = graphBoxW - 96;
  const plotH = graphBoxH - 78;

  const tMaxMin = Math.max(26, Math.ceil(summary.total_time_s / 60 / 2) * 2);
  const yMin = 20;
  const yMax = Math.max(240, Math.ceil((cureWindow.T_max_c + 15) / 10) * 10);

  const mapX = (tSec: number) => plotX + (tSec / 60 / tMaxMin) * plotW;
  const mapY = (tC: number) => plotY + plotH - ((tC - yMin) / (yMax - yMin)) * plotH;

  // Shaded green Cure Window band inside plot
  const cwTop = mapY(cureWindow.T_max_c);
  const cwBot = mapY(cureWindow.T_act_c);
  ctx.fillStyle = "rgba(34, 197, 94, 0.12)";
  ctx.fillRect(plotX, cwTop, plotW, cwBot - cwTop);

  // Dense gridlines (every 10°C and every 1 min)
  for (let tM = 0; tM <= tMaxMin; tM += 1) {
    const gx = plotX + (tM / tMaxMin) * plotW;
    ctx.strokeStyle = tM % 2 === 0 ? "#cbd5e1" : "#e2e8f0";
    ctx.lineWidth = tM % 2 === 0 ? 1.2 : 0.7;
    ctx.beginPath();
    ctx.moveTo(gx, plotY);
    ctx.lineTo(gx, plotY + plotH);
    ctx.stroke();
    if (tM % 2 === 0) {
      ctx.fillStyle = "#334155";
      ctx.font = "15px 'Segoe UI', sans-serif";
      const lbl = String(tM);
      ctx.fillText(lbl, gx - ctx.measureText(lbl).width / 2, plotY + plotH + 22);
    }
  }

  for (let temp = yMin; temp <= yMax; temp += 10) {
    const gy = mapY(temp);
    ctx.strokeStyle = temp % 20 === 0 ? "#cbd5e1" : "#e2e8f0";
    ctx.lineWidth = temp % 20 === 0 ? 1.2 : 0.7;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();

    ctx.fillStyle = "#334155";
    ctx.font = "15px 'Segoe UI', sans-serif";
    const lbl = String(temp);
    ctx.fillText(lbl, plotX - 10 - ctx.measureText(lbl).width, gy + 5);
  }

  // Plot border
  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(plotX, plotY, plotW, plotH);

  // Axis Titles
  ctx.fillStyle = "#0f172a";
  ctx.font = "600 17px 'Segoe UI', sans-serif";
  const xTitle = "Time (min)";
  ctx.fillText(xTitle, plotX + (plotW - ctx.measureText(xTitle).width) / 2, plotY + plotH + 48);

  ctx.save();
  ctx.translate(graphBoxX + 20, plotY + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  const yTitle = "Temperature (°C)";
  ctx.fillText(yTitle, -ctx.measureText(yTitle).width / 2, 0);
  ctx.restore();

  // Plot 12 curves
  ctx.save();
  ctx.beginPath();
  ctx.rect(plotX, plotY, plotW, plotH);
  ctx.clip();

  biwMeta.probes.forEach((p, idx) => {
    const curve = summary.probe_curves_c[p.id];
    if (!curve || curve.length === 0) return;
    ctx.strokeStyle = PROBE_COLORS[idx % PROBE_COLORS.length];
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < curve.length; i++) {
      const px = mapX(summary.times_s[i] ?? 0);
      const py = mapY(curve[i]);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  });
  ctx.restore();

  // Right Side Boxes: Information & Comments
  const sideX = graphBoxX + graphBoxW + 24;
  const sideW = W - 36 - sideX;

  // Box 1: Information
  const infoH = 380;
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(sideX, graphBoxY, sideW, infoH);
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(sideX, graphBoxY, sideW, 38);
  ctx.strokeRect(sideX, graphBoxY, sideW, 38);

  ctx.fillStyle = "#334155";
  ctx.font = "700 20px 'Segoe UI', sans-serif";
  ctx.fillText("Information", sideX + 14, graphBoxY + 26);

  // Green/Red OK/NG circle indicator
  ctx.fillStyle = summary.validation_status === "OK" ? "#16a34a" : "#dc2626";
  ctx.beginPath();
  ctx.arc(sideX + sideW - 22, graphBoxY + 19, 11, 0, Math.PI * 2);
  ctx.fill();

  const infoItems: [string, string][] = [
    ["Date / Time:", formatDateTime(now)],
    ["BIW Model:", biwMeta.name],
    ["Material:", `${material.toUpperCase()} (${outerGaugeMm}/${structuralGaugeMm} mm)`],
    ["Conveyor Speed:", `${summary.conveyor_speed_m_min} m/min`],
    ["Initial Temp (T0):", `${summary.initial_biw_temp_c.toFixed(1)} °C`],
    ["Oven Length:", `${oven.total_length_m} m (${oven.zones.length} Zones)`],
    ["Total Transit:", `${formatMmSs(summary.total_time_s)} (mm:ss)`],
    ["Sampling Rate:", "00:01.0"],
    ["Validation Status:", summary.validation_status],
  ];

  let iy = graphBoxY + 70;
  infoItems.forEach(([k, v]) => {
    ctx.fillStyle = "#0f172a";
    ctx.font = "600 16px 'Segoe UI', sans-serif";
    ctx.fillText(k, sideX + 14, iy);
    ctx.fillStyle =
      k === "Validation Status:"
        ? summary.validation_status === "OK"
          ? "#15803d"
          : "#dc2626"
        : "#1e293b";
    ctx.font = k === "Validation Status:" ? "700 17px 'Segoe UI', sans-serif" : "16px 'Segoe UI', sans-serif";
    ctx.fillText(v, sideX + 168, iy);
    iy += 33;
  });

  // Box 2: Comments
  const commY = graphBoxY + infoH + 18;
  const commH = graphBoxH - infoH - 18;
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(sideX, commY, sideW, commH);
  ctx.fillStyle = "#e2e8f0";
  ctx.fillRect(sideX, commY, sideW, 38);
  ctx.strokeRect(sideX, commY, sideW, 38);

  ctx.fillStyle = "#334155";
  ctx.font = "700 20px 'Segoe UI', sans-serif";
  ctx.fillText("Comments", sideX + 14, commY + 26);

  let cy = commY + 68;
  comments.forEach((line) => {
    const isFault = line.startsWith("FAULT");
    ctx.fillStyle = isFault ? "#b91c1c" : "#1e293b";
    ctx.font = isFault ? "600 16px 'Segoe UI', sans-serif" : "16px 'Segoe UI', sans-serif";
    cy = wrapText(ctx, line, sideX + 14, cy, sideW - 28, 24) + 10;
  });

  // 3. Bottom Full-Width Table
  const tblX = 36;
  const tblY = graphBoxY + graphBoxH + 22;
  const tblW = W - 72;
  const hdrH = 64;
  const rowH = 38;

  // Column widths summing to tblW (1928)
  const cols = [
    { key: "sensors", w: 288 },
    { key: "min", w: 120 },
    { key: "low", w: 140 },
    { key: "mid", w: 140 },
    { key: "high", w: 140 },
    { key: "max", w: 140 },
    { key: "equiv", w: 160 },
    { key: "ci", w: 150 },
    { key: "pMinV", w: 160 },
    { key: "pMinT", w: 165 },
    { key: "pMaxV", w: 160 },
    { key: "pMaxT", w: 165 },
  ];

  const colX: number[] = [];
  let cx = tblX;
  cols.forEach((c) => {
    colX.push(cx);
    cx += c.w;
  });

  // Header background
  ctx.fillStyle = "#f1f5f9";
  ctx.fillRect(tblX, tblY, tblW, hdrH);
  ctx.strokeStyle = "#475569";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tblX, tblY, tblW, hdrH + rows.length * rowH);

  // Header vertical & horizontal dividers
  const midHdrY = tblY + 32;
  ctx.beginPath();
  // Critical Values top span line
  ctx.moveTo(colX[2], midHdrY);
  ctx.lineTo(colX[6], midHdrY);
  // Peak Temperatures top span line
  ctx.moveTo(colX[8], midHdrY);
  ctx.lineTo(tblX + tblW, midHdrY);
  // Full bottom header line
  ctx.moveTo(tblX, tblY + hdrH);
  ctx.lineTo(tblX + tblW, tblY + hdrH);
  ctx.stroke();

  // Vertical column borders
  for (let i = 1; i < cols.length; i++) {
    const startY =
      i === 3 || i === 4 || i === 5 || i === 9 || i === 11 ? midHdrY : tblY;
    ctx.beginPath();
    ctx.moveTo(colX[i], startY);
    ctx.lineTo(colX[i], tblY + hdrH + rows.length * rowH);
    ctx.stroke();
  }

  // Header Labels
  const centerTxt = (txt: string, x: number, w: number, y: number, font = "600 15px 'Segoe UI', sans-serif") => {
    ctx.font = font;
    ctx.fillStyle = "#0f172a";
    ctx.fillText(txt, x + (w - ctx.measureText(txt).width) / 2, y);
  };

  centerTxt("Sensors", colX[0], cols[0].w, tblY + 26, "700 17px 'Segoe UI', sans-serif");
  centerTxt("(Sensor # & Name)", colX[0], cols[0].w, tblY + 50, "14px 'Segoe UI', sans-serif");

  centerTxt("Min", colX[1], cols[1].w, tblY + 26);
  centerTxt("0.0 °C", colX[1], cols[1].w, tblY + 52, "14px 'Segoe UI', sans-serif");

  centerTxt("Critical Values", colX[2], cols[2].w * 4, tblY + 22, "700 16px 'Segoe UI', sans-serif");
  centerTxt(`Low ${cureWindow.T_act_c}°C`, colX[2], cols[2].w, midHdrY + 22, "600 14px 'Segoe UI', sans-serif");
  centerTxt("Mid 165.0°C", colX[3], cols[3].w, midHdrY + 22, "600 14px 'Segoe UI', sans-serif");
  centerTxt("High 185.0°C", colX[4], cols[4].w, midHdrY + 22, "600 14px 'Segoe UI', sans-serif");
  centerTxt(`Max ${cureWindow.T_max_c}°C`, colX[5], cols[5].w, midHdrY + 22, "600 14px 'Segoe UI', sans-serif");

  centerTxt("Equiv. Time", colX[6], cols[6].w, tblY + 38);
  centerTxt("Cure Index", colX[7], cols[7].w, tblY + 38);

  centerTxt("Peak Temperatures", colX[8], cols[8].w + cols[9].w + cols[10].w + cols[11].w, tblY + 22, "700 16px 'Segoe UI', sans-serif");
  centerTxt("Min Value", colX[8], cols[8].w, midHdrY + 22, "600 14px 'Segoe UI', sans-serif");
  centerTxt("Min Time", colX[9], cols[9].w, midHdrY + 22, "600 14px 'Segoe UI', sans-serif");
  centerTxt("Max Value", colX[10], cols[10].w, midHdrY + 22, "600 14px 'Segoe UI', sans-serif");
  centerTxt("Max Time", colX[11], cols[11].w, midHdrY + 22, "600 14px 'Segoe UI', sans-serif");

  // 12 Sensor Data Rows
  rows.forEach((r, i) => {
    const ry = tblY + hdrH + i * rowH;
    if (i % 2 === 1) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(tblX + 1, ry, tblW - 2, rowH);
    }
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tblX, ry + rowH);
    ctx.lineTo(tblX + tblW, ry + rowH);
    ctx.stroke();

    const ty = ry + 25;
    // Color-coded sensor # + name
    ctx.fillStyle = r.color;
    ctx.font = "700 15px 'Segoe UI', sans-serif";
    ctx.fillText(String(r.idx), colX[0] + 12, ty);

    ctx.fillStyle = "#0f172a";
    ctx.font = "600 15px 'Segoe UI', sans-serif";
    ctx.fillText(r.name, colX[0] + 44, ty);

    const monoCell = (txt: string, colIdx: number, color = "#1e293b", bold = false) => {
      ctx.fillStyle = color;
      ctx.font = `${bold ? "700 " : ""}15px Consolas, monospace`;
      ctx.fillText(
        txt,
        colX[colIdx] + (cols[colIdx].w - ctx.measureText(txt).width) / 2,
        ty
      );
    };

    monoCell(formatMmSs(r.totalTimeS), 1);
    monoCell(formatMmSs(r.lowTimeS), 2);
    monoCell(formatMmSs(r.midTimeS), 3);
    monoCell(formatMmSs(r.highTimeS), 4);
    monoCell(formatMmSs(r.maxTimeS), 5, r.maxTimeS > 0 ? "#dc2626" : "#1e293b", r.maxTimeS > 0);
    monoCell(formatMmSs(r.equivTimeS), 6);
    monoCell(
      String(r.cureIndexInt),
      7,
      r.cureIndexInt < 100 ? "#dc2626" : "#15803d",
      true
    );
    monoCell(`${r.minValC.toFixed(1)} °C`, 8);
    monoCell(formatMmSs(r.minAtS), 9);
    monoCell(
      `${r.maxValC.toFixed(1)} °C`,
      10,
      r.maxValC > cureWindow.T_max_c ? "#dc2626" : "#1e293b",
      r.maxValC > cureWindow.T_max_c
    );
    monoCell(formatMmSs(r.maxAtS), 11);
  });

  // 4. Footer
  const fy = H - 18;
  ctx.fillStyle = "#475569";
  ctx.font = "15px 'Segoe UI', sans-serif";
  ctx.fillText("Virtual EMT Chart v1.0", 36, fy);
  const printTxt = `Printed at: ${formatDateTime(now)}`;
  ctx.fillText(printTxt, (W - ctx.measureText(printTxt).width) / 2, fy);
  const pageTxt = "Page 1/1";
  ctx.fillText(pageTxt, W - 36 - ctx.measureText(pageTxt).width, fy);

  // Trigger Download
  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = `Virtual_EMT_Report_${summary.run_id}.png`;
  a.click();
}
