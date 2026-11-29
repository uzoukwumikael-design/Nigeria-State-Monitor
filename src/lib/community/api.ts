import type { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { enforceRateLimit, jsonError, newRequestId, type RateLimitResult } from "@/lib/api/response";
import { flattenZodError, parseSearchParams } from "@/lib/validation/query";
import { isSameOrigin } from "@/lib/auth/reviewer";
import { CommunityStore } from "@/lib/data/postgres/community";
import { CommunityAccountStore } from "@/lib/data/postgres/community-accounts";
import { deliverPush } from "@/lib/community/push";
import { accountIdentityHash, hashSessionToken } from "@/lib/community/password";
import type { NoticeSink } from "@/lib/community/types";
import { requireReviewDatabase, reviewDatabaseAvailable } from "@/lib/data/postgres/review-database";
import { communityEnabled, postingEnabled } from "@/lib/community/rules";
import {
  sessionTokenFromRequest,
  setVisitorCookie,
  visitorForWrite,
  visitorFromRequest,
} from "@/lib/community/identity";

let overrideStore: CommunityStore | null = null;

/** Test seam: lets route tests inject a PGlite-backed store. */
export function setCommunityStoreForTests(store: CommunityStore | null): void {
  overrideStore = store;
}

function databaseAvailable(): boolean {
  return overrideStore !== null || reviewDatabaseAvailable();
}

/** The forum is usable: it has a database and has not been switched off with COMMUNITY_ENABLED=off. */
export function communityAvailable(): boolean {
  return communityEnabled() && databaseAvailable();
}

export function communityStore(): CommunityStore {
  return overrideStore ?? new CommunityStore(requireReviewDatabase());
}

export interface SignedInAccount {
  id: string;
  username: string;
}

export interface CommunityContext {
  requestId: string;
  rate: RateLimitResult;
  /** The signed-in account's id hash, else this browser's id hash, else null. */
  viewerHash: string | null;
  store: CommunityStore;
  accounts: CommunityAccountStore;
  account: SignedInAccount | null;
  /** Hands notices to the device-notification sender without making anyone wait for it. */
  notify: NoticeSink;
}

export interface CommunityWriteContext extends CommunityContext {
  /** hash: who actions count as. browserHash: this browser's own id hash (differs when signed in). */
  visitor: { cid: string; hash: string; isNew: boolean; browserHash: string };
}

type Guarded<T> = { ok: true; context: T } | { ok: false; response: NextResponse };

const HOUR = 60 * 60 * 1000;

export async function resolveAccount(request: NextRequest, accounts: CommunityAccountStore): Promise<SignedInAccount | null> {
  const token = sessionTokenFromRequest(request);
  if (!token) return null;
  try {
    const session = await accounts.getSession(hashSessionToken(token));
    return session ? { id: session.accountId, username: session.username } : null;
  } catch {
    return null;
  }
}

function makeNotify(store: CommunityStore): NoticeSink {
  return (deliveries) => {
    // Best effort and never awaited: a slow push service must not slow a comment down.
    void deliverPush(store, deliveries).catch(() => undefined);
  };
}

export async function guardRead(request: NextRequest, scope: string, limit = 120): Promise<Guarded<CommunityContext>> {
  const requestId = newRequestId();
  const rate = await enforceRateLimit(request, scope, limit);
  if (!rate.allowed) {
    return { ok: false, response: jsonError(429, "RATE_LIMITED", "Too many requests. Try again shortly.", { requestId, rate }) };
  }
  if (!communityAvailable()) {
    return {
      ok: false,
      response: jsonError(503, "COMMUNITY_UNAVAILABLE", "Community reports need a connected database.", { requestId, rate }),
    };
  }
  const store = communityStore();
  const accounts = new CommunityAccountStore(store.driver);
  const account = await resolveAccount(request, accounts);
  const viewerHash = account ? accountIdentityHash(account.id) : visitorFromRequest(request).hash;
  return { ok: true, context: { requestId, rate, viewerHash, store, accounts, account, notify: makeNotify(store) } };
}

export async function guardWrite(
  request: NextRequest,
  options: { scope: string; limit: number; windowMs?: number; needsPosting?: boolean; allowWhenDisabled?: boolean },
): Promise<Guarded<CommunityWriteContext>> {
  const requestId = newRequestId();
  const rate = await enforceRateLimit(request, options.scope, options.limit, options.windowMs ?? HOUR);
  if (!rate.allowed) {
    return {
      ok: false,
      response: jsonError(429, "RATE_LIMITED", "You are doing that too often. Please wait a little and try again.", { requestId, rate }),
    };
  }
  if (!isSameOrigin(request.url, request.headers.get("origin"), request.headers.get("host"))) {
    return {
      ok: false,
      response: jsonError(403, "INVALID_ORIGIN", "Requests must come from this site.", { requestId, rate }),
    };
  }
  if (!(options.allowWhenDisabled ? databaseAvailable() : communityAvailable())) {
    return {
      ok: false,
      response: jsonError(503, "COMMUNITY_UNAVAILABLE", "Community reports need a connected database.", { requestId, rate }),
    };
  }
  if (options.needsPosting && !postingEnabled()) {
    return {
      ok: false,
      response: jsonError(503, "POSTING_PAUSED", "New posts and comments are paused right now. You can still read and vote.", {
        requestId,
        rate,
      }),
    };
  }
  const store = communityStore();
  const accounts = new CommunityAccountStore(store.driver);
  const account = await resolveAccount(request, accounts);
  // A signed-in person acts as their account. Otherwise they act as this browser, minting an id if new.
  const browser = visitorForWrite(request);
  const visitor = account
    ? { cid: browser.cid, hash: accountIdentityHash(account.id), isNew: false, browserHash: browser.hash }
    : { ...browser, browserHash: browser.hash };
  return {
    ok: true,
    context: { requestId, rate, viewerHash: visitor.hash, store, accounts, account, notify: makeNotify(store), visitor },
  };
}

/** Attaches the visitor cookie to a response when this browser had none. */
export function withVisitorCookie(response: NextResponse, context: CommunityWriteContext): NextResponse {
  if (context.visitor.isNew) setVisitorCookie(response, context.visitor.cid);
  return response;
}

export async function readJson<T>(
  request: NextRequest,
  schema: z.ZodType<T>,
  context: { requestId: string; rate: RateLimitResult },
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, response: jsonError(400, "INVALID_JSON", "The request body must be valid JSON.", context) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message ?? "Please check what you entered.";
    return {
      ok: false,
      response: jsonError(400, "VALIDATION_ERROR", first, { ...context, details: flattenZodError(parsed.error) }),
    };
  }
  return { ok: true, data: parsed.data };
}

export { parseSearchParams };

export const COMMUNITY_META = {
  verified: false,
  note: "Community content is posted by users. It is not verified, not reviewed before posting, and not part of event statistics.",
};
