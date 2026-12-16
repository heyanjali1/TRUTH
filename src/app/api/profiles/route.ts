import { NextResponse } from "next/server";
import {
  getInstitutionBySlugOrId,
  getResearcherBySlugOrId,
} from "@/lib/data/repository";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const id = searchParams.get("id")?.trim();

  if (!id || (type !== "researcher" && type !== "institution")) {
    return NextResponse.json(
      { error: "Provide type=researcher|institution and id" },
      { status: 400 }
    );
  }

  if (type === "researcher") {
    const data = await getResearcherBySlugOrId(id);
    if (!data) {
      return NextResponse.json({ error: "Researcher not found" }, { status: 404 });
    }
    // Strip heavy full publication_affiliations array for compact sheet payload
    const { publication_affiliations: _pa, ...lightResearcher } = data.researcher;
    void _pa;
    return NextResponse.json({
      type: "researcher",
      dataSource: data.meta.data_source,
      researcher: lightResearcher,
    });
  }

  const instData = await getInstitutionBySlugOrId(id);
  if (!instData) {
    return NextResponse.json({ error: "Institution not found" }, { status: 404 });
  }
  return NextResponse.json({
    type: "institution",
    dataSource: instData.meta.data_source,
    institution: instData.institution,
    researchers: instData.researchers.map((r) => ({
      id: r.id,
      slug: r.slug,
      full_name: r.full_name,
      scopus_author_id: r.scopus_author_id,
      primary_field: r.primary_field,
      h_index: r.h_index,
      cited_by_count: r.cited_by_count,
      works_count: r.works_count,
      overall_rank: r.overall_rank,
    })),
    fieldBreakdown: instData.fieldBreakdown,
    yearlyTrends: instData.yearlyTrends,
  });
}
