# Discusr

Discusr is a discussion and debate platform for theology. It is open to every faith and to none, including atheists, agnostics, and Asian traditions. There is no statement of faith. The interface is a mobile-first layout in the spirit of X, without sports, news, GIFs, live video, a calendar, entertainment, or trending topics.

Moderation is done by AI. There is no human moderator role in the product. An operations view exists only to inspect suspensions.

The Discusr Seal is earned from real activity. It cannot be bought, and neither can the gold checkmark. Paid plans are monthly Stripe subscriptions that raise the post character limit. Without `STRIPE_SECRET_KEY`, those plans stay "Coming soon".

The live site is https://discusr.com, hosted on Render. Production never creates demo accounts.

## Stack

- React and Vite for the interface that was already in the mockup
- Node.js with Express for the API and for serving the built app
- SQLite for local development (`node:sqlite`, no extra database to install)
- Postgres when `DATABASE_URL` is set
- scrypt password hashes and httpOnly session cookies
- Images on local disk in development, or S3-compatible storage when those env vars are set

## Run it locally

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The first boot creates `data/discusr.db`, seeds sample people and posts, and prints a sample login.

The sample logins below are for **local development only**. They are never created when `NODE_ENV=production`, and a production boot deletes any that an earlier deploy created.

```text
elenavoss@discusr.example
discusr-demo
```

Ops review, which is not a moderator role and is hidden from the public directory:

```text
ops@discusr.example
discusr-demo
```

`SEED_PASSWORD` only changes these local sample accounts. Delete `data/discusr.db` and run `npm run seed` to seed again. `npm run seed -- --force` wipes local data first and refuses to run when `NODE_ENV=production`.

```bash
npm test
npm run build
npm start
```

`npm start` serves the built app. Set `NODE_ENV=production` yourself if you run `node server/index.js` directly. The start script already does.

## What works

- Sign up, log in, log out, email verification, and password reset
- Profiles, avatar and banner upload with the existing cropper, and follows
- Latest and Following feeds, posts, replies, threads, likes, reposts, bookmarks, and Well argued
- Explore by tradition and topic, and search for people and posts
- Notifications and direct messages
- In-composer profanity warning. Posting a curse word does not publish it and records a strike. Three active strikes suspend the account
- Seal progress from account age, clean days, substantive posts, and Well argued marks from other traditions
- Appeals are stored. Sending one does not by itself change a strike or a suspension
- A pricing page at `/pricing` with Free (140 characters), Plus ($2.99, 500), Pro ($9.99, 10,000), and Premium ($19.99, 20,000). When Stripe is configured, Subscribe starts Checkout and Manage subscription opens the customer portal. A lifetime complimentary plan is stored in `users.comp_plan` and is checked before Stripe fields, so webhooks cannot downgrade it. Startup grants @cheese4yooh Premium for life, and grants Premium for life to the Discusr Admin account (`michael.perry@theboaco.com` with `is_admin` set). The Seal and the gold checkmark are not part of any plan or those grants
- Sign-up requires confirmation that the person is at least 16 and agrees to the community rules
- Suspension review at `/admin` for the admin account

## Environment

Copy `.env.example` to `.env`. The app reads the process environment. You do not need a dotenv loader if you export the variables yourself.

