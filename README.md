# Versus

A small library of head-to-head games. Pick one, send a link, keep score across all of them.

**Play:** https://colbyco.github.io/versus/

| Folder | What it is |
| --- | --- |
| `/` | The library: game cards, join by code, matches in progress |
| `words/` | Word Versus, a five-letter word duel |
| `mancala/` | Mancala (Kalah rules, six pits, four stones) |
| `four/` | Four in a Row, seven columns by six rows |
| `tiles/` | Tilework, a crossword tile game on a 13 by 13 board |
| `checkers/` | Checkers, American rules with mandatory jumps |
| `chess/` | Chess, full rules with draw offers, no clock |
| `sketch/` | Sketch Versus, a live draw-and-guess game for up to eight |
| `stats/` | Overall, per-rival and per-game records |
| `shared/` | Catalog, player identity, settings, sound, common styles |
| `db/` | Database tables and functions (`words.sql`, `boards.sql`, then `sketch.sql`) |

There is no login. Your identity is a key kept in your browser, and Settings lets you copy it to another device.

## How it is built

Static files on GitHub Pages, no build step. State lives in Postgres on Supabase: tables are locked with row level security and reached only through the `wv_*` functions, which check every move. Realtime broadcasts tell the other player to refresh, with a 4 second poll as the fallback.

Tilework has hidden information: `wv_b_view` decides what each player may see, so the bag and the rival's tiles never reach the browser while a match is on. Its dictionary (`wv_dict`) is every 2 to 13 letter word in the MIT-licensed `an-array-of-english-words` package.

Turn-based matches do not time out. Either player can leave and pick the match up later from the library.

Sketch Versus runs against the clock, so it has its own rooms in `db/sketch.sql`. The server has no timer: every call from a player first moves the room on if its time is up. The word is only sent to the artist and to people who have guessed it. Strokes are broadcast live as they are drawn and saved after each one, so someone who joins late or drops out catches up.

Chess rules exist twice, in `chess/engine.js` and in `wv_chess_*`. Both give the published move counts ("perft") for the usual test positions; check both again after touching either.

## Adding a turn-based game

1. In `db/boards.sql`, write the rules as an "apply move" function and add a branch to `wv_b_init`, `wv_b_apply`, `wv_b_scores` and `wv_b_detail`. Rooms, turns, resigning, rematches and win/tie/loss records then work as they are.
2. Give it a folder with a small page that loads `shared/match.js` and calls `VSMatch({...})`. That module supplies the start screen, turns, nudges, rematches and record panels; the game supplies its board. The options are listed at the top of the file, and `four/` is the shorter example.
3. Add it to `shared/games.js` and draw its card in `shared/art.js`.
4. For game-specific numbers on the stats page, add it to `wv_b_totals` and `wv_profile` and to `panels` in `stats/stats.js`.
