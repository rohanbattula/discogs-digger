# Digger: product decisions (from the requirements interview, 2026-12-14)

Source spec: `docs/REQUIREMENTS.md`. These answers settle its open points.
Mockups: https://claude.ai/artifact/2dwvvo52SZkX9uTuDwPWx8 (design canvas, one artboard per screen; source in `design/mockups/`).

## Decided
| Topic | Decision | Consequence for the build |
|---|---|---|
| Audience | Personal / TestFlight; not going public soon | Accept the shortcuts that only matter for a public release: a hidden YouTube player while collapsed, and the Discogs consumer secret in the app binary. "Digger" stays a working name. |
| YouTube player | Now Playing shows artwork; tapping it flips to the live video | The iframe stays mounted (NFR-9) and is hidden while collapsed. |
| Like vs Crate | Like == Add to Crate (one heart) | Now Playing actions: Like, Pass, Buy. The separate "Add to Crate" button in FR-5.5 goes away. |
| Pass | Hides the release at every seller | Passed release IDs are stored, not listing IDs. A "Show passed" toggle lives in filters and settings. |
| Search tab | Synced stock across tracked sellers | Changed 2026-12-14 from "synced stock + the whole catalog": catalog search needed a 180 MB trigram index plus the title and artist columns, which kept the database off Supabase's free plan. Search runs on the phone. Add to wantlist lives on release detail. |
| Discogs web sign-in | Safari view by default (2026-12-20) | Buy opens in the Safari view (SFSafariViewController): Google sign-in works there and is remembered, so Add to Cart stays signed in. The WebView sheet with the custom toolbar (FR-6.5) stays as a Settings choice ("Built-in"); Google blocks its sign-in page inside WebViews. Was: WebView sheet by default, Safari view as the fallback. |
| Supabase plan | Free | Measured 2026-12-14: 1,427,529 releases, 704 MB with catalog search, so over the free 500 MB. Dropping search and its columns brings it under; the monthly load updates rows in place, because building a second copy would push the database past 500 MB and make it read-only. Real size after the change is still to be measured. |
| Excluded styles | Drop a release when it has at least one style and all of its styles are in: Hard Trance, Psy-Trance, Goa Trance, Euro Trance, Pop Rock, Indie Rock, Alternative Rock, Europop, Soundtrack, Schlager, Darkwave, Hardcore, Hard House, Gabber, Happy Hardcore, Hardstyle, Jumpstyle, Speedcore, Synth-pop, New Wave | Applied in the pipeline parse (`EXCLUDED_STYLES`), so these never reach the database. A release with any other style ("Synth-pop, Electro") or no styles stays. Measured: 1,269,089 releases, 435 MB (was 1,427,529 / 478 MB), so it fits Supabase Free. |
| Background playback | P0 from 2026-12-15: keep playing in the background and on the lock screen | Replaces the foreground-only rule (FR-5.7, FR-5.10, NFR-5). A script in the YouTube frame keeps the page looking visible and restarts the video when iOS pauses it on the way out; lock-screen Previous/Next drive the queue. Works in Expo Go, whose Info.plist already declares background audio; `UIBackgroundModes: audio` is in app.json for a future development build. Personal use, so YouTube's embed terms aren't a constraint. Details: `docs/background-playback.md`. |
| v1 extras | Skim mode, "New since last visit", Heard/seen markers | Skim: start at N% and auto-advance after N seconds (defaults 30%, 20s). New: compare listing IDs with the previous sync. Heard: a local played set, shown dimmed. |
| Not in v1 | Grouping copies of one release at a seller | |
| Exchange rates | One daily feed; approximate is fine | Fetch once a day, cache it, and show converted prices with "≈". |
| Theme | Dark only in v1 | Light mode is P1, built later from the same tokens. NFR-17's light mode moves to P1. |
| Big sellers | Sellers can hold up to 50k electronic records; support for them is P1 | v1 keeps the specced on-phone sync (FR-3). Faster sync for big sellers comes later. |
| UI copy | Only information the user needs | No taglines, reassurance or explanations of how the app works inside the UI. Empty states and errors say what happened, plus an action. |

## Seller refresh (M2)
Listings are cached in SQLite on the phone (FR-3.6), so a seller always opens from the cache. Only the first sync
reads the whole inventory. When the cache is over 24h old, opening the seller refreshes it like this:
1. **New listings:** fetch the inventory sorted newest first (`sort=listed&sort_order=desc`) and stop at the first
   listing already stored. That's usually 1–2 requests.
2. **Gone listings:** page 1's `pagination.items` is the seller's total, so gone = stored + new − total. If it's 0,
   the refresh is done.
3. **Lazy status checks:** when some listings are gone, check one with `GET /marketplace/listings/{id}` only when it
   matters: opening the Crate (FR-6.3), before Buy, and when the record comes up in the queue. Mark it sold or removed
   there.
4. **Full pass:** only when gone listings pass 5% of the stock, or on "Full refresh". This also picks up price edits on
   older listings. Until then, Buy shows the live price on the listing page.
5. Release details from `get_releases` stay cached until the next dump date, so a refresh only looks up new release IDs.

## Risks to check early
- **Inventory paging cap: confirmed 2026-12-14.** A seller with 39,722 listings served page 100 and refused page 101 with HTTP 403 "Pagination above 100 disabled for inventories besides your own". v1 syncs the newest 10,000 listings and marks the seller as capped. Earlier notes: Discogs forum threads report that paging past 100 pages (10,000 items) is refused for inventories other than your own: "Pagination above 100 disabled for inventories besides your own". Staff later said a fix lifted it, but the threads are undated. Test this in M2 against a seller with more than 10k listings before building on it. If the cap holds, options for P1 are fetching several sort orders (listed, price, artist, label, catno, each ascending and descending) to cover more of the stock, or a server-side sync of tracked sellers into Postgres. Sources: https://www.discogs.com/forum/thread/822005, https://www.discogs.com/forum/thread/778418.
- **Sync time.** Release lookups in Postgres are cheap: 50k IDs is 100 `get_releases` calls of 500. The bottleneck is reading the seller's listings from Discogs, which aren't in the data dump, at about 60 requests a minute and 100 listings a page. 60k listings take about 10 minutes.

## Assumptions in the mockups (not confirmed yet)
- iOS-first visual language; Android gets the same layout.
- Sleeve grades "Generic / No cover / Not graded" sit outside the minimum-grade scale, behind a switch "Include generic or no sleeve".
