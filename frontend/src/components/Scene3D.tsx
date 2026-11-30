import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, ThreeEvent } from "@react-three/fiber";
import { GizmoHelper, GizmoViewport, OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useSimulationStore } from "../store/simulationStore";
import { moveVirtualProbe } from "../services/api";

const T_MIN_SCALE = 20;
const T_MAX_SCALE = 230;

function tempToJetRgb(tC: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, (tC - T_MIN_SCALE) / (T_MAX_SCALE - T_MIN_SCALE)));
  const r = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * x - 3)));
  const g = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * x - 2)));
  const b = Math.max(0, Math.min(1, 1.5 - Math.abs(4 * x - 1)));
  return [r, g, b];
}

const BiwMeshObject: React.FC = () => {
  const {
    positions,
    indices,
    temperatures,
    biwAxialOffsetM,
    showMeshEdges,
    probePickMode,
    selection,
    biwMeta,
    updateProbe,
    appendConsole,
  } = useSimulationStore();

  const geomRef = useRef<THREE.BufferGeometry>(null);

  const colorArray = useMemo(() => {
    if (!positions) return null;
    const nVerts = positions.length / 3;
    return new Float32Array(nVerts * 3);
  }, [positions]);

  useEffect(() => {
    const geom = geomRef.current;
    if (!geom || !positions || !indices) return;

    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setIndex(new THREE.BufferAttribute(indices, 1));
    geom.computeVertexNormals();

    if (colorArray) {
      geom.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));
    }
  }, [positions, indices, colorArray]);

  useEffect(() => {
    const geom = geomRef.current;
    if (!geom || !temperatures || !colorArray) return;
    const attr = geom.getAttribute("color") as THREE.BufferAttribute | undefined;
    if (!attr) return;

    const arr = attr.array as Float32Array;
    for (let i = 0; i < temperatures.length; i++) {
      const [r, g, b] = tempToJetRgb(temperatures[i]);
      arr[i * 3] = r;
      arr[i * 3 + 1] = g;
      arr[i * 3 + 2] = b;
    }
    attr.needsUpdate = true;
  }, [temperatures, colorArray]);

  const handleClick = async (e: ThreeEvent<MouseEvent>) => {
    if (!probePickMode || !biwMeta) return;
    e.stopPropagation();

    const targetProbeId =
      selection.kind === "probe" ? selection.probeId : biwMeta.probes[0]?.id;
    if (!targetProbeId) return;

    // Convert world hit back to local BIW coordinates by subtracting biwAxialOffsetM
    const localHit: [number, number, number] = [
      e.point.x - biwAxialOffsetM,
      e.point.y,
      e.point.z,
    ];
    try {
      const updated = await moveVirtualProbe(targetProbeId, localHit);
      updateProbe(updated);
      appendConsole(
        `Moved probe ${updated.name} -> vertex ${updated.vertex_index} (gauge=${updated.thickness_mm} mm, psi=${updated.shielding_factor})`
      );
    } catch (err) {
      appendConsole(`Probe move error: ${String(err)}`);
    }
  };

  if (!positions || !indices) return null;

  return (
    <group position={[biwAxialOffsetM, 0, 0]}>
      <mesh onClick={handleClick}>
        <bufferGeometry ref={geomRef} />
        <meshStandardMaterial
          vertexColors
          roughness={0.45}
          metalness={0.2}
          side={THREE.DoubleSide}
        />
      </mesh>

      {showMeshEdges && (
        <mesh>
          <bufferGeometry>
            <bufferAttribute
              attach="attributes-position"
              array={positions}
              count={positions.length / 3}
              itemSize={3}
            />
            <bufferAttribute
              attach="index"
              array={indices}
              count={indices.length}
              itemSize={1}
            />
          </bufferGeometry>
          <meshBasicMaterial
            color="#111827"
            wireframe
            transparent
            opacity={0.18}
          />
        </mesh>
      )}

      {/* 12 Virtual EMT Probe Pins */}
      {biwMeta?.probes.map((p) => {
        const isSel = selection.kind === "probe" && selection.probeId === p.id;
        return (
          <group key={p.id} position={p.position_m}>
            <mesh position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.022, 0.022, 0.12, 12]} />
              <meshStandardMaterial
                color={isSel ? "#dc2626" : "#f8fafc"}
                emissive={isSel ? "#991b1b" : "#334155"}
                emissiveIntensity={0.4}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
};

const ParametricOvenWireframe: React.FC = () => {
  const { oven, showOvenWireframe } = useSimulationStore();
  if (!showOvenWireframe) return null;

  const w = oven.width_m;
  const h = oven.height_m;
  let xCursor = 0;

  return (
    <group>
      {oven.zones.map((z) => {
        const xCenter = xCursor + z.length_m / 2;
        const zoneStart = xCursor;
        xCursor += z.length_m;
        const isCool = z.zone_type === "cooling";
        const ringPositions = [
          zoneStart + z.length_m * 0.25,
          zoneStart + z.length_m * 0.5,
          zoneStart + z.length_m * 0.75,
        ];

        return (
          <group key={z.id}>
            <mesh position={[xCenter, 0, h / 2]}>
              <boxGeometry args={[z.length_m, w, h]} />
              <meshBasicMaterial
                color={isCool ? "#0284c7" : "#64748b"}
                wireframe
                transparent
                opacity={0.22}
              />
            </mesh>
            {/* Perimeter nozzle indicators */}
            {ringPositions.map((rx, idx) => (
              <group key={idx} position={[rx, 0, 0]}>
                <mesh position={[0, -w / 2 + 0.06, h * 0.75]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.05, 0.05, 0.08, 10]} />
                  <meshBasicMaterial color={isCool ? "#38bdf8" : "#f97316"} />
                </mesh>
                <mesh position={[0, w / 2 - 0.06, h * 0.75]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.05, 0.05, 0.08, 10]} />
                  <meshBasicMaterial color={isCool ? "#38bdf8" : "#f97316"} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
};

const CameraRig: React.FC = () => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { biwAxialOffsetM, fitViewTrigger } = useSimulationStore();

  useEffect(() => {
    if (!controlsRef.current) return;
    controlsRef.current.target.set(biwAxialOffsetM + 2.2, 0, 0.75);
    controlsRef.current.update();
  }, [biwAxialOffsetM, fitViewTrigger]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      target={[2.2, 0, 0.75]}
    />
  );
};

export const Scene3D: React.FC = () => {
  const { biwMeta, probePickMode, currentTimeS } = useSimulationStore();

  return (
    <div className="relative w-full h-full bg-gradient-to-b from-[#eef2f7] to-[#ffffff]">
      <Canvas
        camera={{ position: [6.5, -5.0, 3.2], up: [0, 0, 1], fov: 42, near: 0.05, far: 500 }}
      >
        <ambientLight intensity={0.75} />
        <directionalLight position={[15, -12, 20]} intensity={1.0} />
        <directionalLight position={[-10, 12, 8]} intensity={0.45} />

        <ParametricOvenWireframe />
        <BiwMeshObject />
        <CameraRig />

        <GizmoHelper alignment="bottom-left" margin={[55, 55]}>
          <GizmoViewport axisColors={["#ef4444", "#22c55e", "#3b82f6"]} labelColor="#111827" />
        </GizmoHelper>
      </Canvas>

      {/* Temperature Colorbar Legend (STAR-CCM+ Style) */}
      <div className="absolute bottom-3 left-28 bg-white/85 backdrop-blur-sm border border-[#cbd5e1] rounded px-2 py-1.5 pointer-events-none">
        <div className="text-[10px] font-semibold text-[#1e293b] mb-1">
          Temperature (°C)
        </div>
        <div className="flex items-stretch gap-1.5">
          <div
            className="w-3.5 h-28 rounded-sm border border-[#94a3b8]"
            style={{
              background:
                "linear-gradient(to top, #0000ff 0%, #00ffff 25%, #00ff00 50%, #ffff00 75%, #ff0000 100%)",
            }}
          />
          <div className="flex flex-col justify-between text-[9px] font-mono text-[#334155]">
            <span>230</span>
            <span>180</span>
            <span>125</span>
            <span>75</span>
            <span>20</span>
          </div>
        </div>
      </div>

      {/* Overlay Hint when empty or picking */}
      {!biwMeta && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="bg-white/90 border border-[#cbd5e1] px-4 py-3 rounded shadow-sm text-center">
            <div className="font-semibold text-[#1e293b]">No BIW Geometry Loaded</div>
            <div className="text-[11px] text-[#475569] mt-0.5">
              Click <b>Import STL</b> or <b>Sample BIW</b> in the toolbar to load a car body.
            </div>
          </div>
        </div>
      )}

      {probePickMode && (
        <div className="absolute top-2 left-2 bg-[#fef2f2] border border-[#f87171] text-[#991b1b] px-2.5 py-1 rounded text-[11px] font-medium">
          Probe Move Mode: Click anywhere on the 3D BIW surface to relocate the selected probe.
        </div>
      )}

      <div className="absolute top-2 right-2 bg-white/80 border border-[#cbd5e1] px-2 py-0.5 rounded text-[10px] font-mono text-[#334155]">
        t = {currentTimeS.toFixed(1)} s
      </div>
    </div>
  );
};
