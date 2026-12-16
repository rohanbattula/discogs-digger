# Discogs Digging App: Requirements

A mobile-first app for digging through Discogs sellers' **electronic vinyl** on the go: sign in, pick a seller, filter their stock by style, condition, price and more, and audition records back to back like a playlist. Layout and feel are modeled on Apple Music.

**Scope: Vinyl + Electronic genre only.** Anything that isn't both is dropped during sync and never shown.

## Platform constraints (read first)

These are facts about the APIs this app depends on. They drive the architecture.

1. **The Discogs API has no cart endpoints.** Nothing reads a user's cart or adds to it. The app keeps its own local "Crate", and Buy hands off to the real Discogs listing page in a signed-in in-app browser, where the user taps Discogs' own Add to Cart.
2. **The Discogs seller inventory endpoint barely filters.** `GET /users/{username}/inventory` supports only `status`, `sort` and `sort_order`. Its listings include price, condition, a format string, year and artist/title, but **not** genre, style, label, country or video links.
3. **The Discogs rate limit is about 60 requests a minute when signed in.** Fetching each release one at a time is far too slow (a seller with 5,000 records would take about 80 minutes).
4. **Fix for 2 and 3:** a Supabase backend built from Discogs' monthly **data dumps**, holding only Electronic vinyl releases. The app looks up release details in batches from Supabase instead of calling Discogs once per release.
5. **Audio comes only from the YouTube videos attached to each release.** Playback uses the official YouTube iframe player and **keeps going in the background and with the screen locked**, with lock-screen controls (P0).

## Architecture

```
Discogs monthly dump (releases.xml.gz)
        │  monthly GitHub Action: stream → parse → keep Electronic + Vinyl
        ▼
Supabase Postgres  ── releases table + get_releases(ids[]) function
        ▲
        │  batch lookup (500 IDs per call)
Mobile app (Expo RN) ── Discogs API (OAuth, inventory, wantlist, fallback lookups)
        │
        └─ in-app browser (signed in to discogs.com) for Buy / Add to Cart
```

---

## Backend requirements (Supabase)

### B1. Dump pipeline
- B1.1 Runs as a GitHub Actions workflow on a monthly schedule, plus a manual trigger. It finds the latest `discogs_YYYYMMDD_releases.xml.gz` at `https://data.discogs.com/`.
- B1.2 Streams download → gunzip → XML parse in one pass without saving the decompressed file (the full dump won't fit on an Actions runner's disk). Use a fast streaming parser: Python `lxml.etree.iterparse` with element clearing, or Rust/Go if Python runs too slowly.
- B1.3 **Keeps a release only if** `genres` contains `Electronic` AND some `format` has `name="Vinyl"`. Everything else is thrown away.
- B1.4 For each kept release, extracts:
  - `id`, `title`, `artists` (display string), `year`, `country`. Title and artists repeat what the inventory returns, but they're kept so the release table works on its own (search, Crate and detail screens without a seller sync). They're the first fields to drop if the table goes over the plan's size limit.
  - `labels` (name + catno, first 3), `styles` (as an int[] referencing a `styles` lookup table)
  - `format_descriptions` (for example `12"`, `LP`, `EP`, `33 ⅓ RPM`, `Reissue`, `Limited Edition`)
  - `video_ids` (11-character YouTube IDs pulled from the video URLs, in order), plus video titles
  - `master_id`
- B1.5 Bulk loads with `COPY` into a staging table, builds the indexes, then swaps it in for the live table in a single transaction, so the app never sees a half-loaded table.
- B1.6 Records `dump_date`, `max_release_id` and row count in a `dump_meta` table.
- B1.7 Fails loudly (the workflow fails and you get a notification) if the row count changes by more than 20% from the previous month.

### B2. Schema & size
- B2.1 Tables: `releases`, `styles(id smallint, name text)`, `dump_meta`.
- B2.2 Keep rows compact: no images, no tracklist, no credits (the app fetches those from Discogs only when a release detail screen opens). Check the total size, including indexes, against your Supabase plan's database limit and say in the README which plan it needs.
- B2.3 Primary key on `releases.id`. A GIN index on `styles` is optional, and only needed if you later search on the server.

