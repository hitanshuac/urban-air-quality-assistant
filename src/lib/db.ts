import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { AirQualitySnapshotSchema, type AirQualitySnapshot, type CityStationPoint, type PincodeLocation } from "@/lib/schemas";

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

interface PincodeRow {
  pincode: string;
  locality: string;
  district: string | null;
  state: string;
  lat: number;
  lon: number;
  resolved_source: PincodeLocation["resolvedSource"];
}

export function resolveSqlitePath(explicitPath?: string): string {
  if (explicitPath) return explicitPath;
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (configured) return configured;
  return process.env.VERCEL || process.env.NODE_ENV === "production"
    ? "/tmp/airwatch.sqlite"
    : path.join(process.cwd(), "data", "airwatch.sqlite");
}

function initSchema(db: Database.Database): void {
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
  `);
}

export class AirwatchDb {
  readonly raw: Database.Database;

  constructor(dbPath: string) {
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.raw = new Database(dbPath);
    if (dbPath !== ":memory:") {
      this.raw.pragma("journal_mode = WAL");
    }
    this.raw.pragma("foreign_keys = ON");
    initSchema(this.raw);
  }

  getCachedPincode(pincode: string): PincodeLocation | null {
    const row = this.raw
      .prepare("SELECT pincode, locality, district, state, lat, lon, resolved_source FROM pincodes WHERE pincode = ?")
      .get(pincode) as PincodeRow | undefined;
    if (!row) return null;
    return {
      pincode: row.pincode,
      locality: row.locality,
      district: row.district,
      state: row.state,
      lat: row.lat,
      lon: row.lon,
      resolvedSource: "sqlite_cache",
    };
  }

  upsertPincode(loc: PincodeLocation): void {
    this.raw
      .prepare(
        `INSERT INTO pincodes (pincode, locality, district, state, lat, lon, resolved_source, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(pincode) DO UPDATE SET
           locality = excluded.locality,
           district = excluded.district,
           state = excluded.state,
           lat = excluded.lat,
           lon = excluded.lon,
           resolved_source = excluded.resolved_source`,
      )
      .run(loc.pincode, loc.locality, loc.district, loc.state, loc.lat, loc.lon, loc.resolvedSource, new Date().toISOString());
  }

  upsertStations(stations: readonly CityStationPoint[]): void {
    if (stations.length === 0) return;
    const stmt = this.raw.prepare(
      `INSERT INTO monitoring_stations (station_uid, station_name, lat, lon, last_seen_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(station_uid) DO UPDATE SET
         station_name = excluded.station_name,
         lat = excluded.lat,
         lon = excluded.lon,
         last_seen_at = excluded.last_seen_at`,
    );
    const tx = this.raw.transaction((rows: readonly CityStationPoint[]) => {
      for (const s of rows) stmt.run(s.uid, s.name, s.lat, s.lon, s.observedAtIso);
    });
    tx(stations);
  }

  getFreshSnapshot(pincode: string, maxAgeMinutes = 15, nowMs = Date.now()): AirQualitySnapshot | null {
    const row = this.raw
      .prepare("SELECT fetched_at_iso, snapshot_json FROM air_quality_snapshots WHERE pincode = ? ORDER BY id DESC LIMIT 1")
      .get(pincode) as { fetched_at_iso: string; snapshot_json: string } | undefined;
    if (!row) return null;
    const ageMs = nowMs - Date.parse(row.fetched_at_iso);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMinutes * 60_000) return null;
    try {
      const parsed = AirQualitySnapshotSchema.safeParse(JSON.parse(row.snapshot_json));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  insertSnapshot(snapshot: AirQualitySnapshot, fetchedAtIso = new Date().toISOString()): void {
    this.raw
      .prepare("INSERT INTO air_quality_snapshots (pincode, fetched_at_iso, primary_source, snapshot_json) VALUES (?, ?, ?, ?)")
      .run(snapshot.pincode, fetchedAtIso, snapshot.provenance.primarySource, JSON.stringify(snapshot));
  }

  insertEtlRunLog(entry: EtlRunLogInput): void {
    this.raw
      .prepare(
        `INSERT INTO etl_run_logs (pincode, started_at, duration_ms, cache_hit, sources_called, fallback_triggered, status, error_detail)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.pincode,
        entry.startedAt,
        Math.max(0, Math.round(entry.durationMs)),
        entry.cacheHit ? 1 : 0,
        JSON.stringify(entry.sourcesCalled),
        entry.fallbackTriggered ? 1 : 0,
        entry.status,
        entry.errorDetail ?? null,
      );
  }

  getRecentEtlLogs(pincode: string, limit = 10): EtlRunLogRow[] {
    return this.raw
      .prepare("SELECT * FROM etl_run_logs WHERE pincode = ? ORDER BY run_id DESC LIMIT ?")
      .all(pincode, limit) as EtlRunLogRow[];
  }

  close(): void {
    this.raw.close();
  }
}

let cachedSingleton: { path: string; instance: AirwatchDb } | null = null;

export function getDb(explicitPath?: string): AirwatchDb {
  const target = resolveSqlitePath(explicitPath);
  if (cachedSingleton && cachedSingleton.path === target) return cachedSingleton.instance;
  cachedSingleton?.instance.close();
  const instance = new AirwatchDb(target);
  cachedSingleton = { path: target, instance };
  return instance;
}
