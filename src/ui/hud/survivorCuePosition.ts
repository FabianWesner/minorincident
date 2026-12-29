/** Screen-edge placement and arrow direction for an offscreen survivor cue. */
export function survivorCuePosition(p: readonly number[], width: number, height: number) {
  const behind = p[2] > 1;
  const sx = (p[0] + 1) * 50,
    sy = (1 - p[1]) * 50;
  const offscreen = behind || p[2] < -1 || Math.abs(p[0]) > 1 || Math.abs(p[1]) > 1;
  let left = sx,
    top = sy,
    offsetX = 0.5,
    offsetY = 1,
    arrowAngle = 0,
    arrowLeft = '50%',
    arrowTop = '100%';
  if (offscreen) {
    let dx = p[0],
      dy = -p[1];
    if (behind) {
      dx = -dx;
      dy = -dy;
    }
    if (!dx && !dy) dx = 1;
    if (Math.abs(dx) >= Math.abs(dy)) {
      left = dx > 0 ? 94 : 6;
      top = 50 + Math.max(-35, Math.min(35, (dy / Math.abs(dx || 1)) * 35));
      offsetX = dx > 0 ? 1 : 0;
      offsetY = 0.5;
      arrowLeft = dx > 0 ? '100%' : '0%';
      arrowTop = '50%';
    } else {
      left = 50 + Math.max(-40, Math.min(40, (dx / Math.abs(dy)) * 40));
      top = dy > 0 ? 92 : 8;
      offsetY = dy > 0 ? 1 : 0;
      arrowLeft = '50%';
      arrowTop = dy > 0 ? '100%' : '0%';
      const halfWidth = (Math.min(170, width * 0.4) / width) * 100 + 2;
      left = Math.max(halfWidth, Math.min(100 - halfWidth, left));
    }
    arrowAngle = Math.atan2(dy * height, dx * width);
  } else {
    const halfWidth = (Math.min(170, width * 0.4) / width) * 100 + 2;
    left = Math.max(halfWidth, Math.min(100 - halfWidth, left));
    top = Math.max(18, Math.min(92, top));
  }
  return { left, top, offsetX, offsetY, arrowAngle, arrowLeft, arrowTop, offscreen };
}
