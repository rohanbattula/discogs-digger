# Digger mockups: shared spec for every artboard

App: a mobile app for digging through one Discogs seller's ELECTRONIC VINYL: filter by style/condition/price,
audition records back to back via YouTube videos (foreground only), Like/Pass, Crate, Buy via in-app browser.
Layout/feel modeled on Apple Music's structure (large collapsing titles, artwork-led lists, translucent
mini-player above tab bar, swipe-up Now Playing). Own look, NOT a copy of Apple Music's branding.
Working app name: "Digger" (no "Discogs" in the app name). Discogs is named only as the data source
("Sign in with Discogs", "View on Discogs", "discogs.com" in a URL bar). Never draw Discogs' logo or site design.

## Product decisions already made (build to these)
- Like == Add to Crate (one heart action). Now Playing actions: Like (heart), Pass (x), Buy.
- Pass hides that RELEASE at every seller. A "Show passed" toggle exists in filters/settings.
- Now Playing shows die-cut artwork by default; tapping artwork FLIPS to the live YouTube video
  (draw a 16:9-ish dark video panel labelled "YouTube player", with a small "Show artwork" control).
- Search tab: segmented "Your sellers" (local synced stock) | "Catalog" (all Electronic vinyl releases from
  our Supabase DB: shows which tracked sellers have it, else "Add to wantlist").
- Buy opens an in-app browser sheet (custom toolbar: Close, Back, Reload, Open cart, Open in Safari) with a
  fallback line "Sign-in not working? Open in Safari view".
- Extras in v1: Skim mode (start each track at 30%, auto-advance after 20 s), "New since last visit" badge+filter,
  Heard/seen markers (records already played are dimmed with a small "Heard" tag).
- Playback is foreground only. Do not show lock-screen / background audio UI.

## Look (dark only; one palette everywhere; put colors INLINE as literal hex)
- App bg #0B0B0D. Grouped surface #18181B. Raised surface / chips / fields #232327. Hairline #2A2A2F.
- Text #F5F5F7. Secondary #A1A1AA. Tertiary #8A8A93 (min 13px).
- Accent #FF5B2E (signal orange-red): links, active chips, icons, progress. Text ON accent fill: #160803.
- Info / "New": #4DA3FF (text on it #04121F). Warning (stale, rate-limit): #FFD24D (text on it #1F1800).
  Error text/icon: #FF7A7A. Skeleton grey #232327, lighter skeleton #2C2C31.
- Font: Inter (Google Fonts link in helmet, weights 400;500;600;700), fallback system-ui, sans-serif.
- Type: large title 32px/700 letter-spacing -0.5px; section header 20px/700; row title 16px/600;
  body 15-16px; secondary 14px; captions 13px (never below 13px except tab labels 11px/500).
- Radii: list artwork 6px, grid artwork 10px, cards 12px, sheets 14px top corners, chips 999px, buttons 10-12px.
- Touch targets >= 44px. Icons: inline stroke SVG (stroke="currentColor", stroke-width 1.8-2, fill none,
  aria-hidden="true"); icon-only buttons get aria-label. NO emoji anywhere.
