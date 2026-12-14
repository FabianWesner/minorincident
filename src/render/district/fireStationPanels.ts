type Brush = CanvasRenderingContext2D;

function disc(c: Brush, x: number, y: number, r: number, ink: string) {
  c.fillStyle = ink;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function star(c: Brush, x: number, y: number, outer: number, ink: string) {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = 0.2 * i * Math.PI;
    const r = i % 2 ? 0.446 * outer : outer;
    c.lineTo(x + Math.sin(a) * r, y - Math.cos(a) * r);
  }
  c.fillStyle = ink;
  c.fill();
}

const trim = '#ebbc69',
  ivory = '#fff3c8',
  shade = '#542338',
  scarlet = '#b9342d',
  blue = '#133640';

export function roundel(c: Brush, x: number) {
  for (const [r, ink] of [
    [115, shade],
    [109, trim],
    [102, blue],
    [76, '#ce4535'],
    [70, '#792c25'],
  ] as const)
    disc(c, x, 162, r, ink);
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6;
    star(c, x + Math.cos(a) * 90, 162 + Math.sin(a) * 90, 9.3, trim);
  }
  c.font = '900 127px Georgia';
  c.fillStyle = ivory;
  c.fillText('3', x, 148);
}

// Painted steel with a warm top rail. Keep the department name broad and
// very high contrast at the real five- to twelve-pixel cap height.
export function fireDept(c: Brush, district: string) {
  const patina = c.createLinearGradient(0, 0, 0, 320);
  patina.addColorStop(0, '#e56b40');
  patina.addColorStop(0.46, scarlet);
  patina.addColorStop(1, '#792831');
  c.fillStyle = blue;
  c.fillRect(0, 0, 1640, 320);
  c.fillStyle = trim;
  c.fillRect(12, 12, 1616, 296);
  c.fillStyle = patina;
  c.fillRect(17, 17, 1606, 286);
  for (const x of [44, 1596]) {
    for (const y of [45, 275]) {
      disc(c, x, y, 10, shade);
      disc(c, x, y - 1, 8, trim);
      disc(c, x + 2, y - 2, 3, ivory);
    }
  }
  roundel(c, 170);
  roundel(c, 1470);
  c.fillStyle = trim;
  for (const x of [318, 1148]) {
    c.fillRect(x, 69, 174, 4);
    c.fillRect(x + 12, 81, 151, 3);
  }
  c.font = 'bold 54px Arial';
  c.fillStyle = ivory;
  c.fillText(district, 820, 77, 594);
  c.save();
  c.translate(820, 201);
  c.scale(1.05, 1);
  c.font = '900 172px Georgia';
  for (const [dy, ink] of [
    [10, shade],
    [4, '#c89452'],
    [0, ivory],
  ] as const) {
    c.fillStyle = ink;
    c.fillText('FIRE DEPT.', 0, dy, 966);
  }
  c.restore();
}

// Twin engine parking bays. The two clear lanes terminate at the original
// shutters. All scuffs and tire marks live in the floor map.
export function apparatusFloor(c: Brush) {
  let seed = 217;
  const noise = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  function paint(x: number, y: number, w: number, h: number, ink: string) {
    c.fillStyle = ink;
    c.fillRect(x, y, w, h);
  }
  paint(0, 0, 1120, 832, '#485259');
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < 10; col++) {
      const x = col * 112,
        y = row * 104;
      const tint = ['#879299', '#8d979a', '#959ea0', '#8c9a9f'][Math.floor(noise() * 4)];
      paint(x + 1.6, y + 1.6, 109, 101, tint);
      paint(x + 2, y + 2, 108, 2, '#b7bcb8');
    }
  for (const x of [280, 840]) {
    for (const k of [-1, 1]) {
      const a = x + k * 232;
      paint(a - 14, 142, 28, 655, '#cc5338');
      paint(a - 14, 145, 5, 647, '#ffecbc');
      paint(a + 9, 145, 5, 647, '#ffecbc');
      for (let j = 0; j < 46; j++) {
        const d = x + k * 132 + j - 23;
        c.beginPath();
        c.moveTo(d, 832);
        c.quadraticCurveTo(d + 6 * k, 570, d - 7 * k, 170 + noise() * 163);
        c.strokeStyle = 'rgba(16,25,32,' + (noise() * 0.129 + 0.07) + ')';
        c.lineWidth = 1 + 1.5 * noise();
        c.stroke();
      }
    }
    paint(x - 229, 134, 458, 13, '#f8deb4');
    paint(x - 221, 165, 442, 6, '#efca8f');
    c.fillStyle = '#eee0bb';
    c.font = '900 123px Arial';
    c.fillText(x > 500 ? '1' : '2', x, 347);
    c.font = 'bold 25px Arial';
    c.fillText('E N G I N E', x, 434);
    // The active bay already has a mission ring here.
    if (x > 500) continue;
    for (let i = 0; i < 2; i++) {
      const y = 563 + i * 57;
      c.beginPath();
      c.moveTo(x - 72, y);
      c.lineTo(x, y + 24);
      c.lineTo(x + 72, y);
      c.lineWidth = 14;
      c.strokeStyle = '#eebb6f';
      c.stroke();
    }
  }
  for (let j = 0; j < 3; j++) {
    paint(140 + j * 332, 51, 174, 51, '#3d4549');
    for (let i = 0; i < 18; i++) paint(148 + j * 332 + i * 9, 55, 4, 43, '#818987');
  }
  for (let i = 0; i < 26000; i++) {
    const tone = noise();
    const x = noise() * 1120,
      y = noise() * 832;
    paint(x, y, 1 + noise() * 3, 1 + noise() * 2, tone < 0.7 ? 'rgba(26,35,39,0.12)' : 'rgba(255,244,197,0.12)');
  }
  const shade = c.createLinearGradient(0, 0, 0, 832);
  shade.addColorStop(0, 'rgba(24,18,36,0.81)');
  shade.addColorStop(0.33, 'rgba(29,36,53,0.22)');
  shade.addColorStop(1, 'rgba(251,187,115,0.12)');
  c.fillStyle = shade;
  c.fillRect(0, 0, 1120, 832);
}
