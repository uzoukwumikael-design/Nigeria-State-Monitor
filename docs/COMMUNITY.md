# Community reports

A forum where anyone can report what is happening in their state, local government or town, vote on
reports, and comment to support or disagree. It lives at `/community`, is linked from the top bar
("Community") and from every state view, and can be shown as an optional layer on the dashboard map.

## What it is, and what it is not

Community reports are **user-posted and unverified**. They are kept apart from the verified event
pipeline: they never write to `events`, `articles` or candidates, and nothing on the dashboard counts
them. Every page says so. Votes and comments are shown as opinions of other users, never as
verification. This follows the product rule that facts, analysis and uncertainty stay separate.

## How people use it

- **Post a report**: headline, state (required), local government, town or area, topic, details,
  optional time, optional https source link, optional photos (when switched on), optional display name.
  No account is needed.
- **Vote**: up or down on any report or comment. One vote per person; pressing the same arrow again
  removes it, the other arrow switches it.
- **Comment with a stance**: *Supports this*, *Disagrees* or *Adds information*. The report shows a
  support-versus-disagree bar built from those comments.
- **Reply**: any comment can be replied to. Replies go one level deep; answering a reply attaches to the
  same thread.
- **Browse**: filter by state, local government and topic, search text, sort by newest, top rated or most
  discussed. `/community?state=NG-RI&lga=Port-Harcourt` links straight to one place.
- **Share**: each report has its own link and a WhatsApp share button.
- **Withdraw**: authors can delete their own report, comment or photo. The text is erased too, unless the
  item was flagged, in which case it is kept so reviewers can still judge it.
- **Flag**: any post can be flagged (spam, false or misleading, abusive, dangerous or private information,
  other).

## Accounts (optional)

Nobody has to sign in. Signing in is for people who want their posts, votes and replies on every device.

- **Username and password, no email.** Usernames are 3 to 20 letters, numbers or underscores and are shown
  publicly. Passwords need 10 or more characters and are stored only as salted scrypt hashes. Sessions last
  30 days in an httpOnly cookie, and only a hash of the session token is stored.
- **A forgotten password cannot be reset.** There is no email on file and no reviewer can recover one. The
  sign-up screen says so. If this matters to your users, add email sign-in later.
