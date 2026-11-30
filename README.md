# Virtual EMT — Predictive Paint Oven Validation System

A **Virtual Effective Metal Temperature (EMT)** CAE workbench inspired by Simcenter STAR-CCM+ for automotive Paint Shop oven validation. It predicts BIW (Body-in-White) temperature-vs-time curves across multi-zone paint curing ovens without physical oven trials, evaluates paint cross-linking against curing standards, and outputs an **OK / NG** validation verdict.

---

## Key Features

* **STAR-CCM+ Style Workbench UI:** Dockable multi-pane layout (`dockview-react`) with `Simulation Object Tree Explorer`, `Properties`, `3D Graphics Scene`, `EMT Temperature vs. Time`, and `Output & AI Diagnostics`.
* **BIW `.stl` Import & Orientation Tools:**
  * Supports binary/ASCII `.stl` meshes (50k–200k+ triangles) with automatic `mm → m` unit normalization and horizontal nose-first alignment (`+X`).
  * Toolbar controls for **90° (`Rot X`, `Rot Y`, `Rot Z`)** and **180° (`Flip 180°`)** rotation, mesh wireframe toggle, and interactive 3D probe relocation.
  * Meshless sheet-metal gauge thickness assignment (`0.7–1.2 mm` outer closure panels, `1.5–2.5 mm` structural sills/rockers) and **Steel** / **Aluminum** / **Mixed** material cards.
* **Parametric 104 m Oven & 12 Virtual EMT Probes:**
  * Auto-generated **104.0 m × 2.5 m × 1.9 m** 4-Zone + Cooling Exit wireframe oven (`180°C @ 20 m/s`, `205°C @ 18 m/s`, `215°C @ 17 m/s`, `210°C @ 10 m/s`, plus ambient cooling tunnel).
  * Automatic mapping of the **12 standard plant EMT sensors**: `LH/RH HOOD`, `LH/RH FENDER`, `LH/RH FRONT DOOR`, `LH/RH REAR DOOR`, `LH/RH Q/P`, and `LH/RH T/G`.
* **Transient 3D Shell CHT Solver (`SciPy` Sparse CG):**
  * Solves coupled inter-panel conduction, Martin's turbulent jet impingement convection ($Nu = 0.037\,Re^{0.8}\,Pr^{0.33}\,(H/D)^{-0.15}$), Stefan-Boltzmann wall radiation, and line-of-sight convective shielding ($\psi \in [0.35, 0.55]$) as the BIW traverses the oven at user-defined **Conveyor Speed**.
  * Streams live 3D vertex temperatures (`Float32Array` over binary WebSockets) and solver residuals to the UI.
* **BYK-Gardner Curing Method Solver:**
  * Computes the **Equivalent Bake Cure Index (CI)** across the entire heating + cooling curve and enforces the **All-Probes-Must-Pass** rule (**OK**, **NG Under-Cure**, or **NG Over-Bake**).
* **Run Archiving:** Stores run metadata in **DuckDB** and probe $T(t)$ time-series in **Parquet** (`data/runs/`).

---

## Tech Stack

* **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, `dockview-react`, Three.js (`@react-three/fiber`, `@react-three/drei`), ECharts, Zustand
* **Backend:** Python 3.12, FastAPI, Uvicorn, WebSockets, Trimesh, NumPy, SciPy, Numba, DuckDB, PyArrow

---

## Project Structure

```text
VIRTUAL EMT/
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py                  # FastAPI entry point
│   │   ├── models.py                # Pydantic schemas
│   │   ├── state.py                 # Active workspace state
│   │   ├── api/                     # REST & binary WebSocket endpoints
│   │   ├── geometry/                # STL loader, shell gauge/materials, shielding
│   │   ├── solver/                  # Oven zones, Transient Shell CHT, Cure solver
│   │   └── storage/                 # DuckDB + Parquet archiving
│   └── tests/
│       └── test_solvers.py
├── frontend/
│   ├── package.json
│   └── src/
│       ├── App.tsx                  # Dockview workbench & WebSocket streaming
│       ├── components/              # MenuBar, ToolBar, TreeExplorer, Properties, Scene3D, EmtPlotPanel, Console
│       ├── services/api.ts
│       └── store/simulationStore.ts
└── data/runs/                       # Archived Parquet & DuckDB runs
```

---

## Quick Start

### 1. Backend (FastAPI + Solvers)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Run backend tests:
```powershell
pytest -v
```

### 2. Frontend (React + Three.js + Dockview)
```powershell
cd frontend
npm install
npm run dev
```

Open **http://127.0.0.1:5173/** in your browser, click **Import STL** (or **Sample BIW**), set **Conveyor Speed (m/min)**, and click **Run Transient CHT**.
