import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/auth/admin";
import { hasSupabaseEnv } from "@/lib/supabase/server";
import { AdminLoginForm } from "@/components/AdminLoginForm";

async function AdminLoginContent() {
  const session = await getAdminSession();
  if (session?.authenticated) {
    redirect("/admin");
  }

  const supabaseEnabled = hasSupabaseEnv();
  const localPasscodeConfigured = Boolean(process.env.ADMIN_DEMO_PASSCODE?.trim());

  return (
    <div className="mx-auto max-w-md py-12">
      <AdminLoginForm
        supabaseEnabled={supabaseEnabled}
        localPasscodeConfigured={localPasscodeConfigured}
      />
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md py-12 text-sm text-[var(--text2)]">
          Loading admin authentication...
        </div>
      }
    >
      <AdminLoginContent />
    </Suspense>
  );
}
