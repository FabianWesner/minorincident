import { Color, type UniformNode } from 'three/webgpu';
import { renderGroup, uniform } from 'three/tsl';
import { worldLook, type WorldLook } from '../data/worldLook';
import { palette, type PaletteToken } from '../data/palette';
import { exportLookPatch, validateLookPatch, type LookPatch } from '../data/lookPatch';

type LookNodes = { [K in keyof WorldLook]: WorldLook[K] extends number ? UniformNode<'float', number> : UniformNode<'color', Color> };
/** Per-view render-only state. Uniform identity survives edits, level loads and quality changes. */
export class LookUniforms {
  readonly values: WorldLook = { ...worldLook };
  readonly palette: Record<PaletteToken, string> = { ...palette };
  readonly nodes = Object.fromEntries(
    Object.entries(worldLook).map(([key, value]) => [
      key,
      (typeof value === 'number' ? uniform(value) : uniform(new Color(value))).setGroup(renderGroup),
    ]),
  ) as LookNodes;
  private overrides: Partial<WorldLook> = {};
  private preset: Partial<WorldLook> = {};
  has(key: keyof WorldLook): boolean {
    return Object.hasOwn(this.overrides, key) || Object.hasOwn(this.preset, key);
  }
  /** Rebase level defaults without losing live edits or replacing any GPU uniform. */
  setPreset(preset: Partial<WorldLook>): void {
    this.preset = { ...preset };
    Object.assign(this.values, worldLook, this.preset, this.overrides);
    this.sync();
  }
  set(input: LookPatch): void {
    const patch = validateLookPatch(input, this.values);
    Object.assign(this.values, patch.worldLook);
    Object.assign(this.overrides, patch.worldLook);
    Object.assign(this.palette, patch.palette);
    this.sync();
  }
  reset(): void {
    Object.assign(this.values, worldLook, this.preset);
    Object.assign(this.palette, palette);
    this.overrides = {};
    this.sync();
  }
  private sync(): void {
    for (const key of Object.keys(this.values) as (keyof WorldLook)[]) {
      const node = this.nodes[key],
        value = this.values[key];
      if (node.value instanceof Color && typeof value === 'string') node.value.set(value);
      else if (typeof value === 'number') node.value = value;
    }
  }
  export(): LookPatch {
    const effective = { ...this.values };
    // Lighting lets the legacy flat fog override untouched gradient endpoints.
    // Persist those effective colours so the source patch reproduces the live look.
    if (this.has('fog')) {
      if (!this.has('fogA')) effective.fogA = effective.fog;
      if (!this.has('fogB')) effective.fogB = effective.fog;
    }
    return exportLookPatch(effective, this.palette);
  }
}