### B3. Lookup API
- B3.1 A Postgres function `get_releases(ids bigint[])` returning compact rows, called through Supabase RPC. Accepts up to 500 IDs per call.
- B3.2 Read-only: RLS enabled, the anon role may only execute `get_releases` and read `styles` / `dump_meta`. Nothing can write except the pipeline's service key, stored as a GitHub secret.
- B3.3 Responds in under 300ms for a 500-ID batch.

---

## Functional requirements (app)

### 1. Authentication
- FR-1.1 Sign in with Discogs OAuth 1.0a through a browser auth session.
- FR-1.2 Store tokens in secure storage (`expo-secure-store`).
- FR-1.3 Show the signed-in identity (`GET /oauth/identity`).
- FR-1.4 Sign out clears the tokens and cached user data, and optionally clears the in-app browser's cookies.
- FR-1.5 If a call returns 401, prompt the user to sign in again without losing what they were doing.

### 2. Sellers
- FR-2.1 Add a seller by typing a username or pasting a Discogs seller, listing or shop URL; the app extracts the username.
- FR-2.2 Seller list on Home: avatar, username, rating, number of **electronic vinyl** items (once synced), when it was last synced.
- FR-2.3 Pin and remove sellers; removing one deletes their cached data.
- FR-2.4 Sellers from the Crate show up automatically as suggested sellers.

### 3. Inventory sync
- FR-3.1 Download the seller's inventory page by page (100 per page, `status=For Sale`) through the throttled Discogs queue.
- FR-3.2 **First filter (as soon as each page arrives):** drop listings whose format string isn't vinyl, using the inventory's `release.format` / `description`.
- FR-3.3 **Second filter (via Supabase):** look up the remaining release IDs with `get_releases`, 500 at a time.
  - Found → the listing is kept and filled in with styles, label, country, format descriptions and videos.
  - Not found and `release_id <= max_release_id` → not Electronic vinyl, so drop it.
  - Not found and `release_id > max_release_id` (added since the last dump) → fall back to Discogs `GET /releases/{id}` in the background, then apply the same Electronic + Vinyl check.
- FR-3.4 Show sync progress (pages done out of total, items kept) and let the user cancel. Kept items show up as they arrive.
- FR-3.5 Incremental re-sync: add new listings and remove ones that sold or were taken down.
- FR-3.6 Store everything in SQLite on the phone (`expo-sqlite` or `op-sqlite`). Inventory older than 24h is marked stale but still usable; filled-in release details are cached until the next dump date.
- FR-3.7 Goal: a seller with 5,000 listings is fully synced and filterable in under 2 minutes.

### 4. Filtering & sorting (all done on the phone)
- FR-4.1 Filters:
  - **Style** (several at once, Electronic styles only, for example Deep House, Techno, Minimal, Dub Techno, Electro, Breakbeat, Ambient)
  - **Format**: 12", 10", 7", LP, EP, Single, and Reissue / Original press, Limited, White Label (from format descriptions)
  - **Media condition** and **sleeve condition** (minimum grade)
  - **Price range** (seller's currency and converted to the user's currency)
  - **Year range / Decade**
  - **Label**, **Country**
  - **Has playable audio**
- FR-4.2 Free-text search across artist, title, label and catalog number.
- FR-4.3 Sort by price, date listed, condition, year, artist, title.
- FR-4.4 Filter chips along the top open a filter panel; results update live in under 100ms for 10k items.
- FR-4.5 Save a filter for a seller as a named "Dig", for example "Dub techno 12\" VG+ under $15".
- FR-4.6 The style list shows only styles that exist in the current seller's synced inventory, with counts.

