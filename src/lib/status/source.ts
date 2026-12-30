/**
 * Where the website reads the status model at runtime.
 *
 * This server asks each bank's endpoint itself, with a known-fake reference,
 * at most every 15 minutes and only when somebody reads the status. The
 * result and its history live in memory. public/status.json, bundled with the
 * build, is shown until the first probe finishes.
 *
 *   CHEK_STATUS_PROBE=off   never probe; show the bundled file
 *   CHEK_CHECK_GEO=1        also probe Telebirr and M-Pesa (only useful on a
 *                           server with an Ethiopian IP)
 *   CHEK_STATUS_DATA_URL    read status.json and status-history.json from this
 *                           https address instead (written by npm run health-check)
 */
import bundled from "../../../public/status.json";
import { HEALTH_STATUSES, buildProbeTargets, isoNow, type BankHealth, type StatusFile } from "../health";
import { emptyHistory, nextStatus, type StatusHistory } from "./model";
import { ROUTE_PROBE, probeAll } from "./probe";

export const STATUS_REVALIDATE_SECONDS = 300;
const FETCH_TIMEOUT_MS = 3000;

export const bundledStatus = bundled as StatusFile;

export function statusDataBase(): string | undefined {
  const v = process.env.CHEK_STATUS_DATA_URL?.trim();
  return v && /^https:\/\/[^\s]+$/.test(v) ? v.replace(/\/+$/, "") : undefined;
}

const PROBE_EVERY_MS = 15 * 60 * 1000;
let live: { at: number; status: StatusFile; history: StatusHistory } | undefined;
let probing: Promise<void> | undefined;

/** Never while building (no bank is asked from a build machine) or in tests. */
function probeEnabled(): boolean {
  return process.env.CHEK_STATUS_PROBE !== "off" && process.env.NODE_ENV !== "test" && process.env.NEXT_PHASE !== "phase-production-build";
}

/** One shared probe of every bank, at most every PROBE_EVERY_MS. */
async function refresh(): Promise<void> {
  if (!probeEnabled() || (live && Date.now() - live.at < PROBE_EVERY_MS)) return;
  probing ??= (async () => {
    const checkGeo = process.env.CHEK_CHECK_GEO === "1";
    const results = await probeAll(buildProbeTargets({ checkGeoRestricted: checkGeo }), ROUTE_PROBE);
    const next = nextStatus({
      previous: live?.status,
      history: live?.history ?? emptyHistory(),
      results,
      at: isoNow(),
      runner: "chek server",
      checkedGeoRestricted: checkGeo,
    });
    live = { at: Date.now(), status: next.status, history: next.history };
  })().finally(() => {
    probing = undefined;
  });
  await probing;
}

const ID_RE = /^[a-z0-9-]{1,40}(:[a-z0-9-]{1,40})?$/;
const CODE_RE = /^[A-Z0-9_]{1,40}$/;
/** A history result: "o" ok, "u:<CODE>" unreachable, "x:<CODE>" unexpected response. */
const HISTORY_CODE_RE = /^(o|[ux]:[A-Z0-9_]{1,40})$/;
const FAILURE_KINDS: readonly string[] = ["unreachable", "unexpected-response"];
const MANIFEST_STATUSES: readonly string[] = ["live", "in-development"];
/** Hard caps, the same as the workflow's commit job applies before it pushes. */
const MAX_ROWS = 200;
const MAX_RUNS = 400;
const MAX_WINDOW_DAYS = 31;

