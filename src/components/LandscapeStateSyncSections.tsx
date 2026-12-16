"use client";

import Link from "next/link";
import React from "react";
import { HorizontalBarChart, type HorizontalBarItem } from "@/components/Charts";
import { useLandscapeSync } from "@/components/LandscapeSyncContext";
import { resolveMapRegionName } from "@/lib/data/india-state-map";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

export function SyncedStateBarChart({
  items,
  valueLabel = "researchers",
}: {
  items: HorizontalBarItem[];
  valueLabel?: string;
}) {
  const { hoveredMapRegion, selectedMapRegion, setHoveredMapRegion } =
    useLandscapeSync();
  const focusRegion = hoveredMapRegion || selectedMapRegion;
  const activeLabel = focusRegion
    ? items.find((item) => resolveMapRegionName(item.label) === focusRegion)?.label ??
      null
    : null;

  return (
    <HorizontalBarChart
      items={items}
      valueLabel={valueLabel}
      activeLabel={activeLabel}
      onItemHover={(lbl) =>
        setHoveredMapRegion(lbl ? resolveMapRegionName(lbl) : null)
      }
    />
  );
}

export interface StateBreakdownRow {
  state: string;
  institutions: number;
  researchers: number;
  citations: number;
}

export function SyncedStateTableBody({ rows }: { rows: StateBreakdownRow[] }) {
  const { hoveredMapRegion, selectedMapRegion, setHoveredMapRegion } =
    useLandscapeSync();
  const focusRegion = hoveredMapRegion || selectedMapRegion;

  return (
    <tbody className="divide-y divide-[var(--border)] text-sm">
      {rows.map((s) => {
        const mappedRegion = resolveMapRegionName(s.state);
        const isHighlighted =
          focusRegion !== null && mappedRegion !== null && mappedRegion === focusRegion;
        return (
          <tr
            key={s.state}
            onMouseEnter={() => setHoveredMapRegion(mappedRegion)}
            onMouseLeave={() => setHoveredMapRegion(null)}
            className={isHighlighted ? "bg-[var(--blue-xl)]" : undefined}
          >
            <td className="py-3 px-4 font-medium text-[var(--text)]">
              {s.state}
            </td>
            <td className="py-3 px-4 text-right font-mono text-[var(--text2)]">
              {s.institutions}
            </td>
            <td className="py-3 px-4 text-right font-mono font-medium text-[var(--blue)]">
              {formatNumber(s.researchers)}
            </td>
            <td className="py-3 px-4 text-right font-mono text-[var(--text2)]">
              {formatCompactNumber(s.citations)}
            </td>
            <td className="py-3 px-4 text-right">
              <Link
                href={`/directory?state=${encodeURIComponent(s.state)}`}
                className="text-xs font-medium text-[var(--blue)] hover:underline"
              >
                Filter →
              </Link>
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}
