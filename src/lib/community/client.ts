import { prepareImage } from "@/lib/community/image-prep";
import type {
  CommunityComment,
  CommunityFlagReason,
  CommunityAccountInfo,
  CommunityMapData,
  ProblemKind,
  CommunityNotice,
  CommunityPhoto,
  CommunityReport,
  CommunitySort,
  CommunityStance,
  VoteValue,
} from "@/lib/community/types";

export class CommunityApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details: Record<string, string[]> | null = null,
  ) {
    super(message);
    this.name = "CommunityApiError";
  }
}

interface Envelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<Envelope<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      cache: "no-store",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new CommunityApiError("NETWORK", "No connection. Check your network and try again.", 0);
  }
  const payload = (await response.json().catch(() => null)) as
    | (Partial<Envelope<T>> & { error?: { code?: string; message?: string; details?: Record<string, string[]> } })
    | null;
  if (!response.ok) {
    throw new CommunityApiError(
      payload?.error?.code ?? "REQUEST_FAILED",
      payload?.error?.message ?? `The request failed (${response.status}).`,
      response.status,
      payload?.error?.details ?? null,
    );
  }
  return payload as Envelope<T>;
}

export interface ReportFilters {
  state: string;
  category: string;
  lga: string;
  sort: CommunitySort;
  q: string;
}

export async function fetchReports(
  filters: ReportFilters,
  offset: number,
  limit = 20,
  signal?: AbortSignal,
): Promise<{ items: CommunityReport[]; total: number }> {
  const params = new URLSearchParams({ sort: filters.sort, limit: String(limit), offset: String(offset) });
  if (filters.state) params.set("state", filters.state);
  if (filters.category) params.set("category", filters.category);
  if (filters.lga && filters.state) params.set("lga", filters.lga);
  if (filters.q.trim()) params.set("q", filters.q.trim());
  const result = await call<CommunityReport[]>(`/api/community/reports?${params}`, { signal });
  return { items: result.data, total: Number(result.meta?.total ?? result.data.length) };
}

export async function fetchReport(id: string): Promise<CommunityReport> {
  return (await call<CommunityReport>(`/api/community/reports/${id}`)).data;
}

export async function fetchComments(id: string, sort: "oldest" | "top" | "new"): Promise<CommunityComment[]> {
  return (await call<CommunityComment[]>(`/api/community/reports/${id}/comments?sort=${sort}`)).data;
}

export interface NewReportInput {
  title: string;
  body: string;
  category: string;
  stateId: string;
  lga?: string;
  place?: string;
  occurredAt?: string;
  evidenceUrl?: string;
  authorName?: string;
  website?: string;
}

export async function createReport(input: NewReportInput): Promise<CommunityReport> {
  return (await call<CommunityReport>("/api/community/reports", { method: "POST", body: JSON.stringify(input) })).data;
}

export async function createComment(
  reportId: string,
  input: { body: string; stance: CommunityStance; authorName?: string; website?: string; parentId?: string },
): Promise<CommunityComment> {
  return (
    await call<CommunityComment>(`/api/community/reports/${reportId}/comments`, {
      method: "POST",
      body: JSON.stringify(input),
    })
  ).data;
}

export async function castVote(
  target: "report" | "comment",
  id: string,
  value: VoteValue,
): Promise<{ upvotes: number; downvotes: number; score: number; myVote: VoteValue }> {
  const path = target === "report" ? `/api/community/reports/${id}/vote` : `/api/community/comments/${id}/vote`;
  return (await call<{ upvotes: number; downvotes: number; score: number; myVote: VoteValue }>(path, {
    method: "PUT",
    body: JSON.stringify({ value }),
  })).data;
}

export async function flagItem(target: "report" | "comment", id: string, reason: CommunityFlagReason): Promise<void> {
  const path = target === "report" ? `/api/community/reports/${id}/flag` : `/api/community/comments/${id}/flag`;
  await call(path, { method: "POST", body: JSON.stringify({ reason }) });
}

export async function removeOwn(target: "report" | "comment", id: string): Promise<void> {
  const path = target === "report" ? `/api/community/reports/${id}` : `/api/community/comments/${id}`;
  await call(path, { method: "DELETE" });
}

export async function fetchLgas(stateId: string): Promise<string[]> {
  return (await call<string[]>(`/api/community/lgas?state=${encodeURIComponent(stateId)}`)).data;
}

