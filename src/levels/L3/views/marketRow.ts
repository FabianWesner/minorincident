/** Subdued flooring for an occluded shop. A tile border and the inset
 * doormat keep its threshold readable while the shell is faded out. */
export function shopTiles(c: CanvasRenderingContext2D) {
  const tiles = 14,
    side = 32,
    w = tiles * side;
  c.scale(c.canvas.width / w, c.canvas.height / w);
  c.fillStyle = '#393341';
  c.fillRect(0, 0, w, w);
  for (let i = 1; i < tiles - 1; i++)
    for (let j = 1; j < tiles - 1; j++) {
      c.fillStyle = (i + j) % 2 ? '#9a8680' : '#796c70';
      c.fillRect(i * side, j * side, side - 1, side - 1);
    }
  c.strokeStyle = '#d5a35b';
  c.lineWidth = 4;
  c.strokeRect(21, 21, w - 42, w - 42);
  c.fillStyle = '#653339';
  c.fillRect(w / 2 - 79, 7, 158, 92);
  c.strokeStyle = '#c37e52';
  c.strokeRect(w / 2 - 72, 14, 144, 78);
  const shade = c.createRadialGradient(w / 2, 0, 20, w / 2, 0, w);
  shade.addColorStop(0, '#1b162b18');
  shade.addColorStop(1, '#141028be');
  c.fillStyle = shade;
  c.fillRect(0, 0, w, w);
}
