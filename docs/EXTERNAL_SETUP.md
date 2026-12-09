# Everything outside the code

Things only you can do, in the order that unblocks the most. Tick them off. Each says where the answer goes.
Settings go in Vercel or, on Namecheap, in cPanel → Setup Node.js App (see `docs/NAMECHEAP.md`).

## 1. Name and domain
- [ ] Decide who the operator is: you as a person or a registered company (a lawyer or CAC agent can advise). The legal pages name them.
      → `NEXT_PUBLIC_OPERATOR_NAME`, `NEXT_PUBLIC_OPERATOR_ADDRESS`
- [ ] Buy the domain at Namecheap. Turn on WHOIS privacy and auto-renew.
- [ ] If you stay on Vercel for now: add the domain in Vercel (Settings → Domains) and copy the two DNS records it shows into Namecheap → Domain List → Manage → Advanced DNS.
- [ ] If you host on Namecheap: follow `docs/NAMECHEAP.md`.
- [ ] Set the final `https://` address. → `NEXT_PUBLIC_SITE_URL`

## 2. Email
- [ ] Create `help@yourdomain` (Namecheap email or any mailbox you check daily). → `NEXT_PUBLIC_CONTACT_EMAIL`
- [ ] Decide who reads it and the reply time you can keep (it is promised on the legal pages).
- [ ] Send yourself a test message from outside to confirm it arrives.

## 3. Services (all have free plans to start)
- [ ] **Upstash Redis**: create a database, copy the REST URL and token. → `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`
- [ ] **Discord or Slack webhook** in a private channel only moderators can see. → `COMMUNITY_ALERT_WEBHOOK_URL`
- [ ] **Supabase backups**: open Project Settings and check what your plan backs up. If it is not enough for a public forum, upgrade before launch. Note the database size monthly.
- [ ] **Uptime alerts**: a free monitor (UptimeRobot, Better Stack) on `https://YOURDOMAIN/api/system/health`, alerting your phone and email.
- [ ] **Google Search Console**: add the domain, submit `https://YOURDOMAIN/sitemap.xml`.
- [ ] (Later) **AI sorting**: a provider key. → `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` (see `docs/GO_LIVE.md` step 4).

## 4. Admin
- [ ] Choose at least two moderators. Open `docs/secret-generator.html` on your computer (double-click; it works offline and sends nothing) to make their sign-ins and the other secrets.
- [ ] Put `REVIEWER_CREDENTIALS` and `REVIEWER_SESSION_SECRET` in settings, restart, sign in at `/review`.
- [ ] Keep every secret in a password manager. Give each moderator only their own, privately.
- [ ] Write down who checks `/review → Community`, when, and who handles real danger (112) or a child.

## 5. Legal (needs a Nigerian lawyer)
- [ ] Give the lawyer `/terms`, `/privacy`, `/community-rules`, `/report-a-problem` and the questions in `docs/LAUNCH_CHECKLIST.md` section D.
- [ ] Ask specifically about the Nigeria Data Protection Act 2023: whether you must register with the Nigeria Data Protection Commission, appoint a data protection officer, or handle data held outside Nigeria (Supabase and the host are abroad).
- [ ] Ask about news-publisher content (headlines and links only today) and about user posts on politics and security.
- [ ] Apply the changes, update `LEGAL_LAST_UPDATED`, then set `NEXT_PUBLIC_LEGAL_REVIEWED=yes` and rebuild.

## 6. Before inviting people
- [ ] Run the test list in `docs/LAUNCH_CHECKLIST.md` section F on a phone and a computer.
- [ ] `/api/cron/setup?dry=1` shows `communityLaunch.readyForPublicLaunch: true` and no red lines.
- [ ] A small load check (for example loader.io's free test) against the home page before announcing widely.
- [ ] Start with 20 to 50 invited people, photos off, and watch `/review` daily for a week.

## 7. Plans and costs to expect
- [ ] Vercel's Hobby plan is meant for personal, non-commercial use. Check Vercel's current terms; a public product with users usually needs a paid plan, or move to Namecheap.
- [ ] Supabase free projects are limited in size and pause when idle; check the limits against your expected traffic.
- [ ] cron-job.org free jobs time out after 30 seconds (keep `?background=1`).
