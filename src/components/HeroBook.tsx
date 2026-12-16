"use client";

import React, { useRef } from "react";
import { AnimatedBar, AnimatedLineChart, CountUp, type LinePoint } from "@/components/MotionPrimitives";

interface BookFieldItem {
  name: string;
  citations: number;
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

  function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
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

  const maxFieldCitations = topFields[0]?.citations || 1;
  const firstYear = yearlyWorks[0]?.label ?? 2016;
  const lastYear = yearlyWorks[yearlyWorks.length - 1]?.label ?? 2025;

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

      {/* Right: 3D CSS Book + Floating Frosted-Glass Data Cards */}
      <div className="lg:col-span-7 irei-stage" aria-hidden="true">
        <div className="irei-book-layer">
          <div className="irei-sh" />
          <div className="irei-tilt">
            <div className="irei-bk">
              {/* Base Right Cream Page: Real Yearly Publications */}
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

              {/* Front Cover (Navy & Gold) */}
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

              {/* First Turning Cream Leaf */}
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

              {/* Second Turning Leaf: Contents -> Real Leading Fields */}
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
          className="irei-gl hidden md:block top-2 left-0 w-[190px]"
          style={{ "--k": -12 } as React.CSSProperties}
        >
          <div className="mono-label text-[10px]">Total citations</div>
          <div className="text-2xl font-light tracking-tight text-[var(--text)] mb-1">
            <CountUp value={totalCitations} />
          </div>
          <div className="font-mono text-[9px] uppercase tracking-wider text-[var(--text2)] mb-0.5">
            Works / year ({firstYear}–{lastYear})
          </div>
          <AnimatedLineChart
            points={yearlyWorks}
            width={160}
            height={38}
            valueUnit="works"
            ariaLabel="Works per year sparkline"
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
