import fs from "node:fs/promises";
import path from "node:path";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/admin";
import {
  derivePreliminaryRecognitions,
  getValidationReport,
  loadDataset,
} from "@/lib/data/repository";
import { AdminDashboardClient } from "@/components/AdminDashboardClient";
import type { LocalAuditEntry } from "@/app/api/admin/actions/route";

async function readLocalAuditLogs(): Promise<LocalAuditEntry[]> {
  try {
    const raw = await fs.readFile(
      path.join(process.cwd(), "data", "processed", "admin_audit_log.json"),
      "utf-8"
    );
    return JSON.parse(raw) as LocalAuditEntry[];
  } catch {
    return [];
  }
}

async function AdminContent() {
  const session = await getAdminSession();
  if (!session?.authenticated) {
    redirect("/admin/login");
  }

  const [dataset, validationReport, initialLogs] = await Promise.all([
    loadDataset(),
    getValidationReport(),
    readLocalAuditLogs(),
  ]);

  const recognitions = derivePreliminaryRecognitions(dataset.researchers);
  const lightweightResearchers = dataset.researchers.map((r) => ({
    ...r,
    publication_affiliations: undefined,
    top_works: [],
  }));

  return (
    <AdminDashboardClient
      adminEmail={session.email}
      adminMode={session.mode}
      meta={dataset.meta}
      researchers={lightweightResearchers}
      institutions={dataset.institutions}
      recognitions={recognitions}
      validationReport={validationReport}
      initialLogs={initialLogs}
    />
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Verifying admin session...
        </div>
      }
    >
      <AdminContent />
    </Suspense>
  );
}
