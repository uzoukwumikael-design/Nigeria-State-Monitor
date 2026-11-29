"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, ImagePlus, Link2, Loader2, Reply, Send, Share2, ThumbsDown, ThumbsUp, Info, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Skeleton, Textarea } from "@/components/ui/primitives";
import { CommunityNotice } from "@/components/community/community-page";
import { FlagButton } from "@/components/community/flag-button";
import { LegalLinks } from "@/components/legal/legal-links";
import { NoticeBell } from "@/components/community/notice-bell";
import { PhotoGallery } from "@/components/community/photo-gallery";
import { ReactionBar } from "@/components/community/reaction-bar";
import { evidenceHost, ReportMeta } from "@/components/community/report-card";
import { VoteButtons } from "@/components/community/vote-buttons";
import {
  CommunityApiError,
  createComment,
  fetchComments,
  fetchConfig,
  fetchReport,
  rememberName,
  rememberedName,
  removeOwn,
  uploadPhoto,
} from "@/lib/community/client";
import {
  COMMUNITY_STANCE_LABELS,
  COMMUNITY_STANCES,
  type CommunityComment,
  type CommunityStance,
} from "@/lib/community/types";
import { safeHttpsUrl } from "@/lib/community/url";
import { formatDateTime, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const STANCE_STYLE: Record<CommunityStance, { badge: "positive" | "critical" | "info"; icon: typeof ThumbsUp }> = {
  support: { badge: "positive", icon: ThumbsUp },
  dispute: { badge: "critical", icon: ThumbsDown },
  info: { badge: "info", icon: Info },
};

function CommentItem({
  comment,
  replies,
  reportId,
  onChanged,
  isReply = false,
}: {
  comment: CommunityComment;
  replies?: CommunityComment[];
  reportId: string;
  onChanged: () => void;
  isReply?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [replying, setReplying] = useState(false);
  const style = STANCE_STYLE[comment.stance];
  const Icon = style.icon;
  const remove = useMutation({
    mutationFn: () => removeOwn("comment", comment.id),
    onSuccess: onChanged,
    onError: (err) => setError(err instanceof CommunityApiError ? err.message : "Could not remove the comment."),
  });
  return (
    <li className="space-y-2" data-testid={`comment-${comment.id}`}>
      <div className="flex gap-2 rounded-md border border-line bg-canvas-2/40 p-2.5 sm:gap-3">
        <VoteButtons
          target="comment"
          id={comment.id}
          upvotes={comment.upvotes}
          downvotes={comment.downvotes}
          myVote={comment.myVote}
          onError={setError}
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={style.badge}><Icon className="size-2.5" aria-hidden /> {COMMUNITY_STANCE_LABELS[comment.stance]}</Badge>
            <span className="font-mono text-[10px] text-faint">
              {comment.authorName} · <span title={formatDateTime(comment.createdAt)}>{relativeTime(comment.createdAt, new Date().toISOString())}</span>
            </span>
          </div>
          <p className="whitespace-pre-line break-words text-[12px] leading-relaxed text-ink">{comment.body}</p>
          {error ? <p role="alert" className="text-[10.5px] text-critical">{error}</p> : null}
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="xs" onClick={() => setReplying((value) => !value)} aria-expanded={replying}>
              <Reply aria-hidden /> Reply
            </Button>
            <FlagButton target="comment" id={comment.id} />
            {comment.isMine ? (
              <Button type="button" variant="ghost" size="xs" onClick={() => remove.mutate()} disabled={remove.isPending} aria-label="Delete your comment">
                <Trash2 aria-hidden /> Delete
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      {replying ? (
        <div className="ml-6 sm:ml-10">
          <CommentForm
            reportId={reportId}
            parentId={comment.id}
            replyingTo={comment.authorName}
            onCancel={() => setReplying(false)}
            onPosted={() => {
              setReplying(false);
              onChanged();
            }}
          />
        </div>
      ) : null}
      {!isReply && replies && replies.length > 0 ? (
        <ul className="ml-6 space-y-2 border-l border-line pl-3 sm:ml-10" aria-label={`Replies to ${comment.authorName}`}>
          {replies.map((reply) => (
            <CommentItem key={reply.id} comment={reply} reportId={reportId} onChanged={onChanged} isReply />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function CommentForm({
  reportId,
  onPosted,
  parentId,
  replyingTo,
  onCancel,
}: {
  reportId: string;
  onPosted: () => void;
  parentId?: string;
  replyingTo?: string;
  onCancel?: () => void;
}) {
  const id = useId();
  const [stance, setStance] = useState<CommunityStance>("support");
  const [body, setBody] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [heldNotice, setHeldNotice] = useState(false);

  useEffect(() => setAuthorName(rememberedName()), []);

  const post = useMutation({
    mutationFn: () => createComment(reportId, { body, stance, authorName: authorName || undefined, website, parentId }),
    onSuccess: (comment) => {
      rememberName(authorName.trim());
      setBody("");
      setError(null);
      setHeldNotice(comment.status !== "published");
      onPosted();
    },
    onError: (err) => setError(err instanceof CommunityApiError ? err.message : "Your comment could not be sent."),
  });

  return (
    <form
      className="space-y-2 rounded-md border border-line bg-panel/60 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        setHeldNotice(false);
        if (!post.isPending) post.mutate();
      }}
      noValidate
    >
      <fieldset>
        <legend className="mb-1 font-mono text-[9px] uppercase tracking-[0.08em] text-faint">
          {replyingTo ? `Replying to ${replyingTo}. Where do you stand?` : "Where do you stand?"}
        </legend>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Your stance on this report">
          {COMMUNITY_STANCES.map((value) => {
            const Icon = STANCE_STYLE[value].icon;
            return (
              <label
                key={value}
                className={cn(
                  "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded border border-line bg-canvas-2 px-2.5 text-[11px] text-muted hover:border-line-2 focus-within:outline-2 focus-within:outline-info",
                  stance === value && "border-info/50 bg-info/10 text-info",
                )}
              >
                <input type="radio" name={`${id}-stance`} value={value} checked={stance === value} onChange={() => setStance(value)} className="sr-only" />
                <Icon className="size-3" aria-hidden /> {COMMUNITY_STANCE_LABELS[value]}
              </label>
            );
          })}
        </div>
      </fieldset>
      <label htmlFor={`${id}-body`} className="sr-only">Your comment</label>
      <Textarea
        id={`${id}-body`}
        value={body}
        maxLength={1000}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Explain why. What did you see or know? No phone numbers or emails."
        className="min-h-20"
      />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`${id}-name`} className="sr-only">Display name (optional)</label>
        <Input
          id={`${id}-name`}
          value={authorName}
          maxLength={30}
          onChange={(event) => setAuthorName(event.target.value)}
          placeholder="Display name (optional)"
          className="max-w-48"
          autoComplete="nickname"
        />
        <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></label>
        </div>
        <span className="font-mono text-[9px] text-faint">{body.trim().length}/1000</span>
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={onCancel}>Cancel</Button>
        ) : null}
        <Button type="submit" variant="primary" size="sm" className={onCancel ? undefined : "ml-auto"} disabled={post.isPending || body.trim().length < 2}>
          {post.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          {parentId ? "Post reply" : "Post comment"}
        </Button>
      </div>
      <p className="text-[9.5px] leading-relaxed text-faint">
        By posting you agree to the <Link href="/terms" target="_blank" className="underline">Terms</Link> and{" "}
        <Link href="/community-rules" target="_blank" className="underline">Community rules</Link>.
      </p>
      {heldNotice ? (
        <p role="status" className="text-[11px] leading-relaxed text-warning">
          Your comment was saved but is being checked first. It will appear once a reviewer approves it.
        </p>
      ) : null}
      {error ? <p role="alert" className="text-[11px] text-critical">{error}</p> : null}
    </form>
  );
}

export function ReportDetail({ id }: { id: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<"oldest" | "top" | "new">("oldest");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const report = useQuery({
    queryKey: ["community-report", id],
    queryFn: () => fetchReport(id),
    retry: (count, err) => !(err instanceof CommunityApiError && err.status < 500) && count < 1,
  });
  const comments = useQuery({
    queryKey: ["community-comments", id, sort],
    queryFn: () => fetchComments(id, sort),
    enabled: report.isSuccess,
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["community-comments", id] });
    void queryClient.invalidateQueries({ queryKey: ["community-report", id] });
    void queryClient.invalidateQueries({ queryKey: ["community-reports"] });
  }

  const withdraw = useMutation({
    mutationFn: () => removeOwn("report", id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["community-reports"] });
      router.push("/community");
    },
    onError: (err) => setError(err instanceof CommunityApiError ? err.message : "Could not remove the report."),
  });

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Could not copy the link. Copy it from the address bar.");
    }
  }

  const config = useQuery({ queryKey: ["community-config"], queryFn: fetchConfig, staleTime: 5 * 60_000, retry: false });
  const [uploading, setUploading] = useState(false);

  async function addPhoto(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await uploadPhoto(id, file);
      void queryClient.invalidateQueries({ queryKey: ["community-report", id] });
      void queryClient.invalidateQueries({ queryKey: ["community-reports"] });
    } catch (err) {
      setError(err instanceof CommunityApiError ? err.message : "The photo could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  const topLevel = (comments.data ?? []).filter((comment) => comment.parentId === null);
  const repliesByParent = new Map<string, CommunityComment[]>();
  for (const comment of comments.data ?? []) {
    if (comment.parentId) {
      const list = repliesByParent.get(comment.parentId) ?? [];
      list.push(comment);
      repliesByParent.set(comment.parentId, list);
    }
  }
  for (const list of repliesByParent.values()) list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const data = report.data;
  const shareText = data ? `${data.title} (unverified community report) ${typeof window === "undefined" ? "" : window.location.href}` : "";

  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-3 py-4 sm:px-6 sm:py-6">
      <div className="flex items-center justify-between gap-2">
        <Link href="/community" className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-faint hover:text-muted">
          <ArrowLeft className="size-3" aria-hidden /> All community reports
        </Link>
        <NoticeBell />
      </div>

      <div className="mt-3 space-y-3">
        <CommunityNotice />
        {report.isPending ? (
          <Skeleton className="h-48 w-full" />
        ) : report.isError || !data ? (
          <div role="alert" className="rounded-md border border-line bg-panel-2 p-4 text-[12px] text-muted">
            <p className="font-medium text-ink">
              {report.error instanceof CommunityApiError && report.error.status === 404
                ? "This report is not available."
                : "This report could not be loaded."}
            </p>
            <p className="mt-1">It may have been removed, or the link may be wrong.</p>
            <Link href="/community" className="mt-2 inline-block text-info hover:underline">Back to community reports</Link>
          </div>
        ) : (
          <>
            <article className="flex gap-2 rounded-lg border border-line bg-panel/60 p-3 sm:gap-3" data-testid="community-report-detail">
              <VoteButtons
                target="report"
                id={data.id}
                upvotes={data.upvotes}
                downvotes={data.downvotes}
                myVote={data.myVote}
                onError={setError}
              />
              <div className="min-w-0 flex-1 space-y-3">
                <ReportMeta report={data} />
                <h1 className="text-[17px] font-semibold leading-snug text-ink">{data.title}</h1>
                <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-ink/90">{data.body}</p>
                <PhotoGallery
                  photos={data.photos}
                  canDelete={data.isMine}
                  onChanged={() => {
                    void queryClient.invalidateQueries({ queryKey: ["community-report", id] });
                    void queryClient.invalidateQueries({ queryKey: ["community-reports"] });
                  }}
                />
                {data.isMine && config.data?.photos && data.photos.length < config.data.maxPhotos ? (
                  <div>
                    <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded border border-line bg-canvas-2 px-2.5 text-[11px] text-muted hover:border-line-2 hover:text-ink focus-within:outline-2 focus-within:outline-info">
                      {uploading ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <ImagePlus className="size-3" aria-hidden />}
                      {uploading ? "Uploading…" : "Add a photo"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={uploading}
                        onChange={(event) => {
                          void addPhoto(event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    <p className="mt-1 text-[10px] text-faint">Location data in the photo is removed. Do not show faces of people who have not agreed.</p>
                  </div>
                ) : null}
                <dl className="grid gap-x-4 gap-y-1 font-mono text-[10px] text-faint sm:grid-cols-2">
                  <div><dt className="inline">Posted by </dt><dd className="inline text-muted">{data.authorName}</dd></div>
                  <div><dt className="inline">Posted </dt><dd className="inline text-muted">{formatDateTime(data.createdAt)}</dd></div>
                  {data.occurredAt ? (
                    <div><dt className="inline">Happened </dt><dd className="inline text-muted">{formatDateTime(data.occurredAt)}</dd></div>
                  ) : null}
                  {safeHttpsUrl(data.evidenceUrl) ? (
                    <div>
                      <dt className="inline">Source </dt>
                      <dd className="inline">
                        <a href={safeHttpsUrl(data.evidenceUrl) ?? undefined} target="_blank" rel="nofollow noopener noreferrer ugc" className="inline-flex items-center gap-1 text-info hover:underline">
                          {evidenceHost(data.evidenceUrl ?? "")} <ExternalLink className="size-3" aria-hidden />
                        </a>
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <ReactionBar report={data} />
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button asChild variant="secondary" size="sm">
                    <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
                      <Share2 aria-hidden /> Share on WhatsApp
                    </a>
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => void copyLink()}>
                    <Link2 aria-hidden /> {copied ? "Link copied" : "Copy link"}
                  </Button>
                  <FlagButton target="report" id={data.id} />
                  <Button asChild variant="ghost" size="xs">
                    <Link href={`/report-a-problem?post=${encodeURIComponent(`/community/${data.id}`)}`}>
                      Report a problem with this post
                    </Link>
                  </Button>
                  {data.isMine ? (
                    <Button type="button" variant="ghost" size="xs" onClick={() => withdraw.mutate()} disabled={withdraw.isPending} aria-label="Delete your report">
                      <Trash2 aria-hidden /> Delete
                    </Button>
                  ) : null}
                </div>
              </div>
            </article>

            {error ? <p role="alert" className="rounded border border-critical/40 bg-critical/10 px-3 py-2 text-[11px] text-critical">{error}</p> : null}

            <section aria-label="Discussion" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold text-ink">
                  Discussion <span className="font-mono text-[10px] text-faint">({data.commentCount})</span>
                </h2>
                <NativeSelect aria-label="Sort comments" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
                  <option value="oldest">Oldest first</option>
                  <option value="top">Top rated</option>
                  <option value="new">Newest first</option>
                </NativeSelect>
              </div>
              <CommentForm reportId={id} onPosted={refresh} />
              {comments.isPending ? (
                <Skeleton className="h-20 w-full" />
              ) : comments.isError ? (
                <p role="alert" className="text-[11px] text-warning">Comments could not be loaded.</p>
              ) : topLevel.length === 0 ? (
                <p className="rounded-md border border-dashed border-line px-3 py-6 text-center text-[11px] text-faint">
                  No comments yet. Say whether you support or disagree, and why.
                </p>
              ) : (
                <ul className="space-y-2" aria-label="Comments">
                  {topLevel.map((comment) => (
                    <CommentItem
                      key={comment.id}
                      comment={comment}
                      replies={repliesByParent.get(comment.id)}
                      reportId={id}
                      onChanged={refresh}
                    />
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
      <footer className="mt-10 border-t border-line pt-4">
        <LegalLinks />
      </footer>
    </main>
  );
}
