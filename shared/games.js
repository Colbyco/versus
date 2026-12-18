// The catalog. To add a game: give it a folder, an entry here, a card illustration in shared/art.js,
// and (for turn-based games) a branch in the wv_b_* dispatch functions in db/boards.sql.
window.VS_GAMES = [
  { id: 'words', name: 'Word Versus', path: 'words/', blurb: 'Same secret word, guess for guess. Fewest tries takes the round.', meta: ['2–8 players', 'Live'] },
  { id: 'mancala', name: 'Mancala', path: 'mancala/', blurb: 'Scoop, sow and steal. Finish with more stones than your rival.', meta: ['2 players', 'Live or come back later'] },
  { id: 'four', name: 'Four in a Row', path: 'four/', blurb: 'Drop discs, block theirs, line up four before they do.', meta: ['2 players', 'Live or come back later'] },
  { id: 'tiles', name: 'Tilework', path: 'tiles/', blurb: 'Build crossing words from your tiles and make the bonus squares count.', meta: ['2 players', 'Live or come back later'] },
  { id: 'checkers', name: 'Checkers', path: 'checkers/', blurb: 'Jump their pieces, crown your own, leave them without a move.', meta: ['2 players', 'Live or come back later'] },
  { id: 'chess', name: 'Chess', path: 'chess/', blurb: 'The classic. Corner the king, live or one move at a time.', meta: ['2 players', 'Live or come back later'] },
  { id: 'sort', name: 'Color Sort', path: 'sort/', blurb: 'Same tubes, same colors. Sort them in fewer moves than your rival.', meta: ['2 players', 'Live or come back later'] },
  { id: 'crib', name: 'Cribbage', path: 'crib/', blurb: 'Fifteens, pairs and runs. Peg your way to 121 before your rival.', meta: ['2 players', 'Live or come back later'] },
  { id: 'sol', name: 'Solitaire', path: 'sol/', blurb: 'One deal, two tables. Get more cards home than your rival.', meta: ['2 players', 'Live or come back later'] },
  { id: 'hue', name: 'Gradient', path: 'hue/', blurb: 'A scrambled blend of color. Put it back in fewer swaps than your rival.', meta: ['2 players', 'Live or come back later'] },
  { id: 'last', name: 'Last Card', path: 'last/', blurb: 'Match the color or the symbol. Be first to empty your hand.', meta: ['2 players', 'Live or come back later'] },
];
