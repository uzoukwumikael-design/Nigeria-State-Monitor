import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site-url";

// Read the site address when asked, not once at build time.
export const dynamic = "force-dynamic";

/** Public pages may be indexed. The reviewer console, the API and the offline file are not. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/review", "/api/", "/offline.html"] }],
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
