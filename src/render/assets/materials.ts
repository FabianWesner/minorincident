// Adapted from Bruno Simon folio-2025 Materials.js (MIT).
import { Color, Mesh, Scene, type Texture, type Material, type Object3D } from 'three/webgpu';
import { palette, type PaletteToken } from '../../data/palette';
import { Materials } from '../Materials';
import { Lighting } from '../Lighting';

/** Imported assets use the same shadow, bounce and fog graph as the world. */
export class AssetMaterials {
  private readonly fallbackLighting?: Lighting;
  private readonly shading: Materials;
  constructor(shading?: Materials) {
    this.fallbackLighting = shading ? undefined : new Lighting(new Scene());
    this.shading = shading ?? new Materials(this.fallbackLighting!);
  }
  swap(root: Object3D, world = false, hydrant = false, scorched = false): void {
    const vehicle = /^(veh|vehicle)\./.test(root.userData.assetId ?? '');
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const replace = (source: Material): Material => {
        // Legacy vehicle panes use 52–88% alpha, which still conceals seats at
        // the game lens. Keep their tint and lower authored alpha, with clear glazing.
        const opacity = vehicle && source.transparent ? Math.min(source.opacity, 0.25) : source.opacity;
        const importedTexture = source as Material & { map?: Texture; color?: Color };
        if (root.userData.assetTextureMode === 'baseColor' && importedTexture.map) {
          if (world || source.transparent || source.alphaTest || !node.geometry.hasAttribute('uv'))
            throw new Error('Figure atlas requires opaque TEXCOORD_0');
          return this.shading.fromTexture(source.name, importedTexture.map, importedTexture.color ?? new Color(0xffffff), source.side);
        }
        const match = source.name.match(/^(pal|emi)_(.+)$/);
        if (!match || !Object.hasOwn(palette, match[2])) {
          const imported = source as Material & { color?: import('three').Color };
          if (!imported.color) return source;
          const material = this.shading.fromColor(
            `${source.name}:${source.transparent}:${opacity}:${source.side}:${source.depthWrite}`,
            imported.color,
            source.name === 'keep_neon' ? 2 : 0,
            world,
          );
          material.transparent = source.transparent;
          material.opacity = opacity;
          material.fade.value = opacity;
          material.depthWrite = source.transparent ? false : source.depthWrite;
          material.forceSinglePass = source.transparent;
          material.side = source.side;
          material.userData.sharedPalette = true;
          return material;
        }
        const parts: string[] = [source.name];
        for (let part: Object3D | null = node; part; part = part.parent) parts.push(part.userData.name ?? part.name);
        const label = parts.join(' ');
        const metal = /chrome|metal|grill|rim|bumper/i.test(label) || (vehicle && source.name === 'pal_sidewalk');
        // Material-batched vehicles lose the individual tyre and seal
        // names. Their dark rubber swatch must stay matte at grazing angles.
        const rubber = source.name === 'pal_uiDark' && label.includes('body_pal_uiDark');
        const reflective = vehicle && !rubber && !/wheel|tyre|tire|rubber|seat|interior|emi_|canvas|khaki|cloth|fabric|tarp/i.test(label);
        const mallFloor = /mall/.test(root.userData.assetId ?? '') && /floor|tile/i.test(label);
        // Soot obscures the clear coat and polished trim on wrecks.
        const surfaceClass = vehicle && scorched ? 0 : metal ? 2 : reflective || mallFloor ? 1 : 0;
        const token = match[2] as PaletteToken;
        let open = false;
        if (root.userData.diner && token === 'survivorRed')
          for (let parent = node.parent; parent; parent = parent.parent)
            if (parent.name === 'door_front') {
              open = true;
              break;
            }
        const emissive = match[1] === 'emi' || open ? 2 : 0; // only emi_* (or the diner's open door) glows: pal_windowGlow is a plain tan paint (mainstreet-brick walls, plank stacks)
        const vertexColors = !emissive && node.geometry.hasAttribute('color');
        // Preserve authored thin hair/cloth faces in both palette and crowd bakes.
        const material = world
          ? this.shading.world(
              token,
              emissive,
              vertexColors,
              source.side,
              surfaceClass,
              source.transparent,
              opacity,
              source.transparent ? false : source.depthWrite,
            )
          : this.shading.asset(
              token,
              emissive,
              vertexColors,
              source.side,
              surfaceClass,
              source.transparent,
              opacity,
              source.transparent ? false : source.depthWrite,
            );
        // Hydrants are an explicit D2 saturated-red exception; use the figure identity swatch.
        const result =
          hydrant && token === 'survivorRed'
            ? this.shading.asset(
                token,
                emissive,
                vertexColors,
                source.side,
                surfaceClass,
                source.transparent,
                opacity,
                source.transparent ? false : source.depthWrite,
              )
            : material;
        result.userData.sharedPalette = true;
        return result;
      };
      node.material = Array.isArray(node.material) ? node.material.map(replace) : replace(node.material);
    });
  }
  dispose(): void {
    if (this.fallbackLighting) {
      this.shading.dispose();
      this.fallbackLighting.dispose();
    }
  }
}
