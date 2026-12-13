import React, { useCallback, useRef } from "react";
import { DockviewReact, DockviewReadyEvent, IDockviewPanelProps } from "dockview-react";
import { MenuBar } from "./components/MenuBar";
import { ToolBar } from "./components/ToolBar";
import { TreeExplorer } from "./components/TreeExplorer";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { Scene3D } from "./components/Scene3D";
import { EmtPlotPanel } from "./components/EmtPlotPanel";
import { ConsolePanel } from "./components/ConsolePanel";
import { useSimulationStore } from "./store/simulationStore";
import {
  fetchBiwBuffers,
  getWsUrl,
  loadSampleBiw,
  rotateBiw,
  stopSimulation,
  uploadBiwStl,
} from "./services/api";
import type { SimulationSummary } from "./types/simulation";

const components: Record<string, React.FC<IDockviewPanelProps>> = {
  tree: () => <TreeExplorer />,
  properties: () => <PropertiesPanel />,
  scene3d: () => <Scene3D />,
  emtPlot: () => <EmtPlotPanel />,
  console: () => <ConsolePanel />,
};

export function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const {
    material,
    outerGaugeMm,
    structuralGaugeMm,
    conveyorSpeedMMin,
    initialBiwTempC,
    dtS,
    cgRtol,
    cgMaxIter,
    oven,
    cureWindow,
    setGeometry,
    setTemperatures,
    setRunning,
    setValidationStatus,
    appendConsole,
    setSummary,
  } = useSimulationStore();

  const onDockReady = useCallback((event: DockviewReadyEvent) => {
    const api = event.api;

    const scenePanel = api.addPanel({
      id: "scene3d",
      component: "scene3d",
      title: "3D Graphics Scene",
    });

    const treePanel = api.addPanel({
      id: "tree",
      component: "tree",
      title: "Simulation Object Tree Explorer",
      position: { referencePanel: scenePanel, direction: "left" },
      initialWidth: 270,
    });

    api.addPanel({
      id: "properties",
      component: "properties",
      title: "Properties",
      position: { referencePanel: treePanel, direction: "below" },
    });

    const plotPanel = api.addPanel({
      id: "emtPlot",
      component: "emtPlot",
      title: "EMT Temperature vs. Time",
      position: { referencePanel: scenePanel, direction: "right" },
      initialWidth: 340,
    });

    api.addPanel({
      id: "console",
      component: "console",
      title: "Output & AI Diagnostics",
      position: { referencePanel: plotPanel, direction: "below" },
    });
  }, []);

  const handleImportStl = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    appendConsole(`Loading STL '${file.name}'...`);
    try {
      const meta = await uploadBiwStl(file, material, outerGaugeMm, structuralGaugeMm);
      const { positions, indices } = await fetchBiwBuffers();
      setGeometry(meta, positions, indices);
      appendConsole(
        `Loaded ${meta.name}: ${meta.num_vertices.toLocaleString()} vertices, ${meta.num_faces.toLocaleString()} triangles.${
          meta.unit_converted_from_mm ? " (Auto-converted mm -> m)" : ""
        }`
      );
      appendConsole(`Auto-mapped ${meta.probes.length} standard Virtual EMT probes.`);
    } catch (err) {
      appendConsole(`ERROR loading STL: ${String(err)}`);
    }
  };

  const handleLoadSample = async () => {
    appendConsole("Generating sample car BIW geometry...");
    try {
      const meta = await loadSampleBiw(material, outerGaugeMm, structuralGaugeMm);
      const { positions, indices } = await fetchBiwBuffers();
      setGeometry(meta, positions, indices);
      appendConsole(
        `Loaded ${meta.name}: ${meta.num_vertices.toLocaleString()} vertices, ${meta.num_faces.toLocaleString()} triangles.`
      );
    } catch (err) {
      appendConsole(`ERROR loading sample BIW: ${String(err)}`);
    }
  };

  const handleRotate = async (axis: "x" | "y" | "z", angleDeg: number = 90) => {
    try {
      const meta = await rotateBiw(axis, angleDeg);
      const { positions, indices } = await fetchBiwBuffers();
      setGeometry(meta, positions, indices);
      appendConsole(`Rotated BIW ${angleDeg}° around ${axis.toUpperCase()} axis and re-mapped 12 probes.`);
    } catch (err) {
      appendConsole(`Rotate ERROR: ${String(err)}`);
    }
  };

  const handleRunSim = () => {
    const speed = Number(conveyorSpeedMMin);
    if (!conveyorSpeedMMin || Number.isNaN(speed) || speed <= 0) {
      appendConsole("ERROR: Please enter a valid positive Conveyor Speed (m/min) in Properties.");
      return;
    }

    setRunning(true);
    setValidationStatus("RUNNING");
    setSummary(null);
    appendConsole(
      `Starting Transient Shell CHT (Conveyor=${speed} m/min, T0=${initialBiwTempC}°C, Material=${material})...`
    );

    const ws = new WebSocket(getWsUrl("/api/simulation/ws/run"));
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          conveyor_speed_m_min: speed,
          initial_biw_temp_c: initialBiwTempC,
          material,
          outer_gauge_mm: outerGaugeMm,
          structural_gauge_mm: structuralGaugeMm,
          dt_s: dtS,
          cg_rtol: cgRtol,
          cg_maxiter: cgMaxIter,
          oven,
          cure_window: cureWindow,
        })
      );
    };

    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        const dv = new DataView(ev.data);
        const timeS = dv.getFloat32(4, true);
        const biwXOffsetM = dv.getFloat32(8, true);
        const temps = new Float32Array(ev.data, 12);
        setTemperatures(temps, biwXOffsetM, timeS);
      } else {
        const msg = JSON.parse(ev.data as string);
        if (msg.type === "residual") {
          appendConsole(
            `Solver residuals (step ${msg.step}, t=${msg.time_s}s, x=${msg.biw_x_m}m): = ${Number(
              msg.residual
            ).toExponential(4)}`
          );
        } else if (msg.type === "complete") {
          const summary = msg.summary as SimulationSummary;
          setSummary(summary);
          setValidationStatus(summary.validation_status);
          setRunning(false);
          appendConsole(
            `Completed in ${summary.solve_wall_time_s}s -> Status: ${summary.validation_status} (${summary.verdict_reason})`
          );
          ws.close();
        } else if (msg.type === "error") {
          appendConsole(`Solver ERROR: ${msg.detail}`);
          setRunning(false);
          setValidationStatus("IDLE");
          ws.close();
        }
      }
    };

    ws.onerror = () => {
      appendConsole("WebSocket connection error. Is the FastAPI backend running on port 8000?");
      setRunning(false);
      setValidationStatus("IDLE");
    };
  };

  const handleStopSim = async () => {
    await stopSimulation();
    wsRef.current?.close();
    setRunning(false);
    setValidationStatus("IDLE");
    appendConsole("Simulation stopped by user.");
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#e2e6ed] overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept=".stl"
        className="hidden"
        onChange={handleFileSelected}
      />

      <MenuBar
        onImportStl={handleImportStl}
        onLoadSample={handleLoadSample}
        onRunSim={handleRunSim}
      />

      <ToolBar
        onImportStl={handleImportStl}
        onLoadSample={handleLoadSample}
        onRotate={handleRotate}
        onRunSim={handleRunSim}
        onStopSim={handleStopSim}
      />

      <div className="flex-1 min-h-0">
        <DockviewReact
          className="dockview-theme-light h-full w-full"
          components={components}
          onReady={onDockReady}
        />
      </div>
    </div>
  );
}

export default App;