- Artwork = drawn "die-cut sleeve": square in sleeve color, centered circle (62%) in label color, tiny center
  hole (#0B0B0D, 14% of circle). Colors come per record from data (style hole OK: it is data).
- Phone frame: root div exactly 390x844, background #0B0B0D, position relative, overflow hidden,
  font-family Inter. No fake iOS status bar: just leave ~50px top padding. Home-indicator area = bottom 34px.

## Shared chrome (copy from Main.dc.html; keep identical)
- Tab bar: absolute bottom 0, height 83, bg rgba(24,24,27,0.88) + backdrop-filter blur(20px),
  top border 1px #2A2A2F. 4 tabs: Home, Search, Crate, Settings -> links Home.dc.html, Search.dc.html,
  Crate.dc.html, Settings.dc.html. Active tab icon+label #FF5B2E, others #8A8A93.
- Mini-player: absolute, left 8, right 8, bottom 91, height 60, radius 12, bg rgba(44,44,48,0.92) + blur.
  Artwork 44, title/artist, play/pause button, next button. Tapping artwork/text = link NowPlaying.dc.html.
- Screens pushed on a stack get a back link top-left ("‹ Home" in accent) -> its parent artboard.

## Artboards (file -> purpose)
Main.dc.html (seller dig list, written by lead: THE reference for markup patterns)
SignIn, Home, AddSeller | SellerSyncing, FilterPanel, ReleaseDetail | NowPlaying, Queue |
Crate, BuyBrowser | Search, Settings | StatesLoading, StatesErrors, SessionExpired, Feedback

## Sample data (invented; reuse names consistently)
User: "rohan.digs" (avatar initials RD), currency USD. Rate: EUR->USD 1.08, GBP->USD 1.27.
Sellers:
- lowfreq_records - DE - EUR - 99.6% - 1,284 electronic vinyl (of 5,120 listings) - synced 2h ago - pinned - 12 new
- deepcuts_ams - NL - EUR - 100% - 642 EV - synced 26h ago (STALE) - 3 new
- basement_grooves - UK - GBP - 98.9% - 2,031 EV - synced 5h ago
- northern_wax - SE - EUR - 99.2% - not synced (SUGGESTED: from your Crate)
Records (id, artist, title, label, catno, year, country, styles, format, media/sleeve, price EUR, videos, flags):
1  Halden Rue - Subsurface EP - Morrow Tone MT-014 - 2003 DE - Dub Techno, Minimal - 12" EP - VG+/Generic - 14.00 - 3 - new; sleeve #1F3A5F label #E8E2D0
2  Okoye Lindqvist - Night Ferry - Pale Signal PS-07 - 1997 SE - Deep House - 12" - NM/VG+ - 22.50 - 2; sleeve #2D1B3D label #F2A541
3  Ferro & Malin - Carbon Loops - Static Garden SG-003 - 1995 UK - Techno - 12" Original - VG/VG - 9.00 - 4 - heard; sleeve #111111 label #D7263D
4  Ines Arbeloa - Tidal Grammar - Low Orbit LO-LP2 - 2011 ES - Ambient, Downtempo - 2xLP - M-/M- - 31.00 - 5; sleeve #6C8EAD label #F4F1EA
5  Kenji Varela - Electro Cab - Wirefront WF-021 - 1999 US - Electro - 12" - VG+/VG - 12.00 - 2 - new; sleeve #C3423F label #FDE74C
6  Room 44 - Chalk Lines - Morrow Tone MT-009 - 2001 DE - Minimal, Tech House - 12" - VG+/Generic - 8.50 - 0 (NO AUDIO); sleeve #E4E4E4 label #222222
7  Dalia Strand - Breaker Unit - Concrete Hymns CH-12 - 1994 UK - Breakbeat - 12" White Label - VG/Generic - 18.00 - 1; sleeve #F5F5F0 label #F5F5F0
8  The Quiet Engineers - Shelf Life - Pale Signal PS-11 - 2005 NL - Deep House, Minimal - 12" - NM/NM - 16.00 - 3; sleeve #3E6259 label #F7C59F
9  Maren Ochs - Dub Atlas Vol. 2 - Basalt Dub BD-02 - 2008 DE - Dub Techno - 10" Limited - VG+/VG+ - 24.00 - 2 - new; sleeve #22303C label #7FB7BE
10 Teo Amadou - Lagos Pulse - Wirefront WF-030 - 2016 FR - Deep House - 12" - M/M - 11.00 - 3; sleeve #E07A5F label #3D405B
11 Vessel Theory - Hum Of The Grid - Static Garden SG-019 - 2019 UK - Techno, Industrial - 12" Reissue - NM/NM - 13.50 - 2; sleeve #2B2B2B label #9A9A9A
12 Pia Kohlmann - Glass Garden - Low Orbit LO-08 - 2002 DE - Ambient - LP - VG+/VG - 19.00 - 4 - heard; sleeve #A8DADC label #1D3557
Tracks for record 1: A1 Subsurface 6:12, A2 Ballast 5:48, B1 Chamber Echo 7:03.
Tracks for record 9: A Atlas Drift 8:10, B Low Meridian 7:22.
Style counts at lowfreq_records: House 210, Deep House 312, Techno 288, Minimal 164, Dub Techno 141,
Tech House 133, Electro 96, Breakbeat 81, Ambient 74, Downtempo 52, Industrial 31, Acid 28.
Saved Digs: "Dub techno 12in VG+ under $15" (lowfreq_records, 38), "Electro & breaks pre-2000" (basement_grooves, 64),
"Deep house NM" (deepcuts_ams, 21).
Condition grades: M, NM (M-), VG+, VG, G+, G, F, P. Sleeve can also be Generic / No Cover / Not Graded.
Prices: show seller currency then converted, e.g. "EUR 14.00" primary + "~$15.12" secondary.
(Use the euro sign in UI text; the ASCII above is just for this file.)

## .dc.html format: rules that bite (each fails silently)
Skeleton (copy exactly; only <title>, body markup and script change):
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Screen name</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
body{margin:0}
a{color:#FF5B2E;text-decoration:none}
</style>
</helmet>
<div style="width: 390px; height: 844px; ...">...</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":390,"height":844}}'>
class Component extends DCLogic {
  renderVals() { return { ... }; }
}
</script>
</body>
</html>
- `{{ path }}` is a dotted lookup ONLY (`{{ r.title }}`, `{{ $index }}`). Never an expression: no `!x`, `a+b`,
  `fn()`, ternaries, comparisons. Compute everything in renderVals() and expose by name (e.g. `notLiked`).
- Attributes: `x="{{ path }}"` passes the raw value; `x="a {{p}} b"` interpolates a string (OK inside style="").
- Events: `onClick="{{ handler }}"` with a function returned from renderVals(). Per-item handlers: build them in
  renderVals(): `rows: data.map(r => ({ ...r, toggle: () => this.setState({...}) }))`, then
  `onClick="{{ r.toggle }}"` inside the loop. State via this.state / this.setState; init state in constructor
  (`constructor(p){super(p); this.state={...}}`) or lazily (`const s = this.state || {}`).
- Loops: `<sc-for list="{{ rows }}" as="r" hint-placeholder-count="4">...</sc-for>`.
  Branches: `<sc-if value="{{ flag }}" hint-placeholder-val="{{ true }}">...</sc-if>` (no else: use two flags).
- Links to other screens: `<a href="Crate.dc.html" style="...">` styled as the button itself; never put a
  <button> inside an <a>. Use real <button type="button"> for in-screen actions, <input> with <label>.
- Timers: componentDidMount() { this.t = setInterval(...) } and componentWillUnmount() { clearInterval(this.t) }.
- Close every element, quote every attribute, hyphenated SVG attrs as written (stroke-width, stroke-linecap).
- Static colors/sizes INLINE in style="". <helmet><style> only for body margin, a colors, and at most a couple of
  @keyframes (spinner, shimmer, eq bars) used via inline `animation:`; respect reduced motion with
  `@media (prefers-reduced-motion: reduce){*{animation:none !important}}`. Keep helmet under 25 lines.
- All UI is <x-dc> markup. No innerHTML/appendChild, no window globals, no emoji, no <iframe>, no keydown handlers,
  no network except the Google Fonts link. No `class` styling systems; inline styles.
- Copy stays literal markup where it is not data. Lean markup: aim ~10-14k chars per screen.
- Root: exactly 390x844, `position: relative; overflow: hidden`. Scrolling content goes in an absolutely
  positioned inner div with `overflow-y: auto` and enough bottom padding to clear mini-player + tab bar (~170px).
- Every screen should be interactive where it makes sense (toggles, selected states, a running progress bar),
  and link to the screens it leads to, so Play mode walks the flows.