const isTime = (v: unknown): v is string => typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v));
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const isCount = (v: unknown, max: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const absentOr = (v: unknown, ok: (x: unknown) => boolean) => v === undefined || ok(v);

/** One status.json row: every required field, and each optional (v2) field only when present. */
export function isBankHealth(b: unknown): b is BankHealth {
  if (!b || typeof b !== "object" || Array.isArray(b)) return false;
  const r = b as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    ID_RE.test(r.id) &&
    isText(r.label, 200) &&
    isText(r.detail, 500) &&
    isTime(r.checkedAt) &&
    typeof r.manifestStatus === "string" &&
    MANIFEST_STATUSES.includes(r.manifestStatus) &&
    typeof r.status === "string" &&
    (HEALTH_STATUSES as readonly string[]).includes(r.status) &&
    absentOr(r.observed, (v) => isText(v, 200)) &&
    absentOr(r.formatStatus, (v) => v === "legacy") &&
    // v2 fields: absent on a daily file, well-formed when there.
    absentOr(r.failureKind, (v) => typeof v === "string" && FAILURE_KINDS.includes(v)) &&
    absentOr(r.errorCode, (v) => typeof v === "string" && CODE_RE.test(v)) &&
    absentOr(r.attempts, (v) => isCount(v, 10) && (v as number) >= 1) &&
    absentOr(r.latencyMs, (v) => isCount(v, 10 * 60 * 1000)) &&
    absentOr(r.consecutiveFailures, (v) => isCount(v, 100000)) &&
    absentOr(r.since, isTime) &&
    absentOr(r.lastFailure, (v) => {
      if (!v || typeof v !== "object" || Array.isArray(v)) return false;
      const f = v as Record<string, unknown>;
      return isTime(f.at) && typeof f.code === "string" && CODE_RE.test(f.code) && typeof f.kind === "string" && FAILURE_KINDS.includes(f.kind);
    }) &&
    absentOr(r.uptime7d, (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100) &&
    absentOr(r.runs7d, (v) => isCount(v, MAX_RUNS))
  );
}

/** Shape check for a status file read from the network; anything off falls back to the bundled one. */
export function isStatusFile(j: unknown): j is StatusFile {
  if (!j || typeof j !== "object" || Array.isArray(j)) return false;
  const o = j as Record<string, unknown>;
  return (
    isTime(o.generatedAt) &&
    isText(o.runner, 200) &&
    typeof o.checkedGeoRestricted === "boolean" &&
    absentOr(o.schemaVersion, (v) => isCount(v, 100)) &&
    absentOr(o.cadence, (v) => v === "hourly" || v === "daily") &&
    Array.isArray(o.banks) &&
    o.banks.length < MAX_ROWS &&
    o.banks.every(isBankHealth)
  );
}

/**
 * Shape check for status-history.json: the envelope (schemaVersion 1, a
 * windowDays number, a runs array) and every run (a parseable `at`, and a
 * result map of row id -> history code). An empty history is valid.
 */
export function isStatusHistory(j: unknown): j is StatusHistory {
  if (!j || typeof j !== "object" || Array.isArray(j)) return false;
  const o = j as Record<string, unknown>;
  if (o.schemaVersion !== 1) return false;
  if (typeof o.windowDays !== "number" || !Number.isInteger(o.windowDays) || o.windowDays < 1 || o.windowDays > MAX_WINDOW_DAYS) return false;
  if (!Array.isArray(o.runs) || o.runs.length > MAX_RUNS) return false;
  return o.runs.every((run) => {
    if (!run || typeof run !== "object" || Array.isArray(run)) return false;
    const r = run as Record<string, unknown>;
    if (!isTime(r.at)) return false;
    const map = r.r;
    if (!map || typeof map !== "object" || Array.isArray(map)) return false;
    const entries = Object.entries(map as Record<string, unknown>);
    return entries.length <= MAX_ROWS && entries.every(([k, v]) => ID_RE.test(k) && typeof v === "string" && HISTORY_CODE_RE.test(v));
  });
}

async function fetchJson(url: string): Promise<unknown> {
  const resp = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    // Next's data cache: at most one read per 5 minutes per file.
    next: { revalidate: STATUS_REVALIDATE_SECONDS },
  } as RequestInit);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return resp.json();
}

export interface LoadedStatus {
  status: StatusFile;
  /** "probe": asked by this server. "remote": CHEK_STATUS_DATA_URL. "bundled": the file in the build. */
  source: "probe" | "remote" | "bundled";
}

/** The current status model. Never throws. `probe: false` reads what is known without asking any bank. */
export async function loadStatus({ probe = true }: { probe?: boolean } = {}): Promise<LoadedStatus> {
  const base = statusDataBase();
  if (base) {
    try {
      const j = await fetchJson(`${base}/status.json`);
      // Only a newer file than the bundled one wins, so a stale branch never
      // hides a fresher snapshot shipped with the code.
      if (isStatusFile(j) && Date.parse(j.generatedAt) >= Date.parse(bundledStatus.generatedAt)) {
        return { status: j, source: "remote" };
      }
    } catch {
      // Fall through to the bundled file.
    }
  } else {
    if (probe) await refresh().catch(() => {});
    if (live) return { status: live.status, source: "probe" };
  }
  return { status: bundledStatus, source: "bundled" };
}

/** The 7-day history, or undefined when it can't be read. Never throws. */
export async function loadHistory(): Promise<StatusHistory | undefined> {
  const base = statusDataBase();
  if (!base) {
    await refresh().catch(() => {});
    return live?.history;
  }
  try {
    const j = await fetchJson(`${base}/status-history.json`);
    return isStatusHistory(j) ? j : undefined;
  } catch {
    return undefined;
  }
}
