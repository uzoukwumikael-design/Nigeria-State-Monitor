"use client";

import Link from "next/link";
import { Camera, ExternalLink, MapPin, MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { FlagButton } from "@/components/community/flag-button";
import { ReactionBar } from "@/components/community/reaction-bar";
import { VoteButtons } from "@/components/community/vote-buttons";
import { COMMUNITY_CATEGORY_LABELS, type CommunityReport } from "@/lib/community/types";
import { safeHttpsUrl } from "@/lib/community/url";
import { formatDateTime, relativeTime } from "@/lib/format";

export function evidenceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
}

export function ReportMeta({ report }: { report: CommunityReport }) {
  const place = [report.place, report.lga, report.stateName].filter(Boolean).join(", ");
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant="warning" title="Posted by a user. Not checked by NSM.">Unverified</Badge>
      <Badge variant="info">{COMMUNITY_CATEGORY_LABELS[report.category]}</Badge>
      <span className="inline-flex items-center gap-1 text-[11px] text-muted">
        <MapPin className="size-3 text-faint" aria-hidden /> {place}
      </span>
    </div>
  );
}

export function ReportCard({ report, onVoteError }: { report: CommunityReport; onVoteError?: (message: string) => void }) {
  const nowIso = new Date().toISOString();
  return (
    <article
      className="flex gap-2 rounded-lg border border-line bg-panel/60 p-3 sm:gap-3"
      data-testid={`community-report-${report.id}`}
    >
      <VoteButtons
        target="report"
        id={report.id}
        upvotes={report.upvotes}
        downvotes={report.downvotes}
        myVote={report.myVote}
        onError={onVoteError}
      />
      <div className="min-w-0 flex-1 space-y-2">
        <ReportMeta report={report} />
        <h2 className="text-[14px] font-semibold leading-snug text-ink">
          <Link href={`/community/${report.id}`} className="hover:text-info focus-visible:outline-2 focus-visible:outline-info">
            {report.title}
          </Link>
        </h2>
        <p className="line-clamp-3 whitespace-pre-line text-[12px] leading-relaxed text-muted">{report.body}</p>
        <ReactionBar report={report} />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-faint">
          <span>by {report.authorName}</span>
          {report.photos.length > 0 ? (
            <span className="inline-flex items-center gap-1" title="This report has photos">
              <Camera className="size-3" aria-hidden /> {report.photos.length}
              <span className="sr-only">{report.photos.length === 1 ? "photo" : "photos"}</span>
            </span>
          ) : null}
          <span title={formatDateTime(report.createdAt)}>{relativeTime(report.createdAt, nowIso)}</span>
          {safeHttpsUrl(report.evidenceUrl) ? (
            <a
              href={safeHttpsUrl(report.evidenceUrl) ?? undefined}
              target="_blank"
              rel="nofollow noopener noreferrer ugc"
              className="inline-flex items-center gap-1 text-info hover:underline"
            >
              <ExternalLink className="size-3" aria-hidden /> {evidenceHost(report.evidenceUrl ?? "")}
            </a>
          ) : null}
          <Link
            href={`/community/${report.id}`}
            className="inline-flex items-center gap-1 text-muted hover:text-ink"
            aria-label={`${report.commentCount} comments. Open discussion`}
          >
            <MessageSquare className="size-3" aria-hidden /> {report.commentCount}{" "}
            {report.commentCount === 1 ? "comment" : "comments"}
          </Link>
          <span className="ml-auto">
            <FlagButton target="report" id={report.id} />
          </span>
        </div>
      </div>
    </article>
  );
}
