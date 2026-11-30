"""DuckDB + Parquet run archiving for Virtual EMT simulation runs."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq

from app.models import SimulationRequest, SimulationSummary


class RunArchiveStore:
    """Stores simulation metadata in DuckDB and full probe time-series in Parquet."""

    def __init__(self, data_dir: Path | str | None = None) -> None:
        base = Path(data_dir) if data_dir else Path(__file__).resolve().parents[3] / "data" / "runs"
        self.runs_dir = base
        self.runs_dir.mkdir(parents=True, exist_ok=True)
        self.db_path = self.runs_dir / "virtual_emt.duckdb"
        self._init_db()

    def _init_db(self) -> None:
        with duckdb.connect(str(self.db_path)) as con:
            con.execute(
                """
                CREATE TABLE IF NOT EXISTS simulation_runs (
                    run_id VARCHAR PRIMARY KEY,
                    created_at TIMESTAMP,
                    biw_name VARCHAR,
                    material VARCHAR,
                    conveyor_speed_m_min DOUBLE,
                    initial_biw_temp_c DOUBLE,
                    validation_status VARCHAR,
                    verdict_reason VARCHAR,
                    total_time_s DOUBLE,
                    solve_wall_time_s DOUBLE,
                    oven_json VARCHAR,
                    probe_summaries_json VARCHAR,
                    parquet_path VARCHAR
                )
                """
            )

    def save_run(
        self,
        summary: SimulationSummary,
        request: SimulationRequest,
        biw_name: str,
    ) -> Path:
        """Archive run metadata to DuckDB and probe T(t) curves to Parquet."""
        parquet_path = self.runs_dir / f"{summary.run_id}.parquet"

        columns: dict[str, Any] = {"time_s": summary.times_s}
        for pid, curve in summary.probe_curves_c.items():
            columns[pid] = curve
        table = pa.table(columns)
        pq.write_table(table, parquet_path)

        with duckdb.connect(str(self.db_path)) as con:
            con.execute(
                """
                INSERT OR REPLACE INTO simulation_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    summary.run_id,
                    datetime.now(timezone.utc).replace(tzinfo=None),
                    biw_name,
                    summary.material,
                    summary.conveyor_speed_m_min,
                    summary.initial_biw_temp_c,
                    summary.validation_status,
                    summary.verdict_reason,
                    summary.total_time_s,
                    summary.solve_wall_time_s,
                    request.oven.model_dump_json(),
                    json.dumps([p.model_dump() for p in summary.probe_summaries]),
                    str(parquet_path),
                ],
            )

        return parquet_path

    def list_runs(self, limit: int = 50) -> list[dict[str, Any]]:
        """Return recent archived simulation runs."""
        with duckdb.connect(str(self.db_path)) as con:
            rows = con.execute(
                """
                SELECT run_id, created_at, biw_name, material, conveyor_speed_m_min,
                       initial_biw_temp_c, validation_status, verdict_reason,
                       total_time_s, solve_wall_time_s
                FROM simulation_runs
                ORDER BY created_at DESC
                LIMIT ?
                """,
                [limit],
            ).fetchall()

        keys = [
            "run_id",
            "created_at",
            "biw_name",
            "material",
            "conveyor_speed_m_min",
            "initial_biw_temp_c",
            "validation_status",
            "verdict_reason",
            "total_time_s",
            "solve_wall_time_s",
        ]
        results = []
        for row in rows:
            item = dict(zip(keys, row))
            if item["created_at"] is not None:
                item["created_at"] = item["created_at"].isoformat()
            results.append(item)
        return results
