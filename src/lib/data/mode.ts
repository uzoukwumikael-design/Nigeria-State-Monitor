import type { DataMode } from "@/lib/data/types";

/**
 * "production" (ignoring capital letters and stray spaces, which are easy to type into a settings page) is
 * the live site. Anything else is demo mode, which serves the fictional demo data. The go-live check uses
 * this same rule, so a setting that passes the check is the setting the site actually runs with.
 */
export function parseDataMode(value: string | undefined): DataMode {
  return value?.trim().toLowerCase() === "production" ? "production" : "demo";
}

export const DATA_MODE: DataMode = parseDataMode(process.env.NSM_MODE);
