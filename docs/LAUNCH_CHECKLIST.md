# Public launch checklist

Everything the site owner has to do before real users arrive, in order. Tick each box. Settings are changed in
Vercel (your project → Settings → Environment Variables); after changing any setting, **redeploy**. The setup
address in `docs/GO_LIVE.md` also reports what is still missing (look for `communityLaunch` in its answer), and
`npm run golive:check` prints the same list if you have a terminal.

## A. Accounts and services you need

The fuller list of outside tasks (domain, email, backups, uptime alerts, legal) is in `docs/EXTERNAL_SETUP.md`; hosting on
Namecheap is in `docs/NAMECHEAP.md`.

- [ ] **GitHub + Vercel** (already used to host the site).
- [ ] **Supabase** project with the database (see `docs/SUPABASE_SETUP.md`). Check which backup options your plan
      includes and switch them on: everything, including any photos, lives in this one database.
- [ ] **Upstash Redis** (free plan is usually enough to start). Without it, spam limits only work per server.
- [ ] **A Discord or Slack channel with an incoming webhook** for reviewer alerts.
- [ ] **A monitored email address** for takedown requests and privacy requests (for example `help@yourdomain`).
- [ ] **A lawyer** (see section D).

## B. Settings (Vercel → Environment Variables)

Already needed by the site (see `docs/GO_LIVE.md`): `NSM_MODE=production`, `NSM_REPOSITORY=postgres`,
`DATABASE_URL`, `MIGRATION_DATABASE_URL`, `NEXT_PUBLIC_SITE_URL` (your real `https://` address), `CRON_SECRET`.

Needed for the community forum:

| Setting | What to put | Required to launch? |
| --- | --- | --- |
| `REVIEWER_CREDENTIALS` | `name1:secret1,name2:secret2`. Two or more people, each secret 24+ random characters | Yes |
| `REVIEWER_SESSION_SECRET` | 32+ random characters | Yes |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | from your Upstash database | Yes |
| `COMMUNITY_ALERT_WEBHOOK_URL` | the Discord or Slack webhook address | Yes |
| `NEXT_PUBLIC_OPERATOR_NAME` | who runs the site (person or company) | Yes |
| `NEXT_PUBLIC_OPERATOR_ADDRESS` | postal address | Yes |
| `NEXT_PUBLIC_CONTACT_EMAIL` | the monitored email address | Yes |
| `NEXT_PUBLIC_LEGAL_REVIEWED` | `yes`, only after your lawyer has approved the pages | Yes (last step) |
| `COMMUNITY_PHOTOS` | leave unset (photos off) or `review`. Avoid `on` | Decide |
| `NEXT_PUBLIC_MIN_AGE` | youngest age allowed to post (default 16) | Confirm with lawyer |
| `NEXT_PUBLIC_TAKEDOWN_DAYS` | how fast you promise to act on takedowns (default 3) | Only promise what you can keep |
| `NEXT_PUBLIC_GOVERNING_LAW` | wording your lawyer gives (default: laws of Nigeria) | Confirm with lawyer |
| `COMMUNITY_AUTOHIDE_FLAGS`, `COMMUNITY_FLAGGER_MIN_AGE_MINUTES` | leave at defaults (5 and 60) | No |
| `COMMUNITY_POSTING` / `COMMUNITY_ENABLED` | emergency switches, leave unset (see section I) | No |
| `COMMUNITY_PUSH_PUBLIC_KEY`, `…_PRIVATE_KEY`, `…_SUBJECT` | phone notifications; skip for launch | No |

Random secrets can come from any password generator. Never share them, and never put them in code or chat.

## C. Deploy

- [ ] Replace your files in GitHub with the latest zip contents (including `package.json` and `package-lock.json`).
- [ ] Run the setup address once (see `docs/GO_LIVE.md`). It applies the new database changes (`0012` to `0015`) and
      is safe to repeat. Its answer lists anything still missing.
- [ ] Redeploy so the new settings take effect.

## D. Legal (do not skip)

The site ships with draft Terms of use, Privacy, Community rules and a Report a problem page. They describe what
the site really does, and every point that needs a lawyer's decision is marked "For your lawyer" on the page
(visible only while the pages are drafts). I am not a lawyer and these drafts are not legal advice.

