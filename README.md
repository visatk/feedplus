# 📡 FeedPulse — RSS/Atom reader for Telegram Serverless

Subscribe to any feed or website; get **one beautiful digest every 24 hours**. Runs entirely on
[Telegram Serverless](https://core.telegram.org/bots/serverless) — no server, no npm packages at runtime.
New users are pre-subscribed to **https://blog.google/rss/**.

## Deploy

```bash
# 1. @BotFather → your bot → Serverless → turn ON, copy the CLI access token
npm install
npx tgcloud login      # paste the token
npx tgcloud push       # code + schedules
npx tgcloud migrate    # create tables (confirm the safe changes)
npx tgcloud tasks      # shows the 3 schedules and their next run
```
Open your bot and send `/start`. The command menu registers itself on the first message.

## What it does

| Command | |
|---|---|
| `/start` `/help` | Welcome / how it works |
| *(paste any link)* or `/add <url>` | Subscribe. Accepts feed URLs **or normal websites** (feed auto-discovery) |
| `/list` | Manage subscriptions (paged, per-feed detail, unsubscribe with confirm) |
| `/digest` | Digest now (falls back to the latest stories if nothing is new) |
| `/discover` | One-tap catalog (`lib/config.js → CATALOG`) |
| `/brief` | Headline **widget** (rich-card fallback) |
| `/settings` | Delivery hour + timezone (or rolling 24h), stories per feed, summaries, images, widget, pause |

## Telegram-native design

- **Rich messages** (`sendRichMessage`, Bot API 10.x): headings, tables, `<details>`, expandable quotes, pull quotes,
  hero images, hashtags from feed categories, in-body `<tg-button-row>` (📖 Read / 🔗 Copy link).
- **`<tg-time format="r">`** — relative ages ("3 hours ago") rendered in each user's own locale and timezone.
- **Colored inline keyboards** (`style`): 🔵 primary = navigation · 🟢 success = add/on/confirm · 🔴 danger = remove/pause.
- **Widget** (`sendWidget`, 10.4): collapsible headline card, ~1.9 KB raw / ~0.7 KB compressed (limit 4 KB).
- Streaming `<tg-thinking>` draft while a feed is being resolved, 👀→🔥 reactions, typing action, RTL flag per language.
- Every message degrades automatically: **rich → rich without images/buttons → classic HTML** (never an error to the user).

## ⚠️ Widgets: current Telegram status

The Bot API docs say production allows widgets in private chats, but as of early Dec 2026 several reports
(including a Bot API maintainer's reply on `tdlib/telegram-bot-api`) say general bots get
`400 INPUT_MEDIA_WIDGET_NOT_ALLOWED`. FeedPulse handles both worlds: it tries the widget, caches a refusal for 6 h
(`cache` key `widget:blocked`), and carries on with the rich digest. `/brief` then shows the rich-card version.
When Telegram re-enables widgets, they start working with no code change.

## Architecture

```
tgcloud/
├─ schema.js            users · feeds · subs · items   (no foreign keys; cursor = last delivered items.id)
├─ handlers/            message · callback_query · my_chat_member   (only these 3 update types are delivered)
├─ tasks/
│  ├─ dispatch.js       schedule */10: claim due users (compare-and-set) → send digest; self re-enqueues for backlog
│  ├─ pollFeeds.js      schedule */30: poll feeds with subscribers (~2h cadence, ETag/If-Modified-Since, back-off)
│  └─ cleanup.js        schedule daily: prune old stories, sweep orphans
└─ lib/
   ├─ feedparse.js      dependency-free RSS 2.0 / RDF / Atom parser + feed auto-discovery
   ├─ doc.js            block model → rich HTML *and* classic HTML renderers, keyboard helpers
   ├─ screens.js        every view as a pure function
   ├─ tg.js · store.js · feeds.js · digest.js · flows.js · time.js · util.js · config.js
```
Digest semantics: a digest contains stories newer than each subscription's cursor, ordered newest-first, up to
*stories per feed*, with "+N more" for the rest. Days with nothing new send nothing. Long digests are split into
messages of 6 stories. Stories older than 10 days are never ingested, so a re-listed old post can't be re-delivered.

## Tests

```bash
npm install && npm test     # Node ≥ 22.13
```
Runs the **real** handlers, tasks and SQL against an in-memory SQLite (Drizzle) shim of the SDK, with fake Telegram and
HTTP: onboarding, polling/304/back-off, digest splitting & cursors, widget probe + size (zlib-9), fallbacks, every
callback, settings/timezone math, blocking, rate limiting, plus a validator that all generated rich HTML uses only
documented tags and that callback data stays ≤ 64 bytes.

**Not verified against the live platform:** the shim mirrors the documented SDK/Drizzle behaviour, but run
`npx tgcloud run handlers/message '{ chat:{id:1,type:"private"}, from:{id:1,first_name:"T"}, text:"/start" }'`
once after deploying. Only the default feed URL was checked live; the other `CATALOG` URLs are validated when a user
taps them (a dead one just shows a friendly error).

## Tuning
`lib/config.js`: default feed, catalog, per-user feed cap, batch sizes, poll cadence, widget toggle.
Custom emoji / `icon_custom_emoji_id` need a Premium bot owner — not used by default.
