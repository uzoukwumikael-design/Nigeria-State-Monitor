import { describe, expect, it } from "vitest";
import { legalConfig, legalGaps } from "@/lib/legal/config";
import { evaluateCommunityLaunch } from "@/lib/setup/community-launch";

const COMPLETE = {
  NEXT_PUBLIC_OPERATOR_NAME: "Example Media Ltd",
  NEXT_PUBLIC_OPERATOR_ADDRESS: "1 Example Road, Lagos",
  NEXT_PUBLIC_CONTACT_EMAIL: "help@example.com",
  NEXT_PUBLIC_LEGAL_REVIEWED: "yes",
};

describe("legalConfig", () => {
  it("has safe defaults and reports exactly what is missing", () => {
    const config = legalConfig({});
    expect(config).toMatchObject({ operatorName: null, contactEmail: null, minAge: 16, takedownDays: 3, reviewed: false });
    expect(config.governingLaw).toContain("Nigeria");
    expect(legalGaps(config)).toHaveLength(4);
    expect(legalGaps(legalConfig(COMPLETE))).toEqual([]);
  });

  it("rejects a malformed email and clamps numbers", () => {
    expect(legalConfig({ NEXT_PUBLIC_CONTACT_EMAIL: "not-an-email" }).contactEmail).toBeNull();
    expect(legalConfig({ NEXT_PUBLIC_MIN_AGE: "3" }).minAge).toBe(13);
    expect(legalConfig({ NEXT_PUBLIC_MIN_AGE: "99" }).minAge).toBe(21);
    expect(legalConfig({ NEXT_PUBLIC_TAKEDOWN_DAYS: "0" }).takedownDays).toBe(1);
    expect(legalConfig({ NEXT_PUBLIC_MIN_AGE: "x" }).minAge).toBe(16);
  });

  it("only treats an explicit yes as reviewed", () => {
    expect(legalConfig({ NEXT_PUBLIC_LEGAL_REVIEWED: "YES" }).reviewed).toBe(true);
    for (const value of ["true", "1", "y", "no", ""]) expect(legalConfig({ NEXT_PUBLIC_LEGAL_REVIEWED: value }).reviewed).toBe(false);
  });
});

describe("evaluateCommunityLaunch", () => {
  const READY = {
    ...COMPLETE,
    UPSTASH_REDIS_REST_URL: "https://x.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "token",
    REVIEWER_CREDENTIALS: "duty.editor:aaaaaaaaaaaaaaaaaaaaaaaa,night-desk:bbbbbbbbbbbbbbbbbbbbbbbb",
    REVIEWER_SESSION_SECRET: "s".repeat(40),
    COMMUNITY_ALERT_WEBHOOK_URL: "https://hooks.example/alert",
    COMMUNITY_PHOTOS: "review",
  };
  const status = (env: Record<string, string | undefined>, id: string) => evaluateCommunityLaunch(env).checks.find((c) => c.id === id)?.status;

  it("is ready only when everything for a public launch is in place", () => {
    expect(evaluateCommunityLaunch(READY).readyForPublicLaunch).toBe(true);
  });

  it("flags everything on a bare deployment, naming the setting to change", () => {
    const result = evaluateCommunityLaunch({});
    expect(result.readyForPublicLaunch).toBe(false);
    for (const id of ["legal-details", "legal-review", "community-rate-limit", "reviewers", "alerts"]) expect(status({}, id)).toBe("warn");
    const details = result.checks.map((c) => c.detail).join(" ");
    for (const name of ["NEXT_PUBLIC_OPERATOR_NAME", "UPSTASH_REDIS_REST_URL", "REVIEWER_CREDENTIALS", "COMMUNITY_ALERT_WEBHOOK_URL"]) {
      expect(details).toContain(name);
    }
  });

  it("wants two reviewers and a long session secret", () => {
    expect(status({ ...READY, REVIEWER_CREDENTIALS: "duty.editor:aaaaaaaaaaaaaaaaaaaaaaaa" }, "reviewers")).toBe("warn");
    expect(status({ ...READY, REVIEWER_SESSION_SECRET: "short" }, "reviewers")).toBe("warn");
    expect(status({ ...READY, REVIEWER_CREDENTIALS: "garbage,no-colon" }, "reviewers")).toBe("warn");
  });

  it("warns about photos that appear without review, and about half-set push keys", () => {
    expect(status({ ...READY, COMMUNITY_PHOTOS: "on" }, "photos")).toBe("warn");
    expect(status({ ...READY, COMMUNITY_PHOTOS: "off" }, "photos")).toBe("ok");
    expect(status({ ...READY, COMMUNITY_PUSH_PUBLIC_KEY: "abc" }, "push")).toBe("warn");
    expect(status({ ...READY, COMMUNITY_PUSH_PUBLIC_KEY: "a", COMMUNITY_PUSH_PRIVATE_KEY: "b", COMMUNITY_PUSH_SUBJECT: "mailto:a@b.c" }, "push")).toBe("info");
  });

  it("reports paused posting and never leaks secret values", () => {
    expect(status({ ...READY, COMMUNITY_POSTING: "off" }, "posting")).toBe("warn");
    const text = JSON.stringify(evaluateCommunityLaunch(READY));
    for (const secret of ["aaaaaaaaaaaaaaaaaaaaaaaa", "s".repeat(40), "token", "hooks.example"]) expect(text).not.toContain(secret);
  });
});
