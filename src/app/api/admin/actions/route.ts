import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth/admin";
import { createServiceRoleClient, hasSupabaseEnv } from "@/lib/supabase/server";

const AUDIT_LOG_FILE = path.join(
  process.cwd(),
  "data",
  "processed",
  "admin_audit_log.json"
);

export interface LocalAuditEntry {
  id: string;
  admin_email: string;
  action: string;
  target_table: string;
  target_id: string;
  payload: Record<string, unknown>;
  created_at: string;
}

async function appendAuditLog(entry: Omit<LocalAuditEntry, "id" | "created_at">) {
  const fullEntry: LocalAuditEntry = {
    id: `audit-${Date.now()}`,
    ...entry,
    created_at: new Date().toISOString(),
  };

  if (hasSupabaseEnv()) {
    const svc = createServiceRoleClient();
    if (svc) {
      await svc.from("admin_audit_logs").insert({
        action: entry.action,
        target_table: entry.target_table,
        target_id: entry.target_id,
        payload: { ...entry.payload, admin_email: entry.admin_email },
      });
    }
  }

  try {
    let existing: LocalAuditEntry[] = [];
    try {
      const raw = await fs.readFile(AUDIT_LOG_FILE, "utf-8");
      existing = JSON.parse(raw) as LocalAuditEntry[];
    } catch {
      existing = [];
    }
    const updated = [fullEntry, ...existing].slice(0, 100);
    await fs.writeFile(AUDIT_LOG_FILE, JSON.stringify(updated, null, 2), "utf-8");
  } catch {
    // Non-fatal in read-only serverless environments
  }

  return fullEntry;
}

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const raw = await fs.readFile(AUDIT_LOG_FILE, "utf-8");
    return NextResponse.json({ logs: JSON.parse(raw) });
  } catch {
    return NextResponse.json({ logs: [] });
  }
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      action: string;
      researcherId?: string;
      fullName?: string;
      isVerified?: boolean;
      flagKey?: string;
      recognitionId?: string;
      status?: string;
    };

    if (body.action === "check_openalex_live") {
      const mailto = process.env.OPENALEX_MAILTO || "research-index@example.org";
      const res = await fetch(
        `https://api.openalex.org/institutions?filter=country_code:IN&per-page=1&mailto=${encodeURIComponent(
          mailto
        )}`
      );
      const data = (await res.json()) as { meta?: { count?: number } };
      const log = await appendAuditLog({
        admin_email: session.email,
        action: "OPENALEX_HEALTH_CHECK",
        target_table: "data_sources",
        target_id: "openalex",
        payload: { indian_institutions_indexed: data.meta?.count || 0 },
      });
      return NextResponse.json({
        ok: res.ok,
        indian_institutions_indexed: data.meta?.count || 0,
        log,
      });
    }

    if (body.action === "verify_researcher" && body.researcherId) {
      if (hasSupabaseEnv()) {
        const svc = createServiceRoleClient();
        if (svc) {
          await svc
            .from("researchers")
            .update({
              is_verified: Boolean(body.isVerified),
              ...(body.fullName ? { full_name: body.fullName.trim() } : {}),
            })
            .eq("id", body.researcherId);
        }
      }
      const log = await appendAuditLog({
        admin_email: session.email,
        action: body.isVerified ? "VERIFY_RESEARCHER" : "UNVERIFY_RESEARCHER",
        target_table: "researchers",
        target_id: body.researcherId,
        payload: {
          fullName: body.fullName,
          isVerified: Boolean(body.isVerified),
        },
      });
      return NextResponse.json({ ok: true, log });
    }

    if (body.action === "resolve_quality_flag" && body.flagKey) {
      const log = await appendAuditLog({
        admin_email: session.email,
        action: "REVIEW_QUALITY_FLAG",
        target_table: "data_quality_checks",
        target_id: body.flagKey,
        payload: { resolution: "Flagged for manual verification (not auto-merged)" },
      });
      return NextResponse.json({ ok: true, log });
    }

    if (body.action === "update_recognition" && body.recognitionId && body.status) {
      const log = await appendAuditLog({
        admin_email: session.email,
        action: "UPDATE_RECOGNITION_STATUS",
        target_table: "recognitions",
        target_id: body.recognitionId,
        payload: { status: body.status },
      });
      return NextResponse.json({ ok: true, log });
    }

    return NextResponse.json({ error: "Unsupported admin action" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Admin action failed" }, { status: 500 });
  }
}
