"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search, RotateCcw } from "lucide-react";

export function InstitutionFilters({
  initialValues,
  states,
  types,
  dataSource = "OpenAlex",
}: {
  initialValues: { q: string; state: string; type: string; sort: string };
  states: string[];
  types: string[];
  dataSource?: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialValues.q);
  const [state, setState] = useState(initialValues.state);
  const [type, setType] = useState(initialValues.type);
  const [sort, setSort] = useState(initialValues.sort);
  const isFirst = useRef(true);

  function buildUrl(overrides?: Partial<typeof initialValues>) {
    const next = { q, state, type, sort, ...overrides };
    const sp = new URLSearchParams();
    if (next.q.trim()) sp.set("q", next.q.trim());
    if (next.state && next.state !== "all") sp.set("state", next.state);
    if (next.type && next.type !== "all") sp.set("type", next.type);
    if (next.sort && next.sort !== "researchers") sp.set("sort", next.sort);
    const qs = sp.toString();
    return qs ? `/institutions?${qs}` : "/institutions";
  }

  function apply(overrides?: Partial<typeof initialValues>) {
    router.push(buildUrl(overrides));
  }

  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    if (q === initialValues.q) return;
    const t = setTimeout(() => {
      router.push(buildUrl({ q }));
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="irei-card p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text2)]" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search institution name, acronym (e.g. IITB, IISc, AIIMS), city, or state..."
            aria-label="Search institutions"
            className="irei-input w-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
        <button type="submit" className="irei-btn px-5 py-2.5 text-sm shrink-0">
          Filter
        </button>
        <button
          type="button"
          onClick={() => {
            setQ("");
            setState("all");
            setType("all");
            setSort("researchers");
            router.push("/institutions");
          }}
          className="irei-btn-ghost inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm cursor-pointer shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className="mono-label block text-[10px] mb-1.5">
            State / UT
          </label>
          <select
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              apply({ state: e.target.value });
            }}
            aria-label="State or Union Territory"
            className="irei-select w-full px-3 py-2 text-xs"
          >
            <option value="all">All States ({states.length})</option>
            {states.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mono-label block text-[10px] mb-1.5">
            Institution Type
          </label>
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              apply({ type: e.target.value });
            }}
            aria-label="Institution Type"
            className="irei-select w-full px-3 py-2 text-xs"
          >
            <option value="all">All Types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mono-label block text-[10px] mb-1.5">
            Sort By
          </label>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              apply({ sort: e.target.value });
            }}
            aria-label="Sort By"
            className="irei-select w-full px-3 py-2 text-xs"
          >
            <option value="researchers">Cohort Researchers Count</option>
            <option value="citations">
              {dataSource === "Scopus"
                ? "Cohort Citations Sum (Scopus)"
                : "Institutional Citations (OpenAlex)"}
            </option>
            <option value="h_index">
              {dataSource === "Scopus"
                ? "Institutional h-index (Unavailable)"
                : "Institutional h-index"}
            </option>
            <option value="works">
              {dataSource === "Scopus"
                ? "Cohort Works Sum (Scopus)"
                : "Institutional Works"}
            </option>
          </select>
        </div>
      </div>
    </form>
  );
}
