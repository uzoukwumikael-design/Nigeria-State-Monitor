import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { VoteButtons } from "@/components/community/vote-buttons";
import { ReactionBar } from "@/components/community/reaction-bar";

function mockFetch(handler: (url: string, init?: RequestInit) => { status?: number; body: unknown }) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const { status = 200, body } = handler(String(input), init);
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe("VoteButtons", () => {
  it("upvotes optimistically, then shows the server's score", async () => {
    const fetchMock = mockFetch(() => ({ body: { data: { upvotes: 4, downvotes: 1, score: 3, myVote: 1 } } }));
    render(<VoteButtons target="report" id="r1" upvotes={3} downvotes={1} myVote={0} />);
    expect(screen.getByLabelText("Score 2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Upvote this report" }));
    await waitFor(() => expect(screen.getByLabelText("Score 3")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Upvote this report" })).toHaveAttribute("aria-pressed", "true");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("/api/community/reports/r1/vote");
    expect(JSON.parse(String(init?.body))).toEqual({ value: 1 });
  });

  it("clears the vote when the same arrow is pressed again", async () => {
    const fetchMock = mockFetch(() => ({ body: { data: { upvotes: 2, downvotes: 0, score: 2, myVote: 0 } } }));
    render(<VoteButtons target="comment" id="c1" upvotes={3} downvotes={0} myVote={1} />);
    await userEvent.click(screen.getByRole("button", { name: "Upvote this comment" }));
    await waitFor(() => expect(screen.getByLabelText("Score 2")).toBeInTheDocument());
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({ value: 0 });
    expect(String(fetchMock.mock.calls[0]![0])).toBe("/api/community/comments/c1/vote");
  });

  it("rolls back and reports the problem when the vote fails", async () => {
    mockFetch(() => ({ status: 429, body: { error: { code: "RATE_LIMITED", message: "Slow down" } } }));
    const onError = vi.fn();
    render(<VoteButtons target="report" id="r2" upvotes={0} downvotes={0} myVote={0} onError={onError} />);
    await userEvent.click(screen.getByRole("button", { name: "Downvote this report" }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("Slow down"));
    expect(screen.getByLabelText("Score 0")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Downvote this report" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("ReactionBar", () => {
  it("renders nothing without comments", () => {
    const { container } = render(<ReactionBar report={{ supportCount: 0, disputeCount: 0, infoCount: 0, commentCount: 0 }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("describes support and disagreement and says it is not verification", () => {
    render(<ReactionBar report={{ supportCount: 3, disputeCount: 1, infoCount: 2, commentCount: 6 }} />);
    expect(screen.getByRole("img", { name: /3 comments support this report and 1 disagree/ })).toBeInTheDocument();
    expect(screen.getByText(/not verification/)).toBeInTheDocument();
  });
});
