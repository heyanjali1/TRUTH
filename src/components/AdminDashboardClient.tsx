"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  Award,
  CheckCircle2,
  Database,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Users,
  Building2,
  Scale,
} from "lucide-react";
import type {
  Institution,
  RecognitionNomination,
  Researcher,
  SnapshotMeta,
} from "@/lib/types";
import type { LocalAuditEntry } from "@/app/api/admin/actions/route";
import { formatDate, formatNumber } from "@/lib/utils";
import { CountUp } from "@/components/MotionPrimitives";

interface ValidationReport {
  generated_at?: string;
  providers?: {
    scopus?: { available: boolean; reason: string };
    openalex?: { available: boolean; indian_institutions_indexed?: number; reason: string };
  };
  summary?: {
    raw_author_fetches?: number;
    unique_researchers_stored?: number;
    active_institutions_stored?: number;
    orcid_coverage_pct?: number;
    state_coverage_pct?: number;
  };
  quality_flags?: {
    potential_same_name_institution_collisions?: Array<{
      name: string;
      institution: string;
      openalex_id_1: string;
      openalex_id_2: string;
    }>;
    orcid_multi_id_collisions?: Record<string, string[]>;
  };
}

type AdminTab =
  | "overview"
  | "researchers"
  | "institutions"
  | "quality"
  | "rankings"
  | "recognitions"
  | "audit";

