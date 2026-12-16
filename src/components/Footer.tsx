import Link from "next/link";
import { getSnapshotMeta } from "@/lib/data/repository";
import { formatDate } from "@/lib/utils";

export async function Footer() {
  const meta = await getSnapshotMeta();

  return (
    <footer className="border-t border-[var(--blue-d)] bg-[var(--blue-darker)] text-[var(--blue-l)] mt-12">
      <div className="mx-auto max-w-[1280px] px-4 py-12 sm:px-7">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2 space-y-3">
            <div className="text-sm font-semibold tracking-wide text-[var(--white)] uppercase">
              India Research Excellence Index
            </div>
            <p className="text-sm text-[var(--blue-l)] leading-relaxed max-w-xl">
              An independent national bibliometric intelligence prototype focused on
              researchers affiliated with Indian universities, institutes of national
              importance, and public research laboratories.
            </p>
            <div className="rounded-2xl border border-[var(--blue)]/40 bg-[var(--blue-d)]/60 p-3.5 text-xs text-[var(--blue-l)] space-y-1">
              <div>
                <span className="font-semibold text-[var(--white)]">Active Data Source:</span>{" "}
                {meta.data_source} ({meta.source_license})
              </div>
              <div>
                <span className="font-semibold text-[var(--white)]">Snapshot Last Updated:</span>{" "}
                {formatDate(meta.last_updated)} ·{" "}
                <span className="text-[var(--amber-l)]">
                  {meta.storage_backend === "supabase"
                    ? "Live Supabase PostgreSQL"
                    : meta.storage_backend === "scopus_snapshot"
                      ? "Local Scopus API Snapshot"
                      : "Local OpenAlex Snapshot"}
                </span>
              </div>
              <div>
                <span className="font-semibold text-[var(--white)]">Data Provider Status:</span>{" "}
                {meta.scopus_status}
              </div>
            </div>
          </div>

          <div>
            <h3 className="mono-label !text-[var(--blue-l)] mb-3">Explore Data</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/directory" className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors">
                  Scientist Directory
                </Link>
              </li>
              <li>
                <Link href="/rankings" className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors">
                  Preliminary Rankings
                </Link>
              </li>
              <li>
                <Link href="/fields" className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors">
                  Research Fields &amp; Sub-fields
                </Link>
              </li>
              <li>
                <Link href="/institutions" className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors">
                  Indian Institutions
                </Link>
              </li>
              <li>
                <Link href="/landscape" className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors">
                  India Research Landscape
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="mono-label !text-[var(--blue-l)] mb-3">Governance &amp; Standards</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/methodology" className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors">
                  Ranking Methodology
                </Link>
              </li>
              <li>
                <Link href="/recognition" className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors">
                  Recognition Programme
                </Link>
              </li>
              <li>
                <Link href="/admin" className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors">
                  Admin Governance Portal
                </Link>
              </li>
            </ul>
            <p className="mt-4 text-xs text-[var(--blue-l)] leading-relaxed">
              Disclaimer: Prototype rankings are preliminary and based on a sampled{" "}
              {meta.data_source} cohort (
              {meta.counts.researchers.toLocaleString("en-IN")} researchers across{" "}
              {meta.counts.institutions} institutions). Not an official Scopus,
              Stanford/Elsevier Top 2%, or national census ranking.
            </p>
          </div>
        </div>

        <div className="mt-10 border-t border-[var(--blue)]/40 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--blue-l)]">
          <div>
            © {new Date().getFullYear()} India Research Excellence Index (Prototype).
            Original architecture &amp; analytics.
          </div>
          <div>
            Methodology Version:{" "}
            <span className="font-mono text-[var(--white)]">{meta.methodology_version}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
