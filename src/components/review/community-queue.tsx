"use client";

import { useState } from "react";
import { MessagesSquare } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/primitives";
import {
  ReviewEmpty,
  ReviewError,
  ReviewLoading,
  ReviewPanel,
  ReviewRefreshButton,
} from "@/components/review/review-ui";
import {
  COMMUNITY_FLAG_LABELS,
  PROBLEM_KIND_LABELS,
  type CommunityModerationItem,
  type CommunityProblemItem,
} from "@/lib/community/types";
import { formatDateTime } from "@/lib/format";
import {
  decideCommunityItem,
  handleCommunityProblem,
  listCommunityProblems,
  listCommunityQueue,
  ReviewApiError,
} from "@/lib/review-client";

function ItemCard({ item }: { item: CommunityModerationItem }) {
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState("");
  const decide = useMutation({
    mutationFn: (action: "restore" | "remove") =>
      decideCommunityItem({ targetType: item.targetType, id: item.id, action, notes: notes.trim() || undefined }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["review-community"] }),
  });
  const error = decide.error instanceof ReviewApiError ? decide.error.message : decide.error ? "The decision failed." : null;

  return (
    <article className="rounded-md border border-line bg-canvas-2/50 p-3" data-testid={`review-community-${item.id}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={item.status === "hidden" ? "warning" : "outline"}>
          {item.targetType === "photo"
            ? "photo awaiting approval"
            : item.screenReason && item.status === "hidden"
              ? "held by automatic check"
              : item.status === "hidden"
                ? "auto-hidden"
                : "flagged"}
        </Badge>
        {item.screenReason && item.targetType !== "photo" ? <Badge variant="muted">{item.screenReason}</Badge> : null}
        <Badge variant="muted">{item.targetType}</Badge>
        <Badge variant="outline">{item.flagCount} flag{item.flagCount === 1 ? "" : "s"}</Badge>
        {item.flagReasons.map((reason) => (
          <Badge key={reason} variant="muted">{COMMUNITY_FLAG_LABELS[reason]}</Badge>
        ))}
        <span className="ml-auto font-mono text-[9px] text-faint">{formatDateTime(item.createdAt)}</span>
      </div>
      {item.title ? <h3 className="mt-2 text-[13px] font-medium text-ink">{item.title}</h3> : null}
      <p className="mt-1 whitespace-pre-wrap text-[12px] leading-relaxed text-muted">{item.text}</p>
      {item.photoIds.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label="Photos on this report">
          {item.photoIds.map((photoId, index) => (
            <li key={photoId}>
              <a href={`/api/review/community/media/${photoId}`} target="_blank" rel="noopener noreferrer">
                {/* Reviewer-only, same-origin image; shown small so a reviewer can judge it without opening it. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/review/community/media/${photoId}`}
                  alt={`Photo ${index + 1} on the flagged report`}
                  loading="lazy"
                  className="h-24 w-auto rounded border border-line object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-1 font-mono text-[9px] text-faint">by {item.authorName}</p>
      <div className="mt-3 space-y-2">
        <label className="block space-y-1">
          <span className="block font-mono text-[9px] uppercase tracking-[0.08em] text-faint">Note (optional)</span>
          <Textarea value={notes} maxLength={500} onChange={(event) => setNotes(event.target.value)} className="min-h-12" />
        </label>
        {error ? <ReviewError message={error} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate("restore")}>
            {item.targetType === "photo" ? "Approve photo" : item.status === "hidden" ? "Approve and publish" : "Keep up (stop auto-hiding)"}
          </Button>
          <Button type="button" size="sm" variant="danger" disabled={decide.isPending} onClick={() => decide.mutate("remove")}>
            {item.targetType === "photo" ? "Reject photo" : "Remove"}
          </Button>
        </div>
      </div>
    </article>
  );
}

/** The post a problem report points at, if its link is one of this site's community posts. */
export function postIdFromUrl(url: string | null): string | null {
  const match = url ? /\/community\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i.exec(url) : null;
  return match?.[1]?.toLowerCase() ?? null;
}

