import { Radio } from "lucide-react";

/**
 * Shown on a live site before its first report is published, so empty numbers read as "not yet" rather than
 * "broken" or "nothing is happening". Never shown for demo data, and it goes away on its own once a report is
 * published.
 */
export function LiveEmptyNotice({ mode, eventCount }: { mode: "demo" | "production"; eventCount: number }) {
  if (mode !== "production" || eventCount > 0) return null;
  return (
    <div
      role="status"
      className="flex min-h-[30px] shrink-0 items-center gap-2 border-b border-info/30 bg-info/[0.05] px-2.5 py-1 sm:px-3.5"
      data-testid="live-empty-notice"
    >
      <Radio className="size-3.5 shrink-0 text-info" aria-hidden />
      <p className="min-w-0 text-[10.5px] font-medium leading-tight text-info sm:text-[11px]">
        <span className="font-mono tracking-[0.04em]">LIVE · NO REPORTS PUBLISHED YET.</span>{" "}
        <span className="text-info/80">
          The collector is still gathering and sorting source reports. Empty numbers here mean nothing has been
          published yet, not that nothing is happening.
        </span>
      </p>
    </div>
  );
}
