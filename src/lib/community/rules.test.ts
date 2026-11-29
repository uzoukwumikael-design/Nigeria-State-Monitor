import { describe, expect, it } from "vitest";
import {
  autoHideThreshold,
  containsPersonalContact,
  createCommentSchema,
  communityEnabled,
  createReportSchema,
  flaggerMinAgeMinutes,
  photosEnabled,
  postingEnabled,
  reportListQuerySchema,
} from "@/lib/community/rules";

const valid = {
  title: "Flooded road near the market",
  body: "The main road beside the market has been under water since the morning rain.",
  category: "infrastructure",
  stateId: "ng-ri",
};

describe("personal contact detection", () => {
  it.each([
    "call me on 08031234567",
    "reach +234 803 123 4567 now",
    "whatsapp 0803-123-4567",
    "mail me at someone@example.com",
    "+44 7700 900123 is the number",
  ])("flags %s", (text) => expect(containsPersonalContact(text)).toBe(true));

  it.each(["Three people were hurt at 10 am on 12 November", "The fare rose from 500 to 1500 naira", "Road 4 and block 21 flooded"])(
    "allows %s",
    (text) => expect(containsPersonalContact(text)).toBe(false),
  );
});

describe("createReportSchema", () => {
  it("accepts a valid report, normalising the state and canonical LGA input", () => {
    const parsed = createReportSchema.parse({ ...valid, lga: "Port Harcourt" });
    expect(parsed.stateId).toBe("NG-RI");
  });

  it("rejects an LGA from a different state", () => {
    const result = createReportSchema.safeParse({ ...valid, lga: "Ikeja" });
    expect(result.success).toBe(false);
  });

  it("rejects unknown states, short text, contact details and too many links", () => {
    expect(createReportSchema.safeParse({ ...valid, stateId: "NG-ZZ" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, title: "Flo" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, body: "Too short" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, body: `${valid.body} Call 08031234567` }).success).toBe(false);
    expect(
      createReportSchema.safeParse({ ...valid, body: `${valid.body} http://a.example http://b.example http://c.example` }).success,
    ).toBe(false);
  });

  it("only allows https evidence links without credentials", () => {
    expect(createReportSchema.safeParse({ ...valid, evidenceUrl: "https://example.com/story" }).success).toBe(true);
    expect(createReportSchema.safeParse({ ...valid, evidenceUrl: "http://example.com/story" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, evidenceUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, evidenceUrl: "https://user:pw@example.com" }).success).toBe(false);
  });

  it("rejects times in the future or older than 90 days", () => {
    expect(createReportSchema.safeParse({ ...valid, occurredAt: new Date(Date.now() + 3_600_000).toISOString() }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, occurredAt: new Date(Date.now() - 100 * 86_400_000).toISOString() }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, occurredAt: new Date(Date.now() - 3_600_000).toISOString() }).success).toBe(true);
  });

  it("rejects a filled honeypot and contact details in the display name", () => {
    expect(createReportSchema.safeParse({ ...valid, website: "spam.example" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, authorName: "call 08031234567" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, authorName: "Ada" }).success).toBe(true);
  });

  it("counts characters like the database does, so emoji cannot slip past the minimum", () => {
    expect(createReportSchema.safeParse({ ...valid, title: "😀😀😀" }).success).toBe(false);
    expect(createReportSchema.safeParse({ ...valid, title: "😀😀😀😀😀" }).success).toBe(true);
    expect(createReportSchema.safeParse({ ...valid, authorName: "😀".repeat(30) }).success).toBe(true);
    expect(createReportSchema.safeParse({ ...valid, authorName: "😀".repeat(31) }).success).toBe(false);
  });

  it("strips control characters and collapses spacing", () => {
    const parsed = createReportSchema.parse({ ...valid, title: "  Flooded\u0007   road   here  " });
    expect(parsed.title).toBe("Flooded road here");
  });
});

describe("other schemas and settings", () => {
  it("validates comments and stances", () => {
    expect(createCommentSchema.safeParse({ body: "I agree with this", stance: "support" }).success).toBe(true);
    expect(createCommentSchema.safeParse({ body: "x", stance: "support" }).success).toBe(false);
    expect(createCommentSchema.safeParse({ body: "I agree", stance: "maybe" }).success).toBe(false);
  });

  it("caps and defaults list queries", () => {
    expect(reportListQuerySchema.parse({}).limit).toBe(20);
    expect(reportListQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
    expect(reportListQuerySchema.safeParse({ sort: "random" }).success).toBe(false);
  });

  it("reads the whole-forum switch", () => {
    expect(communityEnabled({})).toBe(true);
    expect(communityEnabled({ COMMUNITY_ENABLED: "OFF" })).toBe(false);
    expect(communityEnabled({ COMMUNITY_ENABLED: "on" })).toBe(true);
  });

  it("reads the flagger age rule and photo switch safely", () => {
    expect(flaggerMinAgeMinutes({})).toBe(60);
    expect(flaggerMinAgeMinutes({ COMMUNITY_FLAGGER_MIN_AGE_MINUTES: "0" })).toBe(0);
    expect(flaggerMinAgeMinutes({ COMMUNITY_FLAGGER_MIN_AGE_MINUTES: "-5" })).toBe(0);
    expect(flaggerMinAgeMinutes({ COMMUNITY_FLAGGER_MIN_AGE_MINUTES: "x" })).toBe(60);
    expect(photosEnabled({})).toBe(false);
    expect(photosEnabled({ COMMUNITY_PHOTOS: "ON" })).toBe(true);
  });

  it("reads the auto-hide threshold and posting switch safely", () => {
    expect(autoHideThreshold({})).toBe(5);
    expect(autoHideThreshold({ COMMUNITY_AUTOHIDE_FLAGS: "1" })).toBe(2);
    expect(autoHideThreshold({ COMMUNITY_AUTOHIDE_FLAGS: "999" })).toBe(50);
    expect(autoHideThreshold({ COMMUNITY_AUTOHIDE_FLAGS: "abc" })).toBe(5);
    expect(postingEnabled({})).toBe(true);
    expect(postingEnabled({ COMMUNITY_POSTING: "OFF" })).toBe(false);
  });
});