| Variable | Purpose |
| --- | --- |
| `PORT` | Default `5173` |
| `APP_URL` | Public origin used in email links |
| `DATABASE_URL` | Postgres connection string. If it is unset, SQLite is used |
| `DATABASE_SSL` | Set to `require` for managed Postgres |
| `DISCUSR_DB` | SQLite file path |
| `SEED_PASSWORD` | Password for the local development sample accounts. Ignored in production |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Private admin login. When both are set, startup creates or updates Discusr Admin (@discusr) with the gold seal and the gold checkmark as the default avatar. If either is missing, no admin is created. The password must be 8 to 200 characters and is never logged |
| `SESSION_DAYS` | Session lifetime |
| `STRIKE_LIMIT` | Active strikes before suspension. Default `3` |
| `VIOLENCE_POLICY` | `block`, `strike`, or `suspend` for threats of violence. Default `block` |
| `QUOTE_EXCEPTION_SCOPE` | `all_traditions` or `church_fathers` |
| `REINSTATE_RESOLVES_STRIKES` | `1` clears active strikes when ops sets reinstated or active |
| `RESTRICTED_CAN_POST`, `RESTRICTED_CAN_DM`, `RESTRICTED_CAN_REACT` | What a restricted account can still do after a cited violation |
| `REQUIRE_EMAIL_VERIFICATION` | `1` blocks posting and messages until the email is verified. In production, when `RESEND_API_KEY` or `EMAIL_WEBHOOK_URL` is set and this variable is unset, posting requires a verified email. The bootstrapped admin is already verified and is exempt. Without a mail provider, verification is not required |
| `SEAL_ACCOUNT_DAYS`, `SEAL_CLEAN_DAYS`, `SEAL_SUBSTANTIVE_POSTS`, `SEAL_OTHER_TRADITIONS`, `SEAL_MIN_WORDS` | Seal thresholds. Defaults match the progress card: 90, 90, 50, 3, 40 |
| `EMAIL_FROM` | From address |
| `RESEND_API_KEY` | Sends through Resend if set |
| `EMAIL_WEBHOOK_URL`, `EMAIL_WEBHOOK_AUTH` | POSTs `{ from, to, subject, text }` to your own mail hook |
| `MODERATION_API_KEY`, `MODERATION_API_URL`, `MODERATION_MODEL`, `MODERATION_VISION_MODEL` | OpenAI-compatible chat API. Defaults are `https://api.openai.com/v1/chat/completions` and `gpt-6-luna`. Vision falls back to `MODERATION_MODEL`. Change the URL and model for xAI, Gemini's OpenAI endpoint, or any other compatible provider |
| `MODERATION_REASONING_EFFORT` | Sent as `reasoning_effort`. For model names starting with `gpt-5` or `gpt-6` the default is `none`. Those requests use `max_completion_tokens` (4096) instead of `max_tokens` |
| `MODERATION_TIMEOUT_MS` | Moderation request timeout. Default `15000` |
| `POSTS_PER_MINUTE`, `POSTS_PER_HOUR` | Posting speed limit per user, including replies. Defaults `10` and `100` |
| `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`, `S3_ENDPOINT`, `S3_PUBLIC_URL` | S3-compatible uploads. `S3_PUBLIC_URL` is required when a bucket is set |
| `STRIPE_SECRET_KEY` | Stripe secret key. When it is unset, paid plans stay "Coming soon" and the app still boots. Prefer a restricted key |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for `POST /api/stripe/webhook`. The route reads the raw body and rejects a bad signature |
| `STRIPE_PRICE_PLUS`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_PREMIUM` | Monthly price IDs. Defaults are Plus `price_1UmDk7E4Dm0D8kUY2TAwdVQe` ($2.99, 500 characters), Pro `price_1UmDkZE4Dm0D8kUYrRfEiFxR` ($9.99, 10,000), Premium `price_1UmDkeE4Dm0D8kUY7vRfhrlo` ($19.99, 20,000). Free stays 140. Only an `active` or `trialing` subscription uses the paid limit. A non-empty `comp_plan` (Plus, Pro, or Premium) is used first, including when there is no Stripe customer. Startup sets `comp_plan` to `premium` for the handle `cheese4yooh`, matched without regard to case, and for `michael.perry@theboaco.com` when `is_admin` is set. Neither grant changes the Seal or `gold_seal` |

Without a mail provider, verification and reset links are printed in the server log and appended to `data/outbox.jsonl`. Outside production, the API also returns `devVerifyUrl` or `devResetUrl` so you can open the link on your machine. Those fields are omitted when `NODE_ENV=production`.

When `MODERATION_API_KEY` is set, the model is the judge for profanity, disguised profanity, whether a quotation is genuine, and threats of violence. The deterministic list still runs first and is the fallback if the model call fails. The default model is `gpt-6-luna` at `https://api.openai.com/v1/chat/completions`. gpt-5 and gpt-6 requests send `reasoning_effort` (default `none`) and `max_completion_tokens`. `MODERATION_VISION_MODEL` falls back to `MODERATION_MODEL`. Another OpenAI-compatible provider is a URL and model change.

Mild words such as damn, crap, hell, darn, heck, and suck are not curse words. Theological words such as hell, damnation, and damned are not curse words either. Plurals, -ing/-er/-ed forms, spaced letters, repeated letters, leetspeak, and Unicode lookalikes are. Display names and locations use the same curse rules. Handles and display names may not imitate admin, Discusr, moderator, staff, or similar official names. The bootstrapped admin account is the exception.

A curse word only inside a quote is allowed when the model says the quotation is genuine and adds to the discussion. Church fathers and well-known theologians and Reformers (Luther, Calvin, Wesley, Aquinas, and others) count. A citation that merely contains a name is not enough while the model is configured. Without a key, the citation has to match one of those names plus a work, verse, or title. A curse in the writer's own words is still a strike. Each curse word is a strike, and an evident workaround counts. Three active strikes still suspend the account, and appeals are unchanged.