### 5. Playback (background playback is P0)
- FR-5.1 Player: `react-native-youtube-iframe`, kept mounted in one persistent player that sits above the navigation, so audio doesn't restart when you change screens or the list re-renders.
- FR-5.2 Queue: turn the current filtered results into a queue. Play in order or shuffle.
- FR-5.3 Play a single track (video) or all of a release's videos in order.
- FR-5.4 Controls: play/pause, next track, **next release** (skip the rest of the record), previous, scrub bar.
- FR-5.5 Mini-player bar above the tab bar. Swipe up for the full Now Playing screen: artwork, artist/title, track name, seller price and condition, and Like / Pass / Add to Crate / Buy.
- FR-5.6 Keep the screen awake while something is playing (`expo-keep-awake`).
- FR-5.7 Keep playing when the app goes to the background or the screen locks, through the whole queue, including moving on to the next track and record. A "Play in background" setting (on by default) switches back to pausing on leave and resuming at the same track and position.
- FR-5.8 Videos that won't play (removed, private, region-blocked, not embeddable) are skipped automatically, logged, and the listing is marked "no audio".
- FR-5.9 Load the next item's details and video in advance so the gap between tracks stays short.
- FR-5.10 The lock screen and Control Center show the current record and offer Play/Pause, Previous and Next (not 10-second skips); headphone and Bluetooth buttons use the same controls. Out of scope: pulling audio out of YouTube.
- FR-5.11 In the background, a video that errors or never starts is skipped within about 5 seconds, so the queue doesn't stall and iOS doesn't suspend the app during the silence.

### 6. Triage, Crate & Buy
- FR-6.1 Like / Pass on any listing, from the list (swipe gestures) or from Now Playing. Passed items can be hidden.
- FR-6.2 Crate: a saved list of liked listings kept on the phone, grouped by seller, with item count and subtotal per seller.
- FR-6.3 The Crate checks each listing's status when opened and flags items that have sold or been taken down.
- FR-6.4 **Buy → in-app browser handoff:** opens `https://www.discogs.com/sell/item/{listing_id}` in an in-app browser (`react-native-webview` in a modal sheet) with **persistent cookies**, so the user signs in to discogs.com once and stays signed in. The user taps Discogs' own **Add to Cart**, then swipes the sheet down to get back to digging, with playback and scroll position kept.
- FR-6.5 The in-app browser has a toolbar with Close, Back, Reload, "Open cart" (`https://www.discogs.com/sell/cart`) and Open in Safari.
- FR-6.6 The app must **not** run scripts on Discogs pages or click anything for the user.
- FR-6.7 Optional: add a release to the user's Discogs wantlist (`PUT /users/{username}/wants/{release_id}`).

### 7. Release detail
- FR-7.1 Artwork gallery, tracklist with a play button for each video, label/catalog number, year and country. Images and tracklist come from Discogs `GET /releases/{id}` only when this screen opens, and are then cached.
- FR-7.2 Every listing of this release across the user's tracked sellers, with price and condition side by side.
- FR-7.3 Link to the release page on Discogs.

### 8. Loading & error states
**Loading (grey placeholders):**
- FR-8.1 Every screen and list item that loads data shows grey placeholders shaped like the real content: an artwork square, title/artist bars, price/condition chips. Real data replaces them in place.
- FR-8.2 **No layout shift:** placeholders have exactly the same size and position as the real content, so nothing jumps when data arrives and scroll position doesn't move. FlashList rows keep a fixed height whether loading or loaded.
- FR-8.3 A row fills in piece by piece as its data arrives: inventory fields (title, artist, price, condition) show first; style/label chips stay grey until the Supabase lookup returns; artwork fades in when the image loads.
- FR-8.4 A subtle shimmer on placeholders is optional. It must turn off when Reduce Motion is on, and must not affect scrolling performance.
- FR-8.5 Cached data shows immediately with no placeholder. A background refresh updates it silently; only a small "Updating…" note appears in the header.
- FR-8.6 Placeholders appear only if loading takes longer than about 150ms, so fast loads don't flash grey.
- FR-8.7 Now Playing / mini-player: grey artwork and text placeholders while the next video loads; the play button shows a spinner state.

