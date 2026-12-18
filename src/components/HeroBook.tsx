"use client";

import React, { Component, useEffect, useRef, useState } from "react";
import {
  AnimatedBar,
  AnimatedLineChart,
  CountUp,
  type LinePoint,
} from "@/components/MotionPrimitives";
import { GlassBookStage, type BookFieldItem } from "@/components/GlassBook";

class BookErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function LegacyBookStage({
  yearlyWorks,
  topFields,
}: {
  yearlyWorks: LinePoint[];
  topFields: BookFieldItem[];
}) {
  const maxFieldCitations = topFields[0]?.citations || 1;
  const firstYear = yearlyWorks[0]?.label ?? 2016;
  const lastYear = yearlyWorks[yearlyWorks.length - 1]?.label ?? 2025;

  return (
    <div className="irei-book-layer">
      <div className="irei-sh" />
      <div className="irei-tilt">
        <div className="irei-bk">
          <div className="irei-rp irei-pg flex flex-col justify-between">
            <div>
              <h4>Publications per year</h4>
              <AnimatedLineChart
                points={yearlyWorks}
                width={200}
                height={120}
                variant="paper"
                valueUnit="works"
                ariaLabel="Publications per year"
              />
            </div>
            <p className="text-[11px] text-[var(--text2)] m-0">
              {firstYear} to {lastYear}
            </p>
          </div>

          <div
            className="irei-lf"
            style={
              {
                "--z0": "6px",
                "--z1": "1px",
                "--d": "0.5s",
              } as React.CSSProperties
            }
          >
            <div className="irei-cv">
              <small>Annual index</small>
              <i />
              <b>India Research Excellence Index</b>
              <i />
              <small>Scholars · Institutions · Fields</small>
            </div>
            <div className="irei-b irei-cvb" />
          </div>

          <div
            className="irei-lf"
            style={
              {
                "--z0": "4px",
                "--z1": "3px",
                "--d": "1.5s",
              } as React.CSSProperties
            }
          >
            <div className="irei-pg" />
            <div className="irei-b irei-pg l" />
          </div>

          <div
            className="irei-lf"
            style={
              {
                "--z0": "2px",
                "--z1": "5px",
                "--d": "2.3s",
              } as React.CSSProperties
            }
          >
            <div className="irei-pg">
              <h4>Contents</h4>
              {[
                "Scientists",
                "Rankings",
                "Research Fields",
                "Institutions",
                "India Landscape",
                "Methodology",
              ].map((item) => (
                <div key={item} className="mb-2 font-medium text-[var(--text)]">
                  {item}
                </div>
              ))}
            </div>
            <div className="irei-b irei-pg l">
              <h4>Leading fields</h4>
              {topFields.slice(0, 4).map((f) => (
                <div key={f.name} className="mb-2">
                  <span className="block mb-1 font-medium text-[var(--text)] truncate">
                    {f.name}
                  </span>
                  <AnimatedBar value={f.citations} max={maxFieldCitations} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HeroBook({
  children,
  researchersCount,
  totalCitations,
  top5SharePct,
  yearlyWorks,
  topFields,
}: {
  children: React.ReactNode;
  researchersCount: number;
  totalCitations: number;
  top5SharePct: number;
  yearlyWorks: LinePoint[];
  topFields: BookFieldItem[];
}) {
  const heroRef = useRef<HTMLElement | null>(null);
  const [isOffscreen, setIsOffscreen] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [isStaticFallback, setIsStaticFallback] = useState(false);
  const [canRenderGlass3D, setCanRenderGlass3D] = useState(true);

  useEffect(() => {
    const mobileMq = window.matchMedia("(max-width: 767px)");
    const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");

    const syncFallback = () => {
      const staticMode = mobileMq.matches || reducedMq.matches;
      setIsStaticFallback(staticMode);
      if (staticMode && heroRef.current) {
        heroRef.current.style.setProperty("--mx", "0");
        heroRef.current.style.setProperty("--my", "0");
      }
    };

    const raf = requestAnimationFrame(() => {
      syncFallback();
      const supports3D =
        typeof CSS !== "undefined" &&
        CSS.supports("transform-style", "preserve-3d");
      setCanRenderGlass3D(supports3D);
    });

    mobileMq.addEventListener("change", syncFallback);
    reducedMq.addEventListener("change", syncFallback);

    const onVisibility = () => {
      setIsTabHidden(document.visibilityState === "hidden");
    };
    document.addEventListener("visibilitychange", onVisibility);

    let obs: IntersectionObserver | null = null;
    if (heroRef.current && typeof IntersectionObserver !== "undefined") {
      obs = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setIsOffscreen(!entry.isIntersecting);
          }
        },
        { threshold: 0.02 }
      );
      obs.observe(heroRef.current);
    }

    return () => {
      cancelAnimationFrame(raf);
      mobileMq.removeEventListener("change", syncFallback);
      reducedMq.removeEventListener("change", syncFallback);
      document.removeEventListener("visibilitychange", onVisibility);
      obs?.disconnect();
    };
  }, []);

  function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
    if (isStaticFallback) return;
    const el = heroRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const my = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    el.style.setProperty("--mx", mx.toFixed(3));
    el.style.setProperty("--my", my.toFixed(3));
  }

  function handlePointerLeave() {
    const el = heroRef.current;
    if (!el) return;
    el.style.setProperty("--mx", "0");
    el.style.setProperty("--my", "0");
  }

  const firstYear = yearlyWorks[0]?.label ?? 2016;
  const lastYear = yearlyWorks[yearlyWorks.length - 1]?.label ?? 2025;
  const legacyFallback = (
    <LegacyBookStage yearlyWorks={yearlyWorks} topFields={topFields} />
  );

  return (
    <section
      ref={heroRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="irei-hero rise-item grid grid-cols-1 lg:grid-cols-12 items-center gap-6 p-6 sm:p-9 min-h-[520px]"
      style={{ "--i": 0 } as React.CSSProperties}
    >
      {/* Left: Animated Headline + Search */}
      <div className="lg:col-span-5 space-y-5 relative z-10">{children}</div>

      {/* Right: 3D CSS Glass Book + Floating Frosted-Glass Data Cards */}
      <div className="lg:col-span-7 irei-stage">
        {canRenderGlass3D ? (
          <BookErrorBoundary fallback={legacyFallback}>
            <GlassBookStage
              yearlyWorks={yearlyWorks}
              topFields={topFields}
              isPaused={isOffscreen || isTabHidden}
              isStaticFallback={isStaticFallback}
            />
          </BookErrorBoundary>
        ) : (
          legacyFallback
        )}

        {/* Floating Glass Card 1: Total Scientists */}
        <div
          className="irei-gl top-0 right-0 sm:top-1 sm:right-1"
          style={{ "--k": 14 } as React.CSSProperties}
        >
          <div className="mono-label text-[10px]">Scientists</div>
          <div className="text-2xl sm:text-3xl font-light tracking-tight text-[var(--text)]">
            <CountUp value={researchersCount} />
          </div>
        </div>

        {/* Floating Glass Card 2: Total Citations + Real Works Sparkline */}
        <div
          className="irei-gl hidden md:block top-0 left-0 w-[212px]"
          style={{ "--k": -12, padding: "10px 13px" } as React.CSSProperties}
        >
          <div className="mono-label text-[10px]">Total citations</div>
          <div className="text-2xl font-light tracking-tight text-[var(--text)] mb-0.5">
            <CountUp value={totalCitations} />
          </div>
          <div className="font-mono text-[8.5px] whitespace-nowrap tracking-normal text-[var(--text2)] mb-0.5">
            Publications per year, {firstYear} to {lastYear}
          </div>
          <AnimatedLineChart
            points={yearlyWorks}
            width={182}
            height={32}
            valueUnit="works"
            ariaLabel={`Publications per year, ${firstYear} to ${lastYear}`}
          />
        </div>

        {/* Floating Glass Card 3: Top-5 Share of Citations Ring */}
        <div
          className="irei-gl bottom-0 right-0 sm:bottom-2 flex items-center gap-3"
          style={{ "--k": 18 } as React.CSSProperties}
        >
          <svg width="56" height="56" viewBox="0 0 36 36" className="shrink-0">
            <circle
              cx="18"
              cy="18"
              r="15.9155"
              fill="none"
              stroke="#e7e9ec"
              strokeWidth="5"
            />
            <circle
              className="irei-seg"
              cx="18"
              cy="18"
              r="15.9155"
              stroke="#0067c0"
              style={{ "--p": String(top5SharePct) } as React.CSSProperties}
              transform="rotate(-90 18 18)"
            />
          </svg>
          <div>
            <div className="text-2xl font-light tracking-tight text-[var(--text)]">
              <CountUp value={top5SharePct} suffix="%" />
            </div>
            <div className="mono-label text-[10px] leading-tight">
              Top 5 share
              <br />
              of citations
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
