"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CommunityApiError,
  currentPushSubscription,
  disablePush,
  enablePush,
  fetchConfig,
  fetchNotices,
  markNoticesRead,
  pushSupported,
} from "@/lib/community/client";
import { COMMUNITY_STANCE_LABELS, type CommunityNotice } from "@/lib/community/types";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

function noticeText(notice: CommunityNotice): string {
  const stance = notice.stance ? ` (${COMMUNITY_STANCE_LABELS[notice.stance].toLowerCase()})` : "";
  const what = notice.targetType === "comment" ? "comment" : notice.targetType === "photo" ? "photo" : "report";
  switch (notice.kind) {
    case "reply_to_comment":
      return `${notice.actorName} replied to your comment${stance}`;
    case "comment_on_report":
      return `${notice.actorName} commented on your report${stance}`;
    case "post_held":
      return `Your ${what} is being checked first and is not public yet`;
    case "post_hidden":
      return `Your ${what} was hidden for review after people flagged it`;
    case "post_removed":
      return `A reviewer removed your ${what}`;
    case "post_restored":
      return `A reviewer approved your ${what}. It is public now`;
    case "photo_rejected":
      return "A reviewer did not approve your photo";
  }
}

function PushToggle() {
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const config = useQuery({ queryKey: ["community-config"], queryFn: fetchConfig, staleTime: 5 * 60_000, retry: false });
  const subscription = useQuery({
    queryKey: ["community-push-subscription"],
    queryFn: async () => (await currentPushSubscription()) !== null,
    enabled: config.data?.push.enabled === true && pushSupported(),
    staleTime: 30_000,
    retry: false,
  });
  const toggle = useMutation({
    mutationFn: async () => {
      if (subscription.data) await disablePush();
      else await enablePush(config.data?.push.publicKey ?? "");
    },
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["community-push-subscription"] });
    },
    onError: (err) => setError(err instanceof CommunityApiError ? err.message : "Could not change notifications."),
  });

  // Only offered where it can work: the site has push keys and this browser supports it.
  if (!config.data?.push.enabled || !pushSupported() || subscription.isPending) return null;
  const on = subscription.data === true;
  return (
    <div className="border-t border-line px-3 py-2">
      <Button type="button" variant="outline" size="sm" className="w-full" disabled={toggle.isPending} onClick={() => toggle.mutate()}>
        {on ? <BellOff aria-hidden /> : <BellRing aria-hidden />}
        {on ? "Turn off notifications on this device" : "Notify me on this device"}
      </Button>
      {error ? <p role="alert" className="mt-1 text-[10px] text-critical">{error}</p> : null}
    </div>
  );
}

/** Replies and comments aimed at this browser. There are no accounts, so this stays on this device. */
export function NoticeBell() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const notices = useQuery({
    queryKey: ["community-notices"],
    queryFn: fetchNotices,
    refetchInterval: 60_000,
    staleTime: 20_000,
    retry: false,
  });
  const markRead = useMutation({
    mutationFn: (ids?: string[]) => markNoticesRead(ids),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["community-notices"] }),
  });

  // Hidden entirely when the forum is not available, so no dead control is shown.
  if (notices.isError) return null;
  const unread = notices.data?.unread ?? 0;
  const items = notices.data?.items ?? [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={unread > 0 ? `Notices, ${unread} unread` : "Notices"}
          className="relative"
        >
          <Bell aria-hidden />
          <span className="hidden sm:inline">Replies</span>
          {unread > 0 ? (
            <span
              className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full bg-info px-1 font-mono text-[9px] font-semibold leading-4 text-canvas"
              data-testid="notice-count"
            >
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-line px-3 py-2">
          <p className="font-mono text-[9px] uppercase tracking-[0.08em] text-faint">Replies to you</p>
          {unread > 0 ? (
            <button type="button" className="text-[10px] text-info hover:underline" onClick={() => markRead.mutate(undefined)}>
              Mark all read
            </button>
          ) : null}
        </div>
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-[11px] text-faint">
            Nothing yet. When someone comments on your report or replies to your comment, it shows up here.
          </p>
        ) : (
          <ul className="max-h-80 overflow-y-auto" aria-label="Notices">
            {items.map((notice) => (
              <li key={notice.id}>
                {notice.linkable ? (
                  <Link
                    href={`/community/${notice.reportId}`}
                    onClick={() => {
                      setOpen(false);
                      if (!notice.read) markRead.mutate([notice.id]);
                    }}
                    className={cn(
                      "block border-b border-line/60 px-3 py-2 hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-info",
                      !notice.read && "bg-info/5",
                    )}
                  >
                    <p className="text-[11px] text-ink">{noticeText(notice)}</p>
                    <p className="mt-0.5 line-clamp-1 text-[10.5px] text-muted">{notice.reportTitle}</p>
                    <p className="mt-0.5 font-mono text-[9px] text-faint">{relativeTime(notice.createdAt, new Date().toISOString())}</p>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (!notice.read) markRead.mutate([notice.id]);
                    }}
                    className={cn(
                      "block w-full border-b border-line/60 px-3 py-2 text-left hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-info",
                      !notice.read && "bg-info/5",
                    )}
                  >
                    <p className="text-[11px] text-ink">{noticeText(notice)}</p>
                    <p className="mt-0.5 line-clamp-1 text-[10.5px] text-muted">{notice.reportTitle}</p>
                    <p className="mt-0.5 font-mono text-[9px] text-faint">{relativeTime(notice.createdAt, new Date().toISOString())}</p>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <PushToggle />
        <p className="px-3 py-2 text-[9.5px] leading-relaxed text-faint">
          Without an account, notices stay with this browser and clearing browser data loses them. Sign in to keep them
          on every device.
        </p>
      </PopoverContent>
    </Popover>
  );
}
