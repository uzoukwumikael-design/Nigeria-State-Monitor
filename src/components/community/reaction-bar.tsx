import type { CommunityReport } from "@/lib/community/types";

export function ReactionBar({ report }: { report: Pick<CommunityReport, "supportCount" | "disputeCount" | "infoCount" | "commentCount"> }) {
  if (report.commentCount === 0) return null;
  const opinions = report.supportCount + report.disputeCount;
  const supportShare = opinions === 0 ? 0 : Math.round((report.supportCount / opinions) * 100);
  return (
    <div className="space-y-1" data-testid="reaction-bar">
      {opinions > 0 ? (
        <div
          className="flex h-1.5 overflow-hidden rounded-full bg-panel-3"
          role="img"
          aria-label={`${report.supportCount} comments support this report and ${report.disputeCount} disagree`}
        >
          <span className="bg-positive/70" style={{ width: `${supportShare}%` }} />
          <span className="bg-critical/70" style={{ width: `${100 - supportShare}%` }} />
        </div>
      ) : null}
      <p className="font-mono text-[9px] tracking-[0.04em] text-faint">
        <span className="text-positive">{report.supportCount} support</span>
        {" · "}
        <span className="text-critical">{report.disputeCount} disagree</span>
        {" · "}
        <span className="text-info">{report.infoCount} add info</span>
        {" — "}opinions of other users, not verification
      </p>
    </div>
  );
}
