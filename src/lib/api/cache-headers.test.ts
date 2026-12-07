import { describe, expect, it } from "vitest";
import { CACHE } from "@/lib/api/response";

describe("public data cache headers", () => {
  it("let the host's shared cache answer repeat requests, so most visitors never reach the database", () => {
    for (const value of [CACHE.events, CACHE.states]) {
      expect(value).toMatch(/^public,/);
      expect(value).toMatch(/s-maxage=\d+/);
      expect(value).toMatch(/stale-while-revalidate=\d+/);
    }
  });

  it("keep the freshest data on the shortest sharing time", () => {
    const seconds = (header: string) => Number(/s-maxage=(\d+)/.exec(header)![1]);
    expect(seconds(CACHE.events)).toBeLessThanOrEqual(60);
    expect(seconds(CACHE.states)).toBeGreaterThan(seconds(CACHE.events));
  });
});