- [ ] Give the four pages (`/terms`, `/privacy`, `/community-rules`, `/report-a-problem`) to a Nigerian lawyer
      together with this list of questions:
  - Minimum age, and whether parental consent is needed.
  - Your lawful basis for each use of personal data, and whether you must register with the Nigeria Data
    Protection Commission or appoint a data protection officer.
  - Where the hosting and database providers store data, and what transfers outside Nigeria require.
  - Your duties and risks as a platform that shows user posts (including about security and politics): takedown
    timelines, right of reply, and what to do when authorities ask for user information.
  - The wording of the disclaimer, limits on responsibility, governing law and courts.
- [ ] Apply the lawyer's changes (the wording is in `src/app/terms/page.tsx`, `privacy/page.tsx` and
      `community-rules/page.tsx`; you can edit them in GitHub's browser editor, or ask me to). Update
      `LEGAL_LAST_UPDATED` in `src/lib/legal/config.ts`.
- [ ] Only then set `NEXT_PUBLIC_LEGAL_REVIEWED=yes` and redeploy. This removes the draft notices.

## E. People and moderation

The forum publishes posts the moment they are sent. Safety depends on people.

- [ ] Name at least **two moderators**. Each gets their own sign-in under `REVIEWER_CREDENTIALS` (see `docs/ADMIN_GUIDE.md`).
- [ ] Agree who checks `/review → Community` and how often. Suggested: at least morning and evening, every day,
      and straight away when the webhook alert arrives. Takedown requests and "about me" reports go first.
- [ ] Agree what you do when a report involves real danger (call 112 / police) or a child.
- [ ] Write down who answers the contact email and the problem reports, and within how many days.
- [ ] Try the whole moderator routine once with test posts before launch (section F).

## F. Test it yourself before opening it (30 minutes, on a phone and a computer)

- [ ] `/community` loads. Post a report with a state and local government. It appears.
- [ ] Vote, comment with each stance, reply to a comment, flag a post.
- [ ] Post a test scam message such as "double your money, send me your BVN": it is held, you see a notice under
      Replies, and it appears in `/review → Community` as held by the automatic check. Approve it, then remove it.
- [ ] Create an account (tick the agreement), sign out, sign in on a second device, and see your post as yours.
- [ ] Turn on the map's **Community** button: your test report appears at its local government. Click it.
- [ ] Open **Report a problem**, send a test takedown request that includes a post link. In `/review → Community`
      use **Remove that post**, then **Mark handled**. Check your Discord/Slack alert arrived.
- [ ] Open `/terms`, `/privacy`, `/community-rules` from the scale icon in the top bar and from the footer.
- [ ] If you turned photos on: post one in `review` mode, approve it, check it shows.
- [ ] Switch `COMMUNITY_POSTING=off`, redeploy, confirm posting stops; switch it back.
- [ ] Look at the setup address answer: `communityLaunch.readyForPublicLaunch` should be `true`.

## G. Launch

- [ ] Start small: invite 20 to 50 people with photos off. Watch `/review` closely for a week.
- [ ] Then widen the invitation. Re-check the moderator routine each week.

## H. Weekly routine

- [ ] Clear `/review → Community` (held posts, flags, problem reports). Note repeated problems for the rules page.
- [ ] Look at the Supabase database size and your backup status.
- [ ] Review the alert channel and the contact inbox.

## I. Emergency runbook

- **Pause new posts and comments** (reading and voting continue): set `COMMUNITY_POSTING=off`, redeploy.
- **Switch the whole forum off** (pages, map layer and posting all disappear; problem reports and `/review` keep
  working): set `COMMUNITY_ENABLED=off`, redeploy. Use this if you must act before you can review what is there.
- **Take down one post:** open the problem report (or flagged item) in `/review → Community` and use **Remove that
  post** or **Remove**. The author is told. Removed posts are deleted for good after 90 days.
- **Close an abusive account:** in Supabase → SQL editor run (replace `the_username`):
  `update community_accounts set locked_until = now() + interval '100 years' where username = 'the_username';`
  then
  `delete from community_sessions where account_id = (select id from community_accounts where username = 'the_username');`
  The person is signed out and cannot sign in. Their old posts stay until you remove them. They can still post
  without an account, so also remove the posts you need gone.
