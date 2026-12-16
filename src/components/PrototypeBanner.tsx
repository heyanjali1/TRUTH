import Link from "next/link";
import { Info } from "lucide-react";
import { formatDate } from "@/lib/utils";

interface PrototypeBannerProps {
  dataSource: string;
  lastUpdated: string;
  title?: string;
  message: string;
}

export function PrototypeBanner({
  dataSource,
  lastUpdated,
  title = "Preliminary Prototype Dataset Notice",
  message,
}: PrototypeBannerProps) {
  return (
    <div className="rounded-[18px] border border-[var(--amber)]/30 bg-[var(--amber-l)] px-4 py-3.5 text-sm text-[var(--text)]">
      <div className="flex items-start gap-3">
        <Info className="h-4 w-4 text-[var(--amber)] mt-0.5 shrink-0" />
        <div className="flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--amber)]">{title}</span>
            <span className="text-xs font-mono text-[var(--text2)]">
              Source: {dataSource} · Updated: {formatDate(lastUpdated)}
            </span>
          </div>
          <p className="text-xs text-[var(--text2)] leading-relaxed">
            {message}{" "}
            <Link
              href="/methodology"
              className="font-medium text-[var(--blue)] underline underline-offset-2 hover:text-[var(--blue-d)]"
            >
              Read methodology &amp; coverage limits
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
