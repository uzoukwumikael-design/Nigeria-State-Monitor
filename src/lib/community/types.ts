import { CATEGORY_IDS } from "@/lib/types";

export const COMMUNITY_CATEGORIES = [...CATEGORY_IDS, "other"] as const;
export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number];

export const COMMUNITY_STANCES = ["support", "dispute", "info"] as const;
export type CommunityStance = (typeof COMMUNITY_STANCES)[number];

export const COMMUNITY_SORTS = ["new", "top", "discussed"] as const;
export type CommunitySort = (typeof COMMUNITY_SORTS)[number];

export const COMMUNITY_FLAG_REASONS = ["spam", "false_info", "abusive", "dangerous", "other"] as const;
export type CommunityFlagReason = (typeof COMMUNITY_FLAG_REASONS)[number];

export const COMMUNITY_STATUSES = ["published", "hidden", "removed"] as const;
export type CommunityStatus = (typeof COMMUNITY_STATUSES)[number];

export type VoteValue = 1 | -1 | 0;

export const COMMUNITY_CATEGORY_LABELS: Record<CommunityCategory, string> = {
  security: "Security",
  politics: "Politics",
  economy: "Economy",
  infrastructure: "Infrastructure",
  environment: "Environment",
  health: "Health",
  other: "Other",
};

export const COMMUNITY_STANCE_LABELS: Record<CommunityStance, string> = {
  support: "Supports this",
  dispute: "Disagrees",
  info: "Adds information",
};

export const COMMUNITY_FLAG_LABELS: Record<CommunityFlagReason, string> = {
  spam: "Spam or advertising",
  false_info: "Looks false or misleading",
  abusive: "Abusive or hateful",
  dangerous: "Dangerous or private information",
  other: "Something else",
};

export interface CommunityReport {
  id: string;
  title: string;
  body: string;
  category: CommunityCategory;
  stateId: string;
  stateName: string;
  lga: string | null;
  place: string | null;
  occurredAt: string | null;
  evidenceUrl: string | null;
  authorName: string;
  createdAt: string;
  upvotes: number;
  downvotes: number;
  score: number;
  commentCount: number;
  supportCount: number;
  disputeCount: number;
  infoCount: number;
  myVote: VoteValue;
  isMine: boolean;
  photos: CommunityPhoto[];
  /** Only populated for reviewers; always "published" on the public API. */
  status: "published" | "hidden" | "removed";
}

export interface CommunityPhoto {
  id: string;
  width: number;
  height: number;
  /** True while the photo waits for reviewer approval; only its author can see it then. */
  pending: boolean;
}

export interface CommunityComment {
  id: string;
  reportId: string;
  /** Set for replies. Replies go one level deep. */
  parentId: string | null;
  body: string;
  stance: CommunityStance;
  authorName: string;
  createdAt: string;
  upvotes: number;
  downvotes: number;
  score: number;
  myVote: VoteValue;
  isMine: boolean;
  status: "published" | "hidden" | "removed";
}

export interface CommunityModerationItem {
  targetType: "report" | "comment" | "photo";
  id: string;
  reportId: string;
  text: string;
  title: string | null;
  authorName: string;
  status: CommunityStatus;
  flagCount: number;
  flagReasons: CommunityFlagReason[];
  createdAt: string;
  moderatedBy: string | null;
  photoIds: string[];
  /** Set when automatic screening held the post, or the photo awaits approval. */
  screenReason: string | null;
}

export type CommunityNoticeKind =
  | "comment_on_report"
  | "reply_to_comment"
  | "post_held"
  | "post_hidden"
  | "post_removed"
  | "post_restored"
  | "photo_rejected";

export interface CommunityNotice {
  id: string;
  kind: CommunityNoticeKind;
  reportId: string;
  reportTitle: string;
  actorName: string;
  stance: CommunityStance | null;
  targetType: "report" | "comment" | "photo" | null;
  /** False when the post is not public (held or removed), so there is nothing to open. */
  linkable: boolean;
  read: boolean;
  createdAt: string;
}

export interface CommunityMapCount {
  stateId: string;
  count: number;
}

/** Reports that named a local government, drawn at that LGA's centre point. */
export interface CommunityMapPlace {
  stateId: string;
  lga: string;
  count: number;
  lat: number;
  lng: number;
}

export interface CommunityMapData {
  /** Reports with no local government named: shown once per state. */
  statewide: CommunityMapCount[];
  places: CommunityMapPlace[];
}

export interface CommunityAccountInfo {
  username: string;
}

/** A notice that may also be sent to the person's devices. */
export interface NoticeDelivery {
  recipientHash: string;
  title: string;
  body: string;
  url: string;
}

export type NoticeSink = (deliveries: NoticeDelivery[]) => void;

export const PROBLEM_KINDS = ["illegal_content", "about_me", "privacy_request", "bug", "other"] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

export const PROBLEM_KIND_LABELS: Record<ProblemKind, string> = {
  illegal_content: "Illegal or dangerous content (takedown request)",
  about_me: "A post about me that is false, private or unfair",
  privacy_request: "A privacy request about my own data",
  bug: "Something is broken",
  other: "Something else",
};

export interface CommunityProblemItem {
  id: string;
  kind: ProblemKind;
  message: string;
  postUrl: string | null;
  contact: string | null;
  status: "open" | "handled";
  createdAt: string;
}
