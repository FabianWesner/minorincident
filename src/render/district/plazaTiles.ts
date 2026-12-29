type Brush = CanvasRenderingContext2D;

function star(c: Brush, long: number, short: number, ink: string) {
  c.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? short : i % 4 ? long * 0.735 : long;
    c.lineTo(Math.cos((i * Math.PI) / 8) * r, Math.sin((i * Math.PI) / 8) * r);
  }
  c.closePath();
  c.fillStyle = ink;
  c.fill();
}

function putty(c: Brush, x: number, y: number, w: number, h: number, ink: string) {
  c.fillStyle = ink;
  c.fillRect(x, y, w, h);
}

export function header(c: Brush, word: string) {
  const w = c.canvas.width,
    h = c.canvas.height;
  putty(c, 0, 0, w, h, '#134457');
  putty(c, 0, h * 0.895, w, h * 0.105, '#f37146');
  putty(c, 0, 0, w, h * 0.046, '#f5ba4a');
  c.fillStyle = '#ffefcf';
  c.font = '900 ' + h * 0.509 + 'px Arial';
  c.fillText(word, w * 0.5, h * 0.49, w * 0.81);
  for (const x of [w * 0.06, w * 0.94]) {
    c.save();
    c.translate(x, h * 0.48);
    star(c, h * 0.221, h * 0.081, '#ffbe56');
    c.restore();
  }
}
