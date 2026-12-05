"use client";

import { useEffect, useState } from "react";
import { ArrowBigDown, ArrowBigUp } from "lucide-react";
import { castVote, CommunityApiError } from "@/lib/community/client";
import type { VoteValue } from "@/lib/community/types";
import { cn } from "@/lib/utils";

export function VoteButtons({
  target,
  id,
  upvotes,
  downvotes,
  myVote,
  orientation = "vertical",
  onError,
}: {
  target: "report" | "comment";
  id: string;
  upvotes: number;
  downvotes: number;
  myVote: VoteValue;
  orientation?: "vertical" | "horizontal";
  onError?: (message: string) => void;
}) {
  const [state, setState] = useState({ upvotes, downvotes, myVote });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setState({ upvotes, downvotes, myVote });
  }, [upvotes, downvotes, myVote]);

  async function vote(next: 1 | -1) {
    if (busy) return;
    const value: VoteValue = state.myVote === next ? 0 : next;
    const previous = state;
    // Optimistic update; the server's answer replaces it, and a failure restores it.
    setState({
      upvotes: previous.upvotes - (previous.myVote === 1 ? 1 : 0) + (value === 1 ? 1 : 0),
      downvotes: previous.downvotes - (previous.myVote === -1 ? 1 : 0) + (value === -1 ? 1 : 0),
      myVote: value,
    });
    setBusy(true);
    try {
      const result = await castVote(target, id, value);
      setState({ upvotes: result.upvotes, downvotes: result.downvotes, myVote: result.myVote });
    } catch (error) {
      setState(previous);
      onError?.(error instanceof CommunityApiError ? error.message : "Your vote could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  const score = state.upvotes - state.downvotes;
  const noun = target === "report" ? "report" : "comment";
  return (
    <div
      className={cn(
        "flex items-center gap-0.5",
        orientation === "vertical" ? "w-10 flex-col sm:w-9" : "flex-row",
      )}
      data-testid={`votes-${target}-${id}`}
    >
      <button
        type="button"
        onClick={() => void vote(1)}
        aria-pressed={state.myVote === 1}
        aria-label={`Upvote this ${noun}`}
        disabled={busy}
        className={cn(
          "grid size-9 place-items-center rounded border border-transparent text-muted transition-colors hover:bg-panel-2 hover:text-positive sm:size-7 focus-visible:outline-2 focus-visible:outline-info disabled:opacity-60",
          state.myVote === 1 && "border-positive/40 bg-positive/10 text-positive",
        )}
      >
        <ArrowBigUp className="size-4" aria-hidden />
      </button>
      <span
        className={cn(
          "min-w-6 text-center font-mono text-[12px] tabular-nums",
          score > 0 && "text-positive",
          score < 0 && "text-critical",
          score === 0 && "text-muted",
        )}
        aria-label={`Score ${score}`}
        title={`${state.upvotes} up, ${state.downvotes} down`}
      >
        {score}
      </span>
      <button
        type="button"
        onClick={() => void vote(-1)}
        aria-pressed={state.myVote === -1}
        aria-label={`Downvote this ${noun}`}
        disabled={busy}
        className={cn(
          "grid size-9 place-items-center rounded border border-transparent text-muted transition-colors hover:bg-panel-2 hover:text-critical sm:size-7 focus-visible:outline-2 focus-visible:outline-info disabled:opacity-60",
          state.myVote === -1 && "border-critical/40 bg-critical/10 text-critical",
        )}
      >
        <ArrowBigDown className="size-4" aria-hidden />
      </button>
    </div>
  );
}
