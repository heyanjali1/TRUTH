import { NextResponse } from "next/server";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";
import { LOCAL_ADMIN_COOKIE, signLocalAdminToken } from "@/lib/auth/admin";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
      passcode?: string;
    };

    if (hasSupabaseEnv() && body.email && body.password) {
      const supabase = await createServerSupabaseClient();
      if (!supabase) {
        return NextResponse.json(
          { error: "Supabase client unavailable" },
          { status: 500 }
        );
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: body.email.trim(),
        password: body.password,
      });
      if (error || !data.user) {
        return NextResponse.json(
          { error: error?.message || "Invalid credentials" },
          { status: 401 }
        );
      }

      const svc = createServiceRoleClient() || supabase;
      const { data: adminRow } = await svc
        .from("admin_users")
        .select("role, is_active")
        .eq("user_id", data.user.id)
        .single();

      if (!adminRow || !adminRow.is_active) {
        await supabase.auth.signOut();
        return NextResponse.json(
          {
            error:
              "Signed in, but this account is not authorized in public.admin_users.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json({ ok: true, mode: "supabase" });
    }

    // Local prototype passcode authentication when ADMIN_DEMO_PASSCODE is configured
    const expectedPasscode = process.env.ADMIN_DEMO_PASSCODE?.trim();
    if (!expectedPasscode) {
      return NextResponse.json(
        {
          error:
            "Admin authentication is not yet configured. Set Supabase credentials or ADMIN_DEMO_PASSCODE in .env.local.",
        },
        { status: 503 }
      );
    }

    if ((body.passcode || "").trim() !== expectedPasscode) {
      return NextResponse.json({ error: "Invalid admin passcode." }, { status: 401 });
    }

    const token = signLocalAdminToken("admin@prototype.local");
    const response = NextResponse.json({ ok: true, mode: "local_passcode" });
    response.cookies.set(LOCAL_ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 12 * 60 * 60,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }
}
