import type { MetadataRoute } from "next";
import { LEGAL_LAST_UPDATED } from "@/lib/legal/config";
import { siteUrl } from "@/lib/site-url";

// Read the site address when asked, not once at build time.
export const dynamic = "force-dynamic";

/**
 * The stable public pages. Individual community posts are left out on purpose: they are user content that
 * can be removed at any time, and each one asks search engines not to index it.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  if (!base) return [];
  const legalDate = new Date(LEGAL_LAST_UPDATED);
  const lastModified = Number.isNaN(legalDate.getTime()) ? undefined : legalDate;
  return [
    { url: `${base}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/community`, changeFrequency: "hourly", priority: 0.6 },
    { url: `${base}/community-rules`, changeFrequency: "yearly", priority: 0.3, lastModified },
    { url: `${base}/terms`, changeFrequency: "yearly", priority: 0.2, lastModified },
    { url: `${base}/privacy`, changeFrequency: "yearly", priority: 0.2, lastModified },
    { url: `${base}/report-a-problem`, changeFrequency: "yearly", priority: 0.2, lastModified },
  ];
}
