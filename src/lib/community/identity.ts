import { createHash, randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const VISITOR_COOKIE = "nsm_cid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export interface Visitor {
  /** The raw cookie value, or null when this browser has none yet. */
  cid: string | null;
  /** SHA-256 of the cookie value; the only form ever stored. */
  hash: string | null;
}

export function hashVisitor(cid: string): string {
  return createHash("sha256").update(`nsm-community:${cid.toLowerCase()}`, "utf8").digest("hex");
}

export function visitorFromRequest(request: NextRequest): Visitor {
  const value = request.cookies.get(VISITOR_COOKIE)?.value;
  if (!value || !UUID.test(value)) return { cid: null, hash: null };
  return { cid: value.toLowerCase(), hash: hashVisitor(value) };
}

/** For writes: reuse the browser's identity or mint one. */
export function visitorForWrite(request: NextRequest): { cid: string; hash: string; isNew: boolean } {
  const existing = visitorFromRequest(request);
  if (existing.cid && existing.hash) return { cid: existing.cid, hash: existing.hash, isNew: false };
  const cid = randomUUID();
  return { cid, hash: hashVisitor(cid), isNew: true };
}

export function setVisitorCookie(response: NextResponse, cid: string): void {
  response.cookies.set({
    name: VISITOR_COOKIE,
    value: cid,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
  });
}

export const SESSION_COOKIE = "nsm_sid";
export const SESSION_DAYS = 30;

export function sessionTokenFromRequest(request: NextRequest): string | null {
  const value = request.cookies.get(SESSION_COOKIE)?.value;
  return value && /^[A-Za-z0-9_-]{40,60}$/.test(value) ? value : null;
}

export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