- **Signing in or up carries over what the browser did anonymously**: posts, comments, photos, votes, flags,
  notices and notification devices move onto the account (the account's own vote wins if both voted).
- **Guessing is limited**: sign-in is rate limited per address, an account locks for 15 minutes after 8
  wrong passwords in a row, unknown usernames take as long to check as real ones, and wrong and unknown
  give the same answer. Changing a password signs out every other device.
- **Delete account** removes the account, its notices and notification devices. Posts stay up but show as
  "Anonymous" and are no longer linked to anyone, so delete posts you want gone first.
- **It is not a defence against fake voting.** Anyone can make as many accounts as they like. Scores are still
  opinion.

## Notices and notifications

- **Replies bell**: tells a person when someone commented on their report or replied to their comment, and
  what happened to their own posts: *held for checking*, *hidden after flags*, *removed by a reviewer*,
  *approved*, or *photo not approved*. Notices are kept 60 days. Without an account they stay with that
  browser; with one they follow the account.
- **Phone and browser notifications** (optional): when the site has push keys, the bell offers *Notify me on
  this device*. It uses standard Web Push, so no phone numbers or emails are involved. Create keys once with
  `npx web-push generate-vapid-keys` and set `COMMUNITY_PUSH_PUBLIC_KEY`, `COMMUNITY_PUSH_PRIVATE_KEY` and
  `COMMUNITY_PUSH_SUBJECT`. Up to 5 devices per person; devices the push service reports as gone are removed
  automatically. On iPhone this only works after the site is added to the Home Screen.
  **Delivery to real phones was not tested in development** (it needs a live push service); the sending,
  clean-up and service-worker code are tested with stand-ins. Test it on your own phone after deploying.
- **Alert to reviewers**: set `COMMUNITY_ALERT_WEBHOOK_URL` (an https Slack, Discord or similar webhook) to be
  told when a post is hidden automatically or a photo is waiting for approval. The message has a short
  excerpt and the review link, no author data. A failure never affects the person posting.

## Automatic checks and screening

- **Text screening** holds a report or comment for a reviewer when it matches a narrow set of patterns:
  scam and spam phrases (double your money, send me your BVN, whatsapp me, link shorteners), calls to attack or
  kill groups of people, and shouting or repeated text. A held post is saved but not public; its author sees a
  notice, and a reviewer approves or removes it. **These patterns are deliberately small and cannot
  understand context, sarcasm or hate speech that avoids them.** They only reduce the load; flags and
  reviewers remain essential.
- **Photos** have three modes (`COMMUNITY_PHOTOS`): `off` (default), `review` (a reviewer approves each
  photo before anyone but its author can see it) and `on` (photos appear at once). Whatever the mode, the
  server accepts only real JPEG, PNG or WebP images (not SVG or animated files), applies the rotation,
  **removes all metadata including GPS location**, shrinks the picture and re-encodes it as a plain JPEG
  (about 450 KB at most). Photos are shrunk on the phone first to save data. They are served only while
  their report is public, with a sandboxing header; reviewers can still see them in `/review`.
- **There is still no automatic scanning of image content.** Anonymous photo uploads can carry graphic or
  illegal material. Use `review` mode unless someone checks the Community tab promptly, and consider adding an
  image-moderation service before using `on`.

## On the map

The **Community** button on the dashboard map (shown only where the forum works) draws dashed purple diamonds
for unverified reports from the last 30 days:

- reports that named a **local government** are drawn at that LGA's centre point, with a count;
- reports that named only a state are counted once per state, in a larger diamond.

Clicking a diamond opens exactly those reports. It works in the standard and lite maps, sits in its own marker
set, is labelled unverified in the legend, and never changes event counts. **These are representative points
for a local government or state, not incident locations**: reports carry no coordinates, and the app does not
let people drop a pin. Exact points would need that as a new, separate feature (with its privacy risks).

## Identity without an account

A random id is stored in an httpOnly cookie (`nsm_cid`, one year). Only a SHA-256 hash of it is saved in the
database, and it is never returned by the API. It lets one browser keep one vote per post, delete its own
posts and receive its notices. It is **not** strong identity: clearing cookies gives a fresh identity.

## Abuse limits

- Per address: 30 reports, 120 comments, 600 votes and 60 flags an hour. These are generous because many
  people share one mobile network address.
- Per browser or account: 4 reports and 25 comments an hour, 10 reports and 60 comments a day, duplicates refused.
- A hidden bot-trap field, phone numbers and email addresses are refused in posts, at most two links per post.
- Requests must come from this site (same-origin check).

## Moderation

- Posts appear immediately unless the text screen holds them.
- Every flag puts the post in the reviewer queue (**/review → Community**, with a count badge on the tab). The
  queue also lists held posts and photos waiting for approval, and shows photos so a reviewer can judge them.
- When `COMMUNITY_AUTOHIDE_FLAGS` different people flag a post (default 5) it is hidden automatically. Only
  **established** flaggers count: they must have posted, commented or voted at least
  `COMMUNITY_FLAGGER_MIN_AGE_MINUTES` ago (default 60). Otherwise one person could clear their cookies and hide
  any post alone. New browsers' flags still reach reviewers.
- Reviewers *approve / keep up* (publishes, and stops it being auto-hidden again) or *remove / reject*. The
  author is told, and a held comment reaches the people it was aimed at once approved. Every decision records
  the reviewer ID and an optional note.
- `COMMUNITY_POSTING=off` pauses new reports, comments and photos instantly.

## Legal pages, problem reports and clean-up

- **Terms of use, Privacy, Community rules and Report a problem** are real pages (`/terms`, `/privacy`,
  `/community-rules`, `/report-a-problem`), reachable from the scale icon in the top bar and from the footer of
  every community page. Posting and sign-up say that people agree to them, and sign-up needs a tick box that
  includes a minimum age. They are **drafts** until a lawyer has reviewed them and `NEXT_PUBLIC_LEGAL_REVIEWED=yes`
  is set; until then each page shows a draft banner and "For your lawyer" notes. Operator name, address and
  contact email come from settings and show as highlighted placeholders if missing.
- **Report a problem** sends takedown requests, "this post is about me", privacy requests and bugs to a private
  list in `/review → Community` (takedown and "about me" first). A report that links a community post offers
  **Remove that post**. It works even when posting is paused or the forum is switched off. Reviewers get a webhook
  alert that carries only the kind of report, never the message or the contact details.
- **Data clean-up** runs by itself now and then as people use the site: posts removed by reviewers are deleted after
  90 days, handled problem reports after 180, notices after 60, expired sessions and dead notification devices
  straight away. Deleting an account changes the username on old posts to "Anonymous".
- **Search engines**: `robots.txt` keeps the reviewer console and the API out, the sitemap lists only stable public
  pages, and each community post asks not to be indexed.
- **Emergency switches**: `COMMUNITY_POSTING=off` pauses posting; `COMMUNITY_ENABLED=off` hides the whole forum.
  See `docs/LAUNCH_CHECKLIST.md` for the full launch list and runbook.

## Setup

Apply migrations `0012` to `0015` (the normal `/api/cron/setup` or `npm run db:migrate` does this).
Rollbacks are in `supabase/rollbacks/`; rolling back 0015 deletes problem reports, 0014 deletes accounts, sessions and notification
devices, 0013 deletes replies, notices and photos, and 0012 deletes all community content. Photos need the
`sharp` package and notifications need `web-push`; both are declared dependencies. Without a connected
database the pages show a clear "not switched on yet" message, the map toggle, sign-in and bell are hidden, and
the API returns `503 COMMUNITY_UNAVAILABLE`.

## API (all JSON unless noted, no-store, rate limited)

| Method and path | Purpose |
| --- | --- |
| `GET /api/community/config` | What is allowed now (posting, photos and mode, push, minimum age) |
| `POST /api/community/problems` | Report a problem (takedown, about me, privacy request, bug) |
| `GET /api/community/reports` | List. Query: `state`, `lga`, `category`, `sort`, `q`, `limit`, `offset` |
| `POST /api/community/reports` | Create a report (`status` is `hidden` if the text screen held it) |
| `GET` / `DELETE /api/community/reports/{id}` | Read, or withdraw your own |
| `GET` / `POST /api/community/reports/{id}/comments` | List, or add a comment (`parentId` for a reply) |
| `POST /api/community/reports/{id}/photos` | Add a photo to your own report (multipart, field `photo`) |
| `GET` / `DELETE /api/community/media/{id}` | A photo (image/jpeg), or delete your own |
| `PUT /api/community/reports/{id}/vote`, `POST …/flag` | Vote (`1`, `-1`, `0`), flag |
| `PUT /api/community/comments/{id}/vote`, `POST …/flag`, `DELETE /api/community/comments/{id}` | Same for comments |
| `GET` / `POST /api/community/notices` | Notices for this person, and mark them read |
| `GET` / `POST` / `DELETE /api/community/account`, `…/signup`, `…/login`, `…/logout`, `…/password` | Optional accounts |
| `POST` / `DELETE /api/community/push` | Switch device notifications on or off |
| `GET /api/community/map` | `{ statewide, places }` for the map layer, last 30 days |
| `GET /api/community/lgas?state=NG-RI` | Local governments for a state (static data) |
| `GET /api/review/community`, `POST /api/review/community/decision`, `GET /api/review/community/media/{id}` | Reviewer queue, decisions (reports, comments, photos) and photos |
| `GET /api/review/community/problems`, `POST /api/review/community/problems/decision` | Open problem reports, and marking one handled |

Community pages and API are never stored by the offline service worker, so removed posts cannot reappear from a
cache.

## Not built yet

Email (sign-in, password reset, or alerts), automatic image-content screening, drop-a-pin incident locations,
and a reviewer-side search of past decisions. Reviewers must open the Community tab (or use the webhook) to find
items waiting.
