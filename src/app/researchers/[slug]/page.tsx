import Link from "next/link";
import { notFound } from "next/navigation";
import React, { Suspense } from "react";
import {
  Award,
  Building2,
  ExternalLink,
  Fingerprint,
  GraduationCap,
  MapPin,
} from "lucide-react";
import { getResearcherBySlugOrId } from "@/lib/data/repository";
import { YearlyTrendChart } from "@/components/Charts";
import { ResearcherWorksPanel } from "@/components/ResearcherWorksPanel";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import {
  CountUp,
  ResearcherSheetButton,
} from "@/components/MotionPrimitives";
import { formatDate, slugify } from "@/lib/utils";

async function ResearcherProfileContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await getResearcherBySlugOrId(slug);
  if (!data) notFound();

  const { researcher: r, sameFieldPeers, sameInstitutionPeers, recognitions } = data;

  const yearlyPoints = r.counts_by_year.map((y) => ({
    year: y.year,
    works: y.works_count,
    citations: y.cited_by_count,
  }));

  const histList =
    r.historical_affiliations ??
    r.affiliations_history.filter((a) => !a.is_current);

  return (
    <div className="space-y-8">
      {/* Breadcrumb */}
      <nav className="flex flex-wrap items-center gap-2 text-xs text-[var(--text2)]">
        <Link href="/directory" className="hover:text-[var(--blue)] hover:underline">
          Scientist Directory
        </Link>
        <span>/</span>
        <Link
          href={`/fields/${slugify(r.primary_field)}`}
          className="hover:text-[var(--blue)] hover:underline"
        >
          {r.primary_field}
        </Link>
        <span>/</span>
        <span className="font-medium text-[var(--text)]">{r.full_name}</span>
      </nav>

      {/* Profile Header Card */}
      <section
        className="irei-card rise-item p-6 sm:p-8"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-3 py-0.5 font-mono text-xs font-medium text-[var(--blue-d)]">
                {r.overall_rank !== null
                  ? `Prototype Overall Rank #${r.overall_rank}`
                  : "Unranked Small Cohort (n < 3)"}
              </span>
              <span className="rounded-full bg-[var(--amber-l)] border border-[var(--amber)]/30 px-3 py-0.5 font-mono text-xs font-medium text-[var(--amber)]">
                {r.field_rank !== null && r.field_percentile !== null
                  ? `#${r.field_rank} of ${r.field_total} in ${r.primary_field} (Top ${Math.max(
                      0.1,
                      100 - r.field_percentile
                    ).toFixed(1)}% Cohort)`
                  : `${r.primary_field} (Cohort n=${r.field_total})`}
              </span>
              {r.scopus_author_id && (
                <a
                  href={`https://www.scopus.com/authid/detail.uri?authorId=${r.scopus_author_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-2)] border border-[var(--border-strong)] px-3 py-0.5 font-mono text-xs text-[var(--blue)] hover:border-[var(--blue)] hover:underline"
                >
                  Original Scopus Profile ({r.scopus_author_id})
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)]">
              {r.full_name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[var(--text2)]">
              <Link
                href={`/institutions/${r.institution_slug}`}
                className="inline-flex items-center gap-1.5 font-medium text-[var(--blue)] hover:underline"
              >
                <Building2 className="h-4 w-4 text-[var(--blue)]" />
                {r.current_affiliation?.institution_name || r.institution_name}
              </Link>
              {r.affiliation_verification_status === "unverified" && (
                <span className="rounded-full bg-[var(--amber-l)] border border-[var(--amber)]/30 px-2.5 py-0.5 font-mono text-[11px] text-[var(--amber)]">
                  Current Affiliation Not Verified
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-[var(--text2)]" />
                {r.city}, {r.state}
                {r.country && r.country !== "India" && r.state !== r.country
                  ? `, ${r.country}`
                  : ""}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <GraduationCap className="h-4 w-4 text-[var(--text2)]" />
                {r.primary_domain} → {r.primary_field} → {r.primary_subfield}
              </span>
            </div>
          </div>

          {/* Identifiers & Provenance Box */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4 text-xs space-y-2 lg:min-w-[300px]">
            <div className="flex items-center gap-1.5 mono-label text-[10.5px]">
              <Fingerprint className="h-3.5 w-3.5 text-[var(--blue)]" />
              Verified Identifiers &amp; Source
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--text2)]">Scopus Author ID</span>
              {r.scopus_author_id ? (
                <a
                  href={`https://www.scopus.com/authid/detail.uri?authorId=${r.scopus_author_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--blue)] hover:underline"
                >
                  {r.scopus_author_id} <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span className="text-[var(--text2)]">Pending Scopus license</span>
              )}
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--text2)]">ORCID</span>
              {r.orcid ? (
                <a
                  href={`https://orcid.org/${r.orcid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--green)] hover:underline"
                >
                  {r.orcid} <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span className="text-[var(--text2)]">Not linked</span>
              )}
            </div>
            {r.openalex_id && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--text2)]">OpenAlex ID</span>
                <a
                  href={`https://openalex.org/${r.openalex_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--blue)] hover:underline"
                >
                  {r.openalex_id} <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
            <div className="border-t border-[var(--border)] pt-2 flex items-center justify-between text-[11px] text-[var(--text2)]">
              <span>Source: {r.data_source}</span>
              <span>Updated: {formatDate(r.last_updated)}</span>
            </div>
          </div>
        </div>
      </section>

      <PrototypeBanner
        dataSource={r.data_source}
        lastUpdated={r.last_updated}
        title="Preliminary Prototype Profile Notice"
        message={
          r.data_source === "Scopus"
            ? `Researcher and publication data sourced from Scopus APIs (${
                r.h_index_source || "calculated from Scopus Search records"
              }). Collection date: ${r.collection_date || formatDate(r.last_updated)}.`
            : "All bibliometric counts shown below are actual records retrieved from OpenAlex. Field rank and percentile reflect position within the current prototype cohort rather than a full national census."
        }
      />

      {/* Metrics Strip with CountUp */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="irei-card rise-item p-4" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">Preliminary Score</div>
          <div className="mt-1.5 text-3xl font-light text-[var(--blue)]">
            {r.preliminary_score !== null ? (
              <CountUp value={r.preliminary_score} decimals={1} />
            ) : (
              "—"
            )}
          </div>
          <div className="text-[11px] text-[var(--text2)]">
            {r.preliminary_score !== null ? "0–100 field-norm" : "Cohort n < 3"}
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 2 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">
            {r.data_source === "Scopus" ? "h-index (Calc.)" : "h-index"}
          </div>
          <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
            <CountUp value={r.h_index} />
          </div>
          <div className="text-[11px] text-[var(--text2)]">
            i10-index: {r.i10_index}
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 3 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">Total Citations</div>
          <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
            <CountUp value={r.cited_by_count} />
          </div>
          <div className="text-[11px] text-[var(--text2)]">
            {r.recent_5yr_citations !== null
              ? `5Y: ${r.recent_5yr_citations.toLocaleString("en-IN")}`
              : r.recent_pubyear_citations !== undefined &&
                  r.recent_pubyear_citations !== null
                ? `2021–25: ${r.recent_pubyear_citations.toLocaleString("en-IN")}`
                : "Annual velocity N/A"}
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 4 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">Indexed Works</div>
          <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
            <CountUp value={r.works_count} />
          </div>
          <div className="text-[11px] text-[var(--text2)]">
            {r.data_source === "Scopus"
              ? `2021–25: ${r.recent_5yr_works.toLocaleString("en-IN")}`
              : `5Y: ${r.recent_5yr_works.toLocaleString("en-IN")}`}
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 5 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">Citations / Work</div>
          <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
            {r.citations_per_publication !== null ? (
              <CountUp value={r.citations_per_publication} decimals={1} />
            ) : (
              "—"
            )}
          </div>
          <div className="text-[11px] text-[var(--text2)]">
            {r.coverage_truncated
              ? `Truncated (${r.retrieved_works_count ?? r.works_count}/${r.works_count})`
              : "Career average"}
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 6 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">
            {r.two_yr_mean_citedness !== null ? "2Y Citedness" : "2021–25 Rank"}
          </div>
          <div className="mt-1.5 text-3xl font-light text-[var(--amber)]">
            {r.two_yr_mean_citedness !== null
              ? r.two_yr_mean_citedness.toFixed(2)
              : `#${r.annual_momentum_rank}`}
          </div>
          <div className="text-[11px] text-[var(--text2)]">
            {r.two_yr_mean_citedness !== null
              ? `Momentum #${r.annual_momentum_rank}`
              : "2Y citedness N/A in Scopus"}
          </div>
        </div>
      </section>

      {/* Main Analytical Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8 space-y-6">
          {/* Trend Chart */}
          <div className="irei-card p-6 space-y-4">
            <div className="border-b border-[var(--border)] pb-3">
              <h2 className="text-base font-semibold text-[var(--text)]">
                {r.data_source === "Scopus"
                  ? "Annual Publication Trajectory"
                  : "Research Output & Citation Trajectory"}
              </h2>
              <p className="text-xs text-[var(--text2)] mt-0.5">
                {r.data_source === "Scopus"
                  ? "Annual Scopus-indexed publication counts (Citation Overview API restricted)"
                  : "Annual works published and citations received (OpenAlex yearly series)"}
              </p>
            </div>
            <YearlyTrendChart data={yearlyPoints} />
          </div>

          {/* Works */}
          <ResearcherWorksPanel
            researcherId={r.id}
            initialWorks={r.top_works}
            dataSource={r.data_source}
          />
        </div>

        {/* Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          {recognitions.length > 0 && (
            <div className="rounded-[18px] border border-[var(--amber)]/30 bg-[var(--amber-l)] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--amber)]">
                <Award className="h-4 w-4" />
                Preliminary Recognition Candidate
              </div>
              {recognitions.map((rec) => (
                <div key={rec.id} className="text-xs text-[var(--text2)] space-y-1">
                  <div className="font-semibold text-[var(--text)]">
                    {rec.category} ({rec.cycle_year})
                  </div>
                  <p>{rec.rationale}</p>
                </div>
              ))}
              <Link
                href="/recognition"
                className="inline-block text-xs font-medium text-[var(--blue)] hover:underline"
              >
                About merit-only recognition →
              </Link>
            </div>
          )}

          {/* Research Topics */}
          <div className="irei-card p-5 space-y-3">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Primary Research Topics
            </h2>
            {r.topics.length === 0 ? (
              <p className="text-xs text-[var(--text2)]">No topic tags recorded.</p>
            ) : (
              <ul className="space-y-2.5">
                {r.topics.map((t) => (
                  <li
                    key={t.name}
                    className="flex items-start justify-between gap-2 text-xs border-b border-[var(--border)] pb-2 last:border-none last:pb-0"
                  >
                    <div>
                      <div className="font-medium text-[var(--text)]">{t.name}</div>
                      <div className="text-[11px] text-[var(--text2)]">
                        {t.subfield}
                      </div>
                    </div>
                    <span className="font-mono text-[var(--blue)] shrink-0">
                      {t.count} works
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Current & Historical Affiliations */}
          <div className="irei-card p-5 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[var(--text)]">
                  Current Institutional Affiliation
                </h2>
                {r.affiliation_verification_status === "unverified" ? (
                  <span className="rounded-full bg-[var(--amber-l)] border border-[var(--amber)]/30 px-2.5 py-0.5 font-mono text-[10px] text-[var(--amber)]">
                    Not verified
                  </span>
                ) : r.current_affiliation ? (
                  <span className="rounded-full bg-[var(--green-l)] border border-[var(--green)]/25 px-2.5 py-0.5 font-mono text-[10px] text-[var(--green)]">
                    Scopus Verified
                  </span>
                ) : null}
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-3.5 text-xs space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/institutions/${r.institution_slug}`}
                    className="font-semibold text-[var(--blue)] hover:underline"
                  >
                    {r.current_affiliation?.institution_name || r.institution_name}
                  </Link>
                  {r.current_affiliation?.period && (
                    <span className="font-mono text-[11px] text-[var(--text2)] shrink-0">
                      {r.current_affiliation.period}
                    </span>
                  )}
                </div>
                {r.current_affiliation?.department_name && (
                  <div className="text-[11px] text-[var(--text2)]">
                    {r.current_affiliation.department_name}
                  </div>
                )}
                <div className="text-[11px] text-[var(--text2)] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {r.city}, {r.state}
                    {r.country && r.state !== r.country ? `, ${r.country}` : ""}
                  </span>
                  {r.current_affiliation?.affiliation_id && (
                    <span className="font-mono">
                      AFID: {r.current_affiliation.affiliation_id}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1 border-t border-[var(--border)]">
              <h3 className="mono-label text-[10.5px]">Historical Affiliations</h3>
              {histList.length === 0 ? (
                <p className="text-xs text-[var(--text2)]">
                  No separate historical affiliations recorded on Scopus profile.
                </p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {histList.map((aff, idx) => {
                    const periodLabel =
                      aff.period ||
                      (aff.years && aff.years.length > 0
                        ? aff.years.length === 1
                          ? String(aff.years[0])
                          : `${aff.years[0]}–${aff.years[aff.years.length - 1]}`
                        : null);
                    return (
                      <li
                        key={`${aff.institution_name}-${aff.affiliation_id || idx}`}
                        className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-2 last:border-none last:pb-0"
                      >
                        <div>
                          <div className="font-medium text-[var(--text)]">
                            {aff.institution_name}
                          </div>
                          {"department_name" in aff && aff.department_name && (
                            <div className="text-[11px] text-[var(--text2)]">
                              {aff.department_name}
                            </div>
                          )}
                          <div className="text-[11px] text-[var(--text2)]">
                            {[aff.city, aff.country || aff.country_code]
                              .filter(Boolean)
                              .join(", ")}
                            {aff.affiliation_id ? ` · AFID:${aff.affiliation_id}` : ""}
                          </div>
                        </div>
                        {periodLabel && (
                          <span className="font-mono text-[11px] text-[var(--text2)] shrink-0">
                            {periodLabel}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Same-Field Peers */}
          <div className="irei-card p-5 space-y-3">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Cohort Peers in {r.primary_field}
            </h2>
            <div className="space-y-1">
              {sameFieldPeers.map((peer) => (
                <ResearcherSheetButton
                  key={peer.id}
                  slug={peer.slug}
                  className="irei-row flex items-center justify-between gap-2 p-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="irei-row-name font-medium text-[var(--text)] truncate">
                      {peer.full_name}
                    </div>
                    <div className="text-[var(--text2)] truncate">
                      {peer.institution_name}
                    </div>
                  </div>
                  <span className="font-mono text-[var(--blue)] shrink-0">
                    h:{peer.h_index}
                  </span>
                </ResearcherSheetButton>
              ))}
            </div>
          </div>

          {/* Same-Institution Colleagues */}
          {sameInstitutionPeers.length > 0 && (
            <div className="irei-card p-5 space-y-3">
              <h2 className="text-base font-semibold text-[var(--text)]">
                Colleagues at {r.institution_name}
              </h2>
              <div className="space-y-1">
                {sameInstitutionPeers.map((peer) => (
                  <ResearcherSheetButton
                    key={peer.id}
                    slug={peer.slug}
                    className="irei-row flex items-center justify-between gap-2 p-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="irei-row-name font-medium text-[var(--text)] truncate">
                        {peer.full_name}
                      </div>
                      <div className="text-[var(--text2)] truncate">
                        {peer.primary_field}
                      </div>
                    </div>
                    <span className="font-mono text-[var(--blue)] shrink-0">
                      h:{peer.h_index}
                    </span>
                  </ResearcherSheetButton>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function ResearcherProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading researcher profile...
        </div>
      }
    >
      <ResearcherProfileContent params={params} />
    </Suspense>
  );
}
