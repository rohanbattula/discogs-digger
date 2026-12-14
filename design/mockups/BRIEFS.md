# Screen briefs (each worker builds only its own section)

All phone screens: 390x844 root, chrome copied from Main.dc.html. Copy mini-player + tab bar markup verbatim where listed
(change only which tab is accent #FF5B2E). Data and names from SPEC.md. Make each screen interactive with local state.

## Worker A: SignIn.dc.html, Home.dc.html, AddSeller.dc.html
SignIn (no tab bar, no mini-player): hero of 3 overlapping die-cut sleeves drawn with divs (slight rotation), app name
"Digger" (40px/700), line "Dig through a seller's electronic vinyl. Hear it, crate it, buy it." Primary accent button
"Sign in with Discogs". Small text: "Opens discogs.com to approve access. Digger reads your identity, the sellers you add
and your wantlist." Interactive: Sign in -> state "Waiting for discogs.com…" (spinner + Cancel) -> after ~2s "Signed in as
rohan.digs" with a "Continue" link to Home.dc.html. Footer 13px: "Data from Discogs. Digger isn't affiliated with Discogs."
Home (Home tab active, mini-player): nav row with "+" add button (aria-label Add seller, link AddSeller.dc.html) and avatar
"RD" circle (link Settings.dc.html). Large title "Home". Section "Sellers": rows (56px avatar circle with initials on a
colored bg, username 16/600, "99.6% · 1,284 electronic vinyl", sync line "Synced 2h ago" or stale "Synced 26h ago · stale"
in #FFD24D, "12 new" pill #4DA3FF, chevron). Pinned seller first with a pin icon. Rows link to Main.dc.html. Interactive:
"Edit" button toggles edit mode: each row shows a pin toggle and a remove button; remove asks inline "Remove
deepcuts_ams? Its cached listings are deleted." Remove / Cancel. Section "Suggested from your Crate": northern_wax row,
"Add" button -> "Added · syncing" (and a link "View" to SellerSyncing.dc.html). Section "Saved Digs": horizontal
scroll-snap cards 160px wide (2x2 mosaic of small sleeves, Dig name, seller, "38 records"), link Main.dc.html.
AddSeller: modal sheet (top 54px gap) over a dimmed Home hint (dark overlay rgba(0,0,0,0.55) over a faint "Home" title).
Sheet header: Cancel (link Home.dc.html), title "Add seller", Add (disabled until valid; when valid a link to
SellerSyncing.dc.html). Input labelled "Username or Discogs link", live parsing on change:
 - plain name or discogs.com/seller/NAME/profile or discogs.com/user/NAME or discogs.com/shop/NAME -> NAME
 - discogs.com/sell/item/2875531 -> show "Looking up the seller of listing 2875531…" for ~1s then resolve to deepcuts_ams
 - anything else non-empty -> inline error #FF7A7A "That isn't a Discogs username, seller, shop or listing link."
Valid -> preview card: avatar, username, "100% · Amsterdam, NL · 4,980 for sale", note "We'll keep only electronic
vinyl when we sync." Under the input, 3 tappable example chips that fill the input: "lowfreq_records",
"discogs.com/seller/northern_wax/profile", "discogs.com/sell/item/2875531".

## Worker B: SellerSyncing.dc.html, FilterPanel.dc.html, Search.dc.html
SellerSyncing (Home tab, mini-player): Main's layout for seller "northern_wax" during first sync. Under title a sync card
(#18181B, radius 12): "Syncing · page 18 of 51" + progress bar, "236 electronic vinyl kept · 1,564 non-vinyl or
non-electronic dropped", step line "Catalog lookup… 4 newer than the Dec 1 dump: checking with Discogs", Cancel button.
Timer advances a page every ~0.8s; kept count rises; finished -> "Synced · 412 electronic vinyl of 5,104 listings" +
link "Open dig" (Main.dc.html). Cancel -> "Paused at page N · Resume". At ~page 26 a rate-limit banner appears for ~6s
counting down "Discogs is rate-limiting. Resuming in 6s" (#FFD24D bg, dark text, dismiss x). Rows below in 3 states with
IDENTICAL 100px geometry to Main rows: (a) full rows, (b) inventory fields shown (title/artist/price/cond) but style tag
pills are grey bars (catalog lookup pending), (c) full skeleton rows (grey 60px square, 3 grey bars, price bar). As pages
advance, rows move from c -> b -> a.
FilterPanel (no tab bar): sheet over dimmed list (top 54px gap). Header: Reset (left), "Filters" (center), Done (right,
link Main.dc.html). Inner scroll. Sections: Style (multi-select chips WITH counts, only this seller's styles, list in
SPEC); Format chips 12" 10" 7" LP EP Single + toggles Original press, Reissue, Limited, White label; Media condition
minimum (segmented Any G+ VG VG+ NM M) and Sleeve minimum (same) + switch "Include generic or no sleeve"; Price: two
number inputs "Min €" "Max €" with converted "≈ $5.40 – $21.60"; Year: decade chips 70s 80s 90s 00s 10s 20s;
Label: field with chosen tokens ("Morrow Tone ×"); Country chips DE UK NL US SE FR; Switches: Has playable audio,
New since last visit, Hide heard, Show passed. Sticky bottom bar: "Save as Dig" (secondary) + "Show N records" (accent
link Main.dc.html) where N recomputes from selections (deterministic fake formula is fine). Save as Dig opens an inline
card: name input prefilled "Dub techno 12in VG+ under €20", Save -> "Saved to Home".
Search (Search tab active, mini-player): large title "Search", search field (value "dub"), segmented control
"Your sellers" | "Catalog". Your sellers: results grouped by release with copies side by side: e.g. "Dub Atlas Vol. 2 ·
Maren Ochs": lowfreq_records €24.00 VG+/VG+, deepcuts_ams €19.00 VG/VG ("Lowest" tag). Also Subsurface EP (1 copy),
Fieldwork (Saoirse Nally, Basalt Dub BD-05, 2 copies). Rows link ReleaseDetail.dc.html. Catalog: every Electronic vinyl
release matching; each row: artwork, title, artist, label · year, right side either "2 sellers" pill or "Not stocked"
+ "Want" button toggling to "On wantlist". Footer 13px: "Catalog from the Discogs data dump of Dec 1, 2026." Empty query:
"Recent" list of 4 past searches with clear button. Interactive: segment switch, typing filters, Want toggles.

## Worker C: NowPlaying.dc.html, Queue.dc.html, ReleaseDetail.dc.html
NowPlaying (no tab bar): full screen, bg gradient from the current record's sleeve color lightened to #0B0B0D.
Top: grabber bar + down-chevron button (link Main.dc.html) + centered small "Playing from lowfreq_records" / "Dub techno
12in VG+ under $15". Big artwork 342x342 die-cut sleeve; tapping it flips to a video panel (black 342x342 area with a
16:9 dark frame, play glyph, text "YouTube player" and a small "Show artwork" button). Below: track "A · Atlas Drift"
20/600, "Maren Ochs — Dub Atlas Vol. 2", meta "Basalt Dub · BD-02 · 2008 · 10\" Limited", listing line "€24.00 ≈ $25.92 ·
VG+ / VG+ · lowfreq_records". Scrub bar (running, elapsed/remaining, tappable to jump). "Track 1 of 2". Controls:
Previous, Play/Pause (64px), Next track, Next record (distinct icon + caption "Next record"). Actions row: Pass (x),
Like (heart; toggles to filled accent "In Crate"), Buy (link BuyBrowser.dc.html). Bottom row: Skim pill ("Skim 30% ·
20s", toggle), Queue (link Queue.dc.html), Release (link ReleaseDetail.dc.html). Interactive: play/pause; next track;
next record switches to the next of 4 records (colors/bg/text change); on any change show ~600ms loading (grey artwork +
grey text bars + spinner in play button) before showing the new item; Pass shows "Passed · hidden at all sellers" and
moves to next record; like toggles.
Queue (no tab bar): screen tinted from current artwork. Header: close chevron (link NowPlaying.dc.html), current item row.
"Playing next" with toggles Shuffle / Repeat / Skim. When Skim on, show settings: Start at 15% 30% 50% (segmented),
Advance after 10s 20s 30s. "This record": B · Low Meridian 7:22. "Up next · from Dub techno 12in VG+ under $15 · 38
records": 6 releases with track counts, first two tagged "Preloaded"; each row has a remove button and a drag handle
glyph. Interactive: shuffle reorders deterministically, remove deletes, skim settings selectable.
ReleaseDetail (Home tab active, mini-player): back link "‹ lowfreq_records" (Main.dc.html). Gallery: horizontal
scroll-snap of 3 drawn images 300px (front die-cut sleeve, label close-up = big circle with text lines, back sleeve with
text-line bars) + page dots. Title "Subsurface EP" 26/700, "Halden Rue", "Morrow Tone · MT-014 · 2003 · Germany",
format chips 12" · EP · 33 ⅓ RPM, style chips Dub Techno · Minimal. Buttons: Play all (accent fill), Like (heart toggle),
Buy (link BuyBrowser.dc.html). Tracklist: A1 Subsurface 6:12, A2 Ballast 5:48, B1 Chamber Echo 7:03, B2 Undertow 6:40
(no video: greyed with "No video"). Tap a track -> it becomes current (accent + eq bars). On mount the tracklist shows a
skeleton for ~900ms, then fills (details fetched when the screen opens). "Copies at your sellers": lowfreq_records
€14.00 VG+/Gen ("This copy"), deepcuts_ams €17.50 NM/VG+, basement_grooves £12.00 ≈ $15.24 VG/VG ("Lowest") each with a
small Buy link. Rows: "View on Discogs" (arrow-up-right icon), "Add to Discogs wantlist" toggle.

## Worker D: Crate.dc.html, BuyBrowser.dc.html, Settings.dc.html
Crate (Crate tab active, mini-player): large title "Crate", subtitle "7 records · 3 sellers · ≈ $142.30". Status line:
on mount "Checking availability…" (spinner ~1.2s) then "Checked just now · 1 sold, 1 no longer listed". Segmented "By
seller" | "Recent". Groups: header with seller name, "3 records · €52.50 (≈ $56.70)", "Open" link (Main.dc.html). Rows:
artwork, title, artist, condition, price, accent "Buy" pill link (BuyBrowser.dc.html). One sold row: dimmed, price struck
through, tag "Sold" (#FF7A7A), "Remove" button; one "No longer listed" row similar. Remove deletes and updates subtotals.
Footer 13px: "You buy on discogs.com. Digger can't see or change your Discogs cart."
BuyBrowser (no tab bar): in-app browser sheet (top 44px gap, behind it the dimmed app). Sheet top: grabber; header row:
Close button (X, link Crate.dc.html), center "discogs.com" with lock icon + small page title, Reload button. A slim pill
under the grabber with eq bars: "Still playing · Atlas Drift". Web content (neutral wireframe, NOT Discogs branding:
grey header bar, image block, text bars, "Halden Rue – Subsurface EP", "€14.00 + shipping", "Media: VG+ · Sleeve:
Generic", seller line, a plain neutral web button "Add to Cart"). Tapping that web button switches content to "Added to
your cart" state (this is the website's own button: the app never clicks for the user). Above the bottom toolbar a line
"Sign-in not working? Open in Safari view" (link-styled button). Bottom toolbar: Back, Forward (disabled), "Open cart"
(shows a cart wireframe: 2 items from 1 seller, subtotal, plain "Checkout" web button), "Open in Safari". Loading bar at
top of web area animates on Reload.
Settings (Settings tab, mini-player): iOS inset grouped lists on #18181B. Account: avatar RD, "rohan.digs", "Signed in
with Discogs"; "Sign out" (#FF7A7A) -> inline confirm card: "Sign out? This clears your tokens and cached sellers."
checkbox "Also sign out of discogs.com in the in-app browser", Sign out / Cancel. Preferences: Currency "USD ›",
Hide passed records (on), Show heard markers (on), Haptics (on). Playback: Skim by default (off) + "Start at 30% ·
advance after 20s ›", Keep screen awake while playing (on), note "Unplayable videos are always skipped." Buying: "Open
listings in" segmented "Built-in browser" | "Safari view", "Clear discogs.com sign-in" button. Data: "Catalog: Discogs
dump of Dec 1, 2026", "Cached: 3 sellers · 3,957 listings · 48 MB", "Clear cache". Developer: "Performance overlay"
switch; when on, show a small floating translucent box (top-right) "Home 182 ms · Seller 141 ms · get_releases 212 ms ·
Discogs page 640 ms". About: "Data from Discogs. Digger isn't affiliated with Discogs." "Version 0.1 (mockup)".
Switches: real <button> with aria-pressed, styled as iOS switches (51x31, on = #FF5B2E).

## Worker E: StatesLoading.dc.html, StatesErrors.dc.html, SessionExpired.dc.html, Feedback.dc.html
StatesLoading (Home tab, mini-player in loading state): seller screen lowfreq_records on a cold load. A "Replay" button
in the nav replays a timeline: 0-150ms nothing drawn in the list (no flash of grey), then skeleton rows with EXACT Main
row geometry (100px), then inventory fields fill (title/artist/meta/price/cond) while style pills stay grey bars, then
artwork fades in (opacity transition), then pills fill. ~700ms per step; a small review caption pill above the mini-player
names the stage ("Inventory loaded · catalog lookup pending"). Optional subtle shimmer via @keyframes, disabled under
reduced motion. Mini-player: grey artwork, grey text bars, spinner in the play button.
StatesErrors (Home tab): a review control at top (dashed #3A3A40 outline, label "Review state") with buttons: Offline,
Not found, No matches, No electronic vinyl, Inline errors. Offline: full-screen error with a drawn cracked record (div
circle + svg crack), "You're offline", "Nothing is cached for this seller yet. Connect to sync it.", Retry. Not found:
"No seller called lowfreqrecords", "Check the spelling or paste their shop link.", Retry + Edit seller. No matches:
filter chips row visible, "No records match these filters", Clear filters. No electronic vinyl: "This seller has no
electronic vinyl", "We checked 812 listings. None are Electronic on vinyl.", Remove seller. Inline errors: Main-style
list where one row's style pills are replaced by "Couldn't load · Retry" (13px #FF7A7A + accent Retry), one row's artwork
is a grey square with a small broken-image glyph, and a "Tracklist" card reading "Couldn't load tracklist · Retry". Retry
buttons show a brief spinner then succeed.
SessionExpired (no mini-player needed): simplified seller list dimmed (rgba(0,0,0,0.6) overlay) with a centered modal
card (#1C1C1F, radius 16): key icon, "Sign in again", "Your Discogs session expired. You'll come back right here, with
your filters and queue.", accent "Sign in with Discogs", "Not now". Sign in -> spinner "Waiting for discogs.com…" ->
"Welcome back" -> modal closes. Not now -> slim banner under the nav "Signed out · syncing and wantlist are paused ·
Sign in".
Feedback: NOT a phone. Component sheet 820x844, bg #0B0B0D, padding 32, title "Banners, toasts and inline feedback"
(24/700), two columns 358px wide each. Each item has a 13px #8A8A93 caption saying when it appears. Banners: rate-limit
(#FFD24D, live countdown 30s, dismiss), "Catalog lookup failed. Retrying in 10s" (#2C2C31 with warning icon),
"Limited filtering: catalog unavailable, showing basic details", "Sync page 14 failed. Retrying…", header note
"Updating…" with spinner. Toasts (with buttons that re-trigger them): "Skipped: video unavailable", "Passed · hidden at
all sellers · Undo", "Added to Crate". Inline: "Couldn't load · Retry" pill, "Sold" and "No longer listed" tags,
"No audio" tag, "NEW" badge, "Heard" tag.
