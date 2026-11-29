import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { siteUrl } from "@/lib/site-url";

afterEach(() => vi.unstubAllEnvs());

describe("site address", () => {
  it("accepts http(s) addresses and drops paths and bad values", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "https://nsm.example/some/path/" })).toBe("https://nsm.example");
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "ftp://nsm.example" })).toBeNull();
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "nonsense" })).toBeNull();
    expect(siteUrl({})).toBeNull();
  });
});

describe("robots and sitemap", () => {
  it("keeps the reviewer console and the API out of search engines", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://nsm.example");
    const result = robots();
    expect(result.sitemap).toBe("https://nsm.example/sitemap.xml");
    const rule = Array.isArray(result.rules) ? result.rules[0]! : result.rules;
    expect(rule.disallow).toEqual(expect.arrayContaining(["/review", "/api/"]));
  });

  it("lists the stable public pages, and no individual community posts", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://nsm.example");
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toEqual(
      expect.arrayContaining(["https://nsm.example/", "https://nsm.example/community", "https://nsm.example/terms", "https://nsm.example/privacy", "https://nsm.example/community-rules"]),
    );
    expect(urls.some((url) => /\/community\/[0-9a-f-]{8,}/.test(url))).toBe(false);
  });

  it("returns an empty sitemap rather than a wrong one when the address is not set", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(sitemap()).toEqual([]);
    expect(robots().sitemap).toBeUndefined();
  });
});
