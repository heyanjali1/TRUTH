import { NextResponse } from "next/server";
import { createServerSupabaseClient, hasSupabaseEnv } from "@/lib/supabase/server";
import { LOCAL_ADMIN_COOKIE } from "@/lib/auth/admin";

export async function POST() {
  if (hasSupabaseEnv()) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(LOCAL_ADMIN_COOKIE);
  return res;
}
