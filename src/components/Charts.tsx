"use client";

import React, { useState } from "react";
import { formatNumber } from "@/lib/utils";

export interface HorizontalBarItem {
  label: string;
  sublabel?: string;
  value: number;
  secondaryValue?: number;
  secondaryLabel?: string;
  href?: string;
}

export function HorizontalBarChart({
  items,
  valueLabel = "Count",
  accentColor = "#0067c0",
  activeLabel = null,
  onItemHover,
}: {
  items: HorizontalBarItem[];
  valueLabel?: string;
  accentColor?: string;
  activeLabel?: string | null;
  onItemHover?: (label: string | null) => void;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);

  return (
    <div className="space-y-3.5">
      {items.map((item) => {
        const pct = Math.max((item.value / max) * 100, 2);
        const isActive = activeLabel !== null && activeLabel === item.label;
        return (
          <div
            key={item.label}
            onMouseEnter={onItemHover ? () => onItemHover(item.label) : undefined}
            onMouseLeave={onItemHover ? () => onItemHover(null) : undefined}
            className={`space-y-1.5 group rounded-sm transition-colors ${
              isActive ? "bg-[var(--blue-xl)] ring-4 ring-[var(--blue-xl)]" : ""
            }`}
          >
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <div className="min-w-0 truncate">
                <span
                  className={`font-medium transition-colors ${
                    isActive
                      ? "text-[var(--blue)] font-semibold"
                      : "text-[var(--text)] group-hover:text-[var(--blue)]"
                  }`}
                >
                  {item.label}
                </span>
                {item.sublabel && (
                  <span className="ml-1.5 text-[var(--text2)]">({item.sublabel})</span>
                )}
              </div>
              <div className="shrink-0 font-mono tabular-nums text-[var(--text)] font-medium">
                {formatNumber(item.value)}{" "}
                <span className="font-sans font-normal text-[var(--text2)]">
                  {valueLabel}
                </span>
              </div>
            </div>
            <div className="irei-bar">
              <i
                style={
                  {
                    "--w": `${pct.toFixed(2)}%`,
                    background:
                      accentColor === "#0067c0"
                        ? "linear-gradient(90deg, var(--blue), var(--blue-d))"
                        : accentColor,
                  } as React.CSSProperties
                }
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface YearlyPoint {
  year: number;
  works: number;
  citations: number | null;
}

export function YearlyTrendChart({
  data,
  height = 220,
}: {
  data: YearlyPoint[];
  height?: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!data.length) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] text-xs text-[var(--text2)]">
        Not available in current dataset
      </div>
    );
  }

  const hasCitations = data.some((d) => d.citations !== null);
  const maxPrimary = hasCitations
    ? Math.max(...data.map((d) => d.citations ?? 0), 1)
    : Math.max(...data.map((d) => d.works), 1);
  const maxWorks = Math.max(...data.map((d) => d.works), 1);
  const width = 640;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 32;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const barW = Math.max(12, Math.min(34, chartW / data.length - 8));

  const linePoints = hasCitations
    ? data
        .map((d, i) => {
          const x = padLeft + ((i + 0.5) * chartW) / data.length;
          const y = padTop + chartH - (d.works / maxWorks) * chartH;
          return `${x},${y}`;
        })
        .join(" ")
    : "";

  const active = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          {hasCitations ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-[var(--text2)]">
                <span className="h-2.5 w-2.5 rounded-xs bg-[var(--blue)]" />
                Citations per Year
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--text2)]">
                <span className="h-0.5 w-4 bg-[var(--orange)]" />
                Publications per Year
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5 text-[var(--text2)]">
                <span className="h-2.5 w-2.5 rounded-xs bg-[var(--blue)]" />
                Publications per Year (Scopus)
              </span>
              <span className="text-[11px] text-[var(--amber)] bg-[var(--amber-l)] px-2.5 py-0.5 rounded-full border border-[var(--amber)]/25">
                Annual citation breakdown: Not available in current dataset
              </span>
            </>
          )}
        </div>
        <div className="h-[26px] min-w-[210px] flex items-center justify-end shrink-0">
          {active ? (
            <div className="inline-flex items-center font-mono text-[11px] leading-4 text-[var(--text)] bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2.5 py-0.5 rounded-full whitespace-nowrap">
              {active.year}:{" "}
              {hasCitations
                ? `${formatNumber(active.citations)} citations · `
                : ""}
              {formatNumber(active.works)} works
            </div>
          ) : (
            <div className="inline-flex items-center text-[11px] leading-4 text-[var(--text2)] border border-transparent py-0.5 whitespace-nowrap">
              Hover bars to inspect yearly figures
            </div>
          )}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[420px]"
          role="img"
          aria-label={
            hasCitations
              ? "Yearly citations and publications trend chart"
              : "Yearly publications trend chart"
          }
        >
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
            const y = padTop + chartH - tick * chartH;
            const val = Math.round(maxPrimary * tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e7e9ec"
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#555a60] text-[10px] font-mono"
                >
                  {val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const cx = padLeft + ((i + 0.5) * chartW) / data.length;
            const rawVal = hasCitations ? (d.citations ?? 0) : d.works;
            const barH = Math.max(2, (rawVal / maxPrimary) * chartH);
            const y = padTop + chartH - barH;
            const isHovered = hoveredIdx === i;
            return (
              <g
                key={d.year}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={cx - barW / 2 - 4}
                  y={padTop}
                  width={barW + 8}
                  height={chartH + 22}
                  fill="transparent"
                />
                <rect
                  x={cx - barW / 2}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={4}
                  fill={isHovered ? "#004c8c" : "#0067c0"}
                  opacity={isHovered ? 1 : 0.88}
                />
                <text
                  x={cx}
                  y={height - 10}
                  textAnchor="middle"
                  className="fill-[#555a60] text-[10px] font-mono"
                >
                  {d.year}
                </text>
              </g>
            );
          })}

          {hasCitations && data.length > 1 && (
            <polyline
              fill="none"
              stroke="#c25410"
              strokeWidth={2}
              points={linePoints}
            />
          )}
          {hasCitations &&
            data.map((d, i) => {
              const cx = padLeft + ((i + 0.5) * chartW) / data.length;
              const cy = padTop + chartH - (d.works / maxWorks) * chartH;
              return (
                <circle
                  key={`pt-${d.year}`}
                  cx={cx}
                  cy={cy}
                  r={hoveredIdx === i ? 5 : 3}
                  fill="#c25410"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              );
            })}
        </svg>
      </div>
    </div>
  );
}
