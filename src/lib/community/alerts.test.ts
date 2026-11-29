import { describe, expect, it, vi } from "vitest";
import { alertWebhookUrl, sendAutoHideAlert } from "@/lib/community/alerts";

describe("auto-hide alert", () => {
  it("only accepts a clean https webhook address", () => {
    expect(alertWebhookUrl({})).toBeNull();
    expect(alertWebhookUrl({ COMMUNITY_ALERT_WEBHOOK_URL: "http://hooks.example/x" })).toBeNull();
    expect(alertWebhookUrl({ COMMUNITY_ALERT_WEBHOOK_URL: "https://user:pw@hooks.example/x" })).toBeNull();
    expect(alertWebhookUrl({ COMMUNITY_ALERT_WEBHOOK_URL: "not a url" })).toBeNull();
    expect(alertWebhookUrl({ COMMUNITY_ALERT_WEBHOOK_URL: "https://hooks.example/x" })?.hostname).toBe("hooks.example");
  });

  it("does nothing without a webhook", async () => {
    const fetchImpl = vi.fn();
    expect(await sendAutoHideAlert({ target: "report", excerpt: "x", reviewUrl: "https://nsm.example/review" }, { env: {}, fetchImpl })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("posts a message with the excerpt and review link and no author data", async () => {
    const fetchImpl = vi.fn(async () => new Response("ok", { status: 200 }));
    const sent = await sendAutoHideAlert(
      { target: "comment", excerpt: "A  long\n comment", reviewUrl: "https://nsm.example/review" },
      { env: { COMMUNITY_ALERT_WEBHOOK_URL: "https://hooks.example/x" }, fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(sent).toBe(true);
    const init = (fetchImpl.mock.calls[0] as unknown as [URL, RequestInit])[1];
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    const body = JSON.parse(String(init.body)) as { text: string; content: string };
    expect(body.text).toContain("comment was hidden automatically");
    expect(body.text).toContain("A long comment");
    expect(body.text).toContain("https://nsm.example/review");
    expect(body.content).toBe(body.text);
  });

  it("swallows failures", async () => {
    const env = { COMMUNITY_ALERT_WEBHOOK_URL: "https://hooks.example/x" };
    const rejected = vi.fn(async () => new Response("no", { status: 500 }));
    expect(await sendAutoHideAlert({ target: "report", excerpt: null, reviewUrl: "https://n/review" }, { env, fetchImpl: rejected as unknown as typeof fetch })).toBe(false);
    const thrown = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await sendAutoHideAlert({ target: "report", excerpt: null, reviewUrl: "https://n/review" }, { env, fetchImpl: thrown as unknown as typeof fetch })).toBe(false);
  });
});
