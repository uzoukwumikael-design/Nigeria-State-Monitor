"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowLeft, Loader2, MessagesSquare, Plus, RefreshCw, Search, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Skeleton } from "@/components/ui/primitives";
import { AccountMenu } from "@/components/community/account-menu";
import { NoticeBell } from "@/components/community/notice-bell";
import { LegalLinks } from "@/components/legal/legal-links";
import { ReportCard } from "@/components/community/report-card";
import { ReportFormDialog } from "@/components/community/report-form";
import { CommunityApiError, fetchReports, type ReportFilters } from "@/lib/community/client";
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_CATEGORY_LABELS,
  COMMUNITY_SORTS,
  type CommunitySort,
} from "@/lib/community/types";
import { STATE_BY_ID, STATES } from "@/lib/geo/states";

const SORT_LABELS: Record<CommunitySort, string> = { new: "Newest", top: "Top rated", discussed: "Most discussed" };
const PAGE_SIZE = 20;

export function CommunityNotice() {
  return (
    <p role="note" className="rounded-md border border-warning/35 bg-warning/10 px-3 py-2 text-[11px] leading-relaxed text-warning">
      Community reports are written by users. They are <strong>not verified</strong> and are not checked before they
      appear. Votes and comments show what other people think; they do not prove a report is true. These reports are
      kept apart from the verified event data on the dashboard and are never counted in its statistics.
    </p>
  );
}

function readFilters(params: URLSearchParams): ReportFilters {
  const sort = params.get("sort");
  const state = params.get("state") ?? "";
  const category = params.get("category") ?? "";
  return {
    state: STATE_BY_ID.has(state) ? state : "",
    category: (COMMUNITY_CATEGORIES as readonly string[]).includes(category) ? category : "",
    sort: (COMMUNITY_SORTS as readonly string[]).includes(sort ?? "") ? (sort as CommunitySort) : "new",
    lga: params.get("lga") ?? "",
    q: params.get("q") ?? "",
  };
}

