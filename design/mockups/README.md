# Mockups

Clickable mockups of every core flow, one artboard per screen, on a design canvas:
https://claude.ai/artifact/2dwvvo52SZkX9uTuDwPWx8. Press Play on an artboard to try it. Links between screens walk
the flows: Home, a seller's list, Filters, Now Playing, Crate and Buy.

- `project/`: what the canvas serves. `canvas.json` lays out the artboards; each `*.dc.html` is one screen.
- `SPEC.md`: the shared look (colours, type, chrome), sample data and the `.dc.html` format rules.
- `BRIEFS.md`: what each screen shows and does.
- `tools/check_dc.py`: static checks for the format's silent failures (expression holes, unclosed tags, missing
  hint attributes, values not returned by `renderVals()`). Run `python3 -I tools/check_dc.py project/*.dc.html`.

The canvas is the source of truth: people may edit it by hand. Before changing a screen here, pull the live file
from the canvas, so a hand edit isn't overwritten.

## Screens
| Row | Screens |
|---|---|
| Sign in and Home | Sign in, Home, Add seller |
| Dig a seller | First sync, Seller dig list, Filters, Release detail |
| Listen, crate and buy | Now Playing, Queue, Crate, Buy (in-app browser) |
| Search and settings | Search, Settings |
| Loading, errors and feedback | Loading placeholders, Errors and empty states, Session expired, Banners and toasts |

All sellers, records and prices are invented sample data.
