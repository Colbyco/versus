// Strokes and how to draw them. A stroke is [colour, size, x, y, x, y, ...] in a 1000 x 700 space.
(function () {
  const W = 1000, H = 700, SCALE = 1.5;
  const COLORS = ['#fffdf7', '#22222e', '#8b8d9b', '#e23b3b', '#ff8a2b', '#ffd028', '#5cc53f', '#1d7f4e', '#49b8f5', '#2f55d4', '#8a4fd8', '#ff7fb2', '#8a5532', '#f3c79c'];
  const NAMES = ['Eraser', 'Black', 'Gray', 'Red', 'Orange', 'Yellow', 'Green', 'Dark green', 'Sky blue', 'Blue', 'Purple', 'Pink', 'Brown', 'Tan'];
  const SIZES = [5, 12, 26, 60];
  const count = op => (op.length - 2) >> 1;
  function setup(canvas, scale = SCALE) {
    canvas.width = W * scale; canvas.height = H * scale;
    const c = canvas.getContext('2d'); c.scale(scale, scale); c.lineCap = c.lineJoin = 'round'; return c;
  }
  // Draws the part of a stroke from point `from` on. Curves run through the midpoints, so a stroke
  // drawn piece by piece looks the same as one drawn at once. `end` adds the last half step.
  function stroke(c, op, from, end) {
    const n = count(op), X = i => op[2 + 2 * i], Y = i => op[3 + 2 * i];
    c.strokeStyle = c.fillStyle = COLORS[op[0]] || COLORS[1]; c.lineWidth = SIZES[op[1]] || SIZES[0];
    if (from === 0 && n) { c.beginPath(); c.arc(X(0), Y(0), c.lineWidth / 2, 0, 7); c.fill(); }
    if (n < 2) return;
    const i0 = Math.max(1, from), mid = i => [(X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2];
    c.beginPath(); if (i0 === 1) c.moveTo(X(0), Y(0)); else c.moveTo(...mid(i0 - 2));
    for (let i = i0; i < n; i++) c.quadraticCurveTo(X(i - 1), Y(i - 1), ...mid(i - 1));
    if (end) c.lineTo(X(n - 1), Y(n - 1));
    c.stroke();
  }
  function draw(c, ops) { c.fillStyle = COLORS[0]; c.fillRect(0, 0, W, H); ops.forEach(o => stroke(c, o, 0, true)); }
  window.Ink = { W, H, COLORS, NAMES, SIZES, count, setup, stroke, draw };
})();
