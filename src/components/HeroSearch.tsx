"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Search, Building2, BookOpen, UserCheck } from "lucide-react";

type SearchMode = "researchers" | "institutions" | "fields";

export function HeroSearch() {
  const router = useRouter();
  const [mode, setMode] = useState<SearchMode>("researchers");
  const [query, setQuery] = useState("");

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (mode === "institutions") {
      router.push(
        trimmed ? `/institutions?q=${encodeURIComponent(trimmed)}` : "/institutions"
      );
      return;
    }
    if (mode === "fields") {
      router.push(
        trimmed ? `/directory?q=${encodeURIComponent(trimmed)}` : "/fields"
      );
      return;
    }
    router.push(trimmed ? `/directory?q=${encodeURIComponent(trimmed)}` : "/directory");
  }

  const placeholders: Record<SearchMode, string> = {
    researchers: "Search by scientist name, Scopus/OpenAlex ID, or ORCID...",
    institutions: "Search Indian institutions (e.g. IIT, AIIMS, IISc)...",
    fields: "Search research fields or sub-fields (e.g. Medicine, Chemistry)...",
  };

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-2.5 space-y-2">
      <div className="flex flex-wrap gap-1.5 px-1">
        <button
          type="button"
          onClick={() => setMode("researchers")}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            mode === "researchers"
              ? "bg-[var(--blue)] text-[var(--white)]"
              : "text-[var(--text2)] hover:text-[var(--text)] hover:bg-[var(--blue-xl)]"
          }`}
        >
          <UserCheck className="h-3.5 w-3.5" />
          Researchers
        </button>
        <button
          type="button"
          onClick={() => setMode("institutions")}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            mode === "institutions"
              ? "bg-[var(--blue)] text-[var(--white)]"
              : "text-[var(--text2)] hover:text-[var(--text)] hover:bg-[var(--blue-xl)]"
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          Institutions
        </button>
        <button
          type="button"
          onClick={() => setMode("fields")}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
            mode === "fields"
              ? "bg-[var(--blue)] text-[var(--white)]"
              : "text-[var(--text2)] hover:text-[var(--text)] hover:bg-[var(--blue-xl)]"
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          Research Fields
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text2)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholders[mode]}
            aria-label="Search index"
            className="irei-input w-full pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
        <button
          type="submit"
          className="irei-btn px-5 py-2.5 text-sm shrink-0"
        >
          Search
        </button>
      </form>
    </div>
  );
}
