import { assetView } from '../../assets/viewTraits';
import type { Aabb } from '../../content/districts/types';

/** Landscape wear driven only by the presentation side. Cuts are boxes in prototype space. */
export type WearKind = 'hedge' | 'fence' | 'bed';
export interface WearDims {
  x: number;
  y: number;
  z: number;
}
export interface WearPiece {
  id: string;
  kind: WearKind;
  asset: string;
  cuts: Aabb[];
  bites: number;
  flattened: boolean;
  broken: boolean;
  revision: number;
}
export interface WearForm {
  cuts: Aabb[];
  /** Only flattened hedges may widen, at most 15 % (we use 10 %). */
  scale: [number, number, number];
}
export const wearLimit = { cuts: 8, bits: 320 };

export function wearKind(asset: string): WearKind | undefined {
  return assetView(asset)?.wear;
}

export function newPiece(id: string, kind: WearKind, asset: string): WearPiece {
  return { id, kind, asset, cuts: [], bites: 0, flattened: false, broken: false, revision: 0 };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function addCut(piece: WearPiece, cut: Aabb): boolean {
  if (piece.cuts.length >= wearLimit.cuts) return false;
  if (
    piece.cuts.some(c => cut.min.every((v, i) => v >= c.min[i] - 0.001) && cut.max.every((v, i) => v <= c.max[i] + 0.001))
  )
    return false;
  piece.cuts.push(cut);
  piece.revision++;
  return true;
}

function box(at: readonly number[], half: readonly number[]): Aabb {
  return {
    min: [at[0] - half[0], at[1] - half[1], at[2] - half[2]],
    max: [at[0] + half[0], at[1] + half[1], at[2] + half[2]],
  };
}

/** A strike takes a leafy bite out of a hedge or bush. Repeated cuts settle it flat. */
export function hedgeBlow(piece: WearPiece, at: readonly number[], heavy: boolean, dims: WearDims): boolean {
  if (piece.flattened) return false;
  const w = heavy ? 0.42 : 0.28,
    h = heavy ? 0.4 : 0.28,
    d = heavy ? 0.44 : 0.34,
    y = clamp(at[1], 0.24 + h * 0.5, dims.y - 0.2);
  addCut(piece, box([clamp(at[0], -dims.x / 2 + 0.2, dims.x / 2 - 0.2), y, clamp(at[2], -dims.z / 2, dims.z / 2)], [w, h, d]));
  piece.bites += heavy ? 1.2 : 1;
  piece.revision++;
  if (piece.bites >= 2.4) flattenHedge(piece, dims);
  return true;
}

/** Driving, a close blast or enough bites trim the crown down to a flattened stump. */
export function flattenHedge(piece: WearPiece, dims: WearDims, height = 0.42): boolean {
  if (piece.flattened) return false;
  piece.flattened = true;
  addCut(piece, { min: [-dims.x, height, -dims.z], max: [dims.x, dims.y + 1, dims.z] });
  piece.revision++;
  return true;
}

export const fenceRailTop = (dims: WearDims) => (dims.y > 1.6 ? 0.42 : 0.36);
export const fencePostKeep = (dims: WearDims) => Math.max(0.26, dims.z * 0.1);

/** One board group leaves a fence panel above the lower rail, between its two posts. */
export function fenceBoard(piece: WearPiece, z: number, dims: WearDims, halfZ: number): boolean {
  const keep = fencePostKeep(dims),
    limit = Math.max(0, dims.z / 2 - keep - halfZ),
    center = clamp(z, -limit, limit),
    bottom = fenceRailTop(dims);
  return addCut(piece, {
    min: [-dims.x, bottom, center - halfZ],
    max: [dims.x, dims.y + 0.6, center + halfZ],
  });
}

export function fenceBlow(piece: WearPiece, at: readonly number[], dims: WearDims): boolean {
  const privatePanel = dims.z > 2.62 && dims.y > 1.6;
  return fenceBoard(piece, at[2], dims, privatePanel ? 0.26 : 0.125);
}

export function fenceBlast(piece: WearPiece, at: readonly number[], dims: WearDims, close: boolean): boolean {
  const width = dims.y > 1.6 ? 0.38 : 0.17;
  let changed = fenceBoard(piece, at[2], dims, width);
  if (close) {
    changed = fenceBoard(piece, at[2] - width * 2.1, dims, width) || changed;
    changed = fenceBoard(piece, at[2] + width * 2.1, dims, width) || changed;
  }
  return changed;
}

export function fenceCar(piece: WearPiece, at: readonly number[], dims: WearDims): boolean {
  return fenceBoard(piece, at[2], dims, dims.y > 1.6 ? 0.55 : 0.46);
}

/** A heavy blow, a car or a blast breaks the raised bed down to a low splintered rim. */
export function breakBed(piece: WearPiece, at: readonly number[] | undefined, dims: WearDims): boolean {
  if (piece.broken) return false;
  piece.broken = true;
  addCut(piece, { min: [-dims.x, 0.2, -dims.z], max: [dims.x, dims.y + 1, dims.z] });
  if (at) {
    const half = [Math.min(0.3, dims.x * 0.55), 0.22, Math.min(0.36, dims.z * 0.3)];
    addCut(
      piece,
      box(
        [clamp(at[0], -dims.x / 2 + half[0], dims.x / 2 - half[0]), 0.24, clamp(at[2], -dims.z / 2 + half[2], dims.z / 2 - half[2])],
        half,
      ),
    );
  }
  return true;
}

/** Every worn piece is drawn as one of a few ready forms cut from its own asset mesh. */
export function formFor(piece: WearPiece): string {
  if (piece.kind === 'hedge') return piece.flattened ? 'hedge|flat' : 'hedge|bite';
  if (piece.kind === 'bed') return 'bed|broken';
  return piece.cuts.length >= 2 ? 'fence|gap2' : 'fence|gap1';
}

/** The fixed cut boxes each form uses, all inside the intact prototype envelope. */
export function formSpec(form: string, dims: WearDims): WearForm {
  const hx = dims.x / 2,
    hz = dims.z / 2;
  if (form === 'hedge|flat') {
    const flatH = dims.y > 1.2 ? 0.42 : Math.max(0.2, dims.y * 0.32);
    return {
      scale: [1.1, 1, 1.1],
      cuts: [
        { min: [-dims.x, flatH, -dims.z], max: [dims.x, dims.y + 1, dims.z] },
        { min: [-hx * 0.68, flatH - 0.12, -hz], max: [-hx * 0.16, dims.y + 1, hz] },
        { min: [hx * 0.32, flatH - 0.08, -hz], max: [hx * 0.84, dims.y + 1, hz * 0.8] },
      ],
    };
  }
  if (form === 'hedge|bite') {
    return {
      scale: [1, 1, 1],
      cuts: [
        { min: [-hx * 1.4, dims.y * 0.3, hz * 0.15], max: [hx * 1.1, dims.y + 1, hz * 1.7] },
        { min: [hx * 0.3, dims.y * 0.55, -hz * 1.6], max: [hx * 1.6, dims.y + 1, -hz * 0.3] },
      ],
    };
  }
  if (form === 'fence|gap1' || form === 'fence|gap2') {
    const bottom = fenceRailTop(dims),
      keep = fencePostKeep(dims),
      privatePanel = dims.y > 1.6,
      centerHalf = privatePanel ? 0.3 : 0.2,
      center = clamp(0, -(hz - keep - centerHalf), hz - keep - centerHalf),
      cuts: Aabb[] = [
        { min: [-dims.x, bottom, center - centerHalf], max: [dims.x, dims.y + 0.6, center + centerHalf] },
      ];
    if (form === 'fence|gap2') {
      const sideHalf = privatePanel ? 0.24 : 0.17,
        offset = Math.min(Math.max(0, hz - keep - sideHalf), privatePanel ? 0.62 : 0.52);
      if (offset - sideHalf > center + centerHalf) {
        cuts.push({ min: [-dims.x, bottom, offset - sideHalf], max: [dims.x, dims.y + 0.6, offset + sideHalf] });
        cuts.push({ min: [-dims.x, bottom, -offset - sideHalf], max: [dims.x, dims.y + 0.6, -offset + sideHalf] });
      } else {
        cuts.push({ min: [-dims.x, bottom, -hz + keep], max: [dims.x, dims.y + 0.6, -center - centerHalf] });
        cuts.push({ min: [-dims.x, bottom, center + centerHalf], max: [dims.x, dims.y + 0.6, hz - keep] });
      }
    }
    return { scale: [1, 1, 1], cuts };
  }
  // bed|broken: low rim with one splintered notch.
  return {
    scale: [1, 1, 1],
    cuts: [
      { min: [-dims.x, 0.2, -dims.z], max: [dims.x, dims.y + 1, dims.z] },
      { min: [-hx * 0.9, 0.15, -hz * 0.7], max: [-hx * 0.1, 0.2, hz * 0.5] },
    ],
  };
}
