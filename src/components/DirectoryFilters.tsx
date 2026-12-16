"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search, RotateCcw } from "lucide-react";

interface FilterOption {
  slug: string;
  name: string;
  count?: number;
}

interface DirectoryFiltersProps {
  basePath: string;
  initialValues: {
    q: string;
    institution: string;
    field: string;
    subfield: string;
    state: string;
    sort: string;
    category: string;
  };
  institutions: FilterOption[];
  fields: FilterOption[];
  subfields: string[];
  states: string[];
  showCategory?: boolean;
  dataSource?: string;
}

export function DirectoryFilters({
  basePath,
  initialValues,
  institutions,
  fields,
  subfields,
  states,
  showCategory = true,
  dataSource = "OpenAlex",
}: DirectoryFiltersProps) {
  const router = useRouter();
  const [q, setQ] = useState(initialValues.q);
  const [institution, setInstitution] = useState(initialValues.institution);
  const [field, setField] = useState(initialValues.field);
  const [subfield, setSubfield] = useState(initialValues.subfield);
  const [state, setState] = useState(initialValues.state);
  const [sort, setSort] = useState(initialValues.sort);
  const [category, setCategory] = useState(initialValues.category);
  const isFirstRender = useRef(true);

  function buildUrl(overrides?: Partial<typeof initialValues>) {
    const next = {
      q,
      institution,
      field,
      subfield,
      state,
      sort,
      category,
      ...overrides,
    };
    const sp = new URLSearchParams();
    if (next.q.trim()) sp.set("q", next.q.trim());
    if (next.institution && next.institution !== "all")
      sp.set("institution", next.institution);
    if (next.field && next.field !== "all") sp.set("field", next.field);
    if (next.subfield && next.subfield !== "all")
      sp.set("subfield", next.subfield);
    if (next.state && next.state !== "all") sp.set("state", next.state);
    if (next.sort && next.sort !== "score") sp.set("sort", next.sort);
    if (next.category && next.category !== "career")
      sp.set("category", next.category);
    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  }

  function applyFilters(overrides?: Partial<typeof initialValues>) {
    router.push(buildUrl(overrides));
  }

  // Debounce search input updates by 350ms
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (q === initialValues.q) return;
    const timer = setTimeout(() => {
      router.push(buildUrl({ q }));
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  function handleReset() {
    setQ("");
    setInstitution("all");
    setField("all");
    setSubfield("all");
    setState("all");
    setSort("score");
    setCategory("career");
    router.push(basePath);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        applyFilters();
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
            placeholder={`Search researcher name, institution, field, ${
              dataSource === "Scopus" ? "Scopus AU-ID" : "OpenAlex ID"
            }, or ORCID...`}
            aria-label="Search scientists"
            className="irei-input w-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
        <button type="submit" className="irei-btn px-5 py-2.5 text-sm shrink-0">
          Search
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="irei-btn-ghost inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        {showCategory && (
          <div>
            <label className="mono-label block text-[10px] mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => {
                const val = e.target.value;
                setCategory(val);
                const nextSort =
                  val === "annual"
                    ? dataSource === "Scopus"
                      ? "recent_works"
                      : "recent_citations"
                    : "score";
                setSort(nextSort);
                applyFilters({ category: val, sort: nextSort });
              }}
              aria-label="Category"
              className="irei-select w-full px-3 py-2 text-xs"
            >
              <option value="career">Career-Long (2026)</option>
              <option value="annual">
                {dataSource === "Scopus"
                  ? "5-Year Output (2021–2025)"
                  : "Annual Momentum (5Y)"}
              </option>
            </select>
          </div>
        )}

        <div>
          <label className="mono-label block text-[10px] mb-1.5">
            Institution
          </label>
          <select
            value={institution}
            onChange={(e) => {
              setInstitution(e.target.value);
              applyFilters({ institution: e.target.value });
            }}
            aria-label="Institution"
            className="irei-select w-full px-3 py-2 text-xs"
          >
            <option value="all">All Institutions ({institutions.length})</option>
            {institutions.map((inst) => (
              <option key={inst.slug} value={inst.slug}>
                {inst.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mono-label block text-[10px] mb-1.5">
            Research Field
          </label>
          <select
            value={field}
            onChange={(e) => {
              setField(e.target.value);
              setSubfield("all");
              applyFilters({ field: e.target.value, subfield: "all" });
            }}
            aria-label="Research Field"
            className="irei-select w-full px-3 py-2 text-xs"
          >
            <option value="all">All Fields ({fields.length})</option>
            {fields.map((f) => (
              <option key={f.slug} value={f.slug}>
                {f.name} ({f.count})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mono-label block text-[10px] mb-1.5">
            Sub-Field
          </label>
          <select
            value={subfield}
            onChange={(e) => {
              setSubfield(e.target.value);
              applyFilters({ subfield: e.target.value });
            }}
            aria-label="Sub-Field"
            className="irei-select w-full px-3 py-2 text-xs"
          >
            <option value="all">All Sub-Fields</option>
            {subfields.map((sf) => (
              <option key={sf} value={sf}>
                {sf}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mono-label block text-[10px] mb-1.5">
            State / UT
          </label>
          <select
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              applyFilters({ state: e.target.value });
            }}
            aria-label="State or Union Territory"
            className="irei-select w-full px-3 py-2 text-xs"
          >
            <option value="all">All States ({states.length})</option>
            {states.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mono-label block text-[10px] mb-1.5">
            Sort Metric
          </label>
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              applyFilters({ sort: e.target.value });
            }}
            aria-label="Sort Metric"
            className="irei-select w-full px-3 py-2 text-xs"
          >
            <option value="score">Preliminary Score</option>
            <option value="h_index">h-index (High → Low)</option>
            <option value="citations">Total Citations</option>
            {dataSource === "Scopus" ? (
              <option value="recent_works">5-Year Works (2021–2025)</option>
            ) : (
              <option value="recent_citations">5-Year Citations</option>
            )}
            <option value="works">Publications Count</option>
            <option value="cpp">Citations / Publication</option>
          </select>
        </div>
      </div>
    </form>
  );
}
