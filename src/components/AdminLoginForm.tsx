"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, AlertCircle, ShieldCheck } from "lucide-react";

export function AdminLoginForm({
  supabaseEnabled,
  localPasscodeConfigured,
}: {
  supabaseEnabled: boolean;
  localPasscodeConfigured: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          supabaseEnabled ? { email, password } : { passcode }
        ),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        return;
      }
      router.push("/admin");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="irei-card p-6 sm:p-8 space-y-6">
      <div className="space-y-2 text-center">
        <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] text-[var(--blue)]">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="text-2xl font-light tracking-tight text-[var(--text)]">
          Admin Governance Sign-In
        </h1>
        <p className="text-xs text-[var(--text2)]">
          Restricted area for data quality audits, profile corrections, and
          recognition governance.
        </p>
      </div>

      {!supabaseEnabled && !localPasscodeConfigured ? (
        <div className="rounded-2xl border border-[var(--amber)]/30 bg-[var(--amber-l)] p-4 text-xs text-[var(--text2)] space-y-2">
          <div className="font-semibold text-[var(--amber)]">
            Admin Credentials Not Yet Configured
          </div>
          <p className="leading-relaxed">
            For security, the admin portal is locked until you configure either:
          </p>
          <ol className="list-decimal pl-4 space-y-1">
            <li>
              <strong className="text-[var(--text)]">Supabase Auth (Recommended):</strong>{" "}
              Add <code>NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> to <code>.env.local</code>{" "}
              and register your admin user in <code>public.admin_users</code>.
            </li>
            <li>
              <strong className="text-[var(--text)]">Local Demo Passcode:</strong> Set{" "}
              <code>ADMIN_DEMO_PASSCODE</code> in <code>.env.local</code> and
              restart the dev server.
            </li>
          </ol>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {supabaseEnabled ? (
            <>
              <div>
                <label className="mono-label block text-[10px] mb-1.5">
                  Admin Email (Supabase Auth)
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@institution.edu.in"
                  className="irei-input w-full px-4 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mono-label block text-[10px] mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="irei-input w-full px-4 py-2.5 text-sm"
                />
              </div>
            </>
          ) : (
            <div>
              <label className="mono-label block text-[10px] mb-1.5">
                Prototype Admin Passcode
              </label>
              <input
                type="password"
                required
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter ADMIN_DEMO_PASSCODE"
                className="irei-input w-full px-4 py-2.5 text-sm"
              />
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--text2)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--green)]" />
                Signed HttpOnly session cookie (Local Prototype Mode)
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-2xl border border-[var(--red)]/30 bg-[var(--red-l)] p-3 text-xs text-[var(--red)]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="irei-btn w-full py-2.5 text-sm disabled:opacity-60"
          >
            {loading ? "Verifying..." : "Sign In to Admin Portal"}
          </button>
        </form>
      )}
    </div>
  );
}
