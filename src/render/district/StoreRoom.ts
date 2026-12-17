import type { Sculpt } from '../props/Sculpt';

export function wool(c: CanvasRenderingContext2D) {
  c.fillStyle = '#653637';
  c.fillRect(0, 0, 500, 980);
  c.fillStyle = '#965041';
  c.fillRect(8, 8, 484, 964);
  c.fillStyle = '#b46947';
  c.fillRect(63, 66, 374, 848);
  for (const [color, p, w] of [
    ['#f7b761', 24, 9],
    ['#432d39', 38, 12],
    ['#f5bf7c', 58, 3],
  ] as const) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.strokeRect(p, p, 500 - 2 * p, 980 - 2 * p);
  }
  for (const y of [212, 490, 768]) {
    c.save();
    c.translate(250, y);
    c.rotate(Math.PI / 4);
    for (const [r, ink] of [
      [96, '#883b32'],
      [82, '#e6a761'],
      [68, '#45414a'],
      [38, '#974d38'],
      [21, '#e9b574'],
    ] as const) {
      c.fillStyle = ink;
      c.fillRect(-r, -r, r * 2, r * 2);
    }
    c.restore();
  }
  c.fillStyle = '#ffeca61a';
  for (let i = 1; i < 980; i += 6) c.fillRect(0, i, 500, 2);
  const shade = c.createLinearGradient(0, 0, 0, 980);
  shade.addColorStop(0, '#2c233678');
  shade.addColorStop(1, '#ffb22f28');
  c.fillStyle = shade;
  c.fillRect(0, 0, 500, 980);
}

export function stockShelf(s: Sculpt) {
  // Leave room for boxes and interactables on the lower shelf.
  // Split the top shelf around the pendant so its glass stays visible.
  s.box('#6a3727', [-1.42, 2.139, -0.07], [0.32, 0.08, 0.58]);
  s.box('#6a3727', [-1.42, 2.139, 2.04], [0.32, 0.08, 1.35]);
  for (const z of [-0.23, 1.49, 2.56]) s.box('#393541', [-1.522, 2.076, z], [0.383, 0.094, 0.069]);
  for (const z of [-0.09, 1.56, 1.88, 2.2, 2.52]) {
    const x = -1.42,
      h = 2.179;
    s.profile(
      z < 1.8 ? '#9c4e31' : '#507060',
      [x, h, z],
      [
        [0, 0.116, 0.116],
        [0.052, 0.128, 0.128],
        [0.23, 0.126, 0.126],
        [0.279, 0.094, 0.094],
      ],
    );
    s.profile(
      '#d99839',
      [x, h + 0.276, z],
      [
        [0, 0.104, 0.104],
        [0.042, 0.103, 0.103],
      ],
    );
    s.box('#fff2ce', [x + 0.122, h + 0.143, z], [0.012, 0.12, 0.128]);
  }
}