- **A person asks for their data to be deleted or shown:** accounts can be deleted by the person in the account
  menu. For everything else use the privacy request in the problem reports. Posts made without an account cannot
  be matched to a person; remove the specific posts they point to.
- **A bad deploy:** in Vercel → Deployments, open an earlier good deployment and choose **Promote to Production**.
- **Authorities or a lawyer contact you about a post:** do not delete anything yet. Take advice, then use the
  removal steps above (removal keeps a copy for 90 days).

## K. Getting ready for many visitors

Where the code stands: the page and the data endpoints now keep a short-lived shared copy of the data (30 seconds by
default), so a crowd of visitors costs one database read, not one each. The page loads at most the 2,000 most recently
updated reports and says so on screen if older ones are left out. A refresh that fails is covered by the last good copy
for up to five minutes. **None of this has been tested under heavy traffic**, so do the load test below before a big
announcement. What you do outside the code:

- [ ] **Move Vercel to a paid plan before real launch.** The free Hobby plan is for personal, non-commercial use only,
      and sub-daily scheduling on Vercel's own cron needs a paid plan. Pro is about US$20 a month at the time of writing:
      check vercel.com/pricing. Turn on spend alerts or a spend limit under **Settings → Billing**.
- [ ] **Move Supabase to the Pro plan** (about US$25 a month at the time of writing: check supabase.com/pricing). The free
      plan has a 500 MB database, **pauses a project after a week with no activity** and has **no backups**. Pro adds
      daily backups, no pausing, a larger database and more data transfer.
- [ ] **Put Vercel's functions in the same region as your database.** In Supabase, **Project Settings → General** shows
      the region. In Vercel, **Settings → Functions → Function Region**, pick the nearest match (for example Frankfurt,
      Paris or London for a European Supabase). Your first collector run executed in Washington, D.C.; if the database is
      in Europe every query crosses the Atlantic and pages feel slow.
- [ ] **Upstash**: the free Redis plan allows about 500,000 commands a month. Each limited request uses a couple, so
      heavy traffic can pass it. Switch to pay-as-you-go (about US$0.20 per 100,000 commands at the time of writing) and
      set a monthly budget cap.
- [ ] **Buy a domain** and add it in Vercel (**Settings → Domains**). Set `NEXT_PUBLIC_SITE_URL` to it, and set up a real
      mailbox on it for `NEXT_PUBLIC_CONTACT_EMAIL`.
- [ ] **Uptime alerts**: a free monitor such as UptimeRobot pointed at `https://YOUR-SITE/api/system/health`, with an
      alert to your phone or email. Also switch on failure notifications for both cron-job.org jobs.
- [ ] **Load test it** (a free tool such as k6 or loader.io): about 100 then 500 visitors for a minute on the home page
      and `/api/events`. While it runs, watch Supabase (**Reports → Database**) for CPU and connections and Vercel
      **Logs** for errors. Repeat after any plan change.
- [ ] **Watch the database size** in Supabase every week. The collector adds reports every day.
- [ ] **Set up the admin console** and train the moderators: see `docs/ADMIN_GUIDE.md`.

Settings you may tune later (leave them alone at first):

| Setting | Default | What it does |
| --- | --- | --- |
| `SNAPSHOT_CACHE_SECONDS` | 30 | How long the page's data is reused (0 to 300). Lower means fresher but more database work. |
| `SNAPSHOT_MAX_EVENTS` | 2000 | The most reports loaded into the dashboard (200 to 20000). Higher means a heavier page. |

## J. Honest limits to keep in mind

- Posts are not read before they appear; the automatic checks are small and can be wrong.
- Votes and accounts can be gamed by a determined person. Scores are opinion.
- A forgotten account password cannot be reset (no email).
- There is no automatic scanning of photo contents. Keep photos off or in `review`.
- Phone notifications were not tested on a real phone; test them yourself before offering them.
- The map shows local-government or state centre points, not exact incident locations.
- The site has been tested with automated tests and a stand-in database, not under heavy traffic. If a post goes
  viral, watch database load in Supabase and ask for help early.
- The dashboard is built in the browser from a bounded list of the most recent reports, not from the whole archive.
  Counts and charts cover the reports loaded (the page says when older ones are left out). A full historical view
  would need the server to do the counting, which is a larger piece of work.
