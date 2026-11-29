import { alertWebhookUrl } from "@/lib/community/alerts";
import { photosMode } from "@/lib/community/rules";
import { legalConfig, legalGaps } from "@/lib/legal/config";
import type { CheckStatus, GoLiveCheck } from "@/lib/setup/golive";

type Env = Record<string, string | undefined>;

const has = (value: string | undefined): value is string => Boolean(value && value.trim());

/** How many people can sign in to /review. A blank or malformed list counts as none. */
function reviewerCount(raw: string | undefined): number {
  if (!has(raw)) return 0;
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.includes(":") && entry.indexOf(":") > 0 && entry.length > entry.indexOf(":") + 1).length;
}

/**
 * What still needs doing before the community forum is fit for a public launch. These are warnings, not
 * blockers: the news side of the site does not depend on any of them.
 */
export function evaluateCommunityLaunch(env: Env): { checks: GoLiveCheck[]; readyForPublicLaunch: boolean } {
  const checks: GoLiveCheck[] = [];
  const add = (id: string, status: CheckStatus, label: string, detail: string) => checks.push({ id, status, label, detail });

  const legal = legalConfig(env);
  const gaps = legalGaps(legal);
  const details = gaps.filter((gap) => !gap.startsWith("NEXT_PUBLIC_LEGAL_REVIEWED"));
  if (details.length === 0) add("legal-details", "ok", "Legal details", "Operator name, address and contact email are set.");
  else add("legal-details", "warn", "Legal details", `Set in Vercel: ${details.join("; ")}.`);

  if (legal.reviewed) add("legal-review", "ok", "Legal review", "Marked as reviewed by a lawyer.");
  else add("legal-review", "warn", "Legal review", "Terms, privacy and community rules are still drafts. Have a lawyer review them, then set NEXT_PUBLIC_LEGAL_REVIEWED=yes.");

  if (has(env.UPSTASH_REDIS_REST_URL) && has(env.UPSTASH_REDIS_REST_TOKEN)) {
    add("community-rate-limit", "ok", "Abuse limits", "Shared limiter (Upstash), so limits hold across servers.");
  } else {
    add("community-rate-limit", "warn", "Abuse limits", "Per-server limits only. Before a public launch add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN so spam limits work across all servers.");
  }

  let reviewers = 0;
  try {
    reviewers = reviewerCount(env.REVIEWER_CREDENTIALS);
  } catch {
    reviewers = 0;
  }
  const secretOk = (env.REVIEWER_SESSION_SECRET?.trim().length ?? 0) >= 32;
  if (reviewers === 0) add("reviewers", "warn", "Moderators", "Nobody can sign in to /review. Set REVIEWER_CREDENTIALS (id:secret) so flagged posts, held posts and problem reports can be handled.");
  else if (!secretOk) add("reviewers", "warn", "Moderators", "Set REVIEWER_SESSION_SECRET to at least 32 random characters so reviewers can sign in.");
  else if (reviewers < 2) add("reviewers", "warn", "Moderators", "Only one reviewer is set up. Add a second so someone can cover illness and holidays.");
  else add("reviewers", "ok", "Moderators", `${reviewers} reviewers can sign in to /review.`);

  if (alertWebhookUrl(env)) add("alerts", "ok", "Reviewer alerts", "A webhook is set, so reviewers are told when something needs a decision.");
  else add("alerts", "warn", "Reviewer alerts", "Set COMMUNITY_ALERT_WEBHOOK_URL (a Discord or Slack webhook) so reviewers hear about hidden posts, photos and problem reports without having to check.");

  const photos = photosMode(env);
  if (photos === "on") add("photos", "warn", "Photos", "Photos appear without review and nothing scans their content. Use COMMUNITY_PHOTOS=review, or off.");
  else if (photos === "review") add("photos", "ok", "Photos", "On, with reviewer approval before anyone else sees a photo.");
  else add("photos", "ok", "Photos", "Off (safest to start with).");

  const pushKeys = [env.COMMUNITY_PUSH_PUBLIC_KEY, env.COMMUNITY_PUSH_PRIVATE_KEY, env.COMMUNITY_PUSH_SUBJECT].filter(has).length;
  if (pushKeys === 0) add("push", "info", "Phone notifications", "Off. Reply notices still show inside the site.");
  else if (pushKeys === 3) add("push", "info", "Phone notifications", "Keys are set. Test it on a real phone after deploying: it could not be tested in development.");
  else add("push", "warn", "Phone notifications", "Only some of the three push settings are set, so notifications stay off. Set all of COMMUNITY_PUSH_PUBLIC_KEY, COMMUNITY_PUSH_PRIVATE_KEY and COMMUNITY_PUSH_SUBJECT, or none.");

  if ((env.COMMUNITY_POSTING ?? "on").trim().toLowerCase() === "off") {
    add("posting", "warn", "New posts", "COMMUNITY_POSTING=off: new posts and comments are paused.");
  }

  return { checks, readyForPublicLaunch: checks.every((check) => check.status !== "warn" && check.status !== "fail") };
}
