/** Read-only scene inventory and presentation snapshot used by diagnostics and Scene Lab. */
import { Mesh, MeshLambertNodeMaterial, MeshStandardMaterial, type Group } from 'three/webgpu';
import { PaletteMaterial } from '../PaletteMaterial';
import type { ProbeTargets } from '../RenderProbes';
import type { QualityTier } from '../../core/Quality';
import type { WeatherView } from '../WeatherView';
import type { BicycleView } from '../BicycleView';
import type { PostFx } from '../PostFx';
import type { ObjectiveMarker } from '../ObjectiveMarker';
import type { View } from '../View';
import type { Lighting } from '../Lighting';
import type { CrowdAccessories } from '../characters/CrowdAccessories';
import type { VehicleFeedback } from '../vfx/VehicleFeedback';
import type { ContactShadows } from '../ContactShadows';
import type { HealthBars } from '../HealthBars';
import type { ActionView } from '../ActionView';
import type { Vfx } from '../vfx/Vfx';
interface SceneSnapshotExtra {
  weather: WeatherView | null;
  bicycle: BicycleView | null;
  postFx: PostFx | null;
  courierMark: Group | null;
  destination: Mesh | null;
  marker: ObjectiveMarker | null;
  view: View;
  lighting: Lighting | null;
  accessories: CrowdAccessories | null;
  vehicleFeedback: VehicleFeedback | null;
  contactShadows: ContactShadows | null;
  healthBars: HealthBars | null;
  actions: ActionView | null;
  vfx: Vfx | null;
  quality: QualityTier;
  project(x: number, y: number, z: number): number[];
}
export function sceneSnapshot(targets: ProbeTargets, extra: SceneSnapshotExtra) {
  const materialInventory = new Map<string, { name: string; palette: boolean; plainLit: boolean; emissive: number }>();
  targets.scene.traverse(child => {
    if (child instanceof Mesh)
      for (const material of Array.isArray(child.material) ? child.material : [child.material])
        materialInventory.set(material.uuid, {
          name: material.name,
          palette: material instanceof PaletteMaterial,
          plainLit:
            (material instanceof MeshLambertNodeMaterial || material instanceof MeshStandardMaterial) &&
            !(material instanceof PaletteMaterial),
          emissive: material.userData.emissiveStrength ?? 0,
        });
  });
  return {
    placeholderDraws: targets.districts?.placeholderDraws() ?? [],
    machineGuns: targets.districts?.machineGunState() ?? [],
    weather: extra.weather?.snapshot() ?? null,
    bicycle: extra.bicycle?.snapshot() ?? null,
    quality: extra.quality,
    pixelRatio: targets.renderer.getPixelRatio(),
    postFx: extra.postFx?.snapshot() ?? null,
    courierMark: extra.courierMark ? { visible: extra.courierMark.visible, position: extra.courierMark.position.toArray() } : null,
    moveMarker: extra.destination ? { visible: extra.destination.visible, position: extra.destination.position.toArray() } : null,
    missionMarker: extra.marker ? { visible: extra.marker.visible, position: extra.marker.position.toArray() } : null,
    districts: targets.districts?.getState() ?? null,
    backend: targets.renderer.selectedBackend,
    camera: extra.view.getState(),
    lighting: extra.lighting?.getState() ?? null,
    npcs: targets.npcs?.snapshot() ?? null,
    accessories: extra.accessories?.snapshot() ?? [],
    vehicles: [
      ...(targets.vehicles?.snapshot() ?? []),
      ...(extra.vehicleFeedback?.getState() ?? []).map(v => ({ ...v, wheels: [], brake: 0, sirens: [], placeholder: true })),
    ],
    entityAssets: targets.entityAssets?.getState() ?? null,
    character: targets.character?.getState() ?? null,
    contactShadows: extra.contactShadows?.getState() ?? null,
    crowd: targets.crowd?.getState() ?? null,
    healthBars: extra.healthBars?.snapshot() ?? null,
    actions: extra.actions?.getState() ?? null,
    vfx: extra.vfx?.snapshot() ?? null,
    infected: targets.crowd?.getGoreState() ?? [],
    materials: [...materialInventory.values()],
    occlusion: targets.occlusion.getState(),
    courierForeground: targets.courierForeground,
    courierOccluder: targets.districts?.occlusion.occluderId ?? '',
    probes: targets.labView
      ? {
          lamp: extra.project(...(targets.labView.lampHead.position.toArray() as [number, number, number])),
          shadow: extra.project(...(targets.labView.shadowProbe.position.toArray() as [number, number, number])),
        }
      : null,
  };
}
