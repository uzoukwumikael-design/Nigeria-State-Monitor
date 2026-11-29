"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CommunityApiError, flagItem } from "@/lib/community/client";
import { COMMUNITY_FLAG_LABELS, COMMUNITY_FLAG_REASONS, type CommunityFlagReason } from "@/lib/community/types";

export function FlagButton({ target, id }: { target: "report" | "comment"; id: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(reason: CommunityFlagReason) {
    setBusy(true);
    try {
      await flagItem(target, id, reason);
      setMessage("Thank you. Our reviewers will look at this.");
    } catch (error) {
      setMessage(error instanceof CommunityApiError ? error.message : "Could not send your report.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setMessage(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="xs" aria-label={`Report this ${target} to reviewers`}>
          <Flag aria-hidden /> Flag
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-2" align="end">
        {message ? (
          <p role="status" className="px-1 py-1 text-[11px] text-muted">{message}</p>
        ) : (
          <div className="space-y-1">
            <p className="px-1 font-mono text-[9px] uppercase tracking-[0.08em] text-faint">Why are you flagging this?</p>
            {COMMUNITY_FLAG_REASONS.map((reason) => (
              <button
                key={reason}
                type="button"
                disabled={busy}
                onClick={() => void send(reason)}
                className="block w-full rounded px-2 py-1.5 text-left text-[11px] text-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-info disabled:opacity-60"
              >
                {COMMUNITY_FLAG_LABELS[reason]}
              </button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
