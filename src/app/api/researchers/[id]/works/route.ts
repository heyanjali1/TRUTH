import { NextResponse } from "next/server";
import { getConfiguredDataSource, getResearcherBySlugOrId } from "@/lib/data/repository";
import type { ResearcherWork } from "@/lib/types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const result = await getResearcherBySlugOrId(id);
  if (!result) {
    return NextResponse.json({ error: "Researcher not found" }, { status: 404 });
  }

  const { researcher } = result;
  if (researcher.top_works && researcher.top_works.length > 0) {
    return NextResponse.json({
      source: researcher.data_source === "Scopus" ? "scopus_snapshot" : "snapshot",
      works: researcher.top_works,
    });
  }

  // Never fall back to OpenAlex when running in Scopus mode
  if (
    researcher.data_source === "Scopus" ||
    getConfiguredDataSource() === "scopus" ||
    !researcher.openalex_id
  ) {
    return NextResponse.json({
      source: "scopus_snapshot",
      works: [],
    });
  }

  // On-demand fallback to OpenAlex public API (OpenAlex mode only)
  try {
    const mailto = process.env.OPENALEX_MAILTO || "research-index@example.org";
    const oaUrl = `https://api.openalex.org/works?filter=author.id:${encodeURIComponent(
      researcher.openalex_id
    )}&sort=cited_by_count:desc&per-page=6&mailto=${encodeURIComponent(mailto)}`;

    const res = await fetch(oaUrl, {
      headers: { Accept: "application/json" },
      next: { revalidate: 3600 },
    });

    if (!res.ok) {
      return NextResponse.json({ source: "unavailable", works: [] });
    }

    const payload = (await res.json()) as {
      results?: Array<{
        id?: string;
        title?: string;
        publication_year?: number | null;
        cited_by_count?: number;
        doi?: string | null;
        primary_location?: { source?: { display_name?: string } | null } | null;
        open_access?: { is_oa?: boolean } | null;
      }>;
    };

    const works: ResearcherWork[] = (payload.results || []).map((w) => ({
      openalex_id: (w.id || "").replace("https://openalex.org/", ""),
      title: w.title || "Untitled Work",
      publication_year: w.publication_year ?? null,
      cited_by_count: Number(w.cited_by_count || 0),
      doi: w.doi ?? null,
      venue:
        w.primary_location?.source?.display_name || "Indexed Publication",
      open_access: Boolean(w.open_access?.is_oa),
    }));

    return NextResponse.json({ source: "openalex_live", works });
  } catch {
    return NextResponse.json({ source: "unavailable", works: [] });
  }
}
