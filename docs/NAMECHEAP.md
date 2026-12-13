# Hosting on Namecheap

The site can run on Vercel (as now) or on Namecheap. The code is the same; only how it is packaged differs. Nothing
here changes the Vercel deployment: the Namecheap build is switched on only by the workflow below.

## Which Namecheap product?

| Product | Good for | Watch out for |
| --- | --- | --- |
| **Shared hosting** (Stellar and similar), with cPanel "Setup Node.js App" | A soft launch with a small invited group | Shared plans cap CPU, memory and processes. If cPanel → **Resource Usage** shows limit faults, or visitors see 503 errors, move to a VPS. |
| **VPS** | A real public launch with many users | You manage a server (section 7), or ask someone to. |

Pick the data centre closest to your Supabase region: every page reads the database, so distance adds delay.

## 1. Build the upload package (no terminal)

1. In GitHub open the repository → **Settings → Secrets and variables → Actions → Variables** and add (only the ones you have):
   `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_OPERATOR_ADDRESS`, `NEXT_PUBLIC_CONTACT_EMAIL`,
   `NEXT_PUBLIC_LEGAL_REVIEWED`, `NEXT_PUBLIC_MIN_AGE`, `NEXT_PUBLIC_TAKEDOWN_DAYS`, `NEXT_PUBLIC_GOVERNING_LAW`.
   These are written into the pages when they are built, so changing one means building the package again.
2. Open the **Actions** tab → **Namecheap package** → **Run workflow**. It takes a few minutes.
3. Open the finished run and download **nigeria-state-monitor-namecheap** at the bottom (a zip, about 90 MB unpacked).
   It is kept for 14 days.

## 2. Create the app in cPanel

cPanel → **Setup Node.js App** → **Create application**:

- Node.js version: **22** (20 also works).
- Application mode: **Production**.
- Application root: a new folder such as `nsm`. **Not** `public_html`.
- Application URL: your domain.
- Application startup file: `app.js`.

## 3. Upload the package

1. cPanel → **File Manager** → open the `nsm` folder. If a `node_modules` shortcut or a sample `app.js` is already
   there, delete them.
2. Upload the zip and use **Extract** so that `app.js`, `server.js`, `package.json`, `node_modules`, `.next` and
   `public` sit directly inside `nsm`. Delete the zip.
3. **Do not click "Run NPM Install".** Everything the site needs is already inside the package.
4. In **Setup Node.js App** click **Restart**.

## 4. Settings (cPanel → Setup Node.js App → your app → Add Variable)

The same names as in Vercel (see `docs/GO_LIVE.md` and `docs/LAUNCH_CHECKLIST.md`). Press **Save** and **Restart** after any change.

`NSM_MODE=production`, `NSM_REPOSITORY=postgres`, `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `DATABASE_SSL=require`,
`CRON_SECRET`, `REVIEWER_CREDENTIALS`, `REVIEWER_SESSION_SECRET`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`,
`COMMUNITY_ALERT_WEBHOOK_URL`, `NEXT_PUBLIC_SITE_URL`.

One difference from Vercel: set `DATABASE_POOL_MAX=3` (this is one long-running server, not many short ones).
The `NEXT_PUBLIC_…` legal details are **not** set here; they come from the GitHub variables in step 1.

## 5. Scheduled jobs

Either keep your cron-job.org jobs and change only the address to your domain, or use cPanel → **Cron Jobs**. For the
collector, every 15 minutes (replace the two parts in capitals):

```
*/15 * * * * curl -s -m 100 -H "Authorization: Bearer YOUR_CRON_SECRET" "https://YOURDOMAIN/api/cron/ingest?background=1" > /dev/null 2>&1
```

Run the setup address once, as in `docs/GO_LIVE.md`, with `?dry=1` first. The database stays on Supabase, so nothing is
migrated.

## 6. HTTPS and the domain

