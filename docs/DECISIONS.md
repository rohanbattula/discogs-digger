# Digger: product decisions (from the requirements interview, 2026-12-14)

Source spec: `docs/REQUIREMENTS.md`. These answers settle its open points.
Mockups: https://claude.ai/artifact/2dwvvo52SZkX9uTuDwPWx8 (design canvas, one artboard per screen; source in `design/mockups/`).

## Decided
| Topic | Decision | Consequence for the build |
|---|---|---|
| Audience | Personal / TestFlight now, public later | Make choices that don't need a rewrite to go public: show the video when asked, no "Discogs" in the app name (working name "Digger"). |
| YouTube player | Now Playing shows artwork; tapping it flips to the live video | The iframe stays mounted (NFR-9). When collapsed it's hidden, which is fine for personal use but must be revisited before a public release. |
| Like vs Crate | Like == Add to Crate (one heart) | Now Playing actions: Like, Pass, Buy. The separate "Add to Crate" button in FR-5.5 goes away. |
| Pass | Hides the release at every seller | Passed release IDs are stored, not listing IDs. A "Show passed" toggle lives in filters and settings. |
| Search tab | Synced stock + the whole Electronic vinyl catalog | Needs server-side text search on `releases` (artist/title/label/catno): adds a trigram/FTS index and DB size. The catalog side offers Add to wantlist. |
| Discogs web sign-in | Support both | Default: WebView sheet with a custom toolbar (FR-6.5). Fallback: "Sign-in not working? Open in Safari view" (SFSafariViewController, where Google sign-in works but the toolbar is fixed). |
| Supabase plan | Measure first | Milestone 0 reports the real table plus index size before a plan is chosen. Rough guess: 2M+ rows, 1–2 GB, so above the free 500 MB. |
| v1 extras | Skim mode, "New since last visit", Heard/seen markers | Skim: start at N% and auto-advance after N seconds (defaults 30%, 20s). New: compare listing IDs with the previous sync. Heard: a local played set, shown dimmed. |
| Not in v1 | Grouping copies of one release at a seller | |

## Assumptions in the mockups (not confirmed yet)
- Dark theme first; light theme comes later from the same tokens.
- iOS-first visual language; Android gets the same layout.
- Prices show the seller's currency first, then the converted amount (~ $). The rate source is still undecided.
- Sleeve grades "Generic / No cover / Not graded" sit outside the minimum-grade scale, behind a switch "Include generic or no sleeve".
