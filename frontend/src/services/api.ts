import type { BiwGeometryMeta, MaterialType, VirtualProbe } from "../types/simulation";

const API_BASE =
  window.location.port === "5173" ? "http://127.0.0.1:8000" : "";

export async function fetchBiwBuffers(): Promise<{
  positions: Float32Array;
  indices: Uint32Array;
}> {
  const res = await fetch(`${API_BASE}/api/geometry/biw-buffers`);
  if (!res.ok) throw new Error("Failed to fetch BIW geometry buffers");
  const buf = await res.arrayBuffer();
  const header = new Uint32Array(buf, 0, 2);
  const nVerts = header[0];
  const nFaces = header[1];
  const posOffset = 8;
  const posBytes = nVerts * 3 * 4;
  const positions = new Float32Array(buf, posOffset, nVerts * 3);
  const indices = new Uint32Array(buf, posOffset + posBytes, nFaces * 3);
  return { positions, indices };
}

export async function uploadBiwStl(
  file: File,
  material: MaterialType,
  outerGaugeMm: number,
  structuralGaugeMm: number
): Promise<BiwGeometryMeta> {
  const form = new FormData();
  form.append("file", file);
  const qs = new URLSearchParams({
    material,
    outer_gauge_mm: String(outerGaugeMm),
    structural_gauge_mm: String(structuralGaugeMm),
  });
  const res = await fetch(`${API_BASE}/api/geometry/upload-biw?${qs.toString()}`, {
    method: "POST",
    body: form,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Upload failed");
  }
  return res.json();
}

export async function loadSampleBiw(
  material: MaterialType,
  outerGaugeMm: number,
  structuralGaugeMm: number
): Promise<BiwGeometryMeta> {
  const qs = new URLSearchParams({
    subdivisions: "3",
    material,
    outer_gauge_mm: String(outerGaugeMm),
    structural_gauge_mm: String(structuralGaugeMm),
  });
  const res = await fetch(`${API_BASE}/api/geometry/load-sample-biw?${qs.toString()}`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to load sample BIW");
  return res.json();
}

export async function moveVirtualProbe(
  probeId: string,
  positionM: [number, number, number]
): Promise<VirtualProbe> {
  const res = await fetch(`${API_BASE}/api/geometry/probes/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ probe_id: probeId, position_m: positionM }),
  });
  if (!res.ok) throw new Error("Failed to move probe");
  return res.json();
}

export async function rotateBiw(
  axis: "x" | "y" | "z",
  angleDeg: number = 90
): Promise<BiwGeometryMeta> {
  const res = await fetch(`${API_BASE}/api/geometry/rotate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ axis, angle_deg: angleDeg }),
  });
  if (!res.ok) throw new Error("Failed to rotate BIW");
  return res.json();
}

export async function stopSimulation(): Promise<void> {
  await fetch(`${API_BASE}/api/simulation/stop`, { method: "POST" });
}

export function getWsUrl(path: string): string {
  if (window.location.port === "5173") {
    return `ws://127.0.0.1:8000${path}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}`;
}
