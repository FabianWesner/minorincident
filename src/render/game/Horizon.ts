import { BackSide, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { mix, texture, uniform } from 'three/tsl';
import { Rng } from '../../core/Rng';
import { paint } from '../district/signCanvas';
import type { View } from '../View';

export interface SkyPalette {
  sunY?: number;
  moon?: boolean;
  zenith: string;
  horizon: string;
  cloud: string;
  hills: string;
  town: string;
  trees: string;
}

function panorama(sky: SkyPalette, scale = 1) {
  const width = 4096,
    height = width / 2,
    base = height / 2;
  return paint(width * scale, height * scale, c => {
    c.scale(scale, scale);
    const random = new Rng(831, 'skyline');
    const air = c.createLinearGradient(0, 150, 0, base);
    air.addColorStop(0, sky.zenith);
    air.addColorStop(1, sky.horizon);
    c.fillStyle = air;
    c.fillRect(0, 0, width, height);
    if (sky.moon) {
      const stars = new Rng(53, 'stars');
      c.fillStyle = '#e3eeff85';
      for (let i = 0; i < 980; i++) {
        const size = 0.6 + stars.next() * 1.6;
        c.fillRect(stars.next() * width, 180 + stars.next() * 700, size, size);
      }
    }
    const yLight = sky.sunY ?? 850;
    const sun = c.createRadialGradient(860, yLight, 3, 860, yLight, sky.moon ? 192 : 375);
    sun.addColorStop(0, '#fffce6');
    sun.addColorStop(0.06, sky.moon ? '#e5f2ff' : '#fff2bd');
    sun.addColorStop(0.12, sky.moon ? '#b5caff60' : '#ffe1a78a');
    sun.addColorStop(1, sky.moon ? '#b5caff00' : '#ffe1a700');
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
}

/** A continuous equirectangular sky. Blend the three hours on the GPU so
 * travel and restored checkpoints need no new textures mid-route. */
export function horizon(sky: SkyPalette, cycle?: { night: SkyPalette; dusk: SkyPalette }) {
  const map = panorama(sky, cycle ? 0.5 : 1);
  const material = new MeshBasicNodeMaterial({ map, side: BackSide, fog: false });
  const hour = uniform(0);
  const night = cycle && panorama(cycle.night, 0.5);
  const dusk = cycle && panorama(cycle.dusk, 0.5);
  if (night && dusk) {
    const day = mix(texture(map), texture(dusk), hour.smoothstep(0.35, 1));
    material.colorNode = mix(day, texture(night), hour.negate().clamp(0, 1));
  }
  const mesh = new Mesh(new SphereGeometry(82, 72, 36), material);
  mesh.name = 'Street horizon';
  mesh.visible = false;
  return {
    mesh,
    update(view: View) {
      hour.value = view.streetHour;
      mesh.visible = view.streetLevel;
      if (mesh.visible) mesh.position.copy(view.camera.position);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      map.dispose();
      night?.dispose();
      dusk?.dispose();
    },
  };
}