export function CommunityPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = readFilters(new URLSearchParams(searchParams.toString()));
  const [search, setSearch] = useState(filters.q);
  const [formOpen, setFormOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function update(patch: Partial<ReportFilters>) {
    const next = { ...filters, ...patch };
    // A local government only makes sense inside its state.
    if (!next.state || (patch.state !== undefined && patch.state !== filters.state && patch.lga === undefined)) next.lga = "";
    const params = new URLSearchParams();
    if (next.state) params.set("state", next.state);
    if (next.lga) params.set("lga", next.lga);
    if (next.category) params.set("category", next.category);
    if (next.sort !== "new") params.set("sort", next.sort);
    if (next.q.trim()) params.set("q", next.q.trim());
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  // Search as you type, but wait for a pause so each keystroke is not a request.
  useEffect(() => {
    if (search.trim() === filters.q.trim()) return;
    const timer = window.setTimeout(() => update({ q: search }), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const query = useInfiniteQuery({
    queryKey: ["community-reports", filters],
    queryFn: ({ pageParam, signal }) => fetchReports(filters, pageParam, PAGE_SIZE, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
      return loaded < last.total && last.items.length > 0 ? loaded : undefined;
    },
    staleTime: 15_000,
    retry: (count, error) => !(error instanceof CommunityApiError && error.status < 500) && count < 1,
  });

  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const unavailable = query.error instanceof CommunityApiError && query.error.code === "COMMUNITY_UNAVAILABLE";

  return (
    <main className="mx-auto min-h-dvh max-w-3xl px-3 py-4 sm:px-6 sm:py-6">
      <header className="space-y-3 border-b border-line pb-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-faint hover:text-muted"
        >
          <ArrowLeft className="size-3" aria-hidden /> National dashboard
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-[18px] font-semibold text-ink">
              <MessagesSquare className="size-5 text-info" aria-hidden /> Community reports
            </h1>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-muted">
              What people across Nigeria are seeing and saying, by state and local government. Add your own report, vote
              on others, and say whether you support or disagree.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AccountMenu />
            <NoticeBell />
            <Button variant="primary" className="h-10 sm:h-8" onClick={() => setFormOpen(true)} disabled={unavailable}>
              <Plus aria-hidden /> New report
            </Button>
          </div>
        </div>
        <CommunityNotice />
      </header>

      <section aria-label="Filters" className="mt-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-40 flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search reports"
            aria-label="Search community reports"
            className="h-10 pl-7 sm:h-8"
          />
        </div>
        <NativeSelect aria-label="Filter by state" className="h-10 sm:h-8" value={filters.state} onChange={(event) => update({ state: event.target.value })}>
          <option value="">All states</option>
          {STATES.map((state) => (
            <option key={state.id} value={state.id}>{state.name}</option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Filter by topic" className="h-10 sm:h-8" value={filters.category} onChange={(event) => update({ category: event.target.value })}>
          <option value="">All topics</option>
          {COMMUNITY_CATEGORIES.map((value) => (
            <option key={value} value={value}>{COMMUNITY_CATEGORY_LABELS[value]}</option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Sort reports" className="h-10 sm:h-8" value={filters.sort} onChange={(event) => update({ sort: event.target.value as CommunitySort })}>
          {COMMUNITY_SORTS.map((value) => (
            <option key={value} value={value}>{SORT_LABELS[value]}</option>
          ))}
        </NativeSelect>
      </section>

      {filters.lga && filters.state ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted">
          Local government:
          <button
            type="button"
            onClick={() => update({ lga: "" })}
            className="inline-flex items-center gap-1 rounded border border-info/40 bg-info/10 px-2 py-0.5 text-info hover:bg-info/20 focus-visible:outline-2 focus-visible:outline-info"
            aria-label={`Remove local government filter ${filters.lga}`}
          >
            {filters.lga} <X className="size-3" aria-hidden />
          </button>
        </p>
      ) : null}

      {toast ? (
        <p role="alert" className="mt-3 rounded border border-critical/40 bg-critical/10 px-3 py-2 text-[11px] text-critical">{toast}</p>
      ) : null}

      <section aria-label="Reports" className="mt-3 space-y-3" aria-busy={query.isPending}>
        {query.isPending ? (
          <div className="space-y-3">
            {[0, 1, 2].map((key) => <Skeleton key={key} className="h-32 w-full" />)}
          </div>
        ) : unavailable ? (
          <div role="status" className="rounded-md border border-line bg-panel-2 p-4 text-[12px] text-muted">
            <p className="font-medium text-ink">Community reports are not switched on yet.</p>
            <p className="mt-1">This site needs its database connected before people can post. The rest of the site works normally.</p>
          </div>
        ) : query.isError ? (
          <div role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-[11px] text-warning">
            <p className="flex items-center gap-1.5 font-medium"><TriangleAlert className="size-3.5" aria-hidden /> Reports could not be loaded</p>
            <p className="mt-1 text-muted">{query.error instanceof Error ? query.error.message : "Unknown error."}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => void query.refetch()}>
              <RefreshCw aria-hidden /> Try again
            </Button>
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-md border border-dashed border-line px-4 py-10 text-center">
            <p className="text-[13px] font-medium text-muted">No reports match yet</p>
            <p className="mt-1 text-[11px] text-faint">
              {filters.state || filters.category || filters.q || filters.lga ? "Try clearing a filter, or be the first to report." : "Be the first to report what is happening where you are."}
            </p>
            <Button variant="primary" size="sm" className="mt-3" onClick={() => setFormOpen(true)}>
              <Plus aria-hidden /> New report
            </Button>
          </div>
        ) : (
          <>
            <p className="font-mono text-[9px] uppercase tracking-[0.08em] text-faint" role="status">
              {total} {total === 1 ? "report" : "reports"}
              {filters.lga ? ` in ${filters.lga}, ` : filters.state ? " in " : ""}
              {filters.state ? STATE_BY_ID.get(filters.state)?.name : ""}
            </p>
            {items.map((report) => (
              <ReportCard key={report.id} report={report} onVoteError={setToast} />
            ))}
            {query.hasNextPage ? (
              <div className="flex justify-center pt-1">
                <Button variant="secondary" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                  {query.isFetchingNextPage ? <Loader2 className="animate-spin" aria-hidden /> : null}
                  Load more
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>

      <footer className="mt-10 border-t border-line pt-4">
        <LegalLinks />
      </footer>

      <ReportFormDialog open={formOpen} onOpenChange={setFormOpen} defaultStateId={filters.state || undefined} />
    </main>
  );
}