export function AdminDashboardClient({
  adminEmail,
  adminMode,
  meta,
  researchers,
  institutions,
  recognitions,
  validationReport,
  initialLogs,
}: {
  adminEmail: string;
  adminMode: string;
  meta: SnapshotMeta;
  researchers: Researcher[];
  institutions: Institution[];
  recognitions: RecognitionNomination[];
  validationReport: ValidationReport | null;
  initialLogs: LocalAuditEntry[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [search, setSearch] = useState("");
  const [verifiedMap, setVerifiedMap] = useState<Record<string, boolean>>({});
  const [resolvedFlags, setResolvedFlags] = useState<Record<string, boolean>>({});
  const [recStatuses, setRecStatuses] = useState<Record<string, string>>({});
  const [logs, setLogs] = useState<LocalAuditEntry[]>(initialLogs);
  const [healthMessage, setHealthMessage] = useState("");
  const [checkingHealth, setCheckingHealth] = useState(false);

  async function handleLogout() {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  }

  async function handleOpenAlexCheck() {
    setCheckingHealth(true);
    setHealthMessage("");
    try {
      const res = await fetch("/api/admin/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_openalex_live" }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        indian_institutions_indexed?: number;
        log?: LocalAuditEntry;
      };
      if (data.ok) {
        setHealthMessage(
          `OpenAlex live API reachable (${formatNumber(
            data.indian_institutions_indexed
          )} Indian institutions indexed).`
        );
        if (data.log) setLogs((prev) => [data.log!, ...prev]);
      } else {
        setHealthMessage("OpenAlex live check failed.");
      }
    } catch {
      setHealthMessage("Unable to reach /api/admin/actions.");
    } finally {
      setCheckingHealth(false);
    }
  }

  async function toggleVerify(r: Researcher) {
    const nextVal = !(verifiedMap[r.id] ?? Boolean(r.is_verified));
    setVerifiedMap((prev) => ({ ...prev, [r.id]: nextVal }));
    const res = await fetch("/api/admin/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "verify_researcher",
        researcherId: r.id,
        fullName: r.full_name,
        isVerified: nextVal,
      }),
    });
    const data = (await res.json()) as { log?: LocalAuditEntry };
    if (data.log) setLogs((prev) => [data.log!, ...prev]);
  }

  async function markFlagReviewed(flagKey: string) {
    setResolvedFlags((prev) => ({ ...prev, [flagKey]: true }));
    const res = await fetch("/api/admin/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resolve_quality_flag", flagKey }),
    });
    const data = (await res.json()) as { log?: LocalAuditEntry };
    if (data.log) setLogs((prev) => [data.log!, ...prev]);
  }

  async function updateRecStatus(recId: string, status: string) {
    setRecStatuses((prev) => ({ ...prev, [recId]: status }));
    const res = await fetch("/api/admin/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update_recognition",
        recognitionId: recId,
        status,
      }),
    });
    const data = (await res.json()) as { log?: LocalAuditEntry };
    if (data.log) setLogs((prev) => [data.log!, ...prev]);
  }

  const filteredResearchers = researchers
    .filter((r) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.institution_name.toLowerCase().includes(q) ||
        (r.openalex_id || "").toLowerCase().includes(q) ||
        (r.scopus_author_id || "").toLowerCase().includes(q)
      );
    })
    .slice(0, 40);

  const collisions =
    validationReport?.quality_flags?.potential_same_name_institution_collisions || [];
  const orcidCollisions = Object.entries(
    validationReport?.quality_flags?.orcid_multi_id_collisions || {}
  );

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: "overview", label: "Overview & Imports" },
    { id: "researchers", label: "Researchers & Corrections" },
    { id: "institutions", label: "Institutions" },
    { id: "quality", label: `Data Quality (${collisions.length + orcidCollisions.length})` },
    { id: "rankings", label: "Ranking Engine" },
    { id: "recognitions", label: "Recognition Governance" },
    { id: "audit", label: `Audit Logs (${logs.length})` },
  ];

  return (
    <div className="space-y-6">
      {/* Top Admin Header */}
      <div className="rise-item flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border)] pb-5" style={{ "--i": 0 } as React.CSSProperties}>
        <div>
          <div className="mono-label text-[var(--amber)]">
            Authenticated Governance Portal · {adminMode}
          </div>
          <h1 className="text-3xl font-light tracking-tight text-[var(--text)] mt-1">
            Admin Dashboard
          </h1>
          <p className="text-xs text-[var(--text2)] mt-0.5">
            Signed in as <strong className="text-[var(--text)]">{adminEmail}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="irei-btn-ghost inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium cursor-pointer self-start"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
              tab === t.id
                ? "bg-[var(--blue)] text-[var(--white)] font-semibold"
                : "border border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="irei-card p-4">
              <div className="flex items-center gap-1.5 mono-label text-[10px]">
                <Users className="h-3.5 w-3.5 text-[var(--blue)]" /> Stored Researchers
              </div>
              <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
                <CountUp value={meta.counts.researchers} />
              </div>
            </div>
            <div className="irei-card p-4">
              <div className="flex items-center gap-1.5 mono-label text-[10px]">
                <Building2 className="h-3.5 w-3.5 text-[var(--blue)]" /> Institutions
              </div>
              <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
                <CountUp value={meta.counts.institutions} />
              </div>
            </div>
            <div className="irei-card p-4">
              <div className="flex items-center gap-1.5 mono-label text-[10px]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--green)]" /> Verified Affiliations
              </div>
              <div className="mt-1.5 text-3xl font-light text-[var(--green)]">
                {meta.affiliation_sync
                  ? formatNumber(meta.affiliation_sync.verified_current_affiliations)
                  : `${validationReport?.summary?.orcid_coverage_pct ?? "—"}%`}
              </div>
            </div>
            <div className="irei-card p-4">
              <div className="flex items-center gap-1.5 mono-label text-[10px]">
                <Database className="h-3.5 w-3.5 text-[var(--blue)]" /> Storage Backend
              </div>
              <div className="mt-1.5 text-sm font-semibold text-[var(--text)]">
                {meta.storage_backend === "supabase"
                  ? "Supabase PostgreSQL"
                  : meta.storage_backend === "scopus_snapshot"
                    ? "Local Scopus API Snapshot"
                    : "Local OpenAlex Snapshot"}
              </div>
              <div className="text-[11px] text-[var(--text2)] mt-0.5">
                Updated {formatDate(meta.last_updated)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="irei-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[var(--text)]">
                  Data Provider &amp; Sync Monitor
                </h2>
                {meta.data_source !== "Scopus" && (
                  <button
                    type="button"
                    onClick={handleOpenAlexCheck}
                    disabled={checkingHealth}
                    className="irei-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${checkingHealth ? "animate-spin" : ""}`}
                    />
                    Test OpenAlex API
                  </button>
                )}
              </div>
              {healthMessage && (
                <div className="rounded-xl bg-[var(--green-l)] border border-[var(--green)]/30 p-3 text-xs text-[var(--green)]">
                  {healthMessage}
                </div>
              )}
              <div className="space-y-3 text-xs">
                {meta.data_source === "Scopus" ? (
                  <>
                    <div className="rounded-2xl border border-[var(--green)]/25 bg-[var(--green-l)] p-3.5">
                      <div className="font-semibold text-[var(--text)]">
                        Elsevier Scopus Provider — Active (Prototype Mode)
                      </div>
                      <div className="text-[var(--text2)] mt-1">
                        Researcher and publication data sourced from Scopus APIs.
                        Collection date:{" "}
                        <strong className="text-[var(--text)]">
                          {meta.collection_date || formatDate(meta.last_updated)}
                        </strong>
                        {meta.affiliation_sync && (
                          <span>
                            {" "}
                            · Verified current affiliations:{" "}
                            <strong className="text-[var(--green)]">
                              {meta.affiliation_sync.verified_current_affiliations}
                            </strong>{" "}
                            ({meta.affiliation_sync.unverified_affiliations} unverified)
                          </span>
                        )}
                        .
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-3.5">
                      <div className="font-semibold text-[var(--text)]">
                        OpenAlex Backup Snapshot — Preserved
                      </div>
                      <div className="text-[var(--text2)] mt-1">
                        Set <code>RESEARCH_DATA_SOURCE=openalex</code> in{" "}
                        <code>.env.local</code> to switch back to OpenAlex at any time.
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="rounded-2xl border border-[var(--green)]/25 bg-[var(--green-l)] p-3.5">
                      <div className="font-semibold text-[var(--text)]">
                        OpenAlex Provider — Active (CC0)
                      </div>
                      <div className="text-[var(--text2)] mt-1">
                        Last ingestion: {formatDate(meta.last_updated)}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-3.5">
                      <div className="font-semibold text-[var(--text)]">
                        Elsevier Scopus Provider
                      </div>
                      <div className="text-[var(--text2)] mt-1">
                        {validationReport?.providers?.scopus?.reason ||
                          "Adapter ready; set RESEARCH_DATA_SOURCE=scopus to activate."}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="irei-card p-6 space-y-3">
              <h2 className="text-base font-semibold text-[var(--text)]">
                Supabase Migration &amp; Live Sync Guide
              </h2>
              <ol className="list-decimal pl-4 space-y-2 text-xs text-[var(--text2)] leading-relaxed">
                <li>
                  Run <code>supabase/migrations/001_initial_schema.sql</code> in
                  your Supabase SQL Editor.
                </li>
                <li>
                  Add <code>NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
                  <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
                  <code>SUPABASE_SERVICE_ROLE_KEY</code> to <code>.env.local</code>.
                </li>
                <li>
                  Run <code>python scripts/pipeline/import_to_supabase.py</code>{" "}
                  to load all {formatNumber(meta.counts.researchers)} real records.
                </li>
                <li>
                  Add your Supabase Auth user UUID into <code>public.admin_users</code>{" "}
                  for full Row-Level Security enforcement.
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {tab === "researchers" && (
        <div className="irei-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Researcher Records &amp; Verification Queue
            </h2>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name, institution, Scopus AU-ID, or OpenAlex ID..."
              className="irei-input px-4 py-2 text-xs w-full sm:w-80"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="irei-table w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-2)] mono-label text-[10.5px]">
                  <th className="py-2.5 px-3">Rank</th>
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3">Current Institution</th>
                  <th className="py-2.5 px-3">Field</th>
                  <th className="py-2.5 px-3">AU-ID / ORCID</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredResearchers.map((r) => {
                  const isVer = verifiedMap[r.id] ?? Boolean(r.is_verified);
                  return (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3 font-mono text-[var(--blue)]">
                        {r.overall_rank !== null ? `#${r.overall_rank}` : "—"}
                      </td>
                      <td className="py-2.5 px-3">
                        <Link
                          href={`/researchers/${r.slug}`}
                          className="font-semibold text-[var(--text)] hover:text-[var(--blue)] hover:underline"
                        >
                          {r.full_name}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text2)]">
                        {r.institution_name}
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text2)]">{r.primary_field}</td>
                      <td className="py-2.5 px-3 font-mono text-[var(--text2)]">
                        {r.scopus_author_id || r.orcid || "—"}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => toggleVerify(r)}
                          className={`rounded-full px-3 py-1 font-medium cursor-pointer ${
                            isVer
                              ? "bg-[var(--green-l)] text-[var(--green)] border border-[var(--green)]/30"
                              : "bg-[var(--white)] text-[var(--text2)] border border-[var(--border-strong)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                          }`}
                        >
                          {isVer ? "Verified" : "Mark Verified"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "institutions" && (
        <div className="irei-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border)]">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Standardized Institutions ({institutions.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="irei-table w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg-2)] mono-label text-[10.5px]">
                  <th className="py-2.5 px-4">Canonical Name</th>
                  <th className="py-2.5 px-4">State</th>
                  <th className="py-2.5 px-4">Scopus / ROR ID</th>
                  <th className="py-2.5 px-4 text-right">Researchers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {institutions.slice(0, 100).map((i) => (
                  <tr key={i.id}>
                    <td className="py-2.5 px-4 font-medium text-[var(--text)]">
                      <Link
                        href={`/institutions/${i.slug}`}
                        className="hover:text-[var(--blue)] hover:underline"
                      >
                        {i.name}
                      </Link>
                    </td>
                    <td className="py-2.5 px-4 text-[var(--text2)]">{i.state}</td>
                    <td className="py-2.5 px-4 font-mono text-[var(--text2)]">
                      {i.scopus_affiliation_id || i.ror_id || "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-[var(--blue)]">
                      {i.indexed_researchers_count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "quality" && (
        <div className="space-y-6">
          <div className="rounded-[18px] border border-[var(--amber)]/30 bg-[var(--amber-l)] p-4 flex items-start gap-3 text-xs text-[var(--text2)]">
            <ShieldAlert className="h-4 w-4 text-[var(--amber)] shrink-0 mt-0.5" />
            <p>
              Our pipeline flags potential duplicate author records without blindly auto-merging them.
            </p>
          </div>

          <div className="irei-card p-5 space-y-4">
            <h2 className="text-base font-semibold text-[var(--text)]">
              ORCID Multi-ID Split Profiles ({orcidCollisions.length})
            </h2>
            <div className="divide-y divide-[var(--border)] text-xs">
              {orcidCollisions.map(([orcid, ids]) => {
                const key = `orcid-${orcid}`;
                const reviewed = Boolean(resolvedFlags[key]);
                return (
                  <div
                    key={key}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="text-[var(--text2)]">
                      <span className="font-mono font-semibold text-[var(--blue)]">
                        ORCID {orcid}
                      </span>{" "}
                      appears on multiple IDs:{" "}
                      <span className="font-mono text-[var(--text)]">
                        {ids.join(", ")}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => markFlagReviewed(key)}
                      className={`rounded-full px-3 py-1 font-medium shrink-0 cursor-pointer ${
                        reviewed
                          ? "bg-[var(--green-l)] text-[var(--green)]"
                          : "bg-[var(--white)] border border-[var(--border-strong)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                      }`}
                    >
                      {reviewed ? "Reviewed" : "Flag for Merge Audit"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="irei-card p-5 space-y-4">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Same-Name / Same-Institution Collisions ({collisions.length})
            </h2>
            <div className="divide-y divide-[var(--border)] text-xs">
              {collisions.map((c, idx) => {
                const key = `name-${c.openalex_id_1}-${c.openalex_id_2}-${idx}`;
                const reviewed = Boolean(resolvedFlags[key]);
                return (
                  <div
                    key={key}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="text-[var(--text2)]">
                      <strong className="text-[var(--text)]">{c.name}</strong> at {c.institution} (
                      <span className="font-mono">
                        {c.openalex_id_1} / {c.openalex_id_2}
                      </span>
                      )
                    </div>
                    <button
                      type="button"
                      onClick={() => markFlagReviewed(key)}
                      className={`rounded-full px-3 py-1 font-medium shrink-0 cursor-pointer ${
                        reviewed
                          ? "bg-[var(--green-l)] text-[var(--green)]"
                          : "bg-[var(--white)] border border-[var(--border-strong)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                      }`}
                    >
                      {reviewed ? "Reviewed" : "Mark Distinct / Audit"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {tab === "rankings" && (
        <div className="irei-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-[var(--blue)]">
            <Scale className="h-5 w-5" />
            <h2 className="text-base font-semibold text-[var(--text)]">
              Active Ranking Configuration ({meta.methodology_version})
            </h2>
          </div>
          <p className="text-xs text-[var(--text2)] leading-relaxed">
            Prototype ranking weights are deterministic. Status:{" "}
            <strong className="text-[var(--amber)]">Preliminary Prototype</strong>.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-2xl bg-[var(--bg-2)] border border-[var(--border)] p-4">
              <div className="text-2xl font-light text-[var(--blue)]">
                {meta.data_source === "Scopus" ? "45%" : "40%"}
              </div>
              <div className="text-[var(--text2)] mt-1">Within-Field h-index</div>
            </div>
            <div className="rounded-2xl bg-[var(--bg-2)] border border-[var(--border)] p-4">
              <div className="text-2xl font-light text-[var(--blue)]">35%</div>
              <div className="text-[var(--text2)] mt-1">Log(Citations) Field Pct</div>
            </div>
            <div className="rounded-2xl bg-[var(--bg-2)] border border-[var(--border)] p-4">
              <div className="text-2xl font-light text-[var(--blue)]">
                {meta.data_source === "Scopus" ? "10%" : "15%"}
              </div>
              <div className="text-[var(--text2)] mt-1">
                {meta.data_source === "Scopus"
                  ? "2021–2025 Output Pct"
                  : "5-Year Citation Velocity"}
              </div>
            </div>
            <div className="rounded-2xl bg-[var(--bg-2)] border border-[var(--border)] p-4">
              <div className="text-2xl font-light text-[var(--blue)]">10%</div>
              <div className="text-[var(--text2)] mt-1">Capped Cites / Paper</div>
            </div>
          </div>
        </div>
      )}

      {tab === "recognitions" && (
        <div className="irei-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-[var(--amber)]" />
              <h2 className="text-base font-semibold text-[var(--text)]">
                Recognition Candidate Governance (Merit-Only)
              </h2>
            </div>
            <span className="mono-label text-[11px]">Cycle 2026 Prototype</span>
          </div>
          <div className="divide-y divide-[var(--border)] text-xs">
            {recognitions.map((rec) => {
              const current = recStatuses[rec.id] || rec.status;
              return (
                <div
                  key={rec.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-semibold text-[var(--text)]">
                      {rec.researcher_name}{" "}
                      <span className="font-normal text-[var(--text2)]">
                        · {rec.institution_name}
                      </span>
                    </div>
                    <div className="text-[var(--text2)] mt-0.5">
                      <strong className="text-[var(--blue)]">{rec.category}</strong> —{" "}
                      {rec.rationale}
                    </div>
                  </div>
                  <select
                    value={current}
                    onChange={(e) => updateRecStatus(rec.id, e.target.value)}
                    className="irei-select px-3 py-1.5 text-xs font-medium shrink-0"
                  >
                    <option value="Candidate">Candidate</option>
                    <option value="Shortlisted">Shortlisted</option>
                    <option value="Awarded">Awarded</option>
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="irei-card p-5 space-y-4">
          <div className="flex items-center gap-2 text-[var(--blue)]">
            <Activity className="h-4 w-4" />
            <h2 className="text-base font-semibold text-[var(--text)]">
              Governance Audit Log
            </h2>
          </div>
          {logs.length === 0 ? (
            <p className="text-xs text-[var(--text2)]">
              No governance actions recorded yet in this session.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)] text-xs">
              {logs.map((l) => (
                <div key={l.id} className="py-2.5 flex justify-between gap-4">
                  <div className="text-[var(--text2)]">
                    <span className="font-mono font-semibold text-[var(--blue)]">
                      {l.action}
                    </span>{" "}
                    on <code>{l.target_table}</code> ({l.target_id}) by{" "}
                    <span className="text-[var(--text)]">{l.admin_email}</span>
                  </div>
                  <span className="font-mono text-[var(--text2)] shrink-0">
                    {formatDate(l.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
