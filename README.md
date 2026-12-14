# Digger

Dig through a Discogs seller's electronic vinyl on your phone. Pick a seller, filter their stock by style, condition,
price and more, and audition the records back to back like a playlist. Then like, pass, crate, and buy on
discogs.com.

- Spec: [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md)
- Decisions: [docs/DECISIONS.md](docs/DECISIONS.md)
- Mockups: [design canvas](https://claude.ai/artifact/2dwvvo52SZkX9uTuDwPWx8), source in `design/mockups/`

## Status
Milestones 0 (data backend) and 1 (app foundation) are built. Next is milestone 2: add a seller and sync their stock.

## Run
- App: copy `app/.env.example` to `app/.env` and fill it in, then `cd app && npm install && npx expo start`.
- Pipeline: see `supabase/README.md`.

## Layout
`app/` (Expo React Native), `pipeline/` (Discogs dump loader), `supabase/` (migrations), `docs/`, `design/`.
