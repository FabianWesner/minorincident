import { expect, test } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { openShopRoom } from '../../../src/render/assets/shopRoom';

const shop = 'bld.supermarket',
  doors = 'kit.market-doors';
const material = (name: string) => Object.assign(new MeshBasicMaterial(), { name });
/** The size of the greengrocer: one solid block of masonry under a roof. */
function block() {
  const asset = new Group(),
    roof = new Group(),
    walls = new Mesh(new BoxGeometry(7.146, 3.38, 8.668), material('pal_brick')),
    deck = new Mesh(new BoxGeometry(7.2, 0.16, 8.7), material('pal_asphalt'));
  roof.name = 'roof';
  walls.position.y = 1.69;
  deck.position.y = 3.4;
  asset.add(walls, roof.add(deck));
  return asset;
}
const hit = (asset: Group, from: Vector3, way: Vector3) => {
  asset.updateMatrixWorld(true);
  return new Raycaster(from, way).intersectObject(asset, true).length > 0;
};
const front = (asset: Group) => hit(asset, new Vector3(6, 1.8, 1), new Vector3(-1, 0, 0)),
  side = (asset: Group) => hit(asset, new Vector3(1, 1.8, 6), new Vector3(0, 0, -1)),
  back = (asset: Group) => hit(asset, new Vector3(-6, 1.8, 1), new Vector3(1, 0, 0)),
  above = (asset: Group) => hit(asset, new Vector3(1, 6, 1), new Vector3(0, -1, 0));

test('behind a separate glass front the solid shop is open to front and side, and closed to the back and above', () => {
  const open = block();
  openShopRoom(shop, 'flat', open);
  expect([front(open), side(open), back(open), above(open)]).toEqual([false, false, true, true]);
  // The same building elsewhere keeps its own painted front.
  const shut = block();
  openShopRoom(shop, undefined, shut);
  expect([front(shut), side(shut)]).toEqual([true, true]);
});

test('one sees through the leaves of its doors, whose frames stay', () => {
  const leaf = new Group(),
    pane = new Mesh(new BoxGeometry(0.03, 1.4, 1), material('pal_denimLight')),
    frame = new Mesh(new BoxGeometry(0.07, 0.1, 1), material('pal_picketWhite'));
  pane.position.y = 1.9;
  frame.position.y = 0.2;
  leaf.add(pane, frame);
  openShopRoom(doors, undefined, leaf);
  expect(leaf.children).toEqual([frame]);
});