function ProblemCard({ item }: { item: CommunityProblemItem }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const postId = postIdFromUrl(item.postUrl);
  const [postRemoved, setPostRemoved] = useState(false);
  const removePost = useMutation({
    mutationFn: () =>
      decideCommunityItem({ targetType: "report", id: postId ?? "", action: "remove", notes: note.trim() || `Removed after a problem report (${item.kind})` }),
    onSuccess: () => {
      setPostRemoved(true);
      void queryClient.invalidateQueries({ queryKey: ["review-community"] });
    },
  });
  const removeError = removePost.error instanceof ReviewApiError ? removePost.error.message : removePost.error ? "The post could not be removed." : null;
  const handle = useMutation({
    mutationFn: () => handleCommunityProblem({ id: item.id, note: note.trim() || undefined }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["review-problems"] }),
  });
  const error = handle.error instanceof ReviewApiError ? handle.error.message : handle.error ? "It could not be saved." : null;
  const urgent = item.kind === "illegal_content" || item.kind === "about_me";
  return (
    <article className="rounded-md border border-line bg-canvas-2/50 p-3" data-testid={`review-problem-${item.id}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={urgent ? "warning" : "outline"}>{PROBLEM_KIND_LABELS[item.kind]}</Badge>
        <span className="ml-auto font-mono text-[9px] text-faint">{formatDateTime(item.createdAt)}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-[12px] leading-relaxed text-ink">{item.message}</p>
      <dl className="mt-1.5 space-y-0.5 font-mono text-[10px] text-faint">
        {item.postUrl ? (
          <div>
            <dt className="inline">Post: </dt>
            <dd className="inline break-all text-muted">{item.postUrl}</dd>
          </div>
        ) : null}
        <div>
          <dt className="inline">Reply to: </dt>
          <dd className="inline text-muted">{item.contact ?? "no contact given"}</dd>
        </div>
      </dl>
      <div className="mt-3 space-y-2">
        <label className="block space-y-1">
          <span className="block font-mono text-[9px] uppercase tracking-[0.08em] text-faint">What you did (optional)</span>
          <Textarea value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} className="min-h-12" />
        </label>
        {error ? <ReviewError message={error} /> : null}
        {removeError ? <ReviewError message={removeError} /> : null}
        <div className="flex flex-wrap gap-2">
          {postId ? (
            <>
              <Button asChild type="button" size="sm" variant="outline">
                <a href={`/community/${postId}`} target="_blank" rel="noopener noreferrer">Open the post</a>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="danger"
                disabled={removePost.isPending || postRemoved}
                onClick={() => {
                  if (window.confirm("Remove this post from the site? The author is told.")) removePost.mutate();
                }}
              >
                {postRemoved ? "Post removed" : "Remove that post"}
              </Button>
            </>
          ) : null}
          <Button type="button" size="sm" variant="secondary" disabled={handle.isPending} onClick={() => handle.mutate()}>
            Mark handled
          </Button>
        </div>
      </div>
    </article>
  );
}

export function CommunityProblems() {
  const query = useQuery({ queryKey: ["review-problems"], queryFn: listCommunityProblems, staleTime: 0 });
  return (
    <ReviewPanel
      title="Problem reports"
      description="Takedown requests, 'this post is about me', privacy requests and bugs sent from the Report a problem page. Takedown and 'about me' reports are listed first: act on those promptly, then reply to the person if they left contact details. Handled reports are deleted after 180 days."
      actions={<ReviewRefreshButton onClick={() => void query.refetch()} busy={query.isFetching} />}
    >
      {query.isPending ? (
        <ReviewLoading label="Loading problem reports" />
      ) : query.isError ? (
        <ReviewError message={query.error instanceof ReviewApiError ? query.error.message : "The problem reports could not be loaded."} />
      ) : query.data.length === 0 ? (
        <ReviewEmpty title="Nothing waiting">No open problem reports.</ReviewEmpty>
      ) : (
        query.data.map((item) => <ProblemCard key={item.id} item={item} />)
      )}
    </ReviewPanel>
  );
}

export function CommunityQueue() {
  const query = useQuery({ queryKey: ["review-community"], queryFn: listCommunityQueue, staleTime: 0 });
  return (
    <ReviewPanel
      title="Community reports"
      description="User reports, comments and photos that were flagged, held by the automatic check, or are waiting for approval. Approving or keeping an item up publishes it and stops it being hidden again; removing or rejecting takes it off the site. The author is told. Every decision is recorded against your reviewer ID."
      actions={<ReviewRefreshButton onClick={() => void query.refetch()} busy={query.isFetching} />}
    >
      {query.isPending ? (
        <ReviewLoading label="Loading community queue" />
      ) : query.isError ? (
        <ReviewError message={query.error instanceof ReviewApiError ? query.error.message : "The community queue could not be loaded."} />
      ) : query.data.length === 0 ? (
        <ReviewEmpty title="Nothing to review">
          <span className="inline-flex items-center gap-1.5">
            <MessagesSquare className="size-3.5" aria-hidden /> No flagged or hidden community items right now.
          </span>
        </ReviewEmpty>
      ) : (
        query.data.map((item) => <ItemCard key={`${item.targetType}-${item.id}`} item={item} />)
      )}
    </ReviewPanel>
  );
}