const NAME_KEY = "nsm-community-name";

export function rememberedName(): string {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function rememberName(name: string): void {
  try {
    if (name) window.localStorage.setItem(NAME_KEY, name);
  } catch {
    /* storage can be unavailable (private mode); the name is optional */
  }
}

export interface CommunityConfig {
  available: boolean;
  posting: boolean;
  photos: boolean;
  /** True when new photos wait for a reviewer before anyone else can see them. */
  photosReview: boolean;
  maxPhotos: number;
  /** The youngest age allowed to post or make an account. */
  minAge: number;
  push: { enabled: boolean; publicKey: string | null };
}

export async function fetchConfig(): Promise<CommunityConfig> {
  return (await call<CommunityConfig>("/api/community/config")).data;
}

export async function fetchNotices(): Promise<{ items: CommunityNotice[]; unread: number }> {
  return (await call<{ items: CommunityNotice[]; unread: number }>("/api/community/notices")).data;
}

export async function markNoticesRead(ids?: string[]): Promise<void> {
  await call("/api/community/notices", { method: "POST", body: JSON.stringify(ids ? { ids } : { all: true }) });
}

export async function uploadPhoto(reportId: string, original: File): Promise<CommunityPhoto> {
  let file: File;
  try {
    file = await prepareImage(original);
  } catch (error) {
    throw new CommunityApiError("INVALID_PHOTO", error instanceof Error ? error.message : "That photo could not be prepared.", 400);
  }
  const form = new FormData();
  form.set("photo", file);
  // The browser sets the multipart boundary, so no content-type header here.
  return (await call<CommunityPhoto>(`/api/community/reports/${reportId}/photos`, { method: "POST", body: form })).data;
}

export async function deletePhoto(photoId: string): Promise<void> {
  await call(`/api/community/media/${photoId}`, { method: "DELETE" });
}

export function photoUrl(photoId: string): string {
  return `/api/community/media/${photoId}`;
}

export async function fetchCommunityMap(): Promise<{ data: CommunityMapData; windowDays: number }> {
  const result = await call<CommunityMapData>("/api/community/map");
  return { data: result.data, windowDays: Number(result.meta?.windowDays ?? 30) };
}

// ---- Accounts -----------------------------------------------------------------------------

export async function fetchAccount(): Promise<CommunityAccountInfo | null> {
  return (await call<{ account: CommunityAccountInfo | null }>("/api/community/account")).data.account;
}

export async function signUp(username: string, password: string): Promise<CommunityAccountInfo> {
  return (await call<{ account: CommunityAccountInfo }>("/api/community/account/signup", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  })).data.account;
}

export async function signIn(username: string, password: string): Promise<CommunityAccountInfo> {
  return (await call<{ account: CommunityAccountInfo }>("/api/community/account/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  })).data.account;
}

export async function signOut(): Promise<void> {
  await call("/api/community/account/logout", { method: "POST", body: JSON.stringify({}) });
}

export async function changePassword(current: string, next: string): Promise<void> {
  await call("/api/community/account/password", { method: "POST", body: JSON.stringify({ current, next }) });
}

export async function deleteAccount(password: string): Promise<void> {
  await call("/api/community/account", { method: "DELETE", body: JSON.stringify({ password }) });
}

// ---- Device notifications -----------------------------------------------------------------

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64Url.length / 4) * 4, "=");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

/** Asks permission, subscribes this device, and tells the server. Throws a readable message on failure. */
export async function enablePush(publicKey: string): Promise<void> {
  if (!pushSupported()) throw new CommunityApiError("PUSH_UNSUPPORTED", "This browser cannot receive notifications here.", 0);
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new CommunityApiError("PUSH_DENIED", "Notifications are blocked. Allow them in your browser settings to turn this on.", 0);
  }
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
  await call("/api/community/push", { method: "POST", body: JSON.stringify(subscription.toJSON()) });
}

export async function disablePush(): Promise<void> {
  const subscription = await currentPushSubscription();
  if (!subscription) return;
  await call("/api/community/push", { method: "DELETE", body: JSON.stringify({ endpoint: subscription.endpoint }) });
  await subscription.unsubscribe();
}

export async function reportProblem(input: {
  kind: ProblemKind;
  message: string;
  postUrl?: string;
  contact?: string;
  website?: string;
}): Promise<void> {
  await call("/api/community/problems", { method: "POST", body: JSON.stringify(input) });
}
