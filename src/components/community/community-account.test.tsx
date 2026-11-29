import { afterEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccountMenu } from "@/components/community/account-menu";
import { NoticeBell } from "@/components/community/notice-bell";
import type { CommunityNotice } from "@/lib/community/types";

type Route = (init?: RequestInit) => { status?: number; body: unknown };

function mockApi(routes: Record<string, Route>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      const route = routes[`${init?.method ?? "GET"} ${url}`];
      const { status = 200, body } = route ? route(init) : { status: 404, body: { error: { code: "NOT_FOUND", message: "no route" } } };
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

afterEach(() => vi.unstubAllGlobals());

describe("AccountMenu", () => {
  it("offers sign in when signed out and shows an honest error for a wrong password", async () => {
    let attempts = 0;
    mockApi({
      "GET /api/community/account": () => ({ body: { data: { account: null } } }),
      "POST /api/community/account/login": () => {
        attempts += 1;
        return { status: 401, body: { error: { code: "INVALID_LOGIN", message: "Wrong username or password." } } };
      },
    });
    wrap(<AccountMenu />);
    await userEvent.click(await screen.findByRole("button", { name: /sign in/i }));
    await userEvent.type(screen.getByLabelText("Username"), "ngozi_a");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-password");
    await userEvent.click(screen.getAllByRole("button", { name: /^sign in$/i }).at(-1)!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong username or password.");
    expect(attempts).toBe(1);
  });

  it("warns on sign-up that a lost password cannot be reset, then creates the account", async () => {
    const calls = mockApi({
      "GET /api/community/account": () => ({ body: { data: { account: null } } }),
      "POST /api/community/account/signup": () => ({ status: 201, body: { data: { account: { username: "ngozi_a" } } } }),
    });
    wrap(<AccountMenu />);
    await userEvent.click(await screen.findByRole("button", { name: /sign in/i }));
    await userEvent.click(screen.getByRole("tab", { name: /create account/i }));
    expect(screen.getByText(/cannot be reset/i)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Username"), "ngozi_a");
    await userEvent.type(screen.getByLabelText("Password"), "river-stone-lamp-42");
    // Cannot create an account until the terms and age are agreed to.
    const create = screen.getAllByRole("button", { name: /create account/i }).at(-1)!;
    expect(create).toBeDisabled();
    expect(screen.getByRole("link", { name: "Terms of use" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    await userEvent.click(screen.getByRole("checkbox", { name: /at least 16 years old/i }));
    expect(create).toBeEnabled();
    await userEvent.click(create);
    await waitFor(() => expect(calls.some((call) => call.url === "/api/community/account/signup")).toBe(true));
    const body = JSON.parse(String(calls.find((call) => call.url === "/api/community/account/signup")!.init!.body));
    expect(body).toEqual({ username: "ngozi_a", password: "river-stone-lamp-42" });
  });

  it("shows the signed-in name and signs out", async () => {
    const calls = mockApi({
      "GET /api/community/account": () => ({ body: { data: { account: { username: "ngozi_a" } } } }),
      "POST /api/community/account/logout": () => ({ body: { data: { signedOut: true } } }),
    });
    wrap(<AccountMenu />);
    expect(await screen.findByRole("button", { name: /account settings for ngozi_a/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(calls.some((call) => call.url === "/api/community/account/logout")).toBe(true));
  });

  it("renders nothing where the forum is unavailable", async () => {
    mockApi({ "GET /api/community/account": () => ({ status: 503, body: { error: { code: "COMMUNITY_UNAVAILABLE", message: "x" } } }) });
    const { container } = wrap(<AccountMenu />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});

describe("NoticeBell", () => {
  const notice = (over: Partial<CommunityNotice>): CommunityNotice => ({
    id: "n1",
    kind: "reply_to_comment",
    reportId: "r1",
    reportTitle: "Flooded road",
    actorName: "Emeka",
    stance: "dispute",
    targetType: "comment",
    linkable: true,
    read: false,
    createdAt: new Date().toISOString(),
    ...over,
  });

  it("explains moderation outcomes to authors, and only links to posts that are public", async () => {
    mockApi({
      "GET /api/community/config": () => ({
        body: { data: { available: true, posting: true, photos: false, photosReview: false, maxPhotos: 3, push: { enabled: false, publicKey: null } } },
      }),
      "GET /api/community/notices": () => ({
        body: {
          data: {
            unread: 3,
            items: [
              notice({ id: "a" }),
              notice({ id: "b", kind: "post_held", actorName: "Automatic check", stance: null, targetType: "report", linkable: false }),
              notice({ id: "c", kind: "post_removed", actorName: "Reviewers", stance: null, targetType: "comment", linkable: true }),
            ],
          },
        },
      }),
    });
    wrap(<NoticeBell />);
    expect(await screen.findByTestId("notice-count")).toHaveTextContent("3");
    await userEvent.click(screen.getByRole("button", { name: /notices, 3 unread/i }));
    expect(await screen.findByText("Emeka replied to your comment (disagrees)")).toBeInTheDocument();
    expect(screen.getByText("Your report is being checked first and is not public yet")).toBeInTheDocument();
    expect(screen.getByText("A reviewer removed your comment")).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/community/r1", "/community/r1"]);
    // No notification button where push is not switched on.
    expect(screen.queryByRole("button", { name: /notify me on this device/i })).not.toBeInTheDocument();
  });

  it("hides itself where the forum is unavailable", async () => {
    mockApi({ "GET /api/community/notices": () => ({ status: 503, body: { error: { code: "COMMUNITY_UNAVAILABLE", message: "x" } } }) });
    const { container } = wrap(<NoticeBell />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