- cPanel → **SSL/TLS Status** → run **AutoSSL** for the domain, then turn on **Force HTTPS Redirect** (Domains page).
- Set `NEXT_PUBLIC_SITE_URL` (GitHub variable, then rebuild) to the final `https://` address.
- Check `https://YOURDOMAIN/api/system/health` says `production`, `postgres` and `"demo": 0`.

## 7. Updating the site later

1. Put the new files in GitHub, run **Namecheap package** again, download the zip.
2. In File Manager delete the old `.next`, `node_modules`, `public`, `server.js`, `package.json` and `src` folders (keep nothing
   else: your settings live in cPanel, not in files), upload and extract the new zip, then **Restart**.

## 8. VPS instead of shared hosting

Use Ubuntu with Node 22, extract the same package into a folder, then:

```
PORT=3000 NODE_ENV=production pm2 start app.js --name nsm
```

Put Nginx (or Caddy) in front on ports 80 and 443 with a free Let's Encrypt certificate, and give pm2 the settings from
section 4 through its ecosystem file. Everything else, including the jobs, is the same.

## 9. Making shared hosting work (Stellar Business recommended)

Shared plans cap CPU, memory and simultaneous connections, so the site is set to do less work per visitor and per run.
Add these in Setup Node.js App → Add Variable (then Restart):

| Name | Value | Why |
| --- | --- | --- |
| `NODE_OPTIONS` | `--max-old-space-size=768` (use `512` on plain Stellar) | Keeps the site under the plan's memory limit |
| `DATABASE_POOL_MAX` | `2` | Fewer database connections |
| `SNAPSHOT_CACHE_SECONDS` | `120` | Visitors share one database read for two minutes |
| `SNAPSHOT_MAX_EVENTS` | `1000` | Smaller pages and less memory |
| `INGEST_INTERVAL_MINUTES` | `30` | Tells the collector how often it runs |
| `INGEST_CONCURRENCY` | `2` | Fetches two publishers at a time instead of four |
| `AUTOPUBLISH_AI_PER_RUN` | `3` | Fewer AI calls per run (only if AI is on) |

Leave `COMMUNITY_PHOTOS` unset (photos off).

**Collector every 30 minutes** in cPanel → Cron Jobs:

```
*/30 * * * * curl -s -m 100 -H "Authorization: Bearer YOUR_CRON_SECRET" "https://YOURDOMAIN/api/cron/ingest?background=1" > /dev/null 2>&1
```

**Put Cloudflare (free plan) in front**, so images, scripts and map data are served by Cloudflare and never reach your plan:
1. Add the domain at cloudflare.com, then in Namecheap → Domain List → Manage → Nameservers choose Custom DNS and enter the two
   Cloudflare nameservers.
2. In Cloudflare: SSL/TLS → mode **Full**; turn on **Always Use HTTPS**.
3. Caching → Cache Rules → create a rule for URL paths starting with `/_next/static/` or `/data/`: **Eligible for cache**,
   Edge TTL one month. Do not cache anything else, and never `/api/` or `/review`.

**Watch it for the first week:** cPanel → Resource Usage. Any "faults" (memory, CPU, entry processes) mean the plan is too
small: raise `INGEST_INTERVAL_MINUTES` to 60, and if it keeps happening, move to a VPS or Hostinger (nothing else changes).

## If something goes wrong

| What you see | Do this |
| --- | --- |
| "Index of /" at the address | In Setup Node.js App stop the app, then start it again |
| 503 or very slow | cPanel → Resource Usage. Faults mean the plan is too small |
| "Cannot find module" | The zip was not extracted directly into the app folder, or `node_modules` is missing; extract again |
| "Can't acquire lock" | Stop the app, wait a minute, start it |
| Pages show old legal wording | Change the GitHub variable, rebuild the package and upload again |
| Collector says 401 | The `Authorization` header or `CRON_SECRET` does not match |

## What has and has not been tested

The package was built with the same command as the workflow and started through `app.js`: the site, health address,
static files and security headers all answered. It has **not** been run inside Namecheap's cPanel, which controls the
start-up. If the first start fails there, read the log shown in Setup Node.js App and send it to me.
