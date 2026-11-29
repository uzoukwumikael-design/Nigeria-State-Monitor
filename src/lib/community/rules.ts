import { z } from "zod";
import { canonicalLgaName } from "@/lib/geo/lga";
import { STATE_BY_ID } from "@/lib/geo/states";
import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_FLAG_REASONS,
  COMMUNITY_SORTS,
  COMMUNITY_STANCES,
  PROBLEM_KINDS,
} from "@/lib/community/types";

export const MAX_BODY_LINKS = 2;
const FUTURE_TOLERANCE_MS = 10 * 60 * 1000;
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

/** Collapses whitespace and removes control characters; never alters meaning. */
export function cleanText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * True when the text contains an email address or a phone number. Community
 * posts are public; private contact details put people at risk and attract spam.
 */
export function containsPersonalContact(text: string): boolean {
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text)) return true;
  const compact = text.replace(/[\s().-]/g, "");
  if (/(?:\+?234|0)[789][01]\d{8}/.test(compact)) return true;
  if (/\+\d{10,15}/.test(compact)) return true;
  return false;
}

export function countLinks(text: string): number {
  return (text.match(/https?:\/\/|www\./gi) ?? []).length;
}

const stateIdSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine((value) => STATE_BY_ID.has(value), { message: "Choose a valid state." });

const authorNameSchema = z
  .string()
  .transform((value) => cleanText(value))
  .refine((value) => [...value].length <= 30, { message: "Display name must be 30 characters or fewer." })
  .refine((value) => !containsPersonalContact(value) && countLinks(value) === 0, {
    message: "Display name cannot contain contact details or links.",
  });

const optionalText = (max: number, label: string) =>
  z
    .string()
    .transform((value) => cleanText(value))
    .refine((value) => [...value].length <= max, { message: `${label} must be ${max} characters or fewer.` });

const publicText = (min: number, max: number, label: string) =>
  z
    .string()
    .transform((value) => cleanText(value))
    // Count characters the way the database does (code points), so an emoji is one character.
    .refine((value) => [...value].length >= min, { message: `${label} must be at least ${min} characters.` })
    .refine((value) => [...value].length <= max, { message: `${label} must be ${max} characters or fewer.` })
    .refine((value) => !containsPersonalContact(value), {
      message: "Please remove phone numbers and email addresses to protect people's privacy.",
    })
    .refine((value) => countLinks(value) <= MAX_BODY_LINKS, {
      message: `Use at most ${MAX_BODY_LINKS} links. Put your main source in the evidence link field.`,
    });

const evidenceUrlSchema = z
  .string()
  .transform((value) => value.trim())
  .refine(
    (value) => {
      if (value.length === 0) return true;
      if (value.length > 300) return false;
      try {
        const url = new URL(value);
        return url.protocol === "https:" && !url.username && !url.password;
      } catch {
        return false;
      }
    },
    { message: "Evidence link must be a full https:// address (300 characters or fewer)." },
  );

export const createReportSchema = z
  .object({
    title: publicText(5, 140, "Title"),
    body: publicText(20, 2000, "Report"),
    category: z.enum(COMMUNITY_CATEGORIES),
    stateId: stateIdSchema,
    lga: optionalText(80, "Local government").optional(),
    place: optionalText(80, "Town or area").optional(),
    occurredAt: z.string().trim().optional(),
    evidenceUrl: evidenceUrlSchema.optional(),
    authorName: authorNameSchema.optional(),
    // Honeypot: real people never see or fill this field.
    website: z.string().max(0).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.lga && !canonicalLgaName(value.stateId, value.lga)) {
      ctx.addIssue({
        code: "custom",
        path: ["lga"],
        message: "That local government is not in the chosen state.",
      });
    }
    if (value.place && containsPersonalContact(value.place)) {
      ctx.addIssue({ code: "custom", path: ["place"], message: "Town or area cannot contain contact details." });
    }
    if (value.occurredAt) {
      const time = Date.parse(value.occurredAt);
      if (Number.isNaN(time)) {
        ctx.addIssue({ code: "custom", path: ["occurredAt"], message: "Enter a valid date and time." });
      } else if (time > Date.now() + FUTURE_TOLERANCE_MS) {
        ctx.addIssue({ code: "custom", path: ["occurredAt"], message: "The time cannot be in the future." });
      } else if (time < Date.now() - MAX_AGE_MS) {
        ctx.addIssue({
          code: "custom",
          path: ["occurredAt"],
          message: "Reports must be about something from the last 90 days.",
        });
      }
    }
  });

export type CreateReportInput = z.infer<typeof createReportSchema>;

export const createCommentSchema = z.object({
  body: publicText(2, 1000, "Comment"),
  parentId: z.string().uuid().optional(),
  stance: z.enum(COMMUNITY_STANCES),
  authorName: authorNameSchema.optional(),
  website: z.string().max(0).optional(),
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const voteSchema = z.object({
  value: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
});

export const flagSchema = z.object({
  reason: z.enum(COMMUNITY_FLAG_REASONS),
});

export const reportListQuerySchema = z.object({
  state: stateIdSchema.optional(),
  category: z.enum(COMMUNITY_CATEGORIES).optional(),
  lga: z.string().trim().max(80).optional(),
  sort: z.enum(COMMUNITY_SORTS).default("new"),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(5000).default(0),
});
export type ReportListQuery = z.infer<typeof reportListQuerySchema>;

export const lgaQuerySchema = z.object({ state: stateIdSchema });

export const uuidSchema = z.string().uuid();

export const moderationDecisionSchema = z.object({
  targetType: z.enum(["report", "comment", "photo"]),
  id: z.string().uuid(),
  action: z.enum(["restore", "remove"]),
  notes: z.string().trim().max(500).optional(),
});

export function autoHideThreshold(env: Record<string, string | undefined> = process.env): number {
  const parsed = Number.parseInt(env.COMMUNITY_AUTOHIDE_FLAGS ?? "", 10);
  if (!Number.isFinite(parsed)) return 5;
  return Math.min(50, Math.max(2, parsed));
}

/** An emergency switch for the whole forum: COMMUNITY_ENABLED=off hides it everywhere (reviewers can still work). */
export function communityEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.COMMUNITY_ENABLED ?? "on").trim().toLowerCase() !== "off";
}