Threats of violence are not published. They count as a strike and show up in suspension review. `VIOLENCE_POLICY=suspend` also suspends on the first threat. There is no hate-speech or harassment rule.

Profile photos are checked with the vision model: a real photo of a person, or an accepted religious symbol in any form. Anything else is rejected. With no API key, the upload is stored for review and is not published. Decisions are listed in suspension review.

A suspended account cannot edit its profile. Posts and replies are limited to 10 a minute and 100 an hour per user.

Faith tags are only the main beliefs: Christianity, Judaism, Islam, Hinduism, Buddhism, Sikhism, Taoism, Atheism, Agnosticism, and Other, or none. Startup rewrites older subgroup tags to the main belief, and unknown tags to Other.

## Account states

`active`, `suspended`, `reinstated`, `restricted`, and `deactivated` all exist. Suspension at the strike limit is automatic and is pending investigation. The investigation ends in one of three outcomes: reinstated (no violation found), restricted (a violation was found and is cited), or deactivated (an egregious or habitual violation, which is cited). Restricted and deactivated require that citation in suspension review, and the account holder sees it. Reinstated needs no citation. What a restricted account can still do is the env flags above. Reinstatement does not mean the strike never happened: the Seal still waits out the clean-day window from the strike's date.

## The Seal

A profile receives the Seal only when every threshold is met at once: account age, days since the latest strike (or the whole account age if there has never been one), substantive posts and replies at or above `SEAL_MIN_WORDS`, and Well argued reactions from members of enough other traditions. Suspended and deactivated accounts do not show it. Nothing in the API sells or grants it.

The bootstrapped admin (Discusr Admin, @discusr) shows that same seal in gold. The gold seal is not earned and cannot be granted to anyone else. The admin's default profile picture is `public/seal-gold.png` (the same mark as `public/seal-gold.svg`). A picture the admin uploads later is left in place.

Sample sealed members meet those counts because the seed includes older substantive posts that are stored but not shown in the feed. Elena Voss is short of the Seal: one recent strike, 38 substantive posts, and Well argued marks from two other traditions. That is the progress card.

## Deploying later

Do not deploy this, and do not attach a domain, until it has been tested. When that time comes, the Dockerfile builds the client and runs `node server/index.js`. Put the app behind one Node service and a managed Postgres database. Set `NODE_ENV=production`, `APP_URL`, `DATABASE_URL`, `DATABASE_SSL=require`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the private admin login, and the mail and storage variables you actually use. Demo accounts are never seeded in production.

With `NODE_ENV=production`, every startup deletes the seeded demo accounts (emails ending in `@discusr.example`) together with their posts, reactions, follows, direct messages, sessions, strikes, appeals, and account events. Replies written by real accounts under a deleted demo post are kept and moved up so they stay reachable. The step does nothing when no demo accounts exist. Changing `ADMIN_PASSWORD` and restarting changes the admin password.

Fly.io: `fly launch` with the Dockerfile, then `fly postgres create` or an external database, then set the secrets with `fly secrets set`. Do not run those commands as part of bringing this repository up for review.

Render: a Web Service from the Dockerfile, plus Render Postgres, with the same env vars. The health check path is `/api/health`. For live subscriptions set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `APP_URL=https://discusr.com`. The webhook endpoint is `https://discusr.com/api/stripe/webhook` for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`. In production, Checkout and the portal send people back to `https://discusr.com`.

Railway: a service from the Dockerfile and a Postgres plugin. Railway injects `DATABASE_URL`. Set `DATABASE_SSL=require` if the host requires TLS.

`docker compose up` in this repo starts only Postgres, for people who want to try `DATABASE_URL=postgres://discusr:discusr@localhost:5432/discusr`. It does not publish the site.

## Tests

```bash
npm test
npm run check:moderation
```

The test suite covers profanity, obfuscation, the quote exception, threats, signup and sessions, strikes through suspension, reinstatement, avatar upload, follows, Well argued, search, and direct messages.

## Still unfinished

- Appeals are stored and visible in suspension review. Nothing reviews them automatically. There are no human moderators. Deadlines for an appeal are not set.
- Without a moderation API key, a quote is allowed or refused from the citation, not from a judgment that the words are a real quotation.
- Sign-up records that the person confirmed they are at least 16. Copyright takedowns and strike expiry are not automated here.
- Serious safety cases other than threats of violence are not a separate enforcement system.
- Sample follower and reaction counts are the real rows in the database, so they are smaller than the illustrative numbers in the old mockup.
