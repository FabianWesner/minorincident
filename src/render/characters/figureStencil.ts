import {
  AlwaysStencilFunc,
  GreaterEqualStencilFunc,
  DepthStencilFormat,
  KeepStencilOp,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  type Material,
  type Texture,
} from 'three/webgpu';

// Bit 0 protects every living figure from corpses. Bit 1 distinguishes other characters from the courier.
const living = 1;
const otherFigure = living | 2;

export function livingStencil(material: Material): void {
  material.stencilWrite = true;
  material.stencilRef = otherFigure;
  material.stencilFunc = AlwaysStencilFunc;
  material.stencilFuncMask = material.stencilWriteMask = otherFigure;
  material.stencilFail = material.stencilZFail = KeepStencilOp;
  material.stencilZPass = ReplaceStencilOp;
}

/** Normal depth accepts all stencil values. A late hull x-ray accepts only background (0) and
 * the courier herself (1), preserving each visible character pixel (3), including hair and hats.
 * Only the reference varies per frame, so the GPU pipeline stays warm. */
export function courierStencil(material: Material, xray: boolean): void {
  livingStencil(material);
  material.stencilFunc = GreaterEqualStencilFunc;
  material.stencilRef = xray ? living : otherFigure;
  material.stencilWriteMask = living;
}

/** Ground bodies draw after living figures, preserving self-depth but yielding only the living silhouette. */
export function corpseStencil(material: Material): void {
  material.stencilWrite = true;
  material.stencilRef = living;
  material.stencilFunc = NotEqualStencilFunc;
  material.stencilFuncMask = living;
  material.stencilWriteMask = 0;
  material.stencilFail = material.stencilZFail = material.stencilZPass = KeepStencilOp;
}

/** Frozen figures use the same living bit as the cutaway walls. From above only background passes (0 >= 0).
 * At eye height accept both bit values and let depth hide people on the far side of the body.
 * Only the reference changes when switching cameras, so no pipeline rebuild is needed. */
export function frozenStencil(material: Material, street: boolean): void {
  corpseStencil(material);
  material.stencilFunc = GreaterEqualStencilFunc;
  material.stencilRef = street ? living : 0;
}

type TextureBinding = { isSampledTexture?: boolean; texture: Texture; store?: boolean; mipLevel: number };
type DepthBackend = {
  get(texture: Texture): {
    texture: {
      width: number;
      height: number;
      depthOrArrayLayers: number;
      mipLevelCount: number;
      createView(descriptor: { aspect: 'depth-only'; dimension: '2d' | '2d-array'; mipLevelCount: number; baseMipLevel: number }): object;
    };
    [key: string]: unknown;
  };
  bindingUtils: { createBindGroup(group: { bindings: TextureBinding[] }, layout: unknown): unknown };
};
/** Three r186 creates an all-aspects sampled view, which WebGPU rejects for a combined depth/stencil texture.
 * Seed its existing view cache with a depth-only view; the attachment and copy still retain both aspects. */
export function installDepthStencilSampling(backend: DepthBackend): void {
  const utils = backend.bindingUtils,
    create = utils.createBindGroup;
  utils.createBindGroup = function (group, layout) {
    for (const binding of group.bindings) {
      if (!binding.isSampledTexture || binding.texture.format !== DepthStencilFormat) continue;
      const data = backend.get(binding.texture),
        texture = data.texture;
      const mipLevelCount = binding.store ? 1 : texture.mipLevelCount,
        baseMipLevel = binding.store ? binding.mipLevel : 0;
      const layers = texture.depthOrArrayLayers > 1 ? `-${texture.depthOrArrayLayers}` : '';
      const key = `view-${texture.width}-${texture.height}${layers}-${mipLevelCount}-${baseMipLevel}`;
      data[key] ??= texture.createView({ aspect: 'depth-only', dimension: layers ? '2d-array' : '2d', mipLevelCount, baseMipLevel });
    }
    return create.call(this, group, layout);
  };
}