**Errors:**
- FR-8.8 **Inline errors** for a single item or section (artwork failed, release details failed): a small "Couldn't load · Retry" in place of the placeholder. The rest of the screen keeps working.
- FR-8.9 **Full-screen errors** only when the screen can't show anything (no cache and no network, seller not found): an illustration, a plain-language reason and a Retry button.
- FR-8.10 **Background failures** (sync page failed, Supabase lookup failed, rate limited) show a dismissible banner with what happened and when it will retry automatically, for example "Discogs is rate-limiting, resuming in 30s".
- FR-8.11 Empty states are separate from errors: "No records match these filters", with Clear filters; "This seller has no electronic vinyl".
- FR-8.12 Playback errors auto-skip (FR-5.8) and show a short toast: "Skipped: video unavailable".
- FR-8.13 Sign-in expired: a modal asking to sign in again that brings you back to the same screen.

---

## Nonfunctional requirements

### Stack
- NFR-1 React Native with Expo (dev client), TypeScript in strict mode.
- NFR-2 Expo Router (native stack plus bottom tabs).
- NFR-3 `@shopify/flash-list`, `react-native-reanimated`, `react-native-gesture-handler`, `expo-image`, `react-native-webview`.
- NFR-4 State: React state + `useReducer`, shared through Context. No Zustand or Redux. TanStack Query for server state, SQLite for persisted data, `@supabase/supabase-js` for the lookup RPC only.
  - Split the player into separate contexts: `PlayerStateContext` (queue, current item, playing/paused) and `PlayerActionsContext` (a dispatch that never changes), so components that only send commands never re-render.
  - Playback position: the scrub bar / progress components ask the player for `getCurrentTime()` themselves (about every 500ms, only while visible) and keep it in local `useState`. Position is not part of the shared player state, so list rows that highlight the current track only re-render when the track changes.
  - Filter state lives in a reducer at the seller screen; derived results are memoized.
- NFR-5 Background audio comes from the YouTube iframe player kept running in the background (see `docs/background-playback.md`); no audio extraction and no separate audio player.
- NFR-6 Backend: Supabase Postgres; the pipeline lives in `/pipeline` in the same repo (monorepo: `/app`, `/pipeline`, `/supabase` migrations).

### Performance
- NFR-7 Scroll at 60fps (120fps on ProMotion) through lists of 10k+ items; no dropped frames during track changes.
- NFR-8 **Latency: as low as possible, with these limits as the minimum bar** (measured at p95 on an iPhone 12 / Pixel 6 class device, LTE where it says network):

  | Interaction | Budget |
  |---|---|
  | Cold start → Home interactive (cached sellers shown) | < 1.5s |
  | Warm start / return from background | < 300ms |
  | Screen transition starts after a tap | < 100ms (the animation starts right away and never waits for data) |
  | Screen with cached data fully rendered | < 200ms |
  | Filter / sort / search applied (10k items) | < 100ms |
  | Like / Pass / add to Crate shows on screen | < 50ms (updated instantly, saved in the background) |
  | Supabase `get_releases` batch (500 IDs) | < 300ms server-side |
  | Discogs page fetch (network) | first placeholder replaced < 1s |
  | Release detail (not cached) | content < 1s; cached: immediate |
  | Tap track → audio | < 1.5s; next track in a queue < 500ms (preloaded) |
  | Buy → Discogs listing visible in the in-app browser | < 2s |

- NFR-8.1 **Show first, fetch second:** every screen renders from the local cache (SQLite / TanStack Query) right away, then refreshes in the background. Never block a screen on a network call when cached data exists.
- NFR-8.2 **Prefetching:**
  - Start fetching release detail when the user presses down on a row, before the tap completes.
  - Fetch the next inventory page before the user scrolls to the end of the list.
  - Preload the next 1–2 queue items' videos and artwork.
  - Warm the YouTube player at app launch.
  - Download thumbnails for visible rows plus one screen ahead.
