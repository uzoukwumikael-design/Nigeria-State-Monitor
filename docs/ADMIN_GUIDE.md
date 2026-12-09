# Admin guide: setting up and running the moderator console

The admin console is at **`https://YOUR-SITE/review`**. It is where trained people look after the community forum
(held posts, flags, photos, problem reports) and the news pipeline (candidates, duplicates, publication,
verification). The public never sees it, and it is not listed in search engines.

There is no separate admin database or user screen. Admins are defined by one setting in Vercel, and every action
they take is recorded against their ID.

## 1. Decide who the admins are

- Start with **two people**, so someone can cover illness and holidays.
- Each person gets their **own ID and their own secret**. Never share one login.
- An ID is 3 to 64 characters: small letters, digits, dots, underscores or hyphens, starting with a letter or digit.
  Examples: `amaka.desk`, `tunde.night`. Use something that tells you who acted when you read the history.

## 2. Create the secrets

1. For each admin, use a password generator to make a secret of **24 or more characters, with no spaces**.
2. Make one more random string of **32 or more characters, with no spaces**. This is the "session secret". It signs
   the sign-ins and is not given to admins.
3. Store all of them in a password manager. Give each admin only their own secret, privately (not in a group chat).

## 3. Put them into Vercel (or cPanel)

On Namecheap, add them under cPanel → Setup Node.js App → your app → Add Variable, then Restart (see `docs/NAMECHEAP.md`).
The file `docs/secret-generator.html` makes correctly formatted values in your browser: open it by double-clicking.

In Vercel go to **Settings → Environment Variables** (Production) and add:

| Name | Value |
| --- | --- |
| `REVIEWER_CREDENTIALS` | `amaka.desk:AMAKAS_24_PLUS_CHAR_SECRET,tunde.night:TUNDES_24_PLUS_CHAR_SECRET` |
| `REVIEWER_SESSION_SECRET` | the 32+ character random string |

The format is `id:secret`, with a comma between people and no spaces anywhere. Then go to **Deployments**, open the
three dots on the newest one and choose **Redeploy**.

## 4. Sign in

1. Open `https://YOUR-SITE/review`.
2. Enter your ID and your secret.
3. You stay signed in for **8 hours**, then sign in again.
4. If it says the console is not configured, a setting is missing or a secret is too short. The setup address
   (see `docs/GO_LIVE.md`) lists exactly what is wrong under `communityLaunch → reviewers`.

## 5. What the tabs are for

| Tab | What you do there |
| --- | --- |
| **Community** | Problem reports first (takedown requests and "about me" go to the top), then held posts, flagged posts and photos waiting for approval. Approve or remove, with an optional note. The authors are told. |
| **Candidates** | Articles the collector captured, with its suggested category and state. Accepting only resolves the candidate. |
| **Clusters** | Near-duplicate reports of the same story, checked against published events. |
| **Publication** | Accepted candidates not yet published. Here a person sets the severity and the reason. |
| **Verification** | Moves a published event between single-source, multiple-source, corroborated and so on, based on independent sources. |

Publishing news is **automatic** (see `docs/AUTOPUBLISHING.md`), so Candidates, Clusters and Publication are mostly
for exceptions, and for severity 4 and 5, which software never assigns. **The Community tab is the one that needs
attention every day.**

## 6. A daily routine

1. Open **Community**. The badge on the tab counts what is waiting.
2. Handle **takedown requests** and **"about me"** reports first. For a report that links a post, use **Remove that
   post**, then reply to the person if they left contact details, then **Mark handled**.
3. Go through held and flagged posts: **Approve** (or "Keep up") if it is fine, **Remove** if it breaks the
   Community rules.
4. Check photos waiting for approval, if photos are on.
5. Look at the reviewer alert channel (Discord or Slack) for anything urgent.

If something involves danger to a person or a child, tell the police (112) before anything else.

## 7. Adding, removing and rotating admins

- **Add someone:** add `id:secret` to `REVIEWER_CREDENTIALS` and redeploy.
- **Remove someone:** delete their `id:secret` from the setting and redeploy. Their access ends at once, even if they
  are signed in, because their ID is checked on every request.
- **Change someone's secret:** change it in the setting and redeploy. This does not sign out someone already signed in
  (it lasts at most 8 hours). To sign **everyone** out now, also change `REVIEWER_SESSION_SECRET`.
- **A secret leaked:** change that person's secret **and** `REVIEWER_SESSION_SECRET`, then redeploy.

## 8. Things an admin cannot do from the console

- There is no screen to add or remove admins, reset secrets, or close a community account. Admins are managed in
  Vercel, and abusive accounts are closed with the short database command in `docs/LAUNCH_CHECKLIST.md` (section I).
- Every action records the admin's ID and optional note. That history cannot be edited from the console.

## 9. Keep it safe

- Use a different secret for every person and never reuse a password.
- Only open `/review` on devices you trust, and sign out on shared computers.
- Do not paste secrets into chat, email or screenshots.
- Review who is on the list every few months and remove anyone who has left.
