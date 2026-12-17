// Card illustrations, drawn in SVG so there are no image files to load.
window.VS_ART = {
  words: (() => {
    const rows = [['D', 'U', 'S', 'K', 'Y', 'ggyxx'], ['D', 'U', 'N', 'E', 'S', 'ggxyg'], ['D', 'U', 'E', 'L', 'S', 'ggggg']], c = { g: '#1fbf8a', y: '#f2a33a', x: '#383b54' };
    let o = '';
    rows.forEach((r, y) => { for (let x = 0; x < 5; x++) o += `<rect x="${67 + x * 38}" y="${14 + y * 38}" width="33" height="33" rx="7" fill="${c[r[5][x]]}"/><text x="${83.5 + x * 38}" y="${37 + y * 38}" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">${r[x]}</text>`; });
    return `<svg viewBox="0 0 320 140" aria-hidden="true">${o}</svg>`;
  })(),
  mancala: (() => {
    const col = ['#8f82ff', '#ff6f9c', '#35d6a0', '#ffc05c', '#5cc4ff'], n = [3, 4, 1, 5, 2, 4, 5, 2, 4, 3, 5, 1];
    let o = '', k = 0;
    const dots = (cx, cy, m, r) => { for (let i = 0; i < m; i++) { const a = i * 2.4, d = r * Math.sqrt((i + .5) / Math.max(m, 3)); o += `<circle cx="${(cx + Math.cos(a) * d).toFixed(1)}" cy="${(cy + Math.sin(a) * d).toFixed(1)}" r="4" fill="${col[k++ % 5]}"/>`; } };
    o += '<rect x="16" y="20" width="288" height="104" rx="30" fill="#5d3929"/><rect x="16" y="16" width="288" height="102" rx="30" fill="#80523c"/>';
    o += '<rect x="26" y="31" width="32" height="72" rx="16" fill="#3a2119"/><rect x="262" y="31" width="32" height="72" rx="16" fill="#3a2119"/>';
    dots(42, 67, 6, 13); dots(278, 67, 9, 15);
    for (let i = 0; i < 12; i++) { const x = 82 + (i % 6) * 31.2, y = i < 6 ? 46 : 88; o += `<circle cx="${x}" cy="${y}" r="13.5" fill="#3a2119"/>`; dots(x, y, n[i], 8); }
    return `<svg viewBox="0 0 320 140" aria-hidden="true">${o}</svg>`;
  })(),
  four: (() => {
    const rows = ['.......', '...b...', '..ba.b.', '.baab.a'], c = { a: '#6d5cff', b: '#ff9a3d', '.': '#15131f' };
    let o = '<rect x="53" y="10" width="214" height="126" rx="14" fill="#b3a385"/><rect x="53" y="6" width="214" height="126" rx="14" fill="#e9dec9"/>';
    rows.forEach((r, y) => [...r].forEach((k, x) => { const cx = 73 + x * 29, cy = 25 + y * 29.3; o += `<circle cx="${cx}" cy="${cy}" r="11.5" fill="${c[k]}"/>` + (k === 'a' ? `<circle cx="${cx}" cy="${cy}" r="4.5" fill="none" stroke="#fff9" stroke-width="2"/>` : k === 'b' ? `<circle cx="${cx}" cy="${cy}" r="3" fill="#4a1f00aa"/>` : ''); }));
    return `<svg viewBox="0 0 320 140" aria-hidden="true">${o}</svg>`;
  })(),
  tiles: (() => {
    const at = { '2,1': 'W', '3,1': 'O', '4,1': 'R', '5,1': 'D', '6,1': 'Y', '5,2': 'U', '5,3': 'E', '5,4': 'L', '6,3': 'A', '7,3': 'S', '8,3': 'Y' }, own = '5,2 5,3 5,4', k = { '1,3': '#3f62c4', '3,3': '#b0567a', '8,1': '#b5532a', '7,0': '#2f7f96', '2,4': '#2f7f96', '9,4': '#b0567a', '0,0': '#b5532a' };
    let o = '<rect x="26" y="8" width="268" height="128" rx="12" fill="#0c272b"/><rect x="26" y="4" width="268" height="128" rx="12" fill="#143b40"/>';
    for (let y = 0; y < 5; y++) for (let x = 0; x < 10; x++) {
      const i = x + ',' + y, X = 35 + x * 25, Y = 6.5 + y * 25, ch = at[i];
      o += `<rect x="${X}" y="${Y}" width="23.5" height="23.5" rx="4" fill="${ch ? (own.includes(i) ? '#6d5cff' : '#ff9a3d') : k[i] || '#1d4f54'}"/>`;
      if (ch) o += `<rect x="${X}" y="${Y}" width="23.5" height="21" rx="4" fill="#f4f1ea"/><text x="${X + 11.7}" y="${Y + 16.5}" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="900" font-size="16" fill="#202338">${ch}</text>`;
    }
    return `<svg viewBox="0 0 320 140" aria-hidden="true">${o}</svg>`;
  })(),
  checkers: (() => {
    const pc = { '1,3': 'a', '3,3': 'a', '7,3': 'a', '5,3': 'A', '4,2': 'b', '6,2': 'b', '2,0': 'b', '4,0': 'b', '8,0': 'b', '7,1': 'B' }, S = 29;
    let o = '<rect x="22" y="9" width="276" height="130" rx="12" fill="#452a35"/><rect x="22" y="4" width="276" height="130" rx="12" fill="#6b4453"/>';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 9; x++) {
      const X = 29.5 + x * S, Y = 11 + y * S, p = pc[x + ',' + y], cx = X + S / 2, cy = Y + S / 2 - 1; o += `<rect x="${X}" y="${Y}" width="${S}" height="${S}" fill="${(x + y) % 2 ? '#d8cfdc' : '#3d3349'}"/>`;
      if (!p) continue;
      const a = p.toLowerCase() === 'a'; o += `<circle cx="${cx}" cy="${cy + 2.5}" r="11.5" fill="${a ? '#4535c2' : '#bd6414'}"/><circle cx="${cx}" cy="${cy}" r="11.5" fill="${a ? '#6d5cff' : '#ff9a3d'}"/>`;
      if (p !== p.toLowerCase()) o += `<path transform="translate(${cx - 7.8},${cy - 8}) scale(.65)" fill="${a ? '#fff' : '#4a1f00'}" d="M3 7l4.6 4L12 4l4.4 7L21 7l-1.8 10H4.8zM5 18.5h14V21H5z"/>`;
      else o += a ? `<circle cx="${cx}" cy="${cy}" r="5" fill="none" stroke="#fff9" stroke-width="2"/>` : `<circle cx="${cx}" cy="${cy}" r="3.4" fill="#4a1f00aa"/>`;
    }
    return `<svg viewBox="0 0 320 140" aria-hidden="true">${o}</svg>`;
  })(),
  sketch: `<svg viewBox="0 0 320 140" aria-hidden="true"><rect x="62" y="11" width="196" height="124" rx="10" fill="#34374f"/><rect x="62" y="6" width="196" height="124" rx="10" fill="#fffdf7"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="5"><path stroke="#22222e" d="M92 92c-3-22 12-37 34-36 20 1 33 12 33 29 0 15-13 24-34 24-20 0-31-6-33-17z"/><path stroke="#22222e" d="M96 70l-3-24 18 12M139 59l17-15 1 26"/>
    <path stroke="#ff7fb2" d="M121 86l5 5 5-5"/><path stroke="#22222e" d="M111 77v1M141 77v1"/><path stroke="#22222e" stroke-width="3.5" d="M101 88l-20-3M102 94l-19 4M150 88l20-4M149 94l20 3"/>
    <path stroke="#ff8a2b" d="M200 31c10-4 22 3 22 14s-10 18-20 15-15-25-2-29z"/><path stroke="#ff8a2b" d="M186 30l-5-6M179 47l-9 1M228 25l6-7M235 47l9 2M210 71l1 8"/><path stroke="#5cc53f" d="M170 118c8-9 15-9 22-1s16 7 24-1 14-7 21 0"/></g>
    <g transform="rotate(-38 228 92)"><rect x="212" y="86" width="46" height="11" rx="3" fill="#7c6cff"/><path d="M212 86l-13 5.500 13 5.500z" fill="#f3c79c"/><path d="M203 89.300l-4 2.200 4 2.200z" fill="#22222e"/></g></svg>`,
};
