# Going live (no terminal needed)

You need three free accounts: **Supabase** (database), **Vercel** (hosting, already used for this site) and **cron-job.org** (a free scheduler). About 30 minutes.

## 1. Create the database (Supabase)

1. Create a project at supabase.com. Choose a region near Nigeria's users and **write down the database password**.
2. Open the project's **Connect** (or Database settings) page and copy two connection strings:
   - **Transaction pooler** (port 6543): this becomes `DATABASE_URL`.
   - **Session pooler** or **Direct connection** (port 5432): this becomes `MIGRATION_DATABASE_URL`. Setup needs it because the transaction pooler can reject some setup statements.
3. Replace `[YOUR-PASSWORD]` in both strings with your password.

## 2. Add settings in Vercel

Project → Settings → Environment Variables. Add these for **Production**, then **redeploy**.

| Name | Value |
|---|---|
| `NSM_MODE` | `production` |
| `NSM_REPOSITORY` | `postgres` |
| `DATABASE_URL` | the transaction pooler string |
| `MIGRATION_DATABASE_URL` | the session pooler or direct string |
| `DATABASE_SSL` | `require` |
| `DATABASE_POOL_MAX` | `1` |
| `CRON_SECRET` | a long random password (see below) |

**Making `CRON_SECRET`:** use your password manager's generator (32 or more characters, letters and numbers). With a terminal you can run `npm run secrets:generate` instead. Keep it private: anyone with it can trigger your scheduled jobs.

The news side publishes automatically and needs no reviewer. The **community forum does need moderators** (`REVIEWER_CREDENTIALS` and `REVIEWER_SESSION_SECRET`) and a few more settings before you invite the public: follow `docs/LAUNCH_CHECKLIST.md` after this guide.

## 3. Set up the database (one request)

In cron-job.org create a job (it will also be your scheduler): URL `https://YOUR-SITE/api/cron/setup`, request method `GET`, and under *Advanced → Headers* add `Authorization` = `Bearer YOUR_CRON_SECRET`. Use **Execute now** and open the job history to read the answer.

- First send it with `?dry=1` on the end to see what is pending and a **configuration review** that lists anything missing by name.
- Then run it without `?dry=1`. A good answer says `"status": "ready"`, applied migrations and `"states": 37`.
- Running it again is safe: it applies nothing twice.

(With a terminal, `npm run golive:check` gives the same review, and `npm run db:setup:registry` does the setup.)

## 4. Turn on the AI (optional but recommended)

Without it, articles are sorted by the built-in rules only. Add these in Vercel and redeploy. Use any model that follows JSON instructions; put the provider's model name in `AI_MODEL`.

| Provider type | Settings |
|---|---|
| OpenAI | `AI_PROVIDER=openai`, `AI_API_KEY=...`, `AI_MODEL=...` |
| Any OpenAI-compatible service (Groq, OpenRouter, a hosted open model) | `AI_PROVIDER=openai-compatible`, `AI_BASE_URL=https://.../v1`, `AI_API_KEY=...`, `AI_MODEL=...` |

Each article is one paid model call; `AUTOPUBLISH_AI_PER_RUN` (default 10) caps calls per run. The AI cannot invent a location: its answer is thrown away unless the place it quotes appears word for word in the article.

## 5. Schedule the collector

In cron-job.org create a second job: `https://YOUR-SITE/api/cron/ingest?background=1`, every **15 minutes**, with the same `Authorization: Bearer YOUR_CRON_SECRET` header. Each run reads the sources, sorts and publishes (see AUTOPUBLISHING.md).

Keep `?background=1` on the end. A run takes 35 to 55 seconds, and the free cron-job.org plan gives up after 30 seconds and reports "Failed (timeout)". With `?background=1` the site answers straight away (`202 accepted`) and finishes the run in the background, so the job shows green. The results then appear in the Vercel **Logs** and on the **Sources** tab instead of in cron-job.org. Without it the collector still works, but cron-job.org marks every run as failed.

## 6. Check it worked

- `https://YOUR-SITE/api/system/health` shows the data is live.
- The **Sources** tab lists every source and its health after the first runs. Some feeds may fail at first: they are skipped, retried, and paused if they keep failing.
- Events appear on the map after the first run or two.

## 7. Make sure no demo data is used

With `NSM_MODE=production` and `NSM_REPOSITORY=postgres` the site cannot show demo data: it refuses to use the built-in demo snapshot, and it refuses a database that contains demo records. These three checks prove it on the live site:

1. `https://YOUR-SITE/api/system/health` says `"mode": "production"`, `"repository": "postgres"` and `"sources": { ... "demo": 0 ... }`.
2. The top bar status says **Data connected** or **Degraded** (never **Demo · static**), and there is no striped "DEMO DATA" bar across the top.
3. The `?dry=1` setup answer shows **Live mode** as ok. If it says the site treats your `NSM_MODE` as demo, the value is misspelled: it must be exactly `production`.

Never run `npm run db:seed:demo` against your live database. Setup does not, and the live site will refuse to load if demo records are ever put there.

### What you will see on the first day

After setup and before the first collector run has published a report, the site is live but empty. The top shows a blue "LIVE · NO REPORTS PUBLISHED YET" strip, the numbers are zero, and the coverage note says "No reports published yet". That is normal. Reports start to appear after the first one or two collector runs (every 15 minutes). If nothing appears after about an hour, open the **Sources** tab and `https://YOUR-SITE/api/system/health` to see which part is not connected.

## 8. The community forum and legal pages

The forum, the legal pages and the moderator console are covered in `docs/LAUNCH_CHECKLIST.md`. Do not invite the public before you have worked through it.

## If something goes wrong

- **Stop publishing at once:** set `AUTOPUBLISH=off` in Vercel and redeploy. Collection continues, publishing stops.
- **Remove a publisher** (for example if they object): set `INGESTION_DISABLE=slug` (comma separated for several, slugs are on the Sources tab) and redeploy.
- **Setup says it failed:** the answer names the failing step. The most common cause is using the transaction pooler for `MIGRATION_DATABASE_URL`: use the session pooler or direct string.
