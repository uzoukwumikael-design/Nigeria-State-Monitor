/**
 * Optional alert when a community post is hidden automatically.
 *
 * Set COMMUNITY_ALERT_WEBHOOK_URL to an https address (a Slack or Discord incoming webhook, or any
 * service that accepts a JSON POST). The message carries no author information. A failure here is
 * logged and never affects the person who flagged the post.
 */
export function alertWebhookUrl(env: Record<string, string | undefined> = process.env): URL | null {
  const raw = env.COMMUNITY_ALERT_WEBHOOK_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

export async function sendAutoHideAlert(
  input: { target: "report" | "comment" | "photo" | "problem"; excerpt: string | null; reviewUrl: string },
  options: { env?: Record<string, string | undefined>; fetchImpl?: typeof fetch } = {},
): Promise<boolean> {
  const url = alertWebhookUrl(options.env);
  if (!url) return false;
  const excerpt = (input.excerpt ?? "").replace(/\s+/g, " ").slice(0, 120);
  const what =
    input.target === "photo"
      ? "a photo is waiting for approval"
      : input.target === "problem"
        ? "a problem report needs attention"
        : `a ${input.target} was hidden automatically and needs a decision`;
  const text =
    `NSM community: ${what}.` +
    (excerpt ? ` “${excerpt}”` : "") +
    ` Review: ${input.reviewUrl}`;
  try {
    const response = await (options.fetchImpl ?? fetch)(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // Slack reads "text"; Discord reads "content".
      body: JSON.stringify({ text, content: text }),
      redirect: "error",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      console.error("community_alert_rejected", response.status);
      return false;
    }
    return true;
  } catch (error) {
    console.error("community_alert_failed", error instanceof Error ? error.message : "unknown");
    return false;
  }
}
