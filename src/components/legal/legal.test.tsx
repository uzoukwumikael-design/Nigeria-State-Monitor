import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LegalMenu } from "@/components/legal/legal-menu";
import { ProblemForm } from "@/components/legal/problem-form";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(status: number, body: unknown) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")) });
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

describe("LegalMenu", () => {
  it("opens a menu with every legal and safety page", async () => {
    render(<LegalMenu />);
    await userEvent.click(screen.getByRole("button", { name: /terms, privacy, community rules and report a problem/i }));
    const links = screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")]);
    expect(links).toEqual([
      ["Terms of use", "/terms"],
      ["Privacy", "/privacy"],
      ["Community rules", "/community-rules"],
      ["Report a problem", "/report-a-problem"],
    ]);
  });
});

describe("ProblemForm", () => {
  it("will not send a report that is too short, then sends it and confirms", async () => {
    const calls = stubFetch(201, { data: { received: true } });
    render(<ProblemForm initialPostUrl="https://nsm.example/community/abc" initialKind="about_me" contactEmail="help@example.com" />);
    const send = screen.getByRole("button", { name: /send report/i });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/tell us what is wrong/i), "A post about me says something false.");
    await userEvent.type(screen.getByLabelText(/your email or phone number/i), "me@example.com");
    expect(send).toBeEnabled();
    await userEvent.click(send);
    expect(await screen.findByRole("status")).toHaveTextContent(/we have your report/i);
    expect(calls[0]?.url).toBe("/api/community/problems");
    expect(calls[0]?.body).toMatchObject({
      kind: "about_me",
      postUrl: "https://nsm.example/community/abc",
      contact: "me@example.com",
      message: "A post about me says something false.",
    });
  });

  it("shows the server's reason when a report is refused", async () => {
    stubFetch(400, { error: { code: "VALIDATION_ERROR", message: "Paste the link of the post, starting with https://" } });
    render(<ProblemForm initialPostUrl="" initialKind="bug" contactEmail={null} />);
    await userEvent.type(screen.getByLabelText(/tell us what is wrong/i), "The page layout is broken on my phone.");
    await userEvent.click(screen.getByRole("button", { name: /send report/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Paste the link of the post");
  });

  it("points to the email address when the form is unavailable", async () => {
    stubFetch(503, { error: { code: "COMMUNITY_UNAVAILABLE", message: "needs a database" } });
    render(<ProblemForm initialPostUrl="" initialKind="bug" contactEmail="help@example.com" />);
    await userEvent.type(screen.getByLabelText(/tell us what is wrong/i), "The page layout is broken on my phone.");
    await userEvent.click(screen.getByRole("button", { name: /send report/i }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("email help@example.com"));
  });
});
