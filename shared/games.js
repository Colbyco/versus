// The catalog. To add a game: give it a folder, an entry here, a card illustration in shared/art.js,
// and (for turn-based games) a branch in the wv_b_* dispatch functions in db/boards.sql.
window.VS_GAMES = [
  { id: 'words', name: 'Word Versus', path: 'words/', blurb: 'Same secret word, guess for guess. Fewest tries takes the round.', meta: ['2–8 players', 'Live'] },
  { id: 'mancala', name: 'Mancala', path: 'mancala/', blurb: 'Scoop, sow and steal. Finish with more stones than your rival.', meta: ['2 players', 'Live or come back later'] },
  { id: 'four', name: 'Four in a Row', path: 'four/', blurb: 'Drop discs, block theirs, line up four before they do.', meta: ['2 players', 'Live or come back later'] },
  { id: 'tiles', name: 'Tilework', path: 'tiles/', blurb: 'Build crossing words from your tiles and make the bonus squares count.', meta: ['2 players', 'Live or come back later'] },
  { id: 'checkers', name: 'Checkers', path: 'checkers/', blurb: 'Jump their pieces, crown your own, leave them without a move.', meta: ['2 players', 'Live or come back later'] },
  { id: 'chess', name: 'Chess', path: 'chess/', blurb: 'The classic. Corner the king, live or one move at a time.', meta: ['2 players', 'Live or come back later'] },
  { id: 'sketch', name: 'Sketch Versus', path: 'sketch/', blurb: 'One draws, everyone else guesses. The quicker you get it, the more you score.', meta: ['2–8 players', 'Live'] },
];
