import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommunityProblems, postIdFromUrl } from "@/components/review/community-queue";

const ID = "0f0f0f0f-1111-4222-8333-444444444444";

afterEach(() => vi.unstubAllGlobals());

describe("postIdFromUrl", () => {
  it("finds a community post id in this site's links and paths only", () => {
    expect(postIdFromUrl(`https://nsm.example/community/${ID}`)).toBe(ID);
    expect(postIdFromUrl(`/community/${ID.toUpperCase()}?x=1`)).toBe(ID);
    expect(postIdFromUrl(`https://nsm.example/community/${ID}/extra`)).toBe(ID);
    expect(postIdFromUrl("https://nsm.example/community")).toBeNull();
    expect(postIdFromUrl("https://nsm.example/community/not-an-id")).toBeNull();
    expect(postIdFromUrl(null)).toBeNull();
  });
});

describe("CommunityProblems", () => {
  it("lets a reviewer remove the post a takedown request points at, then mark it handled", async () => {
    vi.stubGlobal("confirm", () => true);
    const calls: { url: string; body?: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (url === "/api/review/community/problems") {
          return Response.json({
            data: {
              items: [
                { id: "p1", kind: "illegal_content", message: "This post shows a private photo.", postUrl: `https://nsm.example/community/${ID}`, contact: "help@example.com", status: "open", createdAt: new Date().toISOString() },
                { id: "p2", kind: "bug", message: "The map button does nothing.", postUrl: null, contact: null, status: "open", createdAt: new Date().toISOString() },
              ],
            },
            meta: {},
            requestId: "r",
          });
        }
        return Response.json({ data: { status: "removed", handled: true }, meta: {}, requestId: "r" });
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <CommunityProblems />
      </QueryClientProvider>,
    );
    const takedown = await screen.findByTestId("review-problem-p1");
    expect(takedown).toHaveTextContent("Illegal or dangerous content");
    expect(takedown).toHaveTextContent("help@example.com");
    // Only the report that points at a post offers to remove it.
    expect(screen.getByTestId("review-problem-p2")).not.toHaveTextContent("Remove that post");
    await userEvent.click(screen.getByRole("button", { name: "Remove that post" }));
    await waitFor(() => expect(calls.some((call) => call.url === "/api/review/community/decision")).toBe(true));
    const decision = calls.find((call) => call.url === "/api/review/community/decision")!.body;
    expect(decision).toMatchObject({ targetType: "report", id: ID, action: "remove" });
    expect(await screen.findByRole("button", { name: "Post removed" })).toBeDisabled();
  });
});