- NFR-8.3 **Optimistic updates** for every action the app controls on the phone (like/pass, Crate, saved Digs, settings).
- NFR-8.4 **Keep connections cheap:** reuse a single Supabase client and HTTP connection, and run independent requests in parallel up to the rate limit. Never chain requests one after another when they don't depend on each other.
- NFR-8.5 Keep the JS bundle and startup work small: load screens other than Home only when first opened, and defer anything not needed for the first screen until after it renders.
- NFR-8.6 **Measure it:** a dev-only performance overlay or logs showing time-to-render per screen and fetch timings, so each budget above can be checked. Any regression past a budget is treated as a bug.
- NFR-9 The player must survive navigation, list re-renders and opening or closing the in-app browser without re-mounting the iframe.
- NFR-10 Run the heavy sync and filter work off the UI thread, or in small batches.

### Reliability & network
- NFR-11 One Discogs request queue that watches the `X-Discogs-Ratelimit-*` headers, backs off and retries on 429/5xx, and cancels requests when the user leaves the screen that needed them.
- NFR-12 Supabase lookups retry with backoff. If Supabase is down, sync falls back to the Discogs API for the items on screen and shows a "limited filtering" banner.
- NFR-13 Offline: cached sellers, inventory, filters, Crate and release details all work without a connection. Playback needs a connection.
- NFR-14 Every failure shows a clear message with a retry.

### UX (modeled on Apple Music)
- NFR-15 Large titles that collapse as you scroll, an artwork-led grid / list toggle, and a translucent blurred mini-player and tab bar.
- NFR-16 Now Playing opens with a swipe up and closes by dragging down; the background takes its color from the artwork.
- NFR-17 Haptics on like/pass/skip, light and dark mode, Dynamic Type.
- NFR-18 Tabs: **Home** (sellers & saved Digs), **Search**, **Crate**, **Settings**.

### Accessibility (P1, not required for v1)
- NFR-19 Later: VoiceOver / TalkBack labels, a full contrast audit. For v1, just use 44pt tap targets and don't do anything that would make adding labels hard later.

### Security & privacy
- NFR-20 The Discogs consumer key/secret and the Supabase service key are kept out of the repo (env config / GitHub secrets). Only the Supabase anon key ships in the app.
- NFR-21 Discogs tokens live only in secure storage. No analytics or tracking.

### Quality
- NFR-22 Unit tests for: the Electronic + Vinyl filter in the pipeline (using sample XML fixtures), the on-phone filter engine, queue/shuffle logic, the rate-limit queue, the URL → username parser, and the found / dropped / fallback rules in FR-3.3.
- NFR-23 A mock Discogs API (MSW or fixtures) and a seeded local Supabase (`supabase start`) for development.
- NFR-24 CI runs typecheck, lint, tests, and the pipeline against a small sample dump.

---

## Build order (milestones)

0. **Data backend:** Supabase project, schema migrations, the dump pipeline (test on a sample, then run the full dump), the `get_releases` function, and a size check.
1. **App foundation:** Expo setup, navigation shell, Discogs OAuth, secure storage, the throttled Discogs queue, the Supabase client.
2. **Inventory sync:** paginated sync, the vinyl filter, the Supabase lookup and fallback, SQLite cache. *Riskiest part of the app; build and test it first.*
3. **Filtering & lists:** filter engine, filter panel, FlashList results, saved Digs.
4. **Player:** persistent iframe player, queue/shuffle, mini-player, Now Playing, auto-skip on errors.
5. **Triage, Crate & Buy:** like/pass, Crate grouped by seller, the in-app browser handoff with persistent cookies, listing status checks.
6. **Polish:** Apple Music styling, haptics, performance profiling against NFR-7 to NFR-10.
7. **Later (P1):** accessibility pass (NFR-19).

## Out of scope (v1)
- Any genre other than Electronic, and any format other than vinyl
- Pulling audio out of YouTube to play it outside the iframe player
- Reading or editing the real Discogs cart through the API, running scripts on Discogs pages, and checking out inside the app
- Searching the whole marketplace across all sellers
- Selling or managing inventory
