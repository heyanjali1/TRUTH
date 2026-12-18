"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { getScoringWeights, type ScoringWeightComponent } from "@/lib/scoring";

const TONE_BG: Record<ScoringWeightComponent["tone"], string> = {
  darker: "var(--blue-darker)",
  dark: "var(--blue-d)",
  primary: "var(--blue)",
  light: "var(--blue-l)",
};

export function RankingsFormulaBar({ dataSource }: { dataSource?: string }) {
  const weights = useMemo(() => getScoringWeights(dataSource), [dataSource]);
  const totalWeight = useMemo(
    () => weights.reduce((acc, item) => acc + item.weight, 0) || 1,
    [weights]
  );

  const barRef = useRef<HTMLDivElement | null>(null);
  const playedRef = useRef(false);
  const [go, setGo] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    if (playedRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      playedRef.current = true;
      const raf = requestAnimationFrame(() => setGo(true));
      return () => cancelAnimationFrame(raf);
    }

    const node = barRef.current;
    if (!node) return;

    const trigger = () => {
      if (playedRef.current) return;
      playedRef.current = true;
      requestAnimationFrame(() => setGo(true));
    };

    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      trigger();
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trigger();
          io.disconnect();
        }
      },
      { threshold: 0.2 }
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={barRef} className="w-full pt-0.5 pb-1.5">
      <div
        className={`irei-formula-track relative flex h-2.5 w-full items-stretch gap-[2px] rounded-full bg-[var(--bg)] p-[1px] border border-[var(--border)] ${
          go ? "go" : ""
        }`}
        role="group"
        aria-label="Scoring formula weight proportions"
      >
        {weights.map((item, idx) => {
          const pct = (item.weight / totalWeight) * 100;
          const pctLabel = `${Math.round(pct)}%`;
          const isHovered = activeId === item.id;
          const isFirst = idx === 0;
          const isLast = idx === weights.length - 1;

          return (
            <button
              key={item.id}
              type="button"
              onMouseEnter={() => setActiveId(item.id)}
              onMouseLeave={() => setActiveId((cur) => (cur === item.id ? null : cur))}
              onFocus={() => setActiveId(item.id)}
              onBlur={() => setActiveId((cur) => (cur === item.id ? null : cur))}
              aria-label={`${pctLabel} ${item.label}`}
              className="group relative h-full cursor-pointer focus:outline-none"
              style={{
                flexBasis: `${pct}%`,
                flexGrow: item.weight,
                flexShrink: 0,
              }}
            >
              <span
                className={`irei-formula-seg block h-full w-full ${
                  isFirst ? "rounded-l-full" : ""
                } ${isLast ? "rounded-r-full" : ""} ${
                  activeId && !isHovered ? "opacity-65" : "opacity-100"
                }`}
                style={
                  {
                    background: TONE_BG[item.tone],
                    "--seg-delay": `${idx * 55}ms`,
                    transform: isHovered ? "scaleY(1.25)" : undefined,
                  } as React.CSSProperties
                }
              />
              {isHovered && (
                <span
                  role="tooltip"
                  className={`pointer-events-none absolute -top-9 z-30 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--white)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--text)] shadow-sm ${
                    isLast
                      ? "right-0"
                      : isFirst
                        ? "left-0"
                        : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  <span className="font-semibold text-[var(--blue-d)]">
                    {pctLabel}
                  </span>{" "}
                  · {item.label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
