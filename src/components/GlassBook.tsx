"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AnimatedBar,
  AnimatedLineChart,
  CountUp,
  type LinePoint,
} from "@/components/MotionPrimitives";
import { INDIA_MAP_GEOMETRY } from "@/lib/data/india-state-map";

export interface BookFieldItem {
  name: string;
  citations: number;
}

interface RippleItem {
  id: number;
  x: number;
  y: number;
}

export function GlassBookStage({
  yearlyWorks,
  topFields,
  isPaused,
  isStaticFallback,
}: {
  yearlyWorks: LinePoint[];
  topFields: BookFieldItem[];
  isPaused: boolean;
  isStaticFallback: boolean;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const [runKey, setRunKey] = useState(0);
  const [contentReady, setContentReady] = useState(isStaticFallback);
  const [ripples, setRipples] = useState<RippleItem[]>([]);
  const lastRippleRef = useRef(0);
  const rippleIdRef = useRef(0);

  const maxFieldCitations = topFields[0]?.citations || 1;
  const firstYear = yearlyWorks[0]?.label ?? 2016;
  const lastYear = yearlyWorks[yearlyWorks.length - 1]?.label ?? 2025;
  const totalYearlyWorks = useMemo(
    () => yearlyWorks.reduce((sum, p) => sum + (p.value || 0), 0),
    [yearlyWorks]
  );

  // Trigger Step 4 content draw-in (2.8s - 3.5s) once book leaves finish opening
  useEffect(() => {
    if (isStaticFallback || !isOpen) {
      const raf = requestAnimationFrame(() =>
        setContentReady(isStaticFallback && isOpen)
      );
      return () => cancelAnimationFrame(raf);
    }
    const resetRaf = requestAnimationFrame(() => setContentReady(false));
    const timer = window.setTimeout(() => {
      setContentReady(true);
    }, 2750);
    return () => {
      cancelAnimationFrame(resetRaf);
      window.clearTimeout(timer);
    };
  }, [isOpen, runKey, isStaticFallback]);

  function handleToggleBook() {
    if (isStaticFallback) return;
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        setContentReady(false);
        setRunKey((k) => k + 1);
      } else {
        setContentReady(false);
      }
      return next;
    });
  }

  function spawnRipple(e: React.PointerEvent<HTMLDivElement>) {
    if (isStaticFallback) return;
    const now = performance.now();
    if (now - lastRippleRef.current < 480) return;
    lastRippleRef.current = now;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const id = ++rippleIdRef.current;
    setRipples((prev) => [...prev.slice(-2), { id, x, y }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 850);
  }

  // Single shared SVG dot-grid definition referencing India boundary geometry once
  const sharedDefs = useMemo(
    () => (
      <svg
        aria-hidden="true"
        style={{
          position: "absolute",
          width: 0,
          height: 0,
          pointerEvents: "none",
        }}
      >
        <defs>
          <pattern
            id="gb-dot-grid"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1.1" fill="rgba(145, 200, 248, 0.72)" />
          </pattern>
          <pattern
            id="gb-bg-dot-grid"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="2" cy="2" r="1.05" fill="rgba(150, 206, 252, 0.24)" />
          </pattern>
          <g id="gb-india-bg-shape">
            {INDIA_MAP_GEOMETRY.regions.map((region) => (
              <path
                key={`bg-${region.code}`}
                d={region.d}
                fill="url(#gb-bg-dot-grid)"
                stroke="rgba(176, 220, 255, 0.42)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
          <g id="gb-india-dot-shape">
            {INDIA_MAP_GEOMETRY.regions.map((region) => (
              <path
                key={region.code}
                d={region.d}
                fill="url(#gb-dot-grid)"
                stroke="rgba(170, 214, 252, 0.55)"
                strokeWidth="0.75"
              />
            ))}
          </g>
        </defs>
      </svg>
    ),
    []
  );

  const stageStateClass = [
    "gb-stage-root",
    isStaticFallback ? "gb-static" : isOpen ? "gb-open" : "gb-closed",
    contentReady || isStaticFallback ? "gb-content-go" : "",
    isPaused ? "gb-paused" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={`gb-panel ${stageStateClass}`}>
      {sharedDefs}

      {/* Recognisable full India outline behind the book (1px line at ~42% opacity + 24% dot fill) */}
      <div className="gb-bg-map-wrap" aria-hidden="true">
        <svg
          viewBox={INDIA_MAP_GEOMETRY.viewBox}
          className="gb-bg-map-svg"
          preserveAspectRatio="xMidYMin meet"
        >
          <use href="#gb-india-bg-shape" />
        </svg>
      </div>

      {/* Interactive 3D Glass Book Stage */}
      <div
        key={runKey}
        role="button"
        tabIndex={0}
        aria-label={
          isOpen
            ? "Interactive 3D glass index book, click to close"
            : "Interactive 3D glass index book, click to open"
        }
        aria-pressed={isOpen}
        onClick={handleToggleBook}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleToggleBook();
          }
        }}
        className="gb-book-layer"
      >
        {/* Floor ellipse shadow widening as book opens */}
        <div className="gb-sh" aria-hidden="true" />

        <div className="gb-tilt">
          <div className="gb-float">
            <div className="gb-bk">
              {/* Leaf 3 (Base Right Frosted Glass Leaf): Real Yearly Publications */}
              <div className="gb-rp gb-pg">
                <div className="gb-refract-clip" aria-hidden="true">
                  <svg
                    viewBox={INDIA_MAP_GEOMETRY.viewBox}
                    className="gb-refract-svg"
                    preserveAspectRatio="xMidYMid slice"
                  >
                    <use href="#gb-india-dot-shape" />
                  </svg>
                </div>
                <div className="gb-sweep" aria-hidden="true" />
                <div className="gb-pg-inner flex flex-col justify-between h-full">
                  <div>
                    <h4>Publications per year</h4>
                    <AnimatedLineChart
                      key={`gb-chart-${runKey}-${contentReady ? 1 : 0}`}
                      points={yearlyWorks}
                      width={190}
                      height={108}
                      variant="paper"
                      valueUnit="works"
                      ariaLabel="Publications per year"
                    />
                  </div>
                  <div className="flex items-baseline justify-between gap-1 pt-1 border-t border-white/15">
                    <span className="font-mono text-[8.5px] sm:text-[9.5px] font-normal text-white/85 whitespace-nowrap">
                      {firstYear}–{lastYear}
                    </span>
                    <span className="font-mono text-[8.5px] sm:text-[10px] font-medium text-[#cfe6fc] whitespace-nowrap">
                      {contentReady || isStaticFallback ? (
                        <CountUp
                          key={`works-cu-${runKey}`}
                          value={totalYearlyWorks}
                          compact
                        />
                      ) : (
                        "0"
                      )}{" "}
                      works
                    </span>
                  </div>
                </div>
              </div>

              {/* Thick Glass Cover (swings ~165deg between 0.5s and 1.9s) */}
              <div
                className="gb-lf gb-lf-cover"
                onPointerEnter={spawnRipple}
                onPointerMove={spawnRipple}
                style={
                  {
                    "--z0": "7px",
                    "--z1": "-2px",
                    "--d": "0.5s",
                  } as React.CSSProperties
                }
              >
                <div className="gb-f gb-cv">
                  <div className="gb-refract-clip" aria-hidden="true">
                    <svg
                      viewBox={INDIA_MAP_GEOMETRY.viewBox}
                      className="gb-refract-svg"
                      preserveAspectRatio="xMidYMid slice"
                    >
                      <use href="#gb-india-dot-shape" />
                    </svg>
                  </div>
                  <div className="gb-spec" aria-hidden="true" />
                  <div className="gb-sweep" aria-hidden="true" />
                  {ripples.map((r) => (
                    <span
                      key={r.id}
                      className="gb-ripple"
                      style={{ left: r.x, top: r.y }}
                      aria-hidden="true"
                    />
                  ))}
                  <div className="gb-cv-content">
                    <small>Annual index</small>
                    <i aria-hidden="true" />
                    <b>India Research Excellence Index</b>
                    <span className="gb-cv-sub">
                      Scholars · Institutions · Fields
                    </span>
                  </div>
                </div>
                {/* Inner Cover Back (frosted glass) */}
                <div className="gb-b gb-cvb">
                  <div className="gb-refract-clip" aria-hidden="true">
                    <svg
                      viewBox={INDIA_MAP_GEOMETRY.viewBox}
                      className="gb-refract-svg"
                      preserveAspectRatio="xMidYMid slice"
                    >
                      <use href="#gb-india-dot-shape" />
                    </svg>
                  </div>
                </div>
              </div>

              {/* Leaf 1 (Turning Frosted Glass Leaf, 1.6s to 2.4s with mid-turn flex) */}
              <div
                className="gb-lf gb-lf-turn"
                style={
                  {
                    "--z0": "5px",
                    "--z1": "2px",
                    "--d": "1.6s",
                    "--dur": "0.85s",
                    "--end": "-163deg",
                  } as React.CSSProperties
                }
              >
                <div className="gb-f gb-pg">
                  <div className="gb-refract-clip" aria-hidden="true">
                    <svg
                      viewBox={INDIA_MAP_GEOMETRY.viewBox}
                      className="gb-refract-svg"
                      preserveAspectRatio="xMidYMid slice"
                    >
                      <use href="#gb-india-dot-shape" />
                    </svg>
                  </div>
                  <div className="gb-turn-sheen" aria-hidden="true" />
                  <div className="gb-pg-inner">
                    <h4>Index scope</h4>
                    <p className="text-[11.5px] font-normal text-white/90 leading-relaxed">
                      National cohort across institutions, research fields, and
                      Indian states.
                    </p>
                  </div>
                </div>
                <div className="gb-b gb-pg l">
                  <div className="gb-refract-clip" aria-hidden="true">
                    <svg
                      viewBox={INDIA_MAP_GEOMETRY.viewBox}
                      className="gb-refract-svg"
                      preserveAspectRatio="xMidYMid slice"
                    >
                      <use href="#gb-india-dot-shape" />
                    </svg>
                  </div>
                  <div className="gb-turn-sheen" aria-hidden="true" />
                </div>
              </div>

              {/* Leaf 2 (Turning Frosted Glass Leaf, 2.1s to 3.0s -> lands as Left Page) */}
              <div
                className="gb-lf gb-lf-turn"
                style={
                  {
                    "--z0": "3px",
                    "--z1": "6px",
                    "--d": "2.1s",
                    "--dur": "0.9s",
                    "--end": "-161deg",
                  } as React.CSSProperties
                }
              >
                <div className="gb-f gb-pg">
                  <div className="gb-refract-clip" aria-hidden="true">
                    <svg
                      viewBox={INDIA_MAP_GEOMETRY.viewBox}
                      className="gb-refract-svg"
                      preserveAspectRatio="xMidYMid slice"
                    >
                      <use href="#gb-india-dot-shape" />
                    </svg>
                  </div>
                  <div className="gb-turn-sheen" aria-hidden="true" />
                  <div className="gb-pg-inner">
                    <h4>Contents</h4>
                    {[
                      "Scientists",
                      "Rankings",
                      "Research Fields",
                      "Institutions",
                      "India Landscape",
                      "Methodology",
                    ].map((item) => (
                      <div
                        key={item}
                        className="mb-1.5 text-[11.5px] font-normal text-white/95"
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="gb-b gb-pg l">
                  <div className="gb-refract-clip" aria-hidden="true">
                    <svg
                      viewBox={INDIA_MAP_GEOMETRY.viewBox}
                      className="gb-refract-svg"
                      preserveAspectRatio="xMidYMid slice"
                    >
                      <use href="#gb-india-dot-shape" />
                    </svg>
                  </div>
                  <div className="gb-turn-sheen" aria-hidden="true" />
                  <div className="gb-sweep" aria-hidden="true" />
                  <div className="gb-pg-inner">
                    <h4>Leading fields</h4>
                    {topFields.slice(0, 4).map((f) => (
                      <div key={f.name} className="mb-2.5">
                        <div className="flex items-baseline justify-between gap-2 mb-1">
                          <span className="font-medium text-[11px] text-white truncate">
                            {f.name}
                          </span>
                          <span className="font-mono text-[9.5px] font-normal text-[#cfe6fc] shrink-0">
                            {Math.round((f.citations / maxFieldCitations) * 100)}
                            %
                          </span>
                        </div>
                        <AnimatedBar
                          value={f.citations}
                          max={maxFieldCitations}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
