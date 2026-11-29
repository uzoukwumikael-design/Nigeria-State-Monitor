/**
 * Details the legal pages need that only you can supply. Set them in Vercel (Settings → Environment
 * Variables) and redeploy. Anything left out shows as a visible placeholder and is flagged by the go-live check.
 */
export interface LegalConfig {
  operatorName: string | null;
  operatorAddress: string | null;
  contactEmail: string | null;
  governingLaw: string;
  minAge: number;
  takedownDays: number;
  /** True only after a lawyer has reviewed the pages and you set NEXT_PUBLIC_LEGAL_REVIEWED=yes. */
  reviewed: boolean;
  lastUpdated: string;
}

/** Change this date whenever the wording of any legal page changes. */
export const LEGAL_LAST_UPDATED = "28 November 2026";

type Env = Record<string, string | undefined>;

function clean(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function bounded(value: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

export function legalConfig(env: Env = process.env): LegalConfig {
  const email = clean(env.NEXT_PUBLIC_CONTACT_EMAIL);
  return {
    operatorName: clean(env.NEXT_PUBLIC_OPERATOR_NAME),
    operatorAddress: clean(env.NEXT_PUBLIC_OPERATOR_ADDRESS),
    contactEmail: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null,
    governingLaw: clean(env.NEXT_PUBLIC_GOVERNING_LAW) ?? "the laws of the Federal Republic of Nigeria",
    minAge: bounded(env.NEXT_PUBLIC_MIN_AGE, 16, 13, 21),
    takedownDays: bounded(env.NEXT_PUBLIC_TAKEDOWN_DAYS, 3, 1, 30),
    reviewed: (env.NEXT_PUBLIC_LEGAL_REVIEWED ?? "").trim().toLowerCase() === "yes",
    lastUpdated: LEGAL_LAST_UPDATED,
  };
}

/** What is still missing before the legal pages are fit for public launch. */
export function legalGaps(config: LegalConfig): string[] {
  const gaps: string[] = [];
  if (!config.operatorName) gaps.push("NEXT_PUBLIC_OPERATOR_NAME (the person or company that runs the site)");
  if (!config.operatorAddress) gaps.push("NEXT_PUBLIC_OPERATOR_ADDRESS (a postal address)");
  if (!config.contactEmail) gaps.push("NEXT_PUBLIC_CONTACT_EMAIL (a monitored email address)");
  if (!config.reviewed) gaps.push("NEXT_PUBLIC_LEGAL_REVIEWED=yes (only after a lawyer has reviewed the pages)");
  return gaps;
}
