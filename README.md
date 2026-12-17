# Versus

A small library of head-to-head games. Pick one, send a link, keep score across all of them.

**Play:** https://colbyco.github.io/versus/

| Folder | What it is |
| --- | --- |
| `/` | The library: game cards, join by code, matches in progress |
| `words/` | Word Versus, a five-letter word duel |
| `mancala/` | Mancala (Kalah rules, six pits, four stones) |
| `stats/` | Overall, per-rival and per-game records |
| `shared/` | Catalog, player identity, settings, sound, common styles |
| `db/` | Database tables and functions (`words.sql`, then `boards.sql`) |

There is no login. Your identity is a key kept in your browser, and Settings lets you copy it to another device.

## How it is built

Static files on GitHub Pages, no build step. State lives in Postgres on Supabase: tables are locked with row level security and reached only through the `wv_*` functions, which check every move. Realtime broadcasts tell the other player to refresh, with a 4 second poll as the fallback.

Turn-based matches do not time out. Either player can leave and pick the match up later from the library.

## Adding a turn-based game

1. In `db/boards.sql`, write the rules as an "apply move" function and add a branch to `wv_b_init`, `wv_b_apply`, `wv_b_scores` and `wv_b_detail`. Rooms, turns, resigning, rematches and win/tie/loss records then work as they are.
2. Give it a folder with its own page. `mancala/` is the model.
3. Add it to `shared/games.js` and draw its card in `shared/art.js`.
4. For game-specific numbers on the stats page, add it to `wv_profile` and to `panels` in `stats/stats.js`.
