# Discusr

A front-end mockup of Discusr, a social platform for theological discussion and debate. Discusr is owned by Michael E. Perry. There is no backend. People, posts, messages, and notifications are sample data in the browser.

The site is open to every faith and to none. It is not a Christians-only community and it does not ask for a statement of faith.

## Run it

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The layout is designed at phone width first (about 390px). At 1280px and wider it becomes three columns: navigation, the feed, and a rail with search, debate topics, and people to follow.

```bash
npm run build
npm run preview
```

## What you can click through

- Home, with For you and Following
- A post and its reply thread
- The composer: text, an image, quote a source, a 300-word free-tier counter, and an inline warning if the text contains a curse word
- Explore: search people, posts, and topics, and browse debate topics by tradition
- Notifications, including Strike 1 of 3 for profanity, which opens the rules
- Messages, bookmarks, profiles, and settings
- Light, dark, and system appearance
- The Discusr Seal, earned and never bought, plus a Well argued reaction
- Edit profile, including a profile photo and banner crop kept for the session
- The community rules draft

You are signed in as Elena Voss (`@elenavoss`). Her strike count shows on her own profile and in Settings, and not on anyone else's profile.

Nothing you post is sent to a server. It lasts until you reload the page.
