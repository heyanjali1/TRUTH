"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";

const NAV_LINKS: Array<{
  href: string;
  label: string;
  plain?: boolean;
  title?: string;
}> = [
  { href: "/", label: "Home" },
  { href: "/directory", label: "Scientists" },
  { href: "/rankings", label: "Rankings" },
  { href: "/fields", label: "Research Fields" },
  { href: "/institutions", label: "Institutions" },
  { href: "/landscape", label: "India Landscape" },
  {
    href: "/truth.html",
    label: "TRUTH",
    plain: true,
    title: "Tracking Research to Uphold Transparency & Honesty",
  },
  { href: "/methodology", label: "Methodology" },
  { href: "/recognition", label: "Recognition" },
];

function SlidingNavTabs() {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [pillStyle, setPillStyle] = useState<{
    width: number;
    left: number;
    ready: boolean;
  }>({ width: 0, left: 0, ready: false });

  const activeIdx = NAV_LINKS.findIndex((item) => {
    if (item.href === "/") {
      return pathname === "/";
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  });

  // Fallback to Scientists tab highlight when on /researchers/[slug]
  const resolvedIdx =
    activeIdx >= 0
      ? activeIdx
      : pathname.startsWith("/researchers/")
        ? 1
        : -1;

  const updatePill = useCallback(() => {
    if (resolvedIdx < 0) {
      setPillStyle((prev) => ({ ...prev, ready: false }));
      return;
    }
    const el = tabRefs.current[resolvedIdx];
    if (!el) return;
    setPillStyle({
      width: el.offsetWidth,
      left: el.offsetLeft,
      ready: true,
    });
    el.scrollIntoView({ inline: "center", block: "nearest" });
  }, [resolvedIdx]);

  useEffect(() => {
    const raf = requestAnimationFrame(updatePill);
    window.addEventListener("resize", updatePill);
    document.fonts?.ready.then(updatePill);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePill);
    };
  }, [updatePill]);

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-7 pb-5">
      <nav
        ref={navRef}
        className="irei-nav-shell max-w-[1140px] mx-auto"
        aria-label="Primary sections"
      >
        <div
          id="pill"
          className="irei-nav-pill"
          style={{
            width: pillStyle.ready ? `${pillStyle.width}px` : "0px",
            transform: `translateX(${pillStyle.left}px)`,
            opacity: pillStyle.ready ? 1 : 0,
          }}
        />
        {NAV_LINKS.map((item, idx) => {
          const isActive = idx === resolvedIdx;
          if (item.plain) {
            return (
              <a
                key={item.href}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                href={item.href}
                title={item.title}
                aria-label={item.title ? `${item.label} — ${item.title}` : item.label}
                className={`irei-nav-tab text-center ${isActive ? "on" : ""}`}
              >
                {item.label}
              </a>
            );
          }
          return (
            <Link
              key={item.href}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              href={item.href}
              className={`irei-nav-tab text-center ${isActive ? "on" : ""}`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function Navbar({
  dataSource = "OpenAlex",
}: {
  dataSource?: string;
}) {
  return (
    <header className="w-full">
      {/* Top Institutional Provenance Strip */}
      <div className="border-b border-[var(--blue-d)] bg-[var(--blue-darker)] text-[var(--white)]">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between px-4 py-2 text-[11px] sm:px-7 gap-3">
          <div className="flex items-center gap-2 truncate">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--amber-l)] shrink-0" />
            <span className="font-mono uppercase tracking-wider text-[var(--amber-l)]">
              Working Prototype
            </span>
            <span className="text-[var(--blue-l)] hidden sm:inline">·</span>
            <span className="text-[var(--blue-l)] truncate hidden sm:inline">
              Primary Data: {dataSource} · Preliminary{" "}
              {dataSource === "Scopus" ? "Scopus-Based" : "Field-Aware"} Framework
            </span>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <Link
              href="/methodology"
              className="text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors"
            >
              Data &amp; Limitations
            </Link>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 text-[var(--blue-xl)] hover:text-[var(--white)] transition-colors"
            >
              <Lock className="h-3 w-3" />
              <span>Admin</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Brand Header */}
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-4 py-5 sm:px-7 flex-wrap">
        <Link href="/" className="flex items-center gap-3 group min-w-0">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-semibold text-sm text-[var(--white)]"
            style={{
              background: "linear-gradient(135deg, var(--blue), var(--blue-d))",
            }}
          >
            IR
          </div>
          <div className="min-w-0">
            <div className="text-base font-semibold tracking-tight text-[var(--text)] leading-tight truncate">
              India Research Excellence Index
            </div>
            <div className="mono-label text-[11px] mt-0.5 truncate">
              National research intelligence
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="rounded-full border border-[var(--amber)]/30 bg-[var(--amber-l)] px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-[var(--amber)]">
            {dataSource} Live Cohort
          </span>
          <Link
            href="/directory"
            className="irei-btn px-4 py-2 text-xs inline-flex items-center"
          >
            Explore Scientists
          </Link>
        </div>
      </div>

      {/* Sliding Pill Tab Bar */}
      <Suspense
        fallback={
          <div className="mx-auto max-w-[1280px] px-4 sm:px-7 pb-5">
            <nav className="irei-nav-shell max-w-[1140px] mx-auto" aria-label="Primary sections">
              {NAV_LINKS.map((item) =>
                item.plain ? (
                  <a
                    key={item.href}
                    href={item.href}
                    className="irei-nav-tab text-center"
                  >
                    {item.label}
                  </a>
                ) : (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="irei-nav-tab text-center"
                  >
                    {item.label}
                  </Link>
                )
              )}
            </nav>
          </div>
        }
      >
        <SlidingNavTabs />
      </Suspense>
    </header>
  );
}
