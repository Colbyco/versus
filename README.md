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
| `sort/` | Color Sort, a tube-sorting race for fewest moves |
| `crib/` | Cribbage, two players, six cards, first to 121 |
| `sol/` | Solitaire (Klondike), the same deal for both players |
| `hue/` | Gradient, a color-blend puzzle solved by swapping tiles |
| `last/` | Last Card, a card game of matching colors and symbols |
| `stats/` | Overall, per-rival and per-game records |
| `shared/` | Catalog, player identity, settings, sound, common styles |
| `db/` | Database tables and functions (`words.sql`, then `boards.sql`) |

There is no login. Your identity is a key kept in your browser, and Settings lets you copy it to another device.

## How it is built

Static files on GitHub Pages, no build step. State lives in Postgres on Supabase: tables are locked with row level security and reached only through the `wv_*` functions, which check every move. Realtime broadcasts tell the other player to refresh, with a 4 second poll as the fallback.

Tilework has hidden information: `wv_b_view` decides what each player may see, so the bag and the rival's tiles never reach the browser while a match is on. Its dictionary (`wv_dict`) is every 2 to 13 letter word in the MIT-licensed `an-array-of-english-words` package.

Turn-based matches do not time out. Either player can leave and pick the match up later from the library.

Chess rules exist twice, in `chess/engine.js` and in `wv_chess_*`. Both give the published move counts ("perft") for the usual test positions; check both again after touching either.

Color Sort has no turns: both players sort the same tubes at once. `shared/match.js` supports that with `race: true`, and the browser saves its whole move list through `wv_sort_play`. Until you finish, `wv_b_view` only tells you how many tubes your rival has sorted. Boards come from `db/sort_boards.txt`, where the number is the proven shortest solution; the rules exist in both `sort/engine.js` and `wv_sort_run`.

Cribbage also uses `race: true`, because both players discard at once. Its rules live only on the server (`wv_crib_apply`, through `wv_crib_play`): it deals, calls "go", counts the hands and deals again. Each hand keeps a log, and `crib/app.js` draws the table from that log, one entry at a time. `wv_b_view` holds back the hands, the crib and the starter; spectators see card backs. A room can switch on "count your own" (`wv_crib_option`): the hands are then counted in a `count` phase, where each player says what their cards are worth and the rival can take what was missed.

Solitaire is a third `race: true` game. Both players get one Klondike deal and save their whole move list through `wv_sol_play`; the rules exist in both `sol/engine.js` and `wv_sol_run`. The deal stays on the server: each player is sent only the cards their own moves have turned over, and sees the other table once their own game is finished. More cards on the foundations wins, then fewer moves.

Gradient is the fourth `race: true` game: a 6 by 8 board of tiles blending between four corner colors, shuffled except for some pinned tiles. The browser saves its list of swaps through `wv_hue_play`, and fewest swaps wins. The corner colors in `wv_hue_init` came from a search for palettes where no two tiles of a board look alike.

## Adding a turn-based game

1. In `db/boards.sql`, write the rules as an "apply move" function and add a branch to `wv_b_init`, `wv_b_apply`, `wv_b_scores` and `wv_b_detail`. Rooms, turns, resigning, rematches and win/tie/loss records then work as they are.
2. Give it a folder with a small page that loads `shared/match.js` and calls `VSMatch({...})`. That module supplies the start screen, turns, nudges, rematches and record panels; the game supplies its board. The options are listed at the top of the file, and `four/` is the shorter example.
3. Add it to `shared/games.js` and draw its card in `shared/art.js`.
4. For game-specific numbers on the stats page, add it to `wv_b_totals` and `wv_profile` and to `panels` in `stats/stats.js`.
