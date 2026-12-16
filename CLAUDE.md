# Digger

A mobile app for digging through Discogs sellers' electronic vinyl: filter a seller's stock, audition it like a
playlist, crate what you like, and buy on discogs.com. Spec: `docs/REQUIREMENTS.md`. Decisions from the
requirements interview are in `docs/DECISIONS.md`; where they differ from the spec, the decisions win.

## Layout (monorepo, NFR-6)
- `app/`: Expo React Native app (TypeScript strict; checks: `cd app && npm run typecheck && npm run lint && npm test`).
- `pipeline/`: monthly Discogs data dump to Supabase loader (Python 3.11; tests: `cd pipeline && python -m pytest`).
- `supabase/`: migrations and `get_releases` (no catalog search); see `supabase/README.md`.
- `design/mockups/`: source of the mockup canvas (https://claude.ai/artifact/2dwvvo52SZkX9uTuDwPWx8).
- `docs/`: spec and decisions.
- `plan/`: local notes only (gitignored).

## Commits
Same style as the owner's other projects:
- Subject: sentence case, no trailing period, about 72 characters at most, saying what changed in the user's
  terms. Start with one of:
  - the milestone task id for build work (`M2: sync drops non-vinyl listings as each page arrives`);
  - `Fix #N:` or `Part of #N:` for an issue;
  - an area (`Pipeline:`, `App:`, `Supabase:`, `Design:`, `Docs:`, `Tests:`, `CI:`).
- Body: prose wrapped at 72 characters saying what was true before, what is true now and why. Leave out lists of the
  files you touched.
- One task per commit. Claude-assisted commits end with the `Co-Authored-By` trailer.
- Branches: `feat/…`, `fix/…`, `docs/…`. After the first commit, nothing goes straight to `main`: work lands through
  a PR (or a merge from a branch until a remote exists).
- Before each commit, once code exists: typecheck, lint and tests pass (NFR-24).

## Non-negotiables
- Electronic and Vinyl only: anything else is dropped during sync and never shown.
- Never run scripts on Discogs pages or click anything for the user (FR-6.6).
- No secrets in the repo. The Discogs consumer key/secret and the Supabase service key come from env config or GitHub
  secrets; only the Supabase anon key ships in the app (NFR-20).
- Playback keeps going in the background and on the lock screen through the YouTube iframe player (P0); no audio
  extraction and no separate audio player (NFR-5).
- No "Discogs" in the app's name, and no Discogs logos or site design anywhere.
