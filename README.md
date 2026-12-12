# Discusr

Discusr is a discussion and debate platform for theology. It is open to every faith and to none, including atheists, agnostics, and Asian traditions. There is no statement of faith. The interface is a mobile-first layout in the spirit of X, without sports, news, GIFs, live video, a calendar, entertainment, or trending topics.

Moderation is done by AI. There is no human moderator role in the product. An operations view exists only to inspect suspensions.

The Discusr Seal is earned from real activity. It cannot be bought. There is no payment path.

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
- Appeals are stored. What happens to them is still to be defined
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
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Private admin login. When both are set, startup creates or updates that account as an admin (display name "Discusr Admin", handle @discusr). If either is missing, no admin is created. The password must be 8 to 200 characters and is never logged |
| `SESSION_DAYS` | Session lifetime |
| `STRIKE_LIMIT` | Active strikes before suspension. Default `3` |
| `VIOLENCE_POLICY` | `block`, `strike`, or `suspend` for threats of violence. Default `block` |
| `QUOTE_EXCEPTION_SCOPE` | `all_traditions` or `church_fathers` |
| `REINSTATE_RESOLVES_STRIKES` | `1` clears active strikes when ops sets reinstated or active |
| `RESTRICTED_CAN_POST`, `RESTRICTED_CAN_DM`, `RESTRICTED_CAN_REACT` | Placeholder policy for the restricted state |
| `REQUIRE_EMAIL_VERIFICATION` | `1` blocks posting and messages until the email is verified |
| `SEAL_ACCOUNT_DAYS`, `SEAL_CLEAN_DAYS`, `SEAL_SUBSTANTIVE_POSTS`, `SEAL_OTHER_TRADITIONS`, `SEAL_MIN_WORDS` | Seal thresholds. Defaults match the progress card: 90, 90, 50, 3, 40 |
| `EMAIL_FROM` | From address |
| `RESEND_API_KEY` | Sends through Resend if set |
| `EMAIL_WEBHOOK_URL`, `EMAIL_WEBHOOK_AUTH` | POSTs `{ from, to, subject, text }` to your own mail hook |
| `MODERATION_API_KEY`, `MODERATION_API_URL`, `MODERATION_MODEL` | Optional OpenAI-compatible chat model for workaround detection and the quote exception |
| `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION`, `S3_ENDPOINT`, `S3_PUBLIC_URL` | S3-compatible uploads. `S3_PUBLIC_URL` is required when a bucket is set |

Without a mail provider, verification and reset links are printed in the server log and appended to `data/outbox.jsonl`. Outside production, the API also returns `devVerifyUrl` or `devResetUrl` so you can open the link on your machine. Those fields are omitted when `NODE_ENV=production`.

Without `MODERATION_API_KEY`, every post, reply, message, bio, and appeal is still checked by the deterministic profanity detector (leet speak, spacing, symbols, repeated letters) and a narrow threat detector. Theological words such as hell, damnation, and damned are not curse words. A curse word only inside a quote is allowed when the citation matches a church father plus a work or verse, or, in the default `all_traditions` scope, a recognized sacred text. A curse in the writer's own words is still a strike. The model, when configured, can allow a genuine attributed quotation the list does not know, or reject a fake one. If the model call fails, the deterministic result stands.

Threats of violence are not published. By default they are recorded as safety reports and do not add a profanity strike. `VIOLENCE_POLICY=strike` or `suspend` changes that. There is no hate-speech or harassment rule in the product.

## Account states

`active`, `suspended`, `reinstated`, `restricted`, and `deactivated` all exist. Suspension at the strike limit is automatic. The other transitions are chosen in suspension review. The rules draft still marks reinstated, restricted, and deactivated as "to be defined", so their exact consequences are the env flags above, not a finished policy. Reinstatement does not mean the strike never happened: the Seal still waits out the clean-day window from the strike's date.

## The Seal

A profile receives the Seal only when every threshold is met at once: account age, days since the latest strike (or the whole account age if there has never been one), substantive posts and replies at or above `SEAL_MIN_WORDS`, and Well argued reactions from members of enough other traditions. Suspended and deactivated accounts do not show it. Nothing in the API sells or grants it.

Sample sealed members meet those counts because the seed includes older substantive posts that are stored but not shown in the feed. Elena Voss is short of the Seal: one recent strike, 38 substantive posts, and Well argued marks from two other traditions. That is the progress card.

## Deploying later

Do not deploy this, and do not attach a domain, until it has been tested. When that time comes, the Dockerfile builds the client and runs `node server/index.js`. Put the app behind one Node service and a managed Postgres database. Set `NODE_ENV=production`, `APP_URL`, `DATABASE_URL`, `DATABASE_SSL=require`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the private admin login, and the mail and storage variables you actually use. Demo accounts are never seeded in production.

With `NODE_ENV=production`, every startup deletes the seeded demo accounts (emails ending in `@discusr.example`) together with their posts, reactions, follows, direct messages, sessions, strikes, appeals, and account events. Replies written by real accounts under a deleted demo post are kept and moved up so they stay reachable. The step does nothing when no demo accounts exist. Changing `ADMIN_PASSWORD` and restarting changes the admin password.

Fly.io: `fly launch` with the Dockerfile, then `fly postgres create` or an external database, then set the secrets with `fly secrets set`. Do not run those commands as part of bringing this repository up for review.

Render: a Web Service from the Dockerfile, plus Render Postgres, with the same env vars. The health check path is `/api/health`.

Railway: a service from the Dockerfile and a Postgres plugin. Railway injects `DATABASE_URL`. Set `DATABASE_SSL=require` if the host requires TLS.

`docker compose up` in this repo starts only Postgres, for people who want to try `DATABASE_URL=postgres://discusr:discusr@localhost:5432/discusr`. It does not publish the site.

## Tests

```bash
npm test
npm run check:moderation
```

The test suite covers profanity, obfuscation, the quote exception, threats, signup and sessions, strikes through suspension, reinstatement, avatar upload, follows, Well argued, search, and direct messages.

## Still unfinished

- The written policy for reinstated, restricted, and deactivated is still the placeholder in the community rules. The states and the env flags exist so a later decision can be applied without a rewrite.
- Appeals are stored and visible to ops. Nothing reviews them. There are no human moderators, and the rules leave the appeals process undefined.
- Without a moderation API key, a quote is allowed or refused from the citation, not from a judgment that the words are a real quotation.
- Minimum age, copyright takedowns, and strike expiry are still undefined in the rules and are not automated here.
- Serious safety cases other than threats of violence are not a separate enforcement system.
- Sample follower and reaction counts are the real rows in the database, so they are smaller than the illustrative numbers in the old mockup.
