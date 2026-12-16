import crypto from "node:crypto";
import { cookies } from "next/headers";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
  hasSupabaseEnv,
} from "@/lib/supabase/server";

export const LOCAL_ADMIN_COOKIE = "irei_admin_session";

function getSigningSecret(): string {
  return (
    process.env.ADMIN_SESSION_SECRET ||
    process.env.ADMIN_DEMO_PASSCODE ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "irei-local-prototype-ephemeral-secret"
  );
}

export function signLocalAdminToken(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ email, issuedAt: Date.now() }),
    "utf-8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyLocalAdminToken(token: string | undefined): { email: string } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as {
      email?: string;
      issuedAt?: number;
    };
    if (!parsed.email || !parsed.issuedAt) return null;
    // 12-hour session expiry
    if (Date.now() - parsed.issuedAt > 12 * 60 * 60 * 1000) return null;
    return { email: parsed.email };
  } catch {
    return null;
  }
}

export interface AdminSession {
  authenticated: boolean;
  mode: "supabase" | "local_passcode";
  email: string;
  role: string;
  userId?: string;
}

export async function getAdminSession(): Promise<AdminSession | null> {
  if (hasSupabaseEnv()) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const svc = createServiceRoleClient() || supabase;
        const { data: adminRow } = await svc
          .from("admin_users")
          .select("email, role, is_active")
          .eq("user_id", user.id)
          .single();

        if (adminRow && adminRow.is_active) {
          return {
            authenticated: true,
            mode: "supabase",
            email: adminRow.email || user.email || "admin",
            role: adminRow.role || "editor",
            userId: user.id,
          };
        }
      }
    }
  }

  // Fallback check for local passcode session cookie (only valid if ADMIN_DEMO_PASSCODE is configured)
  const passcode = process.env.ADMIN_DEMO_PASSCODE?.trim();
  if (passcode) {
    const cookieStore = await cookies();
    const token = cookieStore.get(LOCAL_ADMIN_COOKIE)?.value;
    const verified = verifyLocalAdminToken(token);
    if (verified) {
      return {
        authenticated: true,
        mode: "local_passcode",
        email: verified.email,
        role: "prototype_admin",
      };
    }
  }

  return null;
}
