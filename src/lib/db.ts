import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  initAirwatchSchema,
  type ApiEventLogInput,
  type ApiEventLogRow,
  type EtlRunLogInput,
  type EtlRunLogRow,
  type PincodeRow,
} from "@/lib/db-schema";
import { AirQualitySnapshotSchema, type AirQualitySnapshot, type CityStationPoint, type PincodeLocation } from "@/lib/schemas";

export type { ApiEventLogInput, ApiEventLogRow, EtlRunLogInput, EtlRunLogRow };

const DEFAULT_SNAPSHOT_TTL_MINUTES = 15;
const MAX_API_LOG_LIMIT = 200;
const MS_PER_MINUTE = 60_000;

/** Resolves the SQLite database path (`/tmp/airwatch.sqlite` in serverless production). */
export function resolveSqlitePath(explicitPath?: string): string {
  if (explicitPath) return explicitPath;
  const configured = process.env.SQLITE_DB_PATH?.trim();
  if (configured) return configured;
  return process.env.VERCEL || process.env.NODE_ENV === "production"
    ? "/tmp/airwatch.sqlite"
    : path.join(process.cwd(), "data", "airwatch.sqlite");
}

/** Parameterized SQLite store for strictly public PIN, station, and telemetry data (zero PII). */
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
    initAirwatchSchema(this.raw);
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

  getFreshSnapshot(pincode: string, maxAgeMinutes = DEFAULT_SNAPSHOT_TTL_MINUTES, nowMs = Date.now()): AirQualitySnapshot | null {
    const row = this.raw
      .prepare("SELECT fetched_at_iso, snapshot_json FROM air_quality_snapshots WHERE pincode = ? ORDER BY id DESC LIMIT 1")
      .get(pincode) as { fetched_at_iso: string; snapshot_json: string } | undefined;
    if (!row) return null;
    const ageMs = nowMs - Date.parse(row.fetched_at_iso);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > maxAgeMinutes * MS_PER_MINUTE) return null;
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

  insertApiEventLog(entry: ApiEventLogInput): void {
    this.raw
      .prepare(
        `INSERT INTO api_event_logs (created_at_iso, route, http_status, duration_ms, pincode, ai_mode, model, fallback_reason, error_code)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.createdAtIso,
        entry.route,
        entry.httpStatus,
        Math.max(0, Math.round(entry.durationMs)),
        entry.pincode ?? null,
        entry.aiMode ?? null,
        entry.model ?? null,
        entry.fallbackReason ?? null,
        entry.errorCode ?? null,
      );
  }

  getRecentApiEventLogs(limit = 50): ApiEventLogRow[] {
    return this.raw
      .prepare("SELECT * FROM api_event_logs ORDER BY id DESC LIMIT ?")
      .all(Math.max(1, Math.min(MAX_API_LOG_LIMIT, limit))) as ApiEventLogRow[];
  }

  close(): void {
    this.raw.close();
  }
}

let cachedSingleton: { path: string; instance: AirwatchDb } | null = null;

/** Returns the cached process-wide {@link AirwatchDb} singleton for the resolved path. */
export function getDb(explicitPath?: string): AirwatchDb {
  const target = resolveSqlitePath(explicitPath);
  if (cachedSingleton && cachedSingleton.path === target) return cachedSingleton.instance;
  cachedSingleton?.instance.close();
  const instance = new AirwatchDb(target);
  cachedSingleton = { path: target, instance };
  return instance;
}

/** Closes and clears the cached SQLite singleton (for unit tests only). */
export function resetDbForTests(): void {
  cachedSingleton?.instance.close();
  cachedSingleton = null;
}
