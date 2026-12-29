import { BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { Rng } from '../../core/Rng';
import { paint } from '../district/signCanvas';
import type { View } from '../View';

export interface SkyPalette {
  sunY?: number;
  zenith: string;
  horizon: string;
  cloud: string;
  hills: string;
  town: string;
  trees: string;
}

/** A continuous equirectangular sky. The horizon rides with the camera, behind the last street. */
export function horizon(sky: SkyPalette) {
  const width = 4096,
    height = width / 2,
    base = height / 2;
  const map = paint(width, height, c => {
    const random = new Rng(831, 'skyline');
    const air = c.createLinearGradient(0, 150, 0, base);
    air.addColorStop(0, sky.zenith);
    air.addColorStop(1, sky.horizon);
    c.fillStyle = air;
    c.fillRect(0, 0, width, height);
    const sun = c.createRadialGradient(860, sky.sunY ?? 850, 3, 860, sky.sunY ?? 850, 375);
    sun.addColorStop(0, '#fffce6');
    sun.addColorStop(0.06, '#fff2bd');
    sun.addColorStop(0.12, '#ffe1a78a');
    sun.addColorStop(1, '#ffe1a700');
    c.fillStyle = sun;
    c.fillRect(0, 0, width, height);
    for (let i = 0; i < 44; i++) {
      const x = 170 + random.next() * (width - 340),
        y = 450 + random.next() * 460;
      const cloud = c.createLinearGradient(0, y - 47, 0, y + 13);
      cloud.addColorStop(0, sky.cloud);
      cloud.addColorStop(1, '#fffaf000');
      c.fillStyle = cloud;
      c.beginPath();
      for (let j = -3; j <= 3; j++) {
        const h = (4 - Math.abs(j)) * (5 + 7 * random.next());
        c.moveTo(x + j * 31 + 48, y);
        c.ellipse(x + j * 31, y - h / 3, 48, h, 0, 0, 2 * Math.PI);
      }
      c.fill();
    }
    for (let x = 0; x < width; x += 2) {
      const a = (2 * Math.PI * x) / width;
      c.fillStyle = sky.hills;
      c.fillRect(x, base - 52 + Math.sin(6 * a) * 17 + Math.cos(13 * a) * 10 + Math.sin(28 * a) * 5, 2, height);
      c.fillStyle = sky.trees;
      c.fillRect(x, base - 15 + Math.sin(43 * a) * 6 - random.next() * 8, 2, height);
    }
    c.fillStyle = sky.town;
    for (let x = 0; x < width; x += 16 + random.next() * 64) {
      const h = 16 + random.next() * 20;
      c.beginPath();
      c.moveTo(x, base);
      c.lineTo(x, base - h);
      c.lineTo(x + 13, base - h - 9);
      c.lineTo(x + 26, base - h);
      c.lineTo(x + 26, base);
      c.fill();
    }
  });
  const mesh = new Mesh(new SphereGeometry(82, 72, 36), new MeshBasicNodeMaterial({ map, side: BackSide, fog: false }));
  mesh.name = 'Street horizon';
  mesh.visible = false;
  return {
    mesh,
    update(view: View) {
      mesh.visible = view.streetLevel;
      if (mesh.visible) mesh.position.copy(view.camera.position);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      map.dispose();
    },
  };
}