export function postingEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.COMMUNITY_POSTING ?? "on").trim().toLowerCase() !== "off";
}

export type PhotosMode = "off" | "on" | "review";

/** off: no photos. on: photos appear at once. review: photos appear only after a reviewer approves them. */
export function photosMode(env: Record<string, string | undefined> = process.env): PhotosMode {
  const value = (env.COMMUNITY_PHOTOS ?? "off").trim().toLowerCase();
  return value === "on" ? "on" : value === "review" ? "review" : "off";
}

export function photosEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return photosMode(env) !== "off";
}

export function photosNeedReview(env: Record<string, string | undefined> = process.env): boolean {
  return photosMode(env) === "review";
}

export const MAX_PHOTOS_PER_REPORT = 3;
// Hosting platforms commonly cap request bodies at about 4.5 MB, so stay under it.
export const MAX_PHOTO_INPUT_BYTES = 4 * 1024 * 1024;
export const MAP_WINDOW_DAYS = 30;

export const noticeReadSchema = z.object({
  ids: z.array(z.string().uuid()).max(100).optional(),
  all: z.boolean().optional(),
});

/**
 * Only flags from established visitors count toward auto-hiding. A visitor is established once it has
 * posted, commented or voted at least this long ago. Every flag still reaches the reviewer queue.
 * This stops one person clearing cookies to hide a post by themselves. 0 turns the rule off.
 */
export function flaggerMinAgeMinutes(env: Record<string, string | undefined> = process.env): number {
  const parsed = Number.parseInt(env.COMMUNITY_FLAGGER_MIN_AGE_MINUTES ?? "", 10);
  if (!Number.isFinite(parsed)) return 60;
  return Math.min(10_080, Math.max(0, parsed));
}

// ---- Accounts -------------------------------------------------------------------------------

const COMMON_PASSWORDS = new Set([
  "password123",
  "1234567890",
  "qwertyuiop",
  "iloveyou123",
  "password1234",
  "admin12345",
  "welcome123",
  "nigeria123",
  "letmein1234",
  "0123456789",
]);

export const usernameSchema = z
  .string()
  .trim()
  .transform((value) => value.toLowerCase())
  .refine((value) => /^[a-z0-9_]{3,20}$/.test(value), {
    message: "Username must be 3 to 20 letters, numbers or underscores.",
  });

export const newPasswordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(128, "Password must be 128 characters or fewer.")
  .refine((value) => !COMMON_PASSWORDS.has(value.toLowerCase()), {
    message: "That password is too common. Choose another.",
  })
  .refine((value) => new Set(value).size >= 4, { message: "Password needs more variety in its characters." });

export const signupSchema = z
  .object({ username: usernameSchema, password: newPasswordSchema })
  .superRefine((value, ctx) => {
    if (value.password.toLowerCase().includes(value.username)) {
      ctx.addIssue({ code: "custom", path: ["password"], message: "Password cannot contain your username." });
    }
  });

export const loginSchema = z.object({
  username: z.string().trim().max(40),
  password: z.string().min(1).max(128),
});

export const changePasswordSchema = z.object({
  current: z.string().min(1).max(128),
  next: newPasswordSchema,
});

export const deleteAccountSchema = z.object({ password: z.string().min(1).max(128) });

// ---- Device notifications -------------------------------------------------------------------

export const pushSubscribeSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(600)
    .refine((value) => value.startsWith("https://"), { message: "Endpoint must be https." }),
  keys: z.object({
    p256dh: z.string().min(20).max(200),
    auth: z.string().min(8).max(100),
  }),
});

export const pushUnsubscribeSchema = z.object({ endpoint: z.string().url().max(600) });

// ---- Problem reports ------------------------------------------------------------------------

export const createProblemSchema = z.object({
  kind: z.enum(PROBLEM_KINDS),
  message: z
    .string()
    .transform((value) => cleanText(value))
    .refine((value) => [...value].length >= 10, { message: "Please describe the problem in at least 10 characters." })
    .refine((value) => [...value].length <= 2000, { message: "Please keep it to 2000 characters or fewer." }),
  // A link to the post, copied from the address bar. Only this site's pages or an https address.
  postUrl: z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value.length <= 300, { message: "That link is too long." })
    .refine(
      (value) => {
        if (value === "") return true;
        if (value.startsWith("/") && !value.startsWith("//")) return true;
        try {
          const url = new URL(value);
          return url.protocol === "https:" && !url.username && !url.password;
        } catch {
          return false;
        }
      },
      { message: "Paste the link of the post, starting with https://" },
    )
    .optional(),
  // Private: lets a reviewer reply. An email address or a phone number.
  contact: z
    .string()
    .transform((value) => cleanText(value))
    .refine((value) => [...value].length <= 120, { message: "Contact details are too long." })
    .optional(),
  website: z.string().max(0).optional(),
});
export type CreateProblemInput = z.infer<typeof createProblemSchema>;

export const problemDecisionSchema = z.object({
  id: z.string().uuid(),
  note: z.string().trim().max(500).optional(),
});
