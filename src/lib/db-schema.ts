import type Database from "better-sqlite3";
import type { PincodeLocation } from "@/lib/schemas";

/** Server-side ETL run audit input written to `etl_run_logs`. */
export interface EtlRunLogInput {
  pincode: string;
  startedAt: string;
  durationMs: number;
  cacheHit: boolean;
  sourcesCalled: string[];
  fallbackTriggered: boolean;
  status: "OK" | "PARTIAL" | "ERROR";
  errorDetail?: string | null;
}

export interface EtlRunLogRow {
  run_id: number;
  pincode: string;
  started_at: string;
  duration_ms: number;
  cache_hit: number;
  sources_called: string;
  fallback_triggered: number;
  status: string;
  error_detail: string | null;
}

export interface ApiEventLogInput {
  createdAtIso: string;
  route: string;
  httpStatus: number;
  durationMs: number;
  pincode?: string | null;
  aiMode?: string | null;
  model?: string | null;
  fallbackReason?: string | null;
  errorCode?: string | null;
}

export interface ApiEventLogRow {
  id: number;
  created_at_iso: string;
  route: string;
  http_status: number;
  duration_ms: number;
  pincode: string | null;
  ai_mode: string | null;
  model: string | null;
  fallback_reason: string | null;
  error_code: string | null;
}

export interface PincodeRow {
  pincode: string;
  locality: string;
  district: string | null;
  state: string;
  lat: number;
  lon: number;
  resolved_source: PincodeLocation["resolvedSource"];
}

/** Initializes public environmental telemetry and operational audit tables in SQLite. */
export function initAirwatchSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS pincodes (
      pincode TEXT PRIMARY KEY,
      locality TEXT NOT NULL,
      district TEXT,
      state TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      resolved_source TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS monitoring_stations (
      station_uid TEXT PRIMARY KEY,
      station_name TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      last_seen_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS air_quality_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pincode TEXT NOT NULL,
      fetched_at_iso TEXT NOT NULL,
      primary_source TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      FOREIGN KEY (pincode) REFERENCES pincodes(pincode)
    );
    CREATE INDEX IF NOT EXISTS idx_snapshots_pin_id
      ON air_quality_snapshots(pincode, id DESC);
    CREATE TABLE IF NOT EXISTS etl_run_logs (
      run_id INTEGER PRIMARY KEY AUTOINCREMENT,
      pincode TEXT NOT NULL,
      started_at TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      cache_hit INTEGER NOT NULL,
      sources_called TEXT NOT NULL,
      fallback_triggered INTEGER NOT NULL,
      status TEXT NOT NULL,
      error_detail TEXT
    );
    CREATE TABLE IF NOT EXISTS api_event_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at_iso TEXT NOT NULL,
      route TEXT NOT NULL,
      http_status INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      pincode TEXT,
      ai_mode TEXT,
      model TEXT,
      fallback_reason TEXT,
      error_code TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_api_events_created
      ON api_event_logs(id DESC);
  `);
}

